# Arquitetura do MyCasts

O MyCasts separa a posse da mídia, o catálogo e as cópias de escuta. A pasta do Google Drive guarda os originais. O Supabase Auth identifica o proprietário e o PostgreSQL guarda entidades, relacionamentos e posições. Cada navegador mantém uma réplica de metadados e escolhe que trechos e downloads conservar. O navegador pode perder essa réplica.

## Caminhos dos dados

```mermaid
flowchart LR
  UI[Interface React] --> Player[Um HTMLAudioElement]
  UI --> Store[Zustand e Dexie]
  Player --> SW[Service worker]
  SW --> IDB[(IndexedDB por titular)]
  Store --> IDB
  SW -->|Range autorizado| Drive[Google Drive]
  UI -->|Picker e uploads| Drive
  SW -->|token temporário| Server[Rotas do Next.js]
  Store -->|alterações em lote| Server
  Server --> DB[(Supabase Auth e PostgreSQL)]
  Server -->|OAuth| Google[Google]
  SW -->|áudio direto por HTTPS na Vercel| RSS
  SW -->|trechos RSS no servidor local| Server
  Server -->|HTTPS verificado| RSS[Feed e servidor de mídia]
```

1. A página pública entrega o código e a entrada. Nenhum dado do acervo pessoal entra no HTML estático. O servidor confirma a identidade em `/api/session` e em cada chamada protegida. O modo privado exige a associação do UUID com `mycasts_private.owner`.
2. O cliente abre o banco local do titular e renderiza a réplica. A sincronização inicial de um aparelho novo traz os registros em páginas. Nas aberturas seguintes o servidor envia as mudanças depois do cursor. O carregamento local lê os metadados por páginas de 1.024 linhas e mantém o catálogo ativo em memória. Não varre o Drive na abertura.
3. Ao ouvir, um único elemento de áudio solicita uma URL local do service worker. O navegador consulta os blocos da versão correta. Para o Drive, recebe uma autorização curta e lê o original diretamente. Para RSS, a versão local valida e lê os trechos no servidor autenticado. A implantação na Vercel valida a fonte e delega a transferência ao navegador, sujeita a CORS. Consulte [áudio](AUDIO_ENGINE.md) e [cache](CACHE_AND_OFFLINE.md).
4. A importação verifica metadados, duplicatas e aprovação do usuário antes do envio. Se o item já está no Drive, o app registra uma referência. Se veio do aparelho, o envio cria um arquivo e valida a resposta. A edição posterior altera só a biblioteca.
5. O histórico, a fila, as preferências globais e as edições passam pela fila local mesmo sem rede. A réplica do outro dispositivo converge ao sincronizar. Downloads, autorização do Drive, histórico de busca, volume e limite de cache são específicos do perfil do navegador.

## Onde trabalhar

| Área | Responsabilidade |
| --- | --- |
| `src/app` | App Router, manifesto, estilos, rotas privadas e entrega dos workers |
| `src/ui` | Telas, prateleiras, formulários, menus, confirmações e navegação por fragmento |
| `src/core` | Tipos, validação, inferência, pesquisa, análise de escuta, identidade da fonte e backup |
| `src/data` | Inicialização, armazenamento local, concorrência, fila de mudanças, feeds e ações |
| `src/media` | Estado do player, intervalos, provedor de leitura, downloads e política de transferência |
| `src/worker` | Instalação, resposta a pedidos de mídia e leitura isolada de tags |
| `src/drive` e `src/import` | Picker, arquivos, pastas, varredura, envio e revisão |
| `src/server` | Supabase SSR, sessão, consentimento, limites de sincronização e leitura de RSS |
| `supabase/migrations` | Esquema, RLS, funções e integridade das relações |
| `tests` | Testes puros, de interface, banco local e cenários completos em navegador |

## Sincronização e conflitos

Cada registro tem tipo, UUID, conteúdo, horário de alteração do cliente e revisão entregue pelo banco. A alteração aparece imediatamente na interface. Uma transação local grava os valores e a marca de pendência. Falhas de gravação restauram a versão anterior quando ela ainda é aplicável. A gravação local de um item substitui a sua pendência anterior. A cópia seguinte envia o estado mais recente.

O transporte envia até 80 registros por lote, com alvo de 850 mil bytes e suporte a uma linha maior isolada. Respeita pais antes de filhos. O servidor valida o formato, o proprietário e o tamanho. A função `mycasts_sync` serializa gravações, aplica as revisões e entrega até 150 linhas em ordem. A resposta do Next.js é limitada a cerca de 3,8 MB. O cursor só avança até a última alteração efetivamente entregue. Uma confirmação que chega depois de uma edição local não elimina a edição mais recente.

Exclusões usam uma linha com conteúdo nulo e revisão nova. Isso permite informar aparelhos que ficaram offline e preserva referências históricas. Não há exclusão física pelo cliente. A fila e as playlists têm uma representação ordenada em JSON e um índice relacional privado com chaves estrangeiras compostas por proprietário. Veja [o banco](SUPABASE_SETUP.md).

A ordenação das posições considera sessão, sequência, intenção, revisão e horário. O maior minuto não vence automaticamente. Edições de metadados e listas usam a versão mais recente do registro inteiro. Evite reorganizar a mesma lista em dois aparelhos desconectados. O relógio de ambos deve estar correto.

## Identidade, mídia e privacidade

- A sessão do Supabase e a autorização do Drive são independentes. O servidor usa a chave publicável e a sessão do usuário. Nenhuma operação exige chave de serviço no navegador.
- O consentimento usa estado de uso único e PKCE. O segredo de renovação fica em cookie HttpOnly cifrado e associado ao titular. O token curto pode estar em memória no navegador, no Picker e no worker durante a operação. Não inclua cabeçalhos, cookies ou URLs de sessão em registros.
- O modo de demonstração é uma compilação separada. Usa `mycasts-demo`, amostras próprias e bloqueia as rotas privadas. Rode os dois modos em origens diferentes para não misturar registros de service worker.
- A leitura RSS aceita HTTPS público. O resolvedor verifica endereços, fixa o destino escolhido e revalida redirecionamentos. A resposta XML é limitada a 2 MiB, sem DTD ou entidades externas. A prévia lista até 1.500 entradas. O controle automático depende de autorização por feed, app aberto e verificação após seis horas. Cada rodada processa até 20 novidades por feed. A cópia ao Drive exige escolha explícita.
- Não use links RSS privados. O banco, a réplica e as exportações contêm URLs de origens, títulos, histórico e notas. Trate os backups como documentos pessoais.

## Escolhas e limites

O uso de IndexedDB mantém metadados e mídia em transações no mesmo ambiente e evita uma segunda cópia de cada download. O player nativo permite controles de mídia do sistema sem decodificar o episódio inteiro em JavaScript. O [guia de PWA do Next.js](https://nextjs.org/docs/app/guides/progressive-web-apps) e o [evento fetch do service worker](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/fetch_event) orientam a instalação e a interceptação local.

O catálogo ainda ocupa memória proporcional à quantidade e ao tamanho dos metadados. Uma coleção com capas diferentes por episódio pode consumir mais espaço que milhares de episódios que compartilham a capa do podcast. Os limites e as prioridades de evolução estão em [limitações](KNOWN_LIMITATIONS.md) e [roteiro](ROADMAP.md).
