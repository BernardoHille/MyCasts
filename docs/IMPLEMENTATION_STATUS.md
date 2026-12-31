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

- Tipos, lint e compilação passaram. A execução inclui 95 testes Vitest, 47 cenários da demonstração, 16 da versão privada e 14 no Chrome e Edge. A instalação, o cache com dez minutos e a reprodução offline de 30 minutos têm suítes adicionais. A geração de tipos a partir das migrações locais reproduziu o arquivo do Git.
- A matriz Playwright cobre 15 tamanhos, dois temas e 19 vistas principais. Os fluxos complementares registram mais 13 telas da demonstração e oito estados privados. O comando `npm run gallery` organiza até 212 capturas na pasta local `artifacts`. Os arquivos de imagem são produzidos pelas suítes com `CAPTURE_MATRIX=true`.
- O Chrome e o Edge instalados no Windows foram exercitados em modo automatizado, com perfis temporários. Um Chromium completo instalou a demonstração, abriu em modo independente, reiniciou sem rede, tocou um download e removeu a instalação de teste. O aplicativo privado passou pela verificação de instalabilidade do navegador.
- Duas reproduções reais simultâneas de 30 minutos sem rede mantiveram a posição ao fechar e reabrir. Na simulação privada, o player passou de 42min37s para 1h12min38,2s, reabriu no mesmo ponto e, após breve retomada, sincronizou 1h12min39,1s com outro contexto. O banco desse teste foi o PostgreSQL temporário com as migrações do projeto. Nenhum MP3 particular participou da prova.
- Em cada navegador do Windows, o ensaio de dez minutos de streaming solicitou 14 blocos de 512 KiB. Voltar ao minuto três e reproduzir em nova janela não causou nenhuma leitura adicional da origem. Esse resultado depende da retenção dos blocos no perfil.
- Os testes de transporte usam conteúdo original de teste. O ensaio CBR inclui um arquivo de duas horas, 83 blocos e busca sem rede. A coleta de métricas verifica a reutilização do cache. A exportação de um VBR com tags foi comparada com a entrada byte a byte.
- O perfil de escala usou mais 20 mil episódios e mil podcasts fictícios. A busca ignora acentos e o navegador recebe páginas de resultados e de fila. Um teste move o item 60 além da fronteira visível e confere a ordem na segunda página.

Os procedimentos estão em [Testes](TESTING.md). Essas observações descrevem o ambiente local. Um teste com respostas controladas não comprova a disponibilidade da conta externa.

## Continuar o trabalho

1. Confira o Git e os arquivos locais ignorados. Preserve `.env.local`. Use [README](../README.md) para iniciar a versão desejada. Não reutilize origens entre demonstração e biblioteca pessoal.
2. No projeto de destino, **não reaplique** `20261230221940` ou `20261230223705`. O editor SQL foi usado depois de verificar a referência e o estado inicial. O histórico da CLI precisa de [conferência e reconciliação](SUPABASE_SETUP.md) antes de novas migrações. O aviso de senhas vazadas do plano Free continua documentado. Nenhuma credencial administrativa foi incorporada ao projeto.
3. Valide a entrada com o titular. Complete [Google Drive e Picker](GOOGLE_DRIVE_SETUP.md) usando o ambiente privado e faça um ensaio pequeno. Se o provedor Google de login continuar desligado, a entrada por e-mail ainda permite conectar o Drive separadamente.
4. Confirme as cotas e as permissões antes da [implantação privada](DEPLOYMENT.md). No telefone, execute o protocolo de viagem documentado. Confira [limitações](KNOWN_LIMITATIONS.md) e [próximos passos](ROADMAP.md) antes de iniciar a carga real.
