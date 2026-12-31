# Implantação privada pelo GitHub

O repositório é público e o acervo é particular. A entrega preparou o projeto para implantação. Não foi criado um site público nem ativado serviço pago. Para testar no computador, basta usar [o procedimento local](../README.md). Um celular não vê o localhost do computador. Use uma origem HTTPS estável para uma instalação real em vários aparelhos.

## Preparação

1. Confira o estado de `develop` e o último commit revisado. `main` contém a fundação inicial. Para uma publicação controlada, escolha uma branch de lançamento aprovada contendo a implementação, ou integre `develop` à branch de produção após revisão. Não implante a fundação isolada.
2. Confirme o esquema e o titular em [Supabase](SUPABASE_SETUP.md). Não reaplique os dois arquivos já executados. A implantação do Next.js não precisa de permissão para migrar a base.
3. Use Node.js 22.13 ou superior, instale com `npm ci` e siga [os testes](TESTING.md). Gere a versão privada com `npm run build`. Nunca aponte o domínio privado para `build:demo`.
4. Defina qual conta pode abrir a aplicação. As rotas de dados exigem Supabase e titular mesmo quando a proteção da hospedagem estiver ligada. Se quiser restringir também a página de entrada, confira [Deployment Protection](https://vercel.com/docs/deployment-protection), as opções do plano e a compatibilidade com login, retornos de OAuth e instalação da PWA. Teste se o worker consegue preparar a interface pública sem cookies sob essa proteção.

## Configurar a Vercel

- Na conta do proprietário, use **Add New → Project** e importe o repositório GitHub existente. Conceda acesso somente ao repositório necessário. O diretório raiz é `./`, o preset é Next.js e a instalação usa o arquivo de bloqueio do npm. Configure **Build Command** como `npm run build` para compilar também os workers e os avisos de licenças. Não configure saída estática. A aplicação usa rotas de servidor Node.js.
- Verifique a [integração GitHub](https://vercel.com/docs/git/vercel-for-github) e a [branch de produção](https://vercel.com/docs/deployments/git). Não presuma que o projeto está pronto para publicar só porque existe um repositório. Permita implantações automáticas apenas de código aprovado. Revise a proteção de contribuições externas do repositório público.
- No ambiente **Production**, defina os valores a partir de [`.env.example`](../.env.example) em [Environment Variables](https://vercel.com/docs/environment-variables). Use o domínio HTTPS definitivo em `APP_ORIGIN`. A chave publicável é do projeto do titular. `NEXT_PUBLIC_DEMO` deve ser `false`. Login Google opcional fica desligado até o provedor estar configurado. Segredos do servidor nunca recebem prefixo `NEXT_PUBLIC_`.
- Restrinja segredos e acesso ao banco real à produção. Pré-visualizações devem ter ambiente próprio sem dados pessoais. Para uma demonstração em ambiente separado use somente `NEXT_PUBLIC_DEMO=true` e nenhum segredo. Não ofereça as credenciais de produção a código de forks.
- Em ambiente privado com as variáveis de destino carregadas, rode `npm run config:check -- --hosted --drive` para verificar o formato da origem HTTPS, os campos do Supabase e a configuração do Drive sem revelar valores. Esse comando não faz login nem altera a hospedagem. Mantenha a configuração local de uso diário separada.
- Atualize no Supabase a URL do site e a lista de retornos. Configure no [Google Cloud](GOOGLE_DRIVE_SETUP.md) as origens, restrições de referenciador e retornos corretos. O retorno do Drive é `https://seu-dominio.example/api/drive/callback`. O retorno à interface para o login Supabase é `https://seu-dominio.example/api/auth/callback`. O retorno do Google para o Auth é o endereço indicado pelo painel Supabase.
- Faça a implantação com as variáveis definitivas. Alterações nas variáveis públicas, no domínio e nos workers exigem nova compilação e verificação. O HTTPS precisa ser válido também no telefone.

## Áudio e largura de banda

O caminho do Drive não passa os MP3 pelas funções da Vercel. O worker do navegador usa as APIs oficiais com autorização de curta duração. O servidor do aplicativo só intermedeia a autorização. O envio de originais também é direto. A API de sincronização recebe dados estruturados e o Next.js limita o tamanho das respostas.

As [diretrizes de uso da Vercel](https://vercel.com/docs/limits/fair-use-guidelines) restringem proxies e hospedagem de mídia para incorporação externa. Em builds com `VERCEL=1` o MyCasts desativa a rota de transferência de áudio RSS. Mantenha as variáveis de sistema da Vercel disponíveis e configure também `NEXT_PUBLIC_RSS_DIRECT=true` em Production. O servidor avalia a URL pública, os redirecionamentos e o suporte a Range. O navegador busca os bytes diretamente na origem validada, sem credenciais do aplicativo. Se o editor do podcast bloquear CORS, o link poderá ser importado mas a escuta direta e a cópia pela versão hospedada podem falhar. Para conteúdo autorizado, preserve a mídia usando a versão local e sincronize o vínculo com o Drive.

## Verificação depois de implantar

1. Em um perfil sem login, abra o domínio. Deve aparecer **Sua biblioteca**. A sessão anônima retorna 204. A mídia de demonstração está desativada. Não deve haver nomes de episódios particulares no HTML público.
2. Entre como titular. Teste a autorização restrita e importe um arquivo autorizado pequeno. Verifique o nome e a versão no Drive. Um salto durante a reprodução deve solicitar um intervalo quando faltar um bloco. Não exporte logs de rede com credenciais.
3. Instale no Windows e no celular. Teste o roteiro de 42min37s, 58min12s, download, reabertura offline e retorno da sincronização do [guia de testes](TESTING.md).
4. Confirme o comportamento em uma atualização enquanto o áudio toca. Aplique a atualização em pausa. A troca de interface não deve apagar os downloads.
5. Para reverter apenas uma versão do app, promova novamente uma implantação compatível e verificada. Preserve dados locais, backups e migrações do banco. Não use um reset do banco para corrigir uma versão de frontend.

## Estimativa mensal

A meta é **US$ 0 adicionais por mês** para uso pessoal dentro dos limites gratuitos, sem incluir a assinatura de Drive que já existe, o plano de internet ou um domínio próprio. É uma estimativa, sujeita ao uso e às condições dos provedores. Referências conferidas em 30 de dezembro de 2026 no horário de Brasília.

| Serviço | Plano e limites relevantes |
| --- | --- |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby) | Uso pessoal ou sem finalidade comercial conforme os [termos](https://vercel.com/legal/terms). Inclui 100 GB de Fast Data Transfer e 10 GB de Fast Origin Transfer. Atingir cotas pode suspender o uso |
| [Funções Vercel](https://vercel.com/docs/functions/limitations) | Limite padrão de 4,5 MB para o corpo da requisição e para respostas comuns. O projeto não depende da opção beta de aumento do corpo |
| [Supabase Free](https://supabase.com/pricing) | 500 MB de banco, 5 GB de saída e 5 GB adicionais de saída em cache conforme a categoria. Pode pausar após uma semana de inatividade. Capas individuais, descrições extensas e histórico consomem o banco |
| [Google Drive REST](https://developers.google.com/workspace/drive/api/guides/quotas) | Standard Tier sem cobrança de excedente, sujeito a limitação. O provedor anuncia mudanças a partir de 1º de abril de 2027. A camada Scaled pode gerar custos. Não a ative sem avaliar as cotas reais e autorizar despesas |

A cota publicada do Drive REST é medida em unidades por método e em tráfego. No momento consultado a documentação indica 1.000.000 de unidades por minuto por projeto e 325.000 por minuto por usuário no projeto. O limite diário de saída de 1 TiB está anunciado e ainda não era aplicado. O teto de 5 mil chamadas diárias do servidor MCP não é a cota REST desta aplicação. Confira o console do projeto antes de uma importação em massa.

A reprodução a 128 kbit/s consome cerca de 57,6 MB por hora antes de overhead. Três horas por dia, por 30 dias, dão cerca de 5,18 GB se não houver reutilização. Esses dados trafegam entre a origem e o aparelho. Uma seleção de 20 mil episódios com 2 KB de metadados por episódio usa cerca de 40 MB antes de índices, histórico e capas. Acrescentar 50 KB de arte individual a cada um ultrapassaria 1 GB. Prefira a capa comum do podcast e acompanhe o tamanho do banco após os primeiros lotes.
