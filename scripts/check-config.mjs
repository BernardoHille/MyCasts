import nextEnv from '@next/env'

// Use the same production precedence as the builds. Never print an input, resolved URL or exception.
const flags = new Set(process.argv.slice(2))
if ([...flags].some((flag) => !['--drive', '--hosted'].includes(flag))) {
  console.error('Uso de npm run config:check -- [--drive] [--hosted]')
  process.exit(2)
}
let failed = false
try {
  nextEnv.loadEnvConfig(process.cwd(), false, {
    info() {},
    error() {
      failed = true
    },
  })
} catch {
  failed = true
}
if (failed) {
  console.error('Não foi possível ler os arquivos de ambiente. Verifique a sintaxe e as permissões.')
  process.exit(1)
}
const env = process.env
const required = []
const google = []
function validOrigin(raw, hosted) {
  try {
    const url = new URL(raw)
    if (url.origin !== raw || url.hostname === 'seu-projeto.supabase.co') return false
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    return hosted
      ? !loopback && url.protocol === 'https:'
      : url.protocol === 'https:' || (loopback && url.protocol === 'http:')
  } catch {
    return false
  }
}
const hosted = flags.has('--hosted')
if (!validOrigin(env.APP_ORIGIN, hosted))
  required.push(
    'APP_ORIGIN precisa de uma origem sem caminho ou barra final.' +
      (hosted ? ' Use HTTPS fora do computador local.' : ' HTTP só vale para o computador local.'),
  )
if (!validOrigin(env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, ''), hosted))
  required.push('Confira NEXT_PUBLIC_SUPABASE_URL com a URL do projeto.')
const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || ''
if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key) || key.endsWith('_substitua'))
  required.push('Use a chave publicável do Supabase em NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.')
if (env.OWNER_USER_ID && !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(env.OWNER_USER_ID))
  required.push('OWNER_USER_ID é opcional. Se estiver preenchido, use o UUID do titular.')
if (env.NEXT_PUBLIC_DEMO && env.NEXT_PUBLIC_DEMO !== 'false')
  required.push('Para o acervo privado, defina NEXT_PUBLIC_DEMO=false.')
const secrets = [env.GOOGLE_CLIENT_SECRET, env.DRIVE_COOKIE_SECRET].filter(Boolean)
if (
  Object.entries(env).some(
    ([name, value]) =>
      name.startsWith('NEXT_PUBLIC_') &&
      value &&
      (/(?:_SECRET|_SERVICE_ROLE_KEY|_DATABASE_PASSWORD|_PRIVATE_KEY)$/i.test(name) ||
        value.startsWith('sb_secret_') ||
        secrets.includes(value)),
  )
)
  required.push(
    'Há um possível segredo em uma variável pública. Retire-o antes de compilar. Se já foi exposto, substitua-o.',
  )

if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID || ''))
  google.push('GOOGLE_CLIENT_ID deve conter o ID do cliente OAuth do tipo Aplicativo da Web.')
if (!env.GOOGLE_CLIENT_SECRET?.trim()) google.push('Preencha GOOGLE_CLIENT_SECRET no servidor.')
const cookie = env.DRIVE_COOKIE_SECRET || ''
if (!/^[\w-]{43}=?$/.test(cookie) || Buffer.from(cookie, 'base64url').length !== 32)
  google.push(
    'DRIVE_COOKIE_SECRET precisa de 32 bytes em base64url. Preserve o valor se ele já for válido.',
  )
if (!/^\d+$/.test(env.NEXT_PUBLIC_GOOGLE_APP_ID || ''))
  google.push('NEXT_PUBLIC_GOOGLE_APP_ID deve conter o número do projeto do Google Cloud.')
if (!env.NEXT_PUBLIC_GOOGLE_PICKER_KEY?.trim())
  google.push('Preencha NEXT_PUBLIC_GOOGLE_PICKER_KEY com a chave restrita do Picker.')

const summary = (name, issues) => {
  console.log(
    name +
      (issues.length
        ? ' · ' + issues.length + (issues.length === 1 ? ' ajuste' : ' ajustes')
        : ' · formato dos campos conferido'),
  )
  for (const issue of issues) console.log('  - ' + issue)
}
console.log('MyCasts · conferência local da configuração privada')
summary('Aplicação e Supabase', required)
summary('Google Drive e Picker', google)
if (google.length) console.log('Consulte docs/GOOGLE_DRIVE_SETUP.md antes de conectar o Drive.')
console.log(
  'Nenhum valor foi exibido. Login, permissões, APIs e redirecionamentos precisam de validação nos serviços.',
)
if (required.length || (flags.has('--drive') && google.length)) process.exitCode = 1
