# Cache, downloads e uso sem internet

## Antes de viajar

1. Abra a aplicação privada por HTTPS ou no localhost do computador. Entre com a sua conta e espere a primeira sincronização. Para o teste offline, use uma compilação de produção.
2. Em **Configurações → Armazenamento e dados**, ative **Confiar neste dispositivo** apenas em um perfil pessoal protegido. A mesma opção aparece na confirmação do primeiro download. Sem ela, a abertura de uma nova janela privada exige validação online.
3. Use **Baixar para ouvir offline** no menu do episódio, na seleção em lote ou na página do podcast. Revise o espaço estimado antes de confirmar. Mantenha o app aberto durante a transferência.
4. Espere os itens passarem da fila para **Downloads → Disponíveis offline**. A porcentagem pode chegar a 100% antes do fim da verificação.
5. Solicite armazenamento persistente se o navegador oferecer essa opção. Desconecte a rede, feche e reabra o aplicativo, toque no episódio e avance até o final de um trecho. Faça essa prova antes de sair de casa.
6. Ao voltar à rede, aguarde a sincronização. Confira a hora em **Configurações** antes de iniciar em outro aparelho. Se aparecer **Sincronização pendente**, use **Tentar de novo**. Uma sessão expirada exige entrar novamente.

## Quatro formas de acesso

| Ação | Onde fica o áudio | Quando usar |
| --- | --- | --- |
| Reproduzir | Trechos da origem e buffer do navegador | Ouvir imediatamente |
| Cache temporário | Blocos reutilizáveis no IndexedDB | Voltar ou repetir sem buscar os mesmos dados |
| Baixar para ouvir offline | Arquivo completo verificado dentro do perfil | Ouvir sem rede |
| Salvar MP3 no dispositivo | Pasta de downloads ou destino escolhido no sistema | Guardar uma cópia independente do aplicativo |

O nome da ação de salvar acompanha o formato do original. A exportação usa `Content-Disposition` e transmite os bytes originais pela interface de download do navegador. Metadados editados na biblioteca não são gravados de volta no MP3. Para outra cópia de segurança, guarde o JSON de preservação junto de uma cópia dos arquivos em local privado.

## Organização local

O cache do aplicativo contém HTML público, scripts, estilos, fonte, manifesto, ícones e licenças. A versão de demonstração separa suas imagens em outro cache. Não há respostas de login, OAuth ou sincronização no Cache Storage. As miniaturas pessoais fazem parte dos metadados da biblioteca. Limpar o cache de imagens não apaga as capas salvas nos registros. Uma atualização substitui a interface e preserva o banco de áudio.

O IndexedDB fica separado por origem e por titular. `rows` guarda a réplica e as pendências. `media` resolve as referências do worker. `blocks` indexa arquivo, posição, tamanho e último uso. `chunks` contém os bytes, em partes de 512 KiB. `inventory` totaliza bytes por versão. `downloads` assinala a proteção da cópia, inclusive durante a transferência. O armazenamento `local` é usado para arquivos importados na demonstração.

O acesso ao arquivo usa primeiro os blocos locais válidos. Uma cópia completa usa os mesmos blocos do cache parcial. Somente os intervalos ausentes vêm da rede. A chave inclui provedor, ID, versão, tamanho e checksum, quando disponível. Uma versão antiga fica separada da atual e pode ser removida pelo usuário. Uma troca de versão não troca o ID do episódio já acompanhado.

### Cache temporário

- Opções de limite desativado, 250 MB, 500 MB, 1 GB, 2 GB, 5 GB, 10 GB e personalizado. O orçamento inicial tenta 1 GB na tela pequena ou 5 GB no computador, sujeito à estimativa de espaço do navegador. As unidades do app usam potências de 1.024.
- O limite efetivo respeita até 75% da soma entre espaço estimado livre e cache substituível. A medição é aproximada e pode mudar. Se a estimativa estiver indisponível, o limite escolhido ainda vale.
- A remoção LRU começa pelos trechos menos recentes de outros episódios e só depois alcança o episódio atual. Cópias protegidas por download ficam fora dessa limpeza. Sem espaço para um bloco temporário, a reprodução pode prosseguir sem gravá-lo.
- O worker compartilha pedidos simultâneos do mesmo bloco. Há até três transferências concorrentes, com no máximo uma de fundo. Pré-carregar um trecho do atual, antecipar o seguinte e baixar automaticamente o próximo são opções desligadas de início. Com a economia de dados ligada, uma rede sem tipo reconhecido impede essas antecipações. A conexão informada pelo navegador pode ser imprecisa.

### Downloads e recuperação

A fila consulta a cota disponível, solicita cada bloco e protege a transferência contra limpeza normal. Uma queda detectada deixa o item aguardando conexão. Uma falha definitiva mostra o motivo e a ação de tentar de novo. Trechos já guardados são lidos localmente. O download completo é relido bloco a bloco e o SHA-256 é comparado quando fornecido pela origem. Sem SHA-256, verificam-se tamanho e leitura de todas as partes. Na abertura o app reconcilia o inventário, a contagem de blocos e os registros de download.

**Remover download**, **Remover episódios já ouvidos**, **Limpar cache temporário** e **Remover dados locais** têm alcances distintos, com confirmação. Nenhuma delas apaga arquivos do Google Drive. Remover dados locais exige sincronizar alterações privadas em aberto. Sair revoga o acesso local e procura apagar a réplica. Se faltarem envios, os dados ficam isolados para a próxima entrada do mesmo titular. Limpar os dados de site diretamente no navegador pode apagar inclusive o progresso pendente.

Uma preferência de aparelho só aparece como gravada após a transação local. Abas da mesma origem recebem uma notificação para ler as opções atualizadas. A confiança para entrar offline vem da autorização do perfil ativo, inclusive após reabrir o navegador. A reconexão usa eventos e uma leitura local do indicador de rede enquanto estiver offline. Se o navegador perder o evento, o app consulta esse indicador a cada 2,5 segundos em primeiro plano e a cada 30 segundos quando oculto, enquanto o sistema permitir. Essa verificação não envia tráfego de teste.

## Segurança e limites

Confiar no aparelho permite que qualquer pessoa com acesso ao perfil abra os dados locais sem validação remota. O IndexedDB não é um cofre cifrado pelo aplicativo. Use bloqueio do Windows ou Android e um perfil individual. O consentimento vale para aquela origem, navegador e perfil. Uma instalação feita por um endereço diferente começa sem os downloads do endereço anterior.

O sistema pode interromper o navegador em segundo plano, descartar dados sob pressão de armazenamento, recusar persistência ou reduzir cotas. Evite perfis anônimos. Reservar espaço no Drive não reserva espaço no telefone. Veja a [política de armazenamento e descarte dos navegadores](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) e os [cuidados de reprodução por intervalos](https://developer.chrome.com/docs/workbox/serving-cached-audio-and-video).
