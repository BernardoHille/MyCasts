# Desenvolvimento do MyCasts

A interface e as orientações de uso ficam em português do Brasil. Identificadores técnicos em inglês. Ambiente Node 22 ou superior. Leia o status em docs/IMPLEMENTATION_STATUS.md antes de continuar.

- Preserve o áudio original. A remoção de metadados ou de cache nunca deve modificar o Drive.
- Trate tudo que entrar no Git como conteúdo público. Use apenas dados fictícios e amostras originais nos testes. Nunca imprima tokens nem URLs de sessão.
- Separe demonstração de produção. Verifique identidade e proprietário no servidor, além de RLS em cada tabela.
- Antes de propor mudanças, rode a verificação de tipos, lint, testes e build. Ao alterar o player, valide navegação, retomada, modo offline e pedidos Range no navegador. Inspecione capturas em telas pequenas e grandes, nos dois temas.
- Mantenha o histórico de migrações. Não aplique migrações em projetos diferentes do indicado pelo proprietário.
