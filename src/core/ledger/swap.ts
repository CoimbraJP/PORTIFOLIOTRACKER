import { divide, money, type Money } from '../money/decimal'

/**
 * O que o usuário sabe sobre um swap.
 *
 * Duas quantidades e UM valor. Não dois preços unitários: pedir os dois
 * convidaria a digitar números que não se multiplicam para o mesmo total, e aí
 * dinheiro aparece ou desaparece na troca. Com um valor só, as duas pernas
 * fecham por construção.
 */
export interface SwapInput {
  /** Quanto saiu do ativo de origem. */
  quantityOut: Money
  /** Quanto entrou do ativo de destino. */
  quantityIn: Money
  /** Valor de mercado da operação, na moeda do domínio. */
  grossAmount: Money
  /** Taxa cobrada pela exchange. */
  fees: Money
}

export interface SwapLegs {
  /** Preço de venda do ativo que saiu. */
  unitPriceOut: Money
  /** Preço de aquisição do ativo que entrou. */
  unitPriceIn: Money
  /** Custo total que o ativo recebido carrega. */
  costIn: Money
}

/**
 * Converte um swap nas duas pernas que o ledger entende.
 *
 * **Swap NÃO é transferência.** Mandar BTC da exchange para a carteira fria não
 * realiza lucro, e é por isso que `TRANSFER_IN`/`TRANSFER_OUT` carregam o custo
 * de uma posição para a outra. Trocar ETH por SOL é outra coisa: você se
 * desfez do ETH pelo valor de mercado do dia. Isso realiza ganho ou perda
 * contra o preço médio e, no Brasil, é fato gerador — a troca entre criptos é
 * alienação, mesmo sem passar por real.
 *
 * Tratar swap como transferência seria mais simples e esconderia o evento: o
 * lucro do ETH sumiria, e o SOL nasceria com o custo do ETH. Dois erros que se
 * cancelam no total do patrimônio e corrompem a base de cálculo de imposto dos
 * dois ativos para sempre.
 *
 * ## A taxa sai de um lado só
 *
 * A venda entrega `grossAmount` e paga a taxa; o ativo recebido nasce com o
 * líquido. Cobrar a taxa nas duas pernas a contaria duas vezes e destruiria
 * valor que nunca saiu da carteira.
 *
 * O que sai líquido da venda é exatamente o que entra como custo da compra —
 * é essa igualdade que garante que a troca não cria nem destrói patrimônio.
 */
export function swapLegs(input: SwapInput): SwapLegs {
  const { quantityOut, quantityIn, grossAmount, fees } = input

  // Líquido da alienação: é ele que vira custo do ativo recebido.
  const net = grossAmount.minus(fees)

  return {
    unitPriceOut: divide(grossAmount, quantityOut),
    unitPriceIn: divide(net, quantityIn),
    costIn: net.lessThan(0) ? money(0) : net,
  }
}
