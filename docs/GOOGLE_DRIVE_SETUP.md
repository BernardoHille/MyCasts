# Google Drive e Picker

A conta do MyCasts e o acesso ao Drive têm autorizações separadas. É possível entrar com e-mail pelo Supabase e conectar o Drive em seguida. A conexão do Google Drive em ferramentas de desenvolvimento não dá permissão ao navegador do MyCasts.

## Preparar o Google Cloud

1. Acesse o [console do Google Cloud](https://console.cloud.google.com/). Use um projeto que você controla e que pode receber o cliente da aplicação. Evite usar clientes de terceiros. Nenhum plano pago é exigido pelo código.
2. Em **APIs e serviços → Biblioteca**, ative [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com) e [Google Picker API](https://console.cloud.google.com/apis/library/picker.googleapis.com). Anote o número do projeto na página inicial. O Picker exige esse número, que é diferente do nome e do identificador textual do projeto.
3. Em **Google Auth Platform**, configure a identidade MyCasts, o contato, o público e os escopos. Use o modo pessoal se o console oferecer essa opção para sua conta e projeto. Em teste externo, adicione a conta do Drive à lista de usuários de teste. Verifique os requisitos de publicação e verificação antes de ampliar o público. O consentimento de teste externo com escopos do Drive pode expirar em sete dias, exigindo reconexão. Consulte o [público do aplicativo](https://support.google.com/cloud/answer/15549945?hl=en), os [prazos de validade de tokens](https://developers.google.com/identity/protocols/oauth2#expiration) e a [verificação de escopos restritos](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification).
4. Em **Clientes**, crie um cliente OAuth do tipo **Aplicativo da Web**. Inscreva a origem exata `http://localhost:3000` e o URI de redirecionamento `http://localhost:3000/api/drive/callback`. Para produção, adicione a origem HTTPS estável e o mesmo caminho de retorno. Mantenha protocolo, host e porta coerentes com `APP_ORIGIN`. Abra o app usando esse host.
5. Crie uma chave de API no mesmo projeto. Restrinja a chave a **Google Picker API** e aos referenciadores HTTP do site, por exemplo `http://localhost:3000/*` e `https://seu-dominio.example/*`. Use uma chave por ambiente quando possível. O Picker usa essa chave no navegador e um token de curta duração concedido pelo titular. Leia o [guia do Picker na Web](https://developers.google.com/workspace/drive/picker/guides/overview).
6. Preencha os valores fora do Git, em `.env.local` ou nas variáveis do projeto na Vercel. Nunca compartilhe segredos por mensagem e nunca use prefixo público em variáveis secretas.

| Variável | Conteúdo |
| --- | --- |
| `GOOGLE_CLIENT_ID` | ID do cliente OAuth Web |
| `GOOGLE_CLIENT_SECRET` | Segredo do cliente OAuth, somente no servidor |
| `DRIVE_COOKIE_SECRET` | Valor aleatório de 32 bytes em base64url, somente no servidor |
| `NEXT_PUBLIC_GOOGLE_APP_ID` | Número do projeto do Google Cloud |
| `NEXT_PUBLIC_GOOGLE_PICKER_KEY` | Chave de API com escopo e origem restritos |
| `APP_ORIGIN` | Origem sem caminho nem barra no fim |

Gere o segredo de cookie uma vez em um terminal privado com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. Copie o resultado apenas para a configuração segura. A rotação invalida as autorizações já armazenadas nos navegadores. Reinicie o desenvolvimento ou gere uma nova compilação após alterar a configuração.

Antes da compilação, rode `npm run config:check -- --drive` no diretório do projeto. O comando lê a configuração de produção local e mostra os nomes dos campos a revisar. Ele não envia dados aos serviços. Verifique no console se as APIs estão ativas e se o retorno cadastrado coincide com o domínio. Se o segredo de cookie já existe e passa na conferência, mantenha-o.

O botão de **Entrar com Google** no MyCasts é independente desse fluxo. Para habilitá-lo, configure o provedor Google no Auth do Supabase e a variável `NEXT_PUBLIC_GOOGLE_LOGIN=true`. Consulte [Supabase](SUPABASE_SETUP.md). O login por e-mail não requer essa configuração.

## Permissões

| Escopo do Google | Uso |
| --- | --- |
| `https://www.googleapis.com/auth/drive.file` | Padrão. Criar arquivos e gerenciar os arquivos escolhidos pelo usuário no Picker ou compartilhados com o aplicativo. |
| `https://www.googleapis.com/auth/drive.readonly` | Opcional e restrito. Permite ler qualquer arquivo acessível pela conta. Necessário para descobrir toda uma coleção existente, inclusive as adições pelo Drive para computador que ainda não foram compartilhadas com o app. |
| `drive.appdata` | Não solicitado. O armazenamento oculto do aplicativo não cobre o acesso a uma coleção normal de MP3. |

Selecionar uma pasta com `drive.file` não garante acesso aos descendentes existentes. O modo ampliado pede leitura adicional e mantém `drive.file` para envios. A autorização de leitura é mais ampla que a pasta escolhida. A busca é limitada pela aplicação à árvore selecionada e aos identificadores de arquivos já conhecidos, embora o registro de alterações do Google possa incluir metadados de itens externos. Confira os [escopos oficiais](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

Para voltar do modo ampliado ao restrito, desconecte o Drive para revogar a concessão anterior e depois conecte novamente com a opção de leitura ampliada desativada. Para remover o acesso diretamente no Google, use [conexões da conta](https://myaccount.google.com/connections). Uma revogação pode afetar outros dispositivos que usem o mesmo cliente.

## Utilizar o Drive

- Em **Configurações → Google Drive**, escolha o tipo de acesso e conecte a conta. O fluxo usa OAuth com código de autorização, PKCE, estado de uso único e cookie protegido por criptografia e HttpOnly. As autorizações são renovadas no servidor. Cada navegador precisa de uma conexão própria.
- Escolha arquivos pelo Picker para autorizar itens específicos ou escolha uma pasta e toque em **Procurar episódios na pasta**. A primeira varredura usa [listagem paginada](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/list). As seguintes consultam a [Changes API](https://developers.google.com/workspace/drive/api/guides/manage-changes). Uma mudança estrutural pode exigir nova varredura. Se houver itens novos, finalize a revisão para avançar o ponto de sincronização.
- Confira os nomes sugeridos, o destino e as possíveis duplicatas. A consulta de tags remotas lê até 512 KiB iniciais por arquivo quando solicitada. Uma varredura comum lê os metadados do Drive. Arquivos importados pelo computador não são movidos. Os campos da biblioteca continuam editáveis.
- Ao enviar do navegador, a pasta padrão é `MyCasts/Podcasts/Nome do podcast/Episodes/`. Uma raiz escolhida substitui `MyCasts/`. O app cria subpastas durante o envio e nunca executa exclusão ou substituição de originais. O [envio retomável](https://developers.google.com/workspace/drive/api/guides/manage-uploads) usa partes de 4 MiB. Se houver interrupção, mantenha a aba aberta para retomar. O endereço de sessão é sensível e fica apenas em memória. Se a aba já fechou, confira o Drive antes de reiniciar o envio.
- O navegador recebe [trechos autenticados do arquivo atual](https://developers.google.com/workspace/drive/api/guides/manage-downloads). O ID de revisão identifica uma versão. A aplicação não marca revisões como permanentes. Um arquivo alterado deve ser sincronizado e baixado novamente.
- Se o Google recusar o acesso, verifique o domínio, o redirecionamento, a conta, as restrições da chave, a expiração do modo de teste e as cotas. Não torne arquivos públicos para resolver erros. Revogar, sair, remover da biblioteca e remover um download têm efeitos distintos.

## Conferência com a conta do proprietário

Comece por um MP3 autorizado e pequeno. Selecione pelo Picker, confira o título, reproduza, avance e volte. Baixe, feche a janela e reabra offline num dispositivo confiável. Depois envie uma cópia autorizada, interrompa e retome na mesma aba. Compare tamanho e SHA-256 quando o Drive informar esse valor. Mova ou renomeie apenas um arquivo de teste e sincronize novamente. Confira que o ID, o progresso e as notas foram preservados. O teste automatizado do protocolo não substitui esse ensaio com OAuth, CORS, rede e cota reais.
