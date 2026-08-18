# Cadência — treino por frases ao piano

Aplicação web (PWA) pensada para telemóvel que aplica a lógica do HIIT ao estudo de
piano: em vez de tocar a peça toda de fio a pavio, o aluno divide o estudo em
**frases**, cada uma com o seu tempo, intercaladas com **descansos**.

Não tem servidor nem base de dados — é HTML, CSS e JavaScript. Tudo o que o aluno
cria fica guardado no próprio telemóvel (`localStorage`).

## O que faz

- **Treinos por blocos.** Cada bloco tem nome ("Frase A — mão direita"), tipo
  (frase ou descanso), duração e número de repetições. O treino inteiro pode
  repetir-se até 10 voltas.
- **Biblioteca.** Vários treinos guardados, prontos a usar em cada sessão.
- **Cronómetro grande.** Anel de progresso, nome da frase, o que vem a seguir,
  tempo decorrido e tempo que falta na sessão. Pausar, saltar e voltar atrás.
- **Sinais sonoros e vibração.** Contagem nos últimos 3 segundos, som próprio na
  mudança para frase (dois toques a subir) e para descanso (um toque grave), e um
  arpejo no fim. Dá para estudar sem olhar para o ecrã.
- **Ecrã sempre ligado** durante o treino (onde o navegador suporta Wake Lock).
- **Histórico.** Sessões concluídas ou interrompidas, tempo total a tocar, e o
  acumulado por frase — útil para ver que passagem tem levado mais trabalho.
- **Funciona offline** e instala-se no ecrã principal do telemóvel.
- **Escuro ou claro**, a seguir o tema do telemóvel ou à escolha nas definições.

## Usar no telemóvel

1. Publica a pasta (ver abaixo) e abre o endereço no telemóvel.
2. No Safari: *Partilhar → Adicionar ao ecrã principal*. No Chrome Android:
   *menu → Instalar aplicação*.
3. A partir daí abre como uma app, em ecrã inteiro e sem rede.

O primeiro som só toca depois do primeiro toque no ecrã — é uma regra dos
navegadores em telemóvel, e começar um treino já conta como esse toque.

## Correr localmente

```bash
cd cadencia
python3 -m http.server 8000
# abrir http://localhost:8000
```

Serve por HTTP (não abrir o ficheiro directamente com `file://`), senão o service
worker e a instalação como app não funcionam.

## Publicar

Cada push para `main` publica o site em
<https://nunonamorado.github.io/cadencia/> através do workflow
`.github/workflows/pages.yml`.

### Como chegam as atualizações a quem já instalou

O workflow carimba o SHA do commit no `sw.js` antes de publicar, por isso cada
deploy tem a sua cache (`cadencia-<sha>`). O service worker novo apaga as caches
antigas, avisa a página, e a app mostra um botão **Nova versão · Atualizar** que
recarrega quando o aluno tocar nele.

O aviso nunca aparece durante um treino — ficaria por cima do cronómetro e um
recarregamento a meio perdia a sessão. Espera pelo fim.

Sem isto, os ficheiros ficariam presos à primeira versão que o telemóvel guardou.

## Estrutura

| Ficheiro | O que tem |
| --- | --- |
| `index.html` | Os cinco ecrãs: biblioteca, editor, cronómetro, resumo e histórico |
| `styles.css` | Paleta (ébano, marfim, latão), temas claro/escuro e layout |
| `app.js` | Armazenamento, editor, motor do cronómetro, sons e histórico |
| `sw.js` | Service worker: cache do essencial para funcionar offline |
| `manifest.webmanifest` | Instalação como app |
| `icons/` | Ícone em SVG e PNG (192/512) |

### Onde ficam os dados

| Chave (`localStorage`) | Conteúdo |
| --- | --- |
| `cadencia.routines.v1` | Treinos guardados |
| `cadencia.history.v1` | Últimas 200 sessões |
| `cadencia.settings.v1` | Som, vibração, ecrã ligado, preparação e tema |

Como os dados vivem no navegador, limpar os dados do site apaga os treinos, e cada
telemóvel tem a sua própria biblioteca.

### O motor do cronómetro

Cada bloco guarda o instante em que acaba (`Date.now() + duração`) em vez de somar
intervalos. Se o telemóvel bloquear o ecrã ou o navegador suspender a página, a app
recupera ao voltar: percorre os blocos que passaram entretanto e continua no bloco
certo, com o tempo certo. O tempo por frase é contado à parte, para o histórico
continuar fiel mesmo quando se salta ou se volta atrás.
