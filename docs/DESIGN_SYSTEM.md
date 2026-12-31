# Sistema visual

O MyCasts dá prioridade ao que está tocando. Capa, título, nome do programa e tempo que falta formam a primeira leitura. A tela inicial abre em **Continuar ouvindo** quando existe um episódio em andamento. Cada seção depende de dados reais do acervo.

## Direção e marca

A referência de composição é a biblioteca de mídia anterior ao Liquid Glass. A navegação usa superfícies opacas, listas separadas por linhas finas, ícones sóbrios e um único destaque em vermelho. Não há material gráfico da Apple. O desenho próprio do M usa hastes com terminais redondos e duas pequenas barras laterais. O símbolo e as assinaturas estão em [public/brand](../public/brand). O manifesto fornece ícones comuns e mascaráveis de 192 e 512 pixels. Há variantes de 32 e 180 pixels para navegador e tela inicial.

As 12 capas fictícias são originais e ficam em [public/demo](../public/demo), com versões de 128, 400 e 800 pixels. No acervo privado, o app aceita JPEG, PNG e WebP. A miniatura usa recorte quadrado central sem deformar a imagem. A mídia original continua intacta. Se a imagem falhar, as iniciais e uma cor estável identificam o programa.

## Cores

| Variável | Claro | Escuro | Aplicação |
| --- | --- | --- | --- |
| `--bg` | `#ffffff` | `#0c0c0e` | Conteúdo |
| `--surface` | `#f6f6f8` | `#141416` | Navegação |
| `--panel` | `#ffffff` | `#1e1e21` | Menus e diálogos |
| `--fg` | `#18181a` | `#fafafa` | Texto principal |
| `--muted` | `#69696f` | `#ababaf` | Metadados |
| `--accent` | `#ca153b` | `#ff5471` | Links e controles |
| `--pink` | `#f32548` | `#ff375f` | Marca e progresso |
| `--active` | `#ffe7ec` | `#401e29` | Seleção |
| `--player` | `#fbfbfc` | `#19191c` | Barra de reprodução |

Os tons de texto foram ajustados com base na verificação de contraste. Claro, escuro e preferência do sistema usam as mesmas variáveis de [globals.css](../src/app/globals.css). A aparência escolhida tem uma cópia local para evitar piscar em outra cor ao abrir.

## Tipografia e estrutura

A família Inter Variable fica no pacote. As fontes de sistema servem de alternativa. O corpo usa 15 px e entrelinha de 1,45. O título de página tem 35 px no computador e 32 px no celular. O título de seção tem 23 e 21 px, respectivamente. Em telas muito estreitas, o título principal pode encolher. Títulos extensos têm espaço adicional nos detalhes.

- **Computador** — barra lateral de 226 a 255 px no tamanho de referência, recolhível. O player ocupa 92 px na base. As prateleiras usam cinco colunas principais e seis compactas em 1440 px. O centro cresce até sete colunas principais em monitores largos.
- **Tablet** — de 761 a 1023 px, barra estreita com ícones, prateleiras de três itens principais e controles priorizados. Abaixo desse intervalo, o espaço horizontal define a navegação inferior.
- **Celular** — até 760 px, cinco destinos fixos e um miniplayer acima da barra. A próxima capa aparece na borda para indicar a rolagem horizontal. O player expandido deixa as ações essenciais ao alcance do polegar. Em paisagem com pouca altura, capa e comandos usam o espaço lateral.
- **Ações** — menus por botão, clique secundário ou toque longo. Ações em lote ficam junto à seleção. Diálogos de confirmação informam o que será removido e o que permanecerá no Drive. O movimento dura cerca de 160 a 240 ms e respeita `prefers-reduced-motion`.

## Critérios de revisão

1. Conferir alinhamento de capa, título e botão de opções em 360, 390, 768, 1440 e 2560 px. Revisar também os tamanhos intermediários da [matriz de testes](TESTING.md).
2. Confirmar que o usuário alcança a última linha acima do player e que apenas as prateleiras previstas se deslocam na horizontal.
3. Conferir por teclado o foco, os atalhos, a ordem de tabulação e o retorno do diálogo. Manter texto e nome acessível coerentes. Uma cor sozinha nunca deve explicar uma falha ou um download.
4. Comparar os temas com capas claras, escuras, ausentes e títulos longos em português. Revisar também acervo vazio, perda de conexão e erros de autorização.
5. Rodar axe e inspecionar as capturas reais. O resultado automatizado cobre as regras e páginas testadas. Leitores de tela, gestos e toques em aparelhos reais continuam na lista de validação.
