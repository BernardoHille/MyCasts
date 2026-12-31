# Validação do MyCasts

Os testes usam dados fictícios. Nunca carregue o perfil real do titular, cookies exportados, MP3 particulares ou chaves administrativas nos testes. Relatórios, capturas e traces devem permanecer fora do Git. As verificações de banco de produção são limitadas às operações autorizadas pelo proprietário.

## Preparação do ambiente

Use Node.js 22.13 ou mais recente, npm, Chromium do Playwright e FFmpeg com libmp3lame no PATH. O teste de VBR codifica uma variação da amostra original em memória. A importação normal do produto dispensa FFmpeg. Chrome e Edge já instalados são necessários apenas para os respectivos projetos. Consulte [navegadores do Playwright](https://playwright.dev/docs/browsers).

```powershell
npm ci
npx playwright install chromium
ffmpeg -version
npm run typecheck
npm run lint
npm test
npm audit --audit-level=moderate
npm run build
npm run build:demo
```

Para validar a reprodutibilidade do esquema, use `npm run db:types` e confira `git diff -- src/server/database.types.ts`. Esse comando usa o esquema local e exige a CLI Supabase, conforme o [guia do banco](SUPABASE_SETUP.md). Não faça alterações em produção para executar os testes.

## Execução no navegador

O Playwright inicia e encerra servidores locais com origens exclusivas. A suíte privada usa o build privado. O primeiro teste de acesso faz requisições anônimas reais ao Next.js. Os fluxos autenticados passam por interceptações restritas ao navegador de teste e por um PostgreSQL independente (PGlite). Nenhuma rota de teste é ativada no build privado.

| Comando | Origem de teste | Verificação |
|---|---|---|
| `npm run e2e` | 127.0.0.1 na porta 3467 | Demonstração, responsividade, acessibilidade, importar, editar, tocar e salvar |
| `npm run e2e:private` | 3475 | Proteção, titular, duas sessões, RSS, erros, uploads e downloads por intervalos |
| `npm run e2e:windows` | 3477 | Mesmos fluxos de demonstração no Chrome e Edge locais, sem perfil pessoal |
| `npm run e2e:install` | 3477 | Chromium completo temporário, instalação via DevTools, abertura em janela própria, recarga offline e desinstalação |
| `npm run e2e:cache` | 3476 | Dez minutos de escuta real no Chrome e no Edge, retrocesso e reabertura |
| `npm run e2e:long` | 3478 e 3479 | Dois cenários de 30 minutos em paralelo, com e sem sincronização |

Rode as duas suítes da porta 3477 em sequência. Não recompile enquanto um teste usa a mesma pasta de build. A instalação de teste é feita numa origem fixa de demonstração com perfil temporário. O teste remove essa instalação ao terminar. O Chrome documenta [a verificação de PWAs](https://developer.chrome.com/docs/devtools/progressive-web-apps) e o [domínio PWA do DevTools](https://chromedevtools.github.io/devtools-protocol/tot/PWA/).

Para repetir as capturas, use o PowerShell abaixo. As imagens de cada tema ficam em `artifacts/screens`. A galeria `artifacts/galeria.html` usa caminhos relativos. Para abri-la em outro computador, leve a pasta `screens` junto com o HTML. Há até 40 telas e estados, incluindo 13 vistas complementares de controles, revisão e configurações e oito estados do modo privado. As principais páginas têm capturas completas da área visível em 390 × 844 e 1440 × 900. Nas demais resoluções a matriz preserva Início e player.

```powershell
$env:CAPTURE_MATRIX = 'true'
npm run e2e -- --workers=2 --reporter=line
npm run e2e:private -- --workers=2 --reporter=line
Remove-Item Env:CAPTURE_MATRIX
npm run gallery
```

Para testar a leitura de áudio direto usada na hospedagem, execute os passos abaixo com o servidor privado de uso diário encerrado. A última compilação devolve o modo local. Essa prova usa apenas uma origem fictícia controlada pelo teste.

```powershell
$env:NEXT_PUBLIC_RSS_DIRECT = 'true'
npm run build
npm run e2e:private -- rss.spec.ts access.spec.ts
Remove-Item Env:NEXT_PUBLIC_RSS_DIRECT
npm run build
```

## O que é verificado

### Dados, políticas e privacidade

- O Vitest inicia um banco descartável, cria os papéis e a identidade de teste, aplica as migrações por ordem e executa as políticas. Confere bloqueio anônimo e de uma segunda conta, chaves entre proprietários, revisões, exclusões lógicas e mudanças concorrentes.
- As rotas de sessão usam o cliente SSR do Supabase com respostas locais. A verificação inclui entrada, cookies, titularidade por sincronização, origem, sessão vencida e saída. O consentimento do Drive testa escopos, estado de uso único, PKCE, armazenamento protegido, renovação e desconexão com respostas locais.
- A saída em uma aba pausa a outra, sincroniza o último ponto e encerra o acesso pela URL de mídia anterior. A sessão vencida em perfil sem confiança volta à entrada. O site privado responde 404 para a mídia de demonstração.
- Backup inválido, restauração em prévia, mesclagem sem substituir identidade de arquivos, exclusão de credenciais do JSON e separação entre modos têm cobertura automatizada. Acesso real ao banco de destino está documentado em [Supabase](SUPABASE_SETUP.md).

### Player, redes e preservação

1. Leia 3.600.000 bytes de uma fonte CBR de duas horas a 48 kbit/s. A leitura usa sete blocos. A leitura do trecho correspondente ao minuto três deve reutilizar os bytes. O teste longo de cache complementa essa verificação com reprodução em tempo real.
2. Baixe o arquivo completo de 43.200.000 bytes. Confira os 83 blocos, desligue a conexão, reabra e salte a 42min37s. A mídia continua disponível. O teste separado do MP3 VBR verifica tags, reprodução, retorno do minuto três para o primeiro e igualdade binária após exportação.
3. Exceda a cota do cache e conserve as cópias protegidas. Limpe somente o cache e confira os downloads. Teste a recusa antecipada quando o espaço livre não comporta a seleção.
4. Troque a versão da origem ou remova o acesso. Os trechos antigos não podem compor o arquivo novo. O episódio e o histórico continuam na biblioteca. Verifique também 401 com renovação, autorização revogada, arquivo ausente e falha temporária de sincronização.
5. Interrompa a tentativa de obter o bloco 42 de 83. Reabra offline e retome o restante quando houver conexão. O controle espera 41 blocos anteriores e 42 adicionais. No upload, interrompa após 4 MiB e valide a continuação com os 567.200 bytes restantes de um arquivo de 4.761.504 bytes.
6. Pause em 42min37s no desktop. Abra uma sessão independente com tela de telefone, avance até 58min12s e provoque falha temporária. Repita a sincronização e confira o desktop. Sem rede, retroceda no telefone para 3min02s e confirme o mesmo ponto após reconectar.
7. Em `e2e:long`, mantenha reprodução por 30 minutos reais sem rede, navegue por telas e meça a memória da página após coleta de lixo. Feche a aba e abra uma nova offline. A tolerância da restauração é inferior a um segundo. No cenário privado, confirme o mesmo ponto em um novo contexto móvel após reconectar.
8. Confira comandos Media Session, foco de teclado, troca de abas, fila e instalação. Uma atualização durante a reprodução deve pedir pausa e manter os downloads. Uma falha de novo registro offline deve reutilizar o worker ativo da própria origem.
9. Rode a varredura por ID, subpastas e Changes com respostas conhecidas. Verifique movimentos, renomeações, duplicatas, itens ausentes, cancelamentos e versões. Nos feeds, revise XML, URLs públicas, mudanças de endereço sem duplicar GUID, capa, origem com CORS e preservação das edições.

### Tela e desempenho

A matriz usa 360 × 800, 390 × 844, 412 × 915, 430 × 932, 768 × 1024, 1024 × 768, 1280 × 720, 1366 × 768, 1440 × 900, 1920 × 1080, 2560 × 1440, 844 × 390, 915 × 412, 667 × 375 e 600 × 960. Cada dimensão passa pelos dois temas e por 19 telas. As verificações incluem transbordamento, imagens visíveis, alvos cobertos, erros do navegador e hidratação. Há exceções para prateleiras com rolagem intencional e menus fora da área visível. Revise também as imagens manualmente.

O axe-core inspeciona 14 vistas da demonstração em desktop claro e celular escuro e os estados privados nas quatro combinações principais. A captura de carregamento é transitória e não entra na análise do axe. A verificação automatizada não substitui uma sessão com TalkBack ou Narrador.

O ensaio de escala injeta 20 mil episódios e mil podcasts fictícios adicionais no IndexedDB, mede abertura, busca sem acentos e fila e move um item através da primeira página de 60. A memória JavaScript reportada é a da página após coleta. Decodificador, cache em disco, service worker e memória do sistema têm outras métricas. Os números de laboratório dependem de carga, perfil e equipamento. Não são garantias de latência no Google Drive.

## Prova com o proprietário

Use credenciais somente nos formulários e no ambiente seguro. Faça os passos em uma pasta de teste privada com áudios de sua autoria ou de uso autorizado.

- Entre com a conta vinculada. Verifique a autorização restrita do Picker, uma pasta existente sob leitura ampla opcional e a conta exibida. Compare original, tamanho, checksum e novo download. Inspecione no navegador o código 206 sem registrar cabeçalhos sensíveis.
- Adicione, renomeie e mova cópias no Drive para computador. Rode a sincronização e confirme a continuidade de títulos corrigidos, marcadores, fila e progresso. Não remova arquivos particulares para realizar a prova.
- Na implantação HTTPS, instale pelo menu do Chrome no Galaxy S25. Repita os pontos de 42min37s e 58min12s. Use fones Bluetooth, bloqueie a tela, teste comandos, ligações, economia de bateria e transição Wi-Fi para dados móveis. Depois teste modo avião, fechamento, reinício offline, busca e reconexão. Confira o Windows.
- Confirme o gesto de atualização e o botão equivalente. Confira controles de 200% de zoom, TalkBack, Narrador e orientação horizontal. Repita em Safari e tablet se forem ambientes de uso.
- Valide um feed público autorizado com a política real da origem, o consentimento para a cópia no Drive e a restauração em um perfil secundário protegido do mesmo titular. Registre apenas métricas, sem tokens nem conteúdo pessoal.
