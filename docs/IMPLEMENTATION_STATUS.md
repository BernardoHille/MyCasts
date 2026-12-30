# Estado da implementação

## Banco e autorização

As duas migrações da pasta `supabase/migrations` já foram executadas no projeto indicado pelo proprietário via SQL Editor. Não reaplique. A implantação automática pelo GitHub estava desativada. O SQL Editor não registra versões na tabela da CLI. Antes de usar o fluxo da CLI pela primeira vez, confira e concilie o histórico.

O banco confirmou 9 tabelas públicas com RLS, 27 políticas públicas, nenhum privilégio anônimo e uma única conta vinculada em esquema privado. O teste da função de titular no banco autenticado foi positivo. O acervo real permanece vazio. A proteção contra senhas vazadas é um alerta do Auth no plano gratuito.

## Desenvolvimento

As amostras funcionam em modo separado. Engine, persistência, cache, download e sincronização já possuem testes locais. Credenciais Google Cloud, validação em aparelhos reais, revisão de telas e testes de ponta a ponta do fluxo privado ainda estão pendentes.
