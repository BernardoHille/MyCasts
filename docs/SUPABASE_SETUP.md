# Configuração do Supabase

## Situação do projeto existente

**Não rode de novo as duas migrações iniciais.** O projeto informado pelo proprietário foi conferido antes das alterações. O conector não listou esse projeto. As duas migrações versionadas, já exercitadas em PostgreSQL local, foram executadas no editor SQL do painel autenticado. O recurso de implantação automática pelo GitHub estava desativado. O titular confirmado foi vinculado separadamente. Nenhum e-mail, UUID pessoal, segredo ou conteúdo do acervo fica nos arquivos do Git.

Na inspeção inicial não havia tabelas públicas de aplicação nem histórico de migrações. A concessão automática de API para novas tabelas estava habilitada. A ativação automática de RLS não protegia novas tabelas. Por isso o esquema aplica autorizações explícitas e RLS na própria transação.

A conferência posterior encontrou nove tabelas públicas protegidas, 27 políticas e nenhum privilégio direto do papel anônimo nessas tabelas. As chamadas HTTP anônimas às tabelas, à visão e às funções foram negadas. Em transação de verificação com o papel autenticado e a identidade do titular, `mycasts_owner()` retornou verdadeiro e a leitura inicial confirmou uma biblioteca vazia.

O relatório de segurança não apontou erros. A proteção contra senhas vazadas estava desativada. Esse recurso depende do plano Pro ou superior, conforme a [documentação de segurança de senhas](https://supabase.com/docs/guides/auth/password-security). Use uma senha forte, individual e mantida em um gerenciador. O relatório de desempenho indicou oito índices sem uso em uma base vazia. Reavalie após uso real. Nenhum plano foi alterado.

## Conectar o aplicativo

1. Em **Project Settings**, confirme que a referência corresponde ao projeto do proprietário. Copie a URL do projeto e a chave **Publishable** para `.env.local`. Use os nomes da tabela abaixo. Evite exibir arquivos de ambiente no terminal compartilhado.
2. Em **Authentication → Users**, confira que a conta correta tem o e-mail confirmado. O modo privado usa essa conta, já vinculada. Não é preciso criar outra. O aplicativo não inclui formulário público de cadastro.
3. Em **Authentication → URL Configuration**, use a origem estável do aplicativo. Para desenvolvimento, autorize `http://localhost:3000/api/auth/callback`. Para produção, adicione `https://seu-dominio.example/api/auth/callback` com o domínio verdadeiro. Prefira URLs exatas.
4. Reinicie o servidor após qualquer alteração. Faça uma compilação nova após alterar uma variável iniciada por `NEXT_PUBLIC_`. Abra a origem cadastrada em `APP_ORIGIN`, entre com o próprio e-mail e escolha **Sincronizar biblioteca**. Na primeira entrada de um aparelho novo, aguarde o fim da sincronização.
5. Para confiar em um aparelho pessoal, siga [uso offline](CACHE_AND_OFFLINE.md). A senha deve ser preenchida somente no formulário de login.

| Variável | Finalidade |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL HTTPS do projeto |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Chave publicável. A propriedade é imposta no servidor e no banco |
| `APP_ORIGIN` | Origem sem caminho. Exemplo local `http://localhost:3000` |
| `OWNER_USER_ID` | Verificação opcional adicional no servidor, com o mesmo UUID do banco |
| `NEXT_PUBLIC_GOOGLE_LOGIN` | `false` até configurar o provedor Google do Supabase |
| `NEXT_PUBLIC_DEMO` | `false` na aplicação privada |

Não use `service_role` ou chaves secretas para a aplicação. Não é preciso fornecer senha de banco ao Next.js. Veja [proteção da API](https://supabase.com/docs/guides/api/securing-your-api), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) e [cliente SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client?queryGroups=framework&framework=nextjs).

## Login opcional com Google

O login Google no Auth estava desativado na inspeção. A autorização do Drive tem outro retorno e pode ser usada após entrar por e-mail.

- No Google Cloud, cadastre para o cliente OAuth Web do login o URI de retorno fornecido pelo painel Supabase, normalmente `https://SEU_PROJETO.supabase.co/auth/v1/callback`. Prefira um cliente separado para o login.
- Em **Authentication → Providers → Google**, configure o cliente e o segredo. Cadastre no Supabase os retornos do MyCasts da seção anterior. Ative `NEXT_PUBLIC_GOOGLE_LOGIN=true` e recompile.
- Entre com uma identidade ligada ao mesmo UUID autorizado. Um login que resulte em outro UUID continua impedido de ler a coleção. Verifique a vinculação antes de mudar de provedor. Não substitua o titular para contornar um erro de login.
- Consulte [Google no Supabase Auth](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) e a [autorização de mídia do Drive](GOOGLE_DRIVE_SETUP.md).

## Migrações e reconciliação

| Versão | Finalidade |
| --- | --- |
| [20261230221940](../supabase/migrations/20261230221940_library.sql) | Titular, catálogo, referências, índices, revisões, visão e funções |
| [20261230223705](../supabase/migrations/20261230223705_harden_members.sql) | Chave da tabela de membros e política restritiva de acesso direto ao titular |

O [editor SQL não atualiza o histórico da CLI](https://supabase.com/docs/guides/deployment/database-migrations). A reconciliação serve para preparar a **próxima alteração do esquema**. Não é requisito para usar o app. O histórico da CLI não foi marcado como reparado nesta entrega.

Com a CLI do projeto instalada por `npm ci`, entre em terminal privado com `npx supabase login`. Use a referência certa na variável abaixo. Verifique as versões no painel e no repositório, confira o esquema e mantenha o deploy automático de migrações desligado durante a conferência.

```powershell
$ref = 'REFERENCIA_DO_PROJETO_CONFIRMADA'
npx supabase migration list --remote=$ref
```

Se ambas as versões já constarem como aplicadas, não execute reparo. Se as duas estiverem ausentes do histórico e seus objetos e políticas já estiverem presentes conforme os arquivos, use a [reconciliação de histórico](https://supabase.com/docs/reference/cli/supabase-migration-repair). Quando faltar só uma, indique somente a versão que falta.

```powershell
npx supabase migration repair --remote=$ref --status applied 20261230221940 20261230223705
npx supabase migration list --remote=$ref
npx supabase db push --remote=$ref --dry-run --skip-vault
```

Pare se a simulação propuser aplicar migrações já executadas ou objetos inesperados. O reparo registra as versões e não cria o esquema. Os comandos acima usam a sintaxe da CLI 3.8.0 do projeto. Para migrações futuras, valide a mudança em uma base descartável e escolha uma única via de implantação. Nunca use reset no projeto remoto.

## Verificações administrativas sem exibir dados pessoais

O editor SQL opera com privilégios altos. Uma consulta bem-sucedida como administrador, sozinha, não valida RLS. Para conferir o inventário use as duas consultas abaixo.

```sql
select c.relname as tabela, c.relrowsecurity as rls,
       count(p.polname) as politicas,
       has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') as anon_tem_acesso
from pg_class c
join pg_namespace s on s.oid = c.relnamespace
left join pg_policy p on p.polrelid = c.oid
where s.nspname = 'public' and c.relkind = 'r'
group by c.oid, c.relname, c.relrowsecurity
order by c.relname;

select count(*) as titulares_confirmados
from mycasts_private.owner o
join auth.users u on u.id = o.user_id
where u.email_confirmed_at is not null;
```

A segunda consulta deve indicar um titular. Em um ambiente **vazio e expressamente autorizado** que receba o esquema pela primeira vez, o administrador pode cadastrar uma única conta confirmada em Auth e então vinculá-la pelo UUID conferido. A consulta abaixo só insere se ainda não houver titular. Não a execute no projeto já vinculado.

```sql
insert into mycasts_private.owner(user_id)
select id from auth.users
where id = 'UUID_CONFIRMADO_NO_PAINEL'::uuid
  and email_confirmed_at is not null
  and not exists (select 1 from mycasts_private.owner)
on conflict do nothing;
```

Mantenha o esquema `mycasts_private` fora dos esquemas expostos pela Data API. As tabelas públicas só admitem leitura, inserção e atualização pelo titular. O protocolo usa conteúdo nulo para sincronizar remoções. A visão `mycasts_changes` aplica os direitos do invocador. `mycasts_sync` usa transação, chaves estrangeiras e revisões.

## Reproduzir a validação local

`npm test` monta um PostgreSQL efêmero com identidades sintéticas e aplica os arquivos em ordem. `npm run db:types` usa PGlite na interface de loopback e a CLI para gerar [os tipos](../src/server/database.types.ts). Confira o diff antes de publicar. A geração parte das migrações versionadas. Ela não consulta dados do projeto remoto.
