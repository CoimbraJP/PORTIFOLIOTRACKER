'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/input'
import { createWallet, renameWallet } from '@/server/actions/wallet'
import type { WalletKind } from '@/core/types/portfolio'

/** Natureza da carteira. Rótulos em português; o banco guarda o enum. */
const KINDS: { value: WalletKind; label: string }[] = [
  { value: 'BROKER', label: 'Corretora' },
  { value: 'EXCHANGE', label: 'Exchange' },
  { value: 'SELF_CUSTODY', label: 'Autocustódia' },
  { value: 'BANK', label: 'Banco' },
  { value: 'OTHER', label: 'Outro' },
]

export interface WalletAlvo {
  id: string
  name: string
  kind: WalletKind
}

/**
 * Criar e renomear carteira — o mesmo formulário para os dois.
 *
 * São dois campos iguais e uma ação diferente; dois diálogos separados
 * repetiriam o tratamento de erro e a checagem de nome por nada.
 *
 * A CLASSE não aparece na renomeação, e não é esquecimento: mudar a classe de
 * uma carteira moveria todos os ativos dela de uma vez para um lugar onde
 * talvez não caibam — um CDB numa carteira de ações. O servidor também recusa
 * (`renameWalletSchema` não aceita classe), então a regra está nos dois lados.
 */
export function WalletDialog({
  open,
  onClose,
  classSlug,
  walletTerm,
  alvo,
}: {
  open: boolean
  onClose: () => void
  classSlug: string
  /** Como a classe chama este nível: "Corretora", "Cidade", "Devedor"… */
  walletTerm: string
  /** Preenchido na renomeação; ausente na criação. */
  alvo?: WalletAlvo | null
}) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [kind, setKind] = useState<WalletKind>('OTHER')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const renomeando = Boolean(alvo)

  // O diálogo não desmonta ao fechar, então o estado inicial precisa ser
  // recarregado a cada abertura — senão a segunda renomeação abre com o nome
  // da primeira.
  useEffect(() => {
    if (!open) return
    setName(alvo?.name ?? '')
    setKind(alvo?.kind ?? 'OTHER')
    setError(null)
  }, [open, alvo])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)

    const limpo = name.trim()
    if (!limpo) {
      setError('Informe um nome.')
      return
    }

    startTransition(async () => {
      const result = alvo
        ? await renameWallet({ id: alvo.id, name: limpo, kind })
        : await createWallet({ classSlug, name: limpo, kind })

      if (result.ok) {
        onClose()
        router.refresh()
      } else {
        setError(result.error ?? 'Não foi possível salvar.')
      }
    })
  }

  const termo = walletTerm.toLowerCase()

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={renomeando ? `Renomear ${termo}` : `Nova ${termo}`}
      description={
        renomeando
          ? 'O nome muda em todos os lançamentos; nada é movido de lugar.'
          : `Pode ficar vazia — abrir conta e só depois comprar é a ordem natural.`
      }
    >
      <form onSubmit={submit} className="space-y-5">
        <Field label="Nome">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={walletTerm}
            autoFocus
          />
        </Field>

        <Field label="Tipo" hint="Só organiza — não muda cálculo nenhum">
          <Select value={kind} onChange={(e) => setKind(e.target.value as WalletKind)}>
            {KINDS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>

        {error ? (
          <p className="rounded-md border border-negative/25 bg-negative/10 px-3 py-2 text-[0.8125rem] text-negative">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 border-t border-line pt-5">
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? 'Salvando…' : renomeando ? 'Renomear' : 'Criar'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
