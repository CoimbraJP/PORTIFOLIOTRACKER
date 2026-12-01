import { config } from 'dotenv'
import postgres from 'postgres'

config({ path: '.env.local' })

/**
 * Diz se o banco está de pé, e o que fazer quando não está.
 *
 * Existe por causa de um sintoma que engana: o Supabase gratuito PAUSA o
 * projeto depois de sete dias sem uso, e o app continua servindo a tela de
 * login normalmente — ela não consulta nada. O erro só aparece depois de
 * entrar, quando a primeira consulta acontece, e parece bug de autenticação.
 *
 * Monta o cliente na mão em vez de usar `getDb()` porque `db/client.ts` é
 * `server-only` e não roda fora do Next — mesma razão de `db/recompute.ts`.
 */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL

  if (!url) {
    console.error('✗ DATABASE_URL não está definida. Confira o .env.local.')
    process.exit(1)
  }

  // Só o host, nunca a senha: este comando vai ser colado em conversa de
  // suporte mais cedo ou mais tarde.
  let host = '(URL ilegível)'
  try {
    host = new URL(url).host
  } catch {
    /* deixa o placeholder */
  }

  console.log(`Conectando em ${host}…`)
  const inicio = Date.now()

  // Timeout curto de propósito: projeto pausado fica pendurado até o limite
  // padrão, e esperar trinta segundos para descobrir isso não ajuda ninguém.
  const sql = postgres(url, { prepare: false, max: 1, connect_timeout: 10 })

  try {
    const [linha] = await sql<{ agora: Date }[]>`select now() as agora`
    const [contagem] = await sql<{ tabelas: number }[]>`
      select count(*)::int as tabelas
      from information_schema.tables
      where table_schema = 'public'
    `

    console.log(`✓ Banco respondendo em ${Date.now() - inicio}ms`)
    console.log(`  hora do servidor: ${linha?.agora.toISOString() ?? '?'}`)
    console.log(`  tabelas em public: ${contagem?.tabelas ?? 0}`)

    if ((contagem?.tabelas ?? 0) === 0) {
      console.log('\n⚠ Respondeu, mas o schema está vazio. Rode `npm run db:push`.')
    }

    await sql.end()
    process.exit(0)
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : String(error)
    console.error(`✗ Falhou em ${Date.now() - inicio}ms: ${mensagem}\n`)

    // Traduz só o que dá para traduzir com certeza — mesma regra de
    // `actions/credentials.ts`. Diagnóstico errado é pior que erro em inglês.
    const texto = mensagem.toLowerCase()

    if (texto.includes('enotfound') || texto.includes('eai_again')) {
      console.error('O host não resolve. Quase sempre é o projeto PAUSADO no Supabase:')
      console.error('  painel do Supabase → o projeto aparece com aviso e botão "Restore".')
      console.error('  Restaurar leva alguns minutos e não perde dado.')
    } else if (texto.includes('timeout')) {
      console.error('Conexão expirou. Pode ser projeto pausado, rede local ou firewall.')
    } else if (texto.includes('password') || texto.includes('authentication')) {
      console.error('Credencial recusada. A senha do banco mudou? Confira DATABASE_URL.')
    } else if (texto.includes('econnrefused')) {
      console.error('Conexão recusada — não há nada escutando nesse host e porta.')
    }

    await sql.end({ timeout: 1 }).catch(() => {})
    process.exit(1)
  }
}

void main()
