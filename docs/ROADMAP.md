# Roteiro de desenvolvimento

A prioridade é que o titular consiga parar em um aparelho, retomar em outro e viajar com os episódios confirmados. O [estado da implementação](IMPLEMENTATION_STATUS.md) e o [roteiro de testes](TESTING.md) registram as evidências. As mudanças a seguir devem manter os arquivos originais e respeitar a escolha de custos do titular.

## Etapas da primeira versão

| Fase | Entrega | Conferência |
|---|---|---|
| 0 | Inspeção de GitHub, Supabase e serviços | Projeto existente preservado e sem recurso pago novo |
| 1 | Identidade própria, temas, estrutura desktop e móvel | Capturas e navegação com teclado e toque |
| 2 | Player único, Range, armazenamento por blocos | Reprodução longa, MP3 CBR e VBR, reutilização, busca offline |
| 3 | Esquema, RLS, titular e sincronização | PostgreSQL local, consultas do projeto existente e respostas HTTP anônimas |
| 4 | Início, Explorar, Biblioteca, detalhes, busca e fila | Navegação com áudio, atalhos e catálogo de grande porte |
| 5 | Importação, revisão, etiquetas, varredura e preservação | Arquivos de teste, API controlada, exportação e restauração |
| 6 | PWA, atualizações, cache e cópias offline | Instalação em perfil de teste, atualização com pausa e retorno à rede |
| 7 | Playlists, histórico, favoritos, marcadores, RSS e estatísticas | Casos funcionais e de domínio, incluindo contagem de escuta e ano |
| 8 | Acessibilidade, testes, custos, documentação e preparação de implantação | Validações automatizadas e inspeção visual. Faltam etapas do ambiente final |

## Colocar em uso pessoal

1. **Validar o titular.** Entrar com a conta já vinculada. Confirmar que ela abre a biblioteca e que a saída bloqueia o acesso nas demais abas. Conferir o histórico das migrações com a CLI autenticada antes da primeira atualização do esquema.
2. **Conectar as APIs.** Configurar o [Google Cloud](GOOGLE_DRIVE_SETUP.md), usar o Picker e começar por uma pasta privada pequena. Validar autorização restrita, arquivo existente, upload retomável, retorno HTTP 206 e preservação do conteúdo. Conferir as permissões antes de optar pela leitura ampla.
3. **Preparar uma origem estável.** Configurar a [implantação privada](DEPLOYMENT.md) e os retornos de autenticação. Testar login e autorização separadamente no computador e no celular. Não duplicar a base de produção em ambientes de prévia.
4. **Ensaiar uma viagem.** Instalar no Galaxy S25, testar controles por Bluetooth, escuta com a tela bloqueada e redes móveis. Repetir o protocolo offline de 30 minutos e comparar posições no desktop. Familiarizar-se com a restauração usando arquivos de teste.
5. **Ampliar por lotes.** Medir espaço do banco, tempo de sincronização, consumo de rede e duração de abertura com as capas reais. Fazer um backup privado antes de mudanças extensas.

## Melhorias condicionadas a medições

- Se o tempo de abertura ou a memória crescerem com muitas imagens únicas, passar para miniaturas compartilhadas por hash e leitura sob demanda. Avaliar pesquisa indexada local em worker quando a digitação ficar lenta.
- Se o envio de arquivos grandes for interrompido por fechamento do navegador, avaliar uma retomada voluntária entre sessões que exija a mesma origem e o mesmo arquivo. Proteger identificadores de sessão com o mesmo cuidado dos tokens.
- Se o histórico demonstrar conflitos frequentes entre abas ou aparelhos offline, considerar revisão de alterações de playlists por operação, com uma tela de conciliação. Preservar a intenção de retroceder.
- Se o Android encerrar a reprodução com a tela bloqueada mesmo depois dos ajustes de economia de bateria, avaliar Capacitor com um serviço de reprodução nativo baseado em Media3. Manter o domínio, a biblioteca e a autorização separada. Testar Android Auto e fones sem obrigar o usuário a abandonar a PWA.
- Antes de escalar a infraestrutura ou mudar de plano, comparar os registros de consumo com as cotas oficiais. Nenhuma destas melhorias depende de contratar um serviço agora.
