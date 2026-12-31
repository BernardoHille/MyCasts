# Estado da implementação

Atualizado em 31 de dezembro de 2026, em UTC. A branch de trabalho é [develop](https://github.com/BernardoHille/MyCasts/tree/develop). A branch `main` contém a fundação inicial. O produto é uma PWA privada para um titular. O acervo real, as chaves e os relatórios do ambiente local ficam fora deste repositório.

## O que funciona hoje

| Condição | Entrega |
|---|---|
| Implementado e testado | Compilações privada e de demonstração, catálogo, temas, navegação, player, fila, playlists, marcadores, histórico, estatísticas, busca, importação local, backup, restauração, cache por blocos, downloads e reconciliação de posições |
| Implementado e testado com serviços controlados | Cliente SSR de autenticação, OAuth e renovação, Drive por ID, varredura, envio retomável, falhas de rede, RSS e continuidade entre navegadores. Os cenários exercitam o código de produção com respostas de teste |
| Configurado no serviço de destino | Duas migrações aplicadas, nove tabelas públicas com RLS, 27 políticas, titular confirmado e vinculado, leitura inicial do titular e negação de acesso anônimo verificadas |
| Implementado, aguardando conta ou credenciais | Entrada interativa do titular, Google como provedor de login, consentimento e seleção reais pelo Picker, CORS no domínio final, fluxo completo com o Drive e feeds reais autorizados |
| Implementado, aguardando aparelho físico | Instalação e escuta prolongada no Galaxy S25, Bluetooth, tela bloqueada, comportamento durante ligações e economia de bateria. As telas de smartphone foram emuladas |
| Parcial | Execução em segundo plano condicionada ao navegador, retomada de envio de originais na mesma aba, acesso recursivo condicionado aos escopos e leitura remota de tags limitada ao trecho inicial |
| Fora desta entrega | Implantação pública, reprodução nativa Android, exclusão dos originais no Drive, migração automática de toda a coleção, servidor de áudio próprio ou plano pago |

## Evidência de validação

- Tipos, lint e compilação passaram. A execução inclui 107 testes Vitest em 17 arquivos, 48 cenários da demonstração, 18 da versão privada e 16 no Chrome e Edge. Os 18 cenários privados também passaram com a configuração de RSS direto usada na hospedagem e credenciais de teste. A instalação, o cache com dez minutos e a reprodução offline de 30 minutos têm suítes adicionais. A geração de tipos a partir das migrações locais reproduziu o arquivo do Git.
- A matriz principal do Playwright cobre 15 tamanhos, dois temas e 19 vistas principais. Os 30 casos de `npm run e2e:layouts` acrescentam 15 tamanhos em dois temas. Juntas as duas matrizes do Chromium verificam 1.140 combinações de tela, tamanho e tema, de 320 × 568 até 3840 × 2160. Os fluxos complementares registram mais 13 telas da demonstração e oito estados privados. O comando `npm run gallery` organiza até 212 capturas na pasta local `artifacts`. Os arquivos de imagem são produzidos pelas suítes com `CAPTURE_MATRIX=true`.
- O Chrome e o Edge instalados no Windows foram exercitados em modo automatizado, com perfis temporários. Um Chromium completo instalou a demonstração, abriu em modo independente, reiniciou sem rede, tocou um download e removeu a instalação de teste. O aplicativo privado passou pela verificação de instalabilidade do navegador.
- As 80 verificações de compatibilidade passaram em Chromium, Firefox e WebKit, incluindo a matriz de 15 tamanhos nos dois temas em Firefox e WebKit. A suíte adicional de **áudio no WebKit para Windows** teve um sucesso e três falhas. A reprodução via service worker ainda precisa ser verificada no Safari. Consulte as [limitações](KNOWN_LIMITATIONS.md).
- Em 16 provas adicionais, Chrome e Edge importaram, reproduziram, buscaram sem rede e exportaram sem alterar os bytes de MP3, M4A, AAC, OGG, OGA, Opus, WAV e FLAC. No AAC de taxa variável analisado por inteiro, a contagem de amostras corrigiu a estimativa de 19,831 s para 24,107 s.
- Os dois navegadores fecharam por completo e reabriram a biblioteca de teste em 58min12s sem rede. Um retrocesso a 3min02s chegou ao banco após reconexão. Uma terceira abertura offline após retirar a confiança exibiu a entrada. O teste usa perfis temporários com dados sintéticos.
- Nas provas de 30 minutos reais sem rede em paralelo, a demonstração e o modo privado mantiveram a posição ao fechar e reabrir. Em uma das execuções privadas, o player passou de 42min37s para 1h12min38,2s, reabriu no mesmo ponto e, após breve retomada, sincronizou 1h12min39,1s com outro contexto. O banco desse teste foi o PostgreSQL temporário com as migrações do projeto. Nenhum MP3 particular participou da prova.
- No ensaio de dez minutos de streaming no Windows, Chrome e Edge pediram 14 blocos de 512 KiB cada em uma das execuções. Voltar ao minuto três e reproduzir em nova janela não causou nenhuma leitura adicional da origem. Esse resultado depende da retenção dos blocos no perfil.
- Em quatro cenários de rede no Chrome e Edge, a origem de teste demorou 4,1 segundos por bloco. Em ambos, a reprodução começou com um único bloco. Um salto a 58min12s interrompido pela queda de conexão foi retomado após reconectar. A pausa explícita enquanto o primeiro bloco estava pendente impediu a retomada automática.
- Os testes de transporte usam conteúdo original de teste. O ensaio CBR inclui um arquivo de duas horas, 83 blocos e busca sem rede. A coleta de métricas verifica a reutilização do cache. A exportação de um VBR com tags foi comparada com a entrada byte a byte.
- O perfil de escala acrescentou 20 mil episódios e mil podcasts fictícios. A busca ignora acentos e o navegador recebe páginas de resultados e de fila. Um teste move o item 60 além da fronteira visível e confere a ordem na segunda página.

Os procedimentos estão em [Testes](TESTING.md). Essas observações descrevem o ambiente local. Um teste com respostas controladas não comprova a disponibilidade da conta externa.

## Continuar o trabalho

1. Confira o Git e os arquivos locais ignorados. Preserve `.env.local`. Use [README](../README.md) para iniciar a versão desejada. Não reutilize origens entre demonstração e biblioteca pessoal.
2. No projeto de destino, **não reaplique** `20261230221940` ou `20261230223705`. O editor SQL foi usado depois de verificar a referência e o estado inicial. O histórico da CLI precisa de [conferência e reconciliação](SUPABASE_SETUP.md) antes de novas migrações. O aviso de senhas vazadas do plano Free continua documentado. Nenhuma credencial administrativa foi incorporada ao projeto.
3. Confira as variáveis com `npm run config:check` e valide a entrada com o titular. Complete [Google Drive e Picker](GOOGLE_DRIVE_SETUP.md) usando o ambiente privado e faça um ensaio pequeno. Se o provedor Google de login continuar desligado, a entrada por e-mail ainda permite conectar o Drive separadamente.
4. Confirme as cotas e as permissões antes da [implantação privada](DEPLOYMENT.md). No telefone, execute o protocolo de viagem documentado. Confira [limitações](KNOWN_LIMITATIONS.md) e [próximos passos](ROADMAP.md) antes de iniciar a carga real.
