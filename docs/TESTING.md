# Validação do MyCasts

Os testes usam dados fictícios. Nunca carregue o perfil real do titular, cookies exportados, MP3 particulares ou chaves administrativas nos testes. Relatórios, capturas e traces devem permanecer fora do Git. As verificações de banco de produção são limitadas às operações autorizadas pelo proprietário.

## Preparação do ambiente

Use Node.js 22.13 ou mais recente, npm, Chromium do Playwright e FFmpeg com libmp3lame no PATH. O teste de VBR cria uma variação temporária da amostra original. Para testar todos os formatos, use um FFmpeg com AAC, FLAC, PCM de 16 bits, libvorbis e libopus. Os arquivos gerados ficam no diretório de testes, fora do Git. A importação normal do produto dispensa FFmpeg. Chrome e Edge já instalados são necessários apenas para os respectivos projetos. Consulte [navegadores do Playwright](https://playwright.dev/docs/browsers).

```powershell
npm ci
npx playwright install chromium firefox webkit
ffmpeg -version
npm run typecheck
npm run lint
npm test
npm audit --audit-level=moderate
npm run build
npm run build:demo
```

Para conferir a configuração privada da máquina sem fazer chamadas de rede, rode `npm run config:check`. Acrescente `-- --drive` para exigir os campos do Google e `-- --hosted` para exigir HTTPS fora do computador local. A existência e o formato de um valor não comprovam sua validade no provedor. Os testes do diagnóstico usam diretórios temporários e valores fictícios e procuram vazamentos na saída.

Para validar a reprodutibilidade do esquema, use `npm run db:types` e confira `git diff -- src/server/database.types.ts`. Esse comando usa o esquema local e exige a CLI Supabase, conforme o [guia do banco](SUPABASE_SETUP.md). Não faça alterações em produção para executar os testes.

## Execução no navegador

O Playwright inicia e encerra servidores locais com origens exclusivas. A suíte privada usa o build privado. O primeiro teste de acesso faz requisições anônimas reais ao Next.js. Os fluxos autenticados passam por interceptações restritas ao navegador de teste e por um PostgreSQL independente (PGlite). Nenhuma rota de teste é ativada no build privado.

| Comando | Origem de teste | Verificação |
|---|---|---|
| `npm run e2e` | 127.0.0.1 na porta 3467 | Demonstração, responsividade, acessibilidade, importar, editar, tocar e salvar |
| `npm run e2e:layouts` | 3467 | Matriz complementar de larguras reduzidas, limites de layout, tablets e resolução 4K |
| `npm run e2e:private` | 3475 | Proteção, titular, duas sessões, RSS, erros, uploads e downloads por intervalos |
| `npm run e2e:windows` | 3477 | Mesmos fluxos de demonstração no Chrome e Edge locais, sem perfil pessoal |
| `npm run e2e:formats` | 3477 | Oito extensões, dois navegadores, recarga sem rede, busca, reprodução até o trecho final e comparação binária |
| `npm run e2e:restart` | 3480 | Reiniciar completamente Chrome e Edge, validar posição sem internet e revogar confiança |
| `npm run e2e:compat` | 3474 | Verificar suporte local no Chromium, Firefox e WebKit, repetir a matriz nos dois últimos e reproduzir no Firefox |
| `npm run e2e:webkit-audio` | 3474 | Executar a prova de reprodução do WebKit separadamente, inclusive onde o decodificador recusa a mídia |
| `npm run e2e:install` | 3477 | Chromium completo temporário, instalação via DevTools, abertura em janela própria, recarga offline e desinstalação |
| `npm run e2e:cache` | 3476 | Dez minutos de escuta real no Chrome e no Edge, retrocesso, reabertura e interrupções simuladas |
| `npm run e2e:long` | 3478 e 3479 | Dois cenários de 30 minutos em paralelo, com e sem sincronização |

Rode em sequência os comandos que compartilham a mesma porta. A suíte de reinicialização usa pastas de perfil temporárias isoladas e descarta os dados ao concluir. Não recompile enquanto um teste usa a mesma pasta de build. A instalação de teste é feita numa origem fixa de demonstração com perfil temporário. O teste remove essa instalação ao terminar. O Chrome documenta [a verificação de PWAs](https://developer.chrome.com/docs/devtools/progressive-web-apps) e o [domínio PWA do DevTools](https://chromedevtools.github.io/devtools-protocol/tot/PWA/).

A suíte de compatibilidade verifica o uso com armazenamento restrito, ausência de service worker, rotação em tela de alta densidade e tratamento de uma falha do decodificador. A execução adicional de áudio no WebKit para Windows tem três falhas conhecidas em quatro cenários. Nessa instalação a leitura de bytes e a exportação funcionam, mas o elemento de áudio não toca o MP3 servido pelo worker. Confira [as limitações por plataforma](KNOWN_LIMITATIONS.md) antes de interpretar os resultados.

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
10. Importe MP3, M4A, AAC, OGG, OGA, Opus, WAV e FLAC produzidos com a mesma amostra. Conclua a importação, desconecte, recarregue e pesquise o título. Verifique extensão e conteúdo da cópia exportada. Toque e salte a 12, 3 e 22 segundos. No AAC bruto de taxa variável, confira a duração extraída do arquivo completo.
11. Com dois perfis temporários, um por navegador, baixe o episódio, avance a 58min12s e encerre o navegador. Reinicie sem rede, confirme o ponto e salte a 3min02s. Reconecte, valide a posição no banco temporário e revogue a confiança. Uma terceira abertura offline deve exigir conexão. Em outra prova, suprima o evento de reconexão e observe a sincronização automática.
12. Em `npm run e2e:cache -- network.spec.ts`, acrescente um atraso de 4,1 segundos a cada leitura de mídia. Ouça, faça uma busca e salte para um trecho ainda indisponível em 58min12s. Interrompa a conexão durante a espera e verifique a retomada sem novo comando ao voltar. Repita pausando explicitamente enquanto o primeiro bloco ainda está retido. O player deve esperar um comando manual para recomeçar.

### Tela e desempenho

A matriz usa 360 × 800, 390 × 844, 412 × 915, 430 × 932, 768 × 1024, 1024 × 768, 1280 × 720, 1366 × 768, 1440 × 900, 1920 × 1080, 2560 × 1440, 844 × 390, 915 × 412, 667 × 375 e 600 × 960. Cada dimensão passa pelos dois temas e por 19 telas. As verificações incluem transbordamento, imagens visíveis, alvos cobertos, erros do navegador e hidratação. Há exceções para prateleiras com rolagem intencional e menus fora da área visível. Revise também as imagens manualmente.

A suíte adicional `npm run e2e:layouts` mantém as 19 vistas e os dois temas em 320 × 568, 360 × 640, 384 × 854, 393 × 873, 600 × 338, 640 × 360, 683 × 384, 759 × 800, 760 × 800, 761 × 800, 960 × 540, 1080 × 1920, 1194 × 834, 1536 × 864 e 3840 × 2160. As três larguras em torno de 760 px exercitam a mudança de layout. O comando preserva as capturas da matriz principal. Reduzir a área da janela não substitui o zoom de um navegador real.

O axe-core inspeciona 14 vistas da demonstração em desktop claro e celular escuro e os estados privados nas quatro combinações principais. A captura de carregamento é transitória e não entra na análise do axe. A verificação automatizada não substitui uma sessão com TalkBack ou Narrador.

O ensaio de escala injeta 20 mil episódios e mil podcasts fictícios adicionais no IndexedDB, mede abertura, busca sem acentos e fila e move um item através da primeira página de 60. A memória JavaScript reportada é a da página após coleta. Decodificador, cache em disco, service worker e memória do sistema têm outras métricas. Os números de laboratório dependem de carga, perfil e equipamento. Não são garantias de latência no Google Drive.

## Prova com o proprietário

Use credenciais somente nos formulários e no ambiente seguro. Faça os passos em uma pasta de teste privada com áudios de sua autoria ou de uso autorizado.

- Entre com a conta vinculada. Verifique a autorização restrita do Picker, uma pasta existente sob leitura ampla opcional e a conta exibida. Compare original, tamanho, checksum e novo download. Inspecione no navegador o código 206 sem registrar cabeçalhos sensíveis.
- Adicione, renomeie e mova cópias no Drive para computador. Rode a sincronização e confirme a continuidade de títulos corrigidos, marcadores, fila e progresso. Não remova arquivos particulares para realizar a prova.
- Na implantação HTTPS, instale pelo menu do Chrome no Galaxy S25. Repita os pontos de 42min37s e 58min12s. Use fones Bluetooth, bloqueie a tela, teste comandos, ligações, economia de bateria e transição Wi-Fi para dados móveis. Depois teste modo avião, fechamento, reinício offline, busca e reconexão. Confira o Windows.
- Confirme o gesto de atualização e o botão equivalente. Confira controles de 200% de zoom, TalkBack, Narrador e orientação horizontal. Repita em Safari e tablet se forem ambientes de uso.
- Valide um feed público autorizado com a política real da origem, o consentimento para a cópia no Drive e a restauração em um perfil secundário protegido do mesmo titular. Registre apenas métricas, sem tokens nem conteúdo pessoal.
