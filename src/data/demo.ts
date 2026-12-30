import {
  emptyLibrary,
  singleton,
  defaultQueue,
  type Episode,
  type Podcast,
  type Library,
} from '@/core/model'
const day = 86_400_000
const shows = [
  [
    'horizonte',
    'Horizonte Sul',
    'Luísa Vale',
    'Viagens',
    'Cadernos de viagem em áudio. Da janela de um trem ou no banco da rodoviária, Luísa atravessa o Brasil em busca das histórias que ficam fora dos guias.',
    'A estrada de ferro|De canoa até Cananéia|O farol da ilha do Mel|No caminho das tropas|Travessia dos cânions|A última balsa do dia|Cidades entre montanhas|O trem da Serra do Mar|As rendeiras de Florianópolis|Um domingo em Morretes',
  ],
  [
    'entrelinhas',
    'Entrelinhas',
    'Rita Dourado',
    'Livros',
    'Uma leitora abre a estante de outra. Conversas sobre literatura, memória e as histórias que contamos para nós mesmos.',
    'A primeira dedicatória|Ler na fila do banco|A tradução impossível|Livrarias que viraram lenda|Cartas para uma poeta|Do outro lado do espelho|O avesso da crônica|Por que lemos ficção?|A vida depois do ponto final|A biblioteca de ninguém',
  ],
  [
    'escuro',
    'No Escuro',
    'Caio Salles',
    'Ciência',
    'O céu do hemisfério sul pelo ouvido de quem estuda o universo. Ciência, dúvidas e descobertas em noites de observação.',
    'Os anéis de Saturno|O rádio que escuta estrelas|A cor da noite|Chegou um meteorito|O ano em que perdemos Plutão|O eco do Big Bang|O lado oculto da Lua|Sinais do espaço|A primeira fotografia de um buraco negro|No alto do observatório',
  ],
  [
    'mesa',
    'Mesa de Bar',
    'Júlia Alves e Tom Serra',
    'Humor',
    'Duas cadeiras, um café e as histórias improváveis que os amigos contam quando ninguém está com pressa de ir embora.',
    'Quem pediu a conta?|O vizinho de cima|Uma viagem sem mala|Pequenas mentiras de família|Almoço de firma|O dia em que virou meme|Só mais uma rodada|Histórias de elevador|Uma festa sem anfitrião|O fim do grupo da escola',
  ],
  [
    'lado',
    'Outro Lado',
    'Lia Marinho',
    'Natureza',
    'Reportagens sonoras sobre o litoral brasileiro e as pessoas que vivem voltadas para o mar.',
    'Primeiro mergulho|A escola dos peixes|O berçário das baleias|Ilha em silêncio|A noite dos navegantes|O mar depois da chuva|De volta ao recife|A cidade submersa|Rumo às ilhas oceânicas|Cem metros de azul',
  ],
  [
    'frequencia',
    'Frequência',
    'Beto Araújo',
    'Cultura',
    'Da fita cassete ao streaming, as pessoas que fizeram a cultura do áudio no Brasil.',
    'A fita do meu pai|A rádio da esquina|O silêncio do estúdio|O colecionador de vinil|O som que vem de Belém|Mestres da gravação|O quarto virou estúdio|A era do rádio pirata|O lado B das fitas|Vinhetas que ficaram na memória',
  ],
  [
    'quintal',
    'Quintal',
    'Nara Freitas',
    'Natureza',
    'Encontros com as plantas, as aves e os jardins que sobrevivem à pressa da cidade.',
    'O ipê de setembro|Flores de comer|O mapa das abelhas|Uma figueira na praça|O último pé de manga|Raízes que atravessam a calçada|O pomar do vizinho|Os sabiás da madrugada|Um jardim de chuva|Os pássaros da cidade',
  ],
  [
    'corte',
    'Corte Seco',
    'Lena Campos',
    'Cinema',
    'Um novo olhar para o cinema brasileiro a cada sessão. Crítica, bastidores e conversas de saída do cinema.',
    'Última sessão|Antes do roteiro|O cinema de rua resiste|Silêncio no set|A tela de pano|Um filme sem atores|O tempo de um plano|Cenas de um verão|Bastidores da dublagem|O primeiro filme que me deu medo',
  ],
  [
    'prato',
    'Prato Feito',
    'Isa Nunes',
    'Gastronomia',
    'Histórias da cozinha de casa, dos mercados municipais e de quem prepara a nossa comida.',
    'Café passado na hora|O segredo da panela de barro|Feira de domingo|Um prato com história|O caderno da vó|A mesa do sertão|O sal das coisas|Da horta para a escola|Feijão de todo dia|Por que o pão de queijo nunca fica igual ao da nossa infância?',
  ],
  [
    'concreto',
    'Concreto',
    'Davi Lemos',
    'Arquitetura',
    'Um passeio pelas cidades brasileiras, entre prédios, praças e os caminhos que as pessoas inventam.',
    'Antes da avenida|O chão da cidade|Da varanda se vê o mar|A curva modernista|A casa sem muros|O prédio da esquina|Brasília a pé|Vãos livres|Um viaduto vira parque|A cidade depois das seis',
  ],
  [
    'intervalo',
    'Intervalo',
    'João Rosa',
    'Esportes',
    'Crônicas de arquibancada sobre os clubes de bairro, a memória do futebol e os jogos que ninguém esqueceu.',
    'Rádio de pilha|Onze na linha|A camisa mais bonita|Gols de domingo|Quando o estádio se cala|A primeira vez no Maracanã|O campo de terra|A várzea vive|Uma final na chuva|O futebol dos outros tempos',
  ],
  [
    'cartas',
    'Cartas de Ontem',
    'Sofia Bento',
    'História',
    'Cartas de família, fotografias e pequenos arquivos revelam histórias que dificilmente chegariam aos livros.',
    'Rua sem número|O selo azul|Quem escreveu o postal?|A caixa da mudança|Uma carta para o futuro|O retrato da parede|Quando o carteiro passava duas vezes|O endereço antigo|Uma cidade em duas cartas|A fotografia que cruzou o Atlântico',
  ],
] as const
function id(n: number) {
  return '10000000-0000-4000-8000-' + String(n).padStart(12, '0')
}
export function demoLibrary(now = Date.now()): Library {
  const lib = emptyLibrary()
  const current: Episode[] = [],
    queue: string[] = [],
    played: string[] = []
  shows.forEach(([key, name, author, category, description, titles], i) => {
    const podcast: Podcast = {
      id: id(i + 1),
      name,
      author,
      category,
      description,
      artwork: '/demo/' + key + '-800.webp',
      added: now - (i + 5) * day,
      favorite: [0, 3, 6, 9].includes(i),
    }
    lib.podcasts[podcast.id] = podcast
    titles.split('|').forEach((title, j) => {
      const n = [35, 106, 15, 80, 27, 55, 1, 20, 12, 40, 58, 3][i] + j + Number(i === 5 && j >= 4)
      const minutes = [76, 49, 64, 91, 38, 52, 23, 58, 31, 46, 69, 29]
      const seconds =
        j === 7
          ? minutes[i] * 60 + 12
          : i === 11 && j === 0
            ? 24
            : i === 4 && j === 5
              ? 81
              : i === 8 && j === 4
                ? 66
                : i === 3 && j === 6
                  ? 3 * 3600 + 420
                  : 60 * (12 + ((i * 7 + j * 13) % 71))
      const episode: Episode = {
        id: id(100 + i * 10 + j),
        podcastId: podcast.id,
        title,
        description: description + ' Neste episódio, ' + author + ' apresenta “' + title + '”.',
        duration: seconds * 1000,
        number: String(n),
        season: '1',
        published: new Date(Date.UTC(2010 + ((i * 7) % 15), 1 + (i % 8), 6 + j * 8))
          .toISOString()
          .slice(0, 10),
        favorite: (j * 3 + i) % 13 === 0,
        added: now - (((9 - j) * 13 + ((i + 6) % 12)) * day) / 2,
        file: {
          provider: 'demo',
          version: '1',
          key: key + n,
          mime: 'audio/mpeg',
          name: name + ' ' + n + ' - ' + title + '.mp3',
          size: seconds * 6000,
          bitrate: 48000,
          sampleRate: 24000,
          codec: 'MP3',
        },
      }
      lib.episodes[episode.id] = episode
      if (j === 8) queue.push(episode.id)
      if (j === 7 && i <= 6) current.push(episode)
      if (j <= 2 + (i % 4)) played.push(episode.id)
    })
  })
  function listen(ep: Episode, position: number, at: number, complete: boolean, index: number) {
    const session = id(2000 + index),
      rate = 1 + (index % 3) * 0.25
    lib.progress[ep.id] = {
      id: ep.id,
      position,
      duration: ep.duration,
      completed: complete,
      speed: rate,
      at,
      session,
      action: complete ? 'finish' : 'pause',
      started: at - Math.round(position / rate),
      sequence: 2,
    }
    lib.sessions[session] = {
      id: session,
      session,
      episodeId: ep.id,
      started: at - Math.round(position / rate),
      ended: at,
      position,
      elapsed: Math.round(position / rate),
      consumed: position,
    }
  }
  played.forEach((value, i) => {
    const ep = lib.episodes[value]
    listen(ep, ep.duration, now - day * (2 + i * 1.3), true, 10 + i)
  })
  current.forEach((ep, i) =>
    listen(
      ep,
      [2557000, 951000, 2678000, 1200000, 1560000, 1740000, 750000][i],
      now - 3600000 * (i * 3 + 1),
      false,
      i,
    ),
  )
  lib.queue[singleton] = {
    ...defaultQueue,
    current: current[0].id,
    items: queue.slice(1, 6),
    past: played.slice(-6),
  }
  ;['Na estrada', 'Para o fim de semana', 'Histórias do Brasil'].forEach((name, i) => {
    const list = id(500 + i)
    lib.playlists[list] = {
      id: list,
      name,
      items: [...queue.slice(i * 3, i * 3 + 4), current[i].id],
      added: now - i * day,
    }
  })
  lib.bookmarks[id(650)] = {
    id: id(650),
    episodeId: current[0].id,
    position: 1144000,
    title: 'Chegada à estação',
    note: 'O som da locomotiva',
    added: now - 2 * 3600000,
  }
  return lib
}
