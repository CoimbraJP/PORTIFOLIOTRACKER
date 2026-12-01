import { describe, expect, it } from 'vitest'
import { money } from '../../money/decimal'
import { computePosition } from '../compute-position'
import { swapLegs } from '../swap'
import type { LedgerEntry } from '../types'

function entry(partial: Partial<LedgerEntry> & { type: LedgerEntry['type'] }): LedgerEntry {
  return {
    id: Math.random().toString(36).slice(2),
    occurredAt: new Date('2026-03-10T12:00:00Z'),
    quantity: money(0),
    unitPrice: money(0),
    fees: money(0),
    taxes: money(0),
    netAmount: money(0),
    ratio: null,
    transferCost: null,
    ...partial,
  }
}

describe('swapLegs', () => {
  it('deriva os dois preços de um valor só', () => {
    // 2 ETH por 50 SOL, operação de R$ 30.000.
    const legs = swapLegs({
      quantityOut: money('2'),
      quantityIn: money('50'),
      grossAmount: money('30000'),
      fees: money('0'),
    })

    expect(legs.unitPriceOut.toFixed(2)).toBe('15000.00')
    expect(legs.unitPriceIn.toFixed(2)).toBe('600.00')
  })

  it('não cria nem destrói patrimônio: o que sai líquido é o que entra', () => {
    // A invariante central da troca. Se ela quebrar, o swap passa a inventar
    // ou queimar dinheiro, e o total do patrimônio mente.
    const legs = swapLegs({
      quantityOut: money('3'),
      quantityIn: money('120'),
      grossAmount: money('45000'),
      fees: money('150'),
    })

    const saiuLiquido = money('45000').minus(money('150'))
    const entrouComoCusto = legs.unitPriceIn.times(money('120'))

    expect(entrouComoCusto.toFixed(10)).toBe(saiuLiquido.toFixed(10))
    expect(legs.costIn.toFixed(2)).toBe('44850.00')
  })

  it('cobra a taxa de um lado só', () => {
    const comTaxa = swapLegs({
      quantityOut: money('1'),
      quantityIn: money('10'),
      grossAmount: money('1000'),
      fees: money('100'),
    })

    // A venda sai pelo preço cheio — a taxa é deduzida pelo motor, via `fees`.
    expect(comTaxa.unitPriceOut.toFixed(2)).toBe('1000.00')
    // A compra nasce com o líquido: 900 / 10.
    expect(comTaxa.unitPriceIn.toFixed(2)).toBe('90.00')
  })

  it('não devolve custo negativo quando a taxa engole a operação', () => {
    // Não deveria acontecer, mas se acontecer é dado inconsistente — e custo
    // negativo viraria preço médio negativo, que contamina toda a tela.
    const legs = swapLegs({
      quantityOut: money('1'),
      quantityIn: money('1'),
      grossAmount: money('100'),
      fees: money('250'),
    })

    expect(legs.costIn.isZero()).toBe(true)
  })

  it('devolve zero em vez de estourar com quantidade zerada', () => {
    const legs = swapLegs({
      quantityOut: money('0'),
      quantityIn: money('0'),
      grossAmount: money('1000'),
      fees: money('0'),
    })

    expect(legs.unitPriceOut.isZero()).toBe(true)
    expect(legs.unitPriceIn.isZero()).toBe(true)
  })
})

describe('swap no ledger', () => {
  it('realiza lucro na origem, ao contrário da transferência', () => {
    // Comprou 2 ETH a 10.000 e trocou por SOL quando valiam 15.000.
    // O lucro de 10.000 TEM que aparecer: a troca é alienação.
    const legs = swapLegs({
      quantityOut: money('2'),
      quantityIn: money('50'),
      grossAmount: money('30000'),
      fees: money('0'),
    })

    const origem = computePosition([
      entry({
        type: 'BUY',
        occurredAt: new Date('2025-01-10T12:00:00Z'),
        quantity: money('2'),
        unitPrice: money('10000'),
      }),
      entry({ type: 'SELL', quantity: money('2'), unitPrice: legs.unitPriceOut }),
    ])

    expect(origem.quantity.isZero()).toBe(true)
    expect(origem.realizedPnl.toFixed(2)).toBe('10000.00')
  })

  it('o ativo recebido nasce com o custo da operação, não com o custo do antigo', () => {
    // O erro que o modelo de transferência produziria: o SOL herdaria os
    // 20.000 pagos pelo ETH em vez dos 30.000 que ele realmente vale hoje —
    // e o lucro ficaria escondido até a venda seguinte.
    const legs = swapLegs({
      quantityOut: money('2'),
      quantityIn: money('50'),
      grossAmount: money('30000'),
      fees: money('0'),
    })

    const destino = computePosition([
      entry({ type: 'BUY', quantity: money('50'), unitPrice: legs.unitPriceIn }),
    ])

    expect(destino.totalCost.toFixed(2)).toBe('30000.00')
    expect(destino.avgPrice.toFixed(2)).toBe('600.00')
  })

  it('a taxa reduz o lucro realizado, e não o custo do ativo novo duas vezes', () => {
    const legs = swapLegs({
      quantityOut: money('2'),
      quantityIn: money('50'),
      grossAmount: money('30000'),
      fees: money('300'),
    })

    const origem = computePosition([
      entry({
        type: 'BUY',
        occurredAt: new Date('2025-01-10T12:00:00Z'),
        quantity: money('2'),
        unitPrice: money('10000'),
      }),
      entry({
        type: 'SELL',
        quantity: money('2'),
        unitPrice: legs.unitPriceOut,
        fees: money('300'),
      }),
    ])

    const destino = computePosition([
      entry({ type: 'BUY', quantity: money('50'), unitPrice: legs.unitPriceIn }),
    ])

    // 30.000 - 300 de taxa - 20.000 de custo = 9.700.
    expect(origem.realizedPnl.toFixed(2)).toBe('9700.00')
    // E o custo do novo é o líquido, cobrado uma vez só.
    expect(destino.totalCost.toFixed(2)).toBe('29700.00')
  })
})
