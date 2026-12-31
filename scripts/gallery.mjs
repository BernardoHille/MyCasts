import { readdir, readFile, writeFile } from 'node:fs/promises'

const screens = {
  home: 'Início',
  explore: 'Explorar',
  library: 'Biblioteca',
  podcasts: 'Podcasts',
  podcast: 'Detalhes do podcast',
  episodes: 'Episódios',
  episode: 'Detalhes do episódio',
  player: 'Reprodutor',
  queue: 'Fila de reprodução',
  timer: 'Temporizador',
  speed: 'Velocidade',
  menu: 'Menu do episódio',
  'new-bookmark': 'Criar marcador',
  bookmarks: 'Marcadores',
  star: 'Favoritos',
  playlist: 'Playlist',
  search: 'Buscar',
  time: 'Máquina do Tempo',
  history: 'Histórico',
  stats: 'Estatísticas',
  year: 'Meu ano no MyCasts',
  downloads: 'Downloads',
  download: 'Baixar episódio',
  storage: 'Armazenamento e dados',
  import: 'Importar no modo de demonstração',
  review: 'Revisão e duplicatas',
  metadata: 'Editar metadados',
  preserve: 'Preservação',
  archive: 'Arquivo',
  settings: 'Configurações',
  privacy: 'Privacidade',
  about: 'Sobre',
  login: 'Entrada',
  'login-offline': 'Entrada sem conexão',
  loading: 'Carregamento',
  empty: 'Primeiro acesso',
  'drive-setup': 'Configuração do Drive',
  'import-private': 'Importação privada',
  'rss-review': 'Revisão de RSS',
  'downloads-empty': 'Downloads vazios',
}
const assets = []
for (const theme of ['light', 'dark']) {
  const base = 'artifacts/screens/' + theme
  for (const viewport of await readdir(base).catch(() => [])) {
    if (!/^\d+x\d+$/.test(viewport)) continue
    const files = await readdir(base + '/' + viewport)
    for (const key of Object.keys(screens))
      if (files.includes(key + '.png')) assets.push({ key, theme, viewport })
  }
}
if (!assets.length) throw Error('Execute a matriz Playwright com CAPTURE_MATRIX=true.')
const template = await readFile('scripts/gallery.html', 'utf8')
const result = template.replace('__CAPTURES__', () => JSON.stringify({ assets, screens }))
const mark = await readFile('public/brand/mark.svg', 'utf8')
const final = result.replace('<!--ICON-->', () => mark.trim())

if (!final.includes('"assets":[')) throw Error('Revise o marcador de dados na galeria.')
await writeFile('artifacts/galeria.html', final)
console.log('Capturas disponíveis', assets.length)
