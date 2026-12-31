# MyCasts

Biblioteca particular de podcasts em português do Brasil. Importe um acervo, revise os títulos, ouça no computador, continue no telefone e guarde episódios para viagens. O Google Drive mantém os áudios originais. O Supabase guarda a biblioteca, as preferências e as posições. O navegador mantém os downloads de cada aparelho.

O desenvolvimento fica em [`develop`](https://github.com/BernardoHille/MyCasts/tree/develop). A [situação da implementação](docs/IMPLEMENTATION_STATUS.md) distingue o que foi validado em navegador, o que depende das suas contas e o que ainda pede teste físico.

## Experimentar sem conta

Use Node.js 22.13 ou superior com npm. Execute a partir da raiz do repositório.

```powershell
git switch develop
npm ci
npm run build:demo
npm run start:demo -- --hostname 127.0.0.1 --port 3469
```

Abra [a demonstração](http://127.0.0.1:3469). Ela traz 12 podcasts fictícios, 120 episódios, arte original e uma [amostra sonora](fixtures/README.md) repetida para produzir arquivos de durações diferentes. Os arquivos que você escolher nesse modo ficam apenas no perfil local. A demonstração dispensa Supabase e Google. Use arquivos de teste. Separe a origem da demonstração e a da biblioteca privada para que o service worker e os dados locais de cada ambiente permaneçam independentes.

## Usar o acervo privado

1. Instale as dependências com `npm ci` na branch `develop`. Se já existe `.env.local`, preserve o arquivo. Em uma instalação nova use o comando a seguir.

   ```powershell
   if (-not (Test-Path -LiteralPath .env.local)) { Copy-Item -LiteralPath .env.example -Destination .env.local }
   ```

2. Consulte [a configuração do Supabase](docs/SUPABASE_SETUP.md). O projeto existente já recebeu as duas migrações e o vínculo com o titular. Não reaplique os arquivos SQL. Defina a URL, a chave publicável e `APP_ORIGIN=http://localhost:3000`. Deixe `NEXT_PUBLIC_DEMO=false`.
3. O login com e-mail exige uma conta do Supabase vinculada ao titular. Para o Google Drive, siga [o guia de OAuth e Picker](docs/GOOGLE_DRIVE_SETUP.md). A autorização de arquivos é separada do login. Para oferecer login Google, habilite o provedor no Auth e configure o retorno antes de ligar `NEXT_PUBLIC_GOOGLE_LOGIN`.
4. Rode `npm run config:check` para conferir o formato dos campos sem revelar valores. As pendências do Drive não impedem entrar por e-mail. Para conferir também o necessário para conectar o Google, use `npm run config:check -- --drive`. O comando é local e não confirma credenciais nem autorizações. Compile e inicie a aplicação. Após alterar as variáveis de ambiente, refaça a compilação e reinicie o servidor.

   ```powershell
   npm run build
   npm run start -- --hostname localhost --port 3000
   ```

5. Abra [o MyCasts privado](http://localhost:3000). Entre com a conta do titular. Em **Configurações → Google Drive**, conecte o Drive em cada aparelho. Selecione poucos MP3 primeiro, revise e confirme. Também é possível começar por **Adicionar feed RSS** com um feed público HTTPS compatível.
6. Para abrir no telefone, use [uma implantação com HTTPS](docs/DEPLOYMENT.md). O endereço localhost aponta para o próprio aparelho. Não coloque as variáveis administrativas do Supabase no aplicativo.

## Uso diário

- **Importar** aceita arquivos, pastas e seleção pelo Google Picker. Confira podcast, data, temporada, número e possíveis duplicatas. A edição de metadados se aplica à biblioteca. Escanear uma pasta no Drive preserva os originais no lugar.
- **Continuar ouvindo** usa a posição gravada. Pause e aguarde a sincronização antes da troca de aparelho. É possível sincronizar em **Configurações**. Na biblioteca privada, puxe para baixo no início de uma lista compatível para atualizar os dados. A varredura da pasta do Drive é uma operação própria.
- **Baixar para ouvir offline** mantém uma cópia dentro do MyCasts. **Salvar MP3 no dispositivo** exporta os bytes originais ao navegador. **Limpar cache temporário** preserva cópias marcadas para viagem. Consulte [o roteiro offline](docs/CACHE_AND_OFFLINE.md) e só ative a confiança em perfis pessoais protegidos.
- **Preservação e backup** reúne o inventário, duplicatas, lacunas e o backup JSON. Guarde o arquivo em local privado. Ele contém dados pessoais, metadados e referências, sem os bytes de áudio. A restauração oferece prévia e mesclagem. Faça uma segunda cópia independente dos originais.
- **Máquina do Tempo** permite ouvir por data de publicação. **Histórico**, **Marcadores**, **Estatísticas** e **Meu ano no MyCasts** organizam o registro pessoal. Confira as preferências de privacidade.
- **Instalar MyCasts** fica nas configurações quando compatível. Também use o menu de instalação do Chrome ou Edge. Abra online primeiro, espere os downloads serem verificados e faça um teste sem rede antes da viagem.

## Desenvolvimento

| Comando | Finalidade |
|---|---|
| `npm run dev` | Servidor privado de desenvolvimento |
| `npm run dev:demo -- --hostname 127.0.0.1 --port 3468` | Interface com dados fictícios |
| `npm run config:check` | Apontar pendências de configuração sem expor os valores |
| `npm run typecheck` e `npm run lint` | Tipos e análise estática |
| `npm test` | Vitest, componentes e banco PostgreSQL temporário |
| `npm run db:types` | Gerar tipos a partir das migrações locais |
| `npm run build` e `npm run build:demo` | Compilar os workers e as versões separadas |
| `npm run e2e` e `npm run e2e:private` | Testar os builds em navegadores isolados |
| `npm run e2e:layouts` | Verificar mais 15 tamanhos, incluindo telas estreitas, transição de layout e 4K |
| `npm run e2e:windows` | Validar Chrome e Edge instalados |
| `npm run e2e:formats` | Importar oito extensões, tocar e buscar offline, salvar e comparar os bytes originais |
| `npm run e2e:restart` | Fechar Chrome e Edge, reabrir offline e verificar sincronização e revogação de confiança |
| `npm run e2e:compat` | Verificar Chromium, Firefox e WebKit em cenários de interface, capacidades e recuperação |
| `npm run e2e:webkit-audio` | Isolar reprodução no WebKit. Há uma [limitação conhecida no Windows](docs/KNOWN_LIMITATIONS.md) |
| `npm run e2e:install` | Instalar e remover a demonstração em perfil temporário |
| `npm run e2e:cache` | Escutar por dez minutos e voltar ao minuto três no Chrome e Edge |
| `npm run gallery` | Gerar a galeria offline das capturas da matriz |
| `npm run e2e:long` | Reproduzir por 30 minutos reais sem conexão em ambos os modos |

Use o processo de [testes e validação](docs/TESTING.md) para instalar o Chromium de teste e conferir pré-requisitos. O modo de desenvolvimento prioriza recarregamento de código. A validação offline exige um build de produção. Nunca envie ao Git arquivos de ambiente, credenciais, áudios pessoais, backups ou relatórios contendo dados do titular.

## Referências do projeto

| Assunto | Guia |
|---|---|
| Componentes, banco, sincronização | [Arquitetura](docs/ARCHITECTURE.md) |
| Layout, marca, temas e acessibilidade | [Sistema visual](docs/DESIGN_SYSTEM.md) |
| Reprodução, atalhos e conflitos | [Motor de áudio](docs/AUDIO_ENGINE.md) |
| Quotas, armazenamento e viagem | [Cache e downloads](docs/CACHE_AND_OFFLINE.md) |
| Drive, Google Cloud, escopos e Picker | [Conectar Google](docs/GOOGLE_DRIVE_SETUP.md) |
| Projeto, RLS e Auth | [Configurar Supabase](docs/SUPABASE_SETUP.md) |
| Vercel, HTTPS, instalação e custos | [Implantação](docs/DEPLOYMENT.md) |
| Casos reproduzíveis | [Testes](docs/TESTING.md) |
| Escopo atual e restrições | [Estado](docs/IMPLEMENTATION_STATUS.md) · [Limitações](docs/KNOWN_LIMITATIONS.md) |
| Próximas etapas | [Roteiro](docs/ROADMAP.md) · [Instruções de desenvolvimento](AGENTS.md) |
