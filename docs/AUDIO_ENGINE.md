# Reprodução e continuidade

## Comportamento esperado

Ao pausar no computador, aguarde a sincronização em **Configurações**. Abra o mesmo titular no celular. O player retoma a posição do episódio atual. Um recuo automático pode ser definido em **Configurações → Reprodução → Voltar ao retomar**. O padrão é zero. A pausa na mesma fonte já carregada dispensa um segundo recuo.

A barra permanece montada durante busca, edição, navegação e troca de tema. No celular, toque no título ou na capa do miniplayer para abrir o player completo. O player identifica o episódio atual. A fila mostra os próximos itens na ordem escolhida e oferece embaralhamento e repetição. Telefone e computador seguem a mesma fila sincronizada.

| Tecla | Ação |
| --- | --- |
| Espaço | Reproduzir ou pausar |
| ← e → | Voltar e avançar pelos intervalos escolhidos, inicialmente 15 e 30 segundos |
| ↑ e ↓ | Ajustar volume |
| M | Silenciar ou restaurar o som |
| Ctrl ou Cmd + K | Abrir a busca |
| Esc | Fechar o diálogo ou o player expandido |

Os atalhos preservam a edição em campos de texto. No teclado, um botão focado mantém seu comportamento de ativação.

## Estado e transições

[AudioEngine](../src/media/engine.ts) cria um único `HTMLAudioElement` por instância da aplicação. O Zustand expõe apenas o estado necessário à interface. O elemento continua fora da árvore de componentes. A troca de rota muda o conteúdo visível. A chave da fonte inclui provedor, arquivo, versão, checksum e tamanho. A mesma mídia pausada pode continuar sem recarregar a fonte.

- A seleção abre uma sessão identificada por UUID. Um contador de geração descarta respostas antigas quando a pessoa muda o episódio antes do carregamento terminar.
- O motor distingue espera por dados, busca, reprodução, pausa, fim, falta de rede, acesso expirado, arquivo ausente e erro. Ao receber os metadados reais do navegador, ajusta a duração e posiciona o áudio.
- Um salto explícito é registrado imediatamente. A conclusão automática vem do percentual escolhido entre 80% e 100%, com padrão de 95%. Esse percentual marca a situação no catálogo. Uma pausa a 97% ainda permite ouvir os minutos finais. Depois do fim real ou de **Marcar como ouvido**, uma nova reprodução começa em zero.
- A velocidade geral varia de 0,5× a 3×. Uma preferência do podcast tem precedência. O temporizador pode usar 5, 10, 15, 30, 45 ou 60 minutos, outro valor ou o fim do episódio. No fim do episódio ele interrompe a passagem automática para o próximo.
- A aba que começa a tocar avisa as demais por BroadcastChannel. O motor anterior encerra seu histórico sem gravar uma posição nova sobre a sessão que assumiu o áudio. Entre aparelhos isso só acontece depois que o estado novo chega pela sincronização.

## Gravação, histórico e resolução de conflitos

Os tempos de reprodução usam milissegundos. Em atividade, o motor grava localmente a cada cerca de cinco segundos e agrupa a sincronização normal em uma janela de 18 segundos. Pausa, salto, troca, fim, perda de visibilidade e reconexão disparam tentativas antecipadas. A volta à tela e as verificações periódicas também buscam alterações.

A resolução consulta sequência na mesma sessão, início de sessão, revisão, horário e intenção. Uma sessão antiga não deve corrigir passivamente um retrocesso escolhido em outra. **Reiniciar**, **Reproduzir**, o salto e a marcação manual exprimem intenção. Compare [regras locais](../src/data/conflict.ts), [reconciliação](../src/data/sync.ts) e [função SQL](../supabase/migrations/20261230221940_library.sql). Não existe bloqueio global entre dispositivos offline. A retomada é tão recente quanto a última gravação recebida. Um encerramento abrupto pode custar alguns segundos.

A escuta usa diferença de posição e relógio monotônico. O tempo real fica limitado pelo conteúdo efetivamente consumido na velocidade ativa. O motor reinicia a medição em salto, espera, pausa e mudança de velocidade. O [agregador](../src/core/stats.ts) conserva atividade por faixa horária, distingue conteúdo e tempo real e estima a duração restante conforme o ritmo observado. Desativar o histórico não impede salvar a posição.

## Duração e busca

Para AAC em ADTS com contagem de amostras do arquivo completo, o player calcula a duração pela contagem e pela taxa de amostragem. A estimativa inicial do navegador pode encurtar o episódio quando a taxa de bits é variável. Se o ponto pedido ainda estiver além da duração declarada pelo decodificador, o player reaplica o salto quando o navegador expande o intervalo. Uma revisão diferente do arquivo no Drive invalida os dados técnicos anteriores. A leitura parcial de tags no Drive deixa a duração sujeita ao que o navegador conseguir determinar.

## Transporte e recuperação

O elemento de áudio pede `/media/<id>` ao service worker da mesma origem. O pedido carrega um identificador local de acesso e um resumo da versão. A autorização do Google não aparece no endereço da mídia. O worker confirma titular ativo, sessão, origem e versão. A resposta usa `Accept-Ranges`, `Content-Type`, `Content-Length` e `Content-Range` quando aplicável. Um intervalo inválido recebe HTTP 416.

`StorageProvider.read` abstrai a leitura por intervalo. O adaptador do Drive confirma a versão e o tamanho antes da primeira leitura remota e reutiliza a verificação por até um minuto. Usa `files.get` com `alt=media`, cabeçalho Bearer e Range. O arquivo atual pode mudar no provedor durante esse intervalo. Por isso os downloads completos verificam também SHA-256 quando o provedor o fornece. A aplicação não fixa revisões antigas no Drive.

| Resposta | O que fazer |
| --- | --- |
| 401 | O adaptador tenta renovar uma vez. Se persistir, entre novamente ou reconecte o Drive |
| 403 | Verifique autorização, seleção do arquivo e cota |
| 404 | Revise a origem. A ficha e a escuta continuam na biblioteca |
| 415 | O decodificador recusou o áudio. Confira o formato, teste outro navegador ou salve uma cópia do original |
| 409 ou 416 | Atualize a pasta ou confira os links no feed e baixe a versão atual |
| 424 | A origem RSS pode recusar CORS ou o acesso direto. Use uma cópia autorizada no Drive ou verifique o feed no servidor local |
| 429 ou 5xx | Aguarde as tentativas com intervalos crescentes. Toque no aviso para tentar de novo |
| 507 | Libere espaço local em Armazenamento e dados |

A [Media Session API](https://developer.mozilla.org/en-US/docs/Web/API/Media_Session_API) recebe capa, nome do episódio, podcast, posição, duração, velocidade e ações de reprodução. O sistema operacional decide quais aparecem e pode suspender o navegador. A integração física com o Galaxy S25, a tela de bloqueio, o Bluetooth, as chamadas e a economia de bateria exige [teste no aparelho](TESTING.md). A documentação de [download do Drive](https://developers.google.com/workspace/drive/api/guides/manage-downloads) descreve a leitura por trechos. A autorização e os cabeçalhos CORS reais precisam ser testados no projeto do proprietário.
