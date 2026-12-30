# Estado do desenvolvimento

Use a branch `develop`. A base inicial está na `main`. O controle de versão só contém mídias de teste originais e dados fictícios. A conta do titular e o ambiente de implantação são configurados fora do repositório.

## Implementação de 30 de dezembro de 2026

- Fundação em Next.js, React e TypeScript. Marca, manifesto instalável, ícones e temas próprios.
- Motor único de áudio, Media Session, fila, eventos de escuta, progresso em milissegundos e armazenamento local separado por conta. Testes locais incluem retomada entre dois bancos independentes.
- Reprodução e downloads sobre Range. Testes sintéticos no Chromium com áudio de duas horas, retorno a um ponto já lido, verificação integral por blocos e leitura sem rede.
- Migrações de biblioteca e proteção das relações de fila e playlist. RLS e acesso exclusivo ao titular testados em PostgreSQL local. O projeto de destino recebeu as migrações por meio do editor SQL. Não reaplicar. Veja a orientação de reconciliação em SUPABASE_SETUP.md.
- O projeto de destino tem 9 tabelas públicas com RLS, 27 políticas e nenhum privilégio para o papel anônimo. A implantação das migrações pelo GitHub estava desligada. O Auth avisou sobre a proteção contra senhas vazadas desabilitada no plano gratuito.
- Sessão do Supabase, validação do titular no servidor e autorização separada do Google Drive. O cadastro do proprietário foi vinculado. O teste de autorização do banco não equivale a um login interativo.
- Navegação, listas, seleção em lote, player adaptado ao celular, pesquisa, Máquina do Tempo, favoritos, playlists e marcadores. Telas renderizadas no Chromium e revisadas para desktop e celular.

## Verificações que exigem o ambiente do proprietário

- Entrar com a própria conta e testar o fluxo completo de autorização do Google. Nenhuma senha deve ser enviada por mensagem.
- Validar o uso em rede móvel e a reprodução em segundo plano no aparelho físico.
- Publicar apenas no ambiente privado escolhido pelo proprietário. A publicação pública fica fora do escopo.
