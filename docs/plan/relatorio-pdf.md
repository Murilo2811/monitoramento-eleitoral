# Plano — Relatório geral em PDF para o partido

Promove o requisito **C3** (`docs/SPEC.md` § 6.3, "Exportação em PDF do resumo
semanal") de COULD para trabalho planejado, e amplia em dois eixos: não é só o
resumo semanal, é o panorama do que o painel exibe; e o período **não é fixo em
7 dias**, quem gera escolhe.

## Destinatário: os responsáveis pela campanha no partido

Confirmado pelo usuário. Isso é público que **decide alocação de recurso**, não
militância. Três consequências de projeto:

1. **O documento é franco sobre o que está ruim.** Relatório que só mostra o que
   deu certo é como uma campanha perde discussão de orçamento — a direção
   descobre o problema pela urna. Queda entra com o mesmo destaque que subida.
2. **O denominador da disputa é obrigatório em toda posição relativa.** Esta é
   exatamente a audiência que lê "à frente de 3 dos 5 monitorados" como "à
   frente", sem perguntar quantos candidatos disputam a cadeira. O número de
   `campanha.total_candidatos_disputa` anda colado a qualquer colocação.
3. **A régua de comparação aparece escrita.** Quem está na faixa de porte
   comparável, quem ficou de fora e por quê. Sem isso, o leitor supõe que o
   ranking cobre a disputa inteira.

## Por que um documento é diferente da tela

O painel é War Room: ao vivo, interativo, para a coordenação. O PDF **sai do
sistema e não volta**. Não tem RLS, não expira, não tem expurgo, e não dá para
saber quem encaminhou para quem. Toda decisão abaixo sai dessa diferença.

## Decisão técnica: impressão nativa do navegador, sem biblioteca

O relatório é uma página (`web/relatorio.html`) com folha de estilo A4. Quem
gera abre, escolhe o período e manda imprimir → "Salvar como PDF".

**O que ganhamos:** zero dependência nova, zero custo de servidor, texto
vetorial (dá para buscar e copiar dentro do PDF), e o número impresso é
exatamente o número da tela porque vem da mesma consulta e do mesmo CSS.

**O que perdemos:** um passo manual (Ctrl+P). Não é operação de terminal, cabe
na restrição de "zero terminal no dia a dia".

**Se fosse do outro jeito:** com `jsPDF`/`html2canvas` o relatório vira imagem —
texto não selecionável, arquivo grande, ~1 MB de biblioteca carregada por quem
só quer ver o painel. Com Chromium no servidor (Puppeteer) teríamos custo de
execução, cold start de segundos, e seria preciso levar a sessão do usuário para
o servidor gerar a página autenticada: mais superfície de segurança em troca de
nada que o Ctrl+P já não resolva.

## Decisão técnica: período vira parâmetro no SQL, não filtro no JavaScript

Hoje a janela está gravada dentro das views: `v_normalized_ranking` e
`v_share_of_voice` filtram `published_at > now() - interval '7 days'`,
`v_rendimento_por_formato` usa 90 dias. Não existe como escolher período sem
mexer nisso.

E há um problema mais fundo. `v_post_latest` devolve a **última** medição de
cada post. Um relatório de agosto gerado em setembro, filtrando só por data de
publicação, mostraria os números de setembro nos posts de agosto — o histórico
apagado pela própria consulta que deveria lê-lo. Período num banco append-only
significa "a medição como ela estava no fim do período", não "a medição de hoje
de um post antigo".

**A decisão:** a lógica de janela vira função SQL com `(inicio, fim)`, e as
views atuais continuam existindo como invólucro chamando a função com o padrão
de hoje. O painel não muda uma linha; o relatório chama a função com as datas do
usuário.

**Por que não filtrar no JavaScript:** aquelas views gastam mais linhas se
*recusando* a comparar do que comparando — faixa de porte, `motivo_sem_share`,
`contas_fora_do_calculo`. Reimplementar isso no relatório criaria uma segunda
definição de "quando não dá para comparar", e as duas divergiriam no primeiro
caso de borda. A regra de comparabilidade (invariante 12) mora em um lugar só.

## Regra dura deste plano: o PDF não carrega palavra de eleitor

As invariantes 5 e 10 dizem que o @ de comentarista nunca é gravado e que texto
escrito por eleitor vive no máximo 7 dias na `comment_queue`. Um PDF não expira
sozinho. Se o relatório levar os "Top 5 comentários" que o painel exibe, esse
texto passa a existir para sempre, fora do banco, encaminhado sem controle — o
oposto exato do que a invariante 10 protege.

O relatório leva **só o agregado**: proporções de sentimento, temas, contagem.
Nenhuma citação, nenhum @, nenhum print de comentário. O comentário original
continua a um clique — no painel, para quem tem login.

---

## Step 1 — Migração 0016: período como parâmetro

**Intenção:** criar `supabase/migrations/0016_periodo_parametrizado.sql`.
Extrair a lógica de `v_normalized_ranking`, `v_share_of_voice` e
`v_rendimento_por_formato` para funções `f_*(inicio timestamptz, fim
timestamptz)`, e acrescentar `f_post_latest(ate timestamptz)` — última medição
de cada post com `collected_at <= ate`. As views existentes são recriadas como
invólucro chamando as funções com a janela de hoje (7 e 90 dias), preservando
nome e colunas. Nenhuma tabela é alterada e nenhuma medição é tocada.

**Aceite:**
- As views mantêm nome, colunas e resultado idênticos ao de antes da migração —
  `index.html` não muda uma linha.
- `f_post_latest(t)` devolve a medição vigente em `t`, não a atual: relatório de
  período passado reproduz o número daquela época, inclusive para post com
  `removed_at` posterior (inv. 1 e 9).
- Teste em `supabase/migrations/0016_periodo_parametrizado.test.mjs` no padrão
  pglite do `0015`, incluído no `npm test`.

**Fora de escopo:** qualquer alteração de tabela; mudar a lógica de
comparabilidade das views.

---

## Step 2 — Pacote de dados do relatório

**Intenção:** criar em `web/logic-relatorio.js` uma função pura que recebe as
linhas das funções do Step 1, já filtradas pelo período, mais saúde da coleta,
sentimento e regional, e devolve a estrutura do relatório: período coberto,
veredito, blocos presentes e blocos ausentes com o motivo. Reaproveita
`calcularTermometroExecutivo`, `agruparPorComparabilidade`,
`resumirDesempenhoDePosts`, `montarShareOfVoice`, `montarRendimentoPorFormato` e
`modoDaTela` de `logic-tela.js` — nenhuma métrica é recalculada aqui.

**Aceite:**
- Cada bloco sai como `{ presente: true, dados }` ou
  `{ presente: false, motivo }` — nunca um zero de preenchimento (inv. 2, 7, 13).
- Período pedido maior que a série existente sai declarado ("série começa em X"),
  nunca como janela cheia com dado parcial dentro.
- Conta fora da faixa de porte vira linha de referência rotulada, nunca linha do
  ranking (inv. 12); toda posição relativa carrega
  `total_candidatos_disputa`.
- Testes em `web/logic-relatorio.test.mjs` entram no `npm test`.

**Fora de escopo:** qualquer HTML ou CSS; consulta ao banco.

---

## Step 3 — Página, seletor de período e folha A4

**Intenção:** criar `web/relatorio.html` — rota autenticada com seletor de
período (início e fim, com atalhos de 7, 15 e 30 dias), que consulta as funções
do Step 1 em paralelo, chama o pacote do Step 2 e renderiza para papel: capa com
campanha, cargo, território, período coberto, horário de geração e horário da
última coleta por rede. O CSS vive em `web/relatorio.css` com
`@page { size: A4 }` e quebra de página controlada por bloco.

**Aceite:**
- As datas escolhidas são interpretadas em America/Sao_Paulo e convertidas para
  UTC na consulta; o rodapé confere que o período impresso é o pedido (inv. 4).
- O seletor não aceita data anterior ao início da série nem fim no futuro.
- Imprime em modo claro qualquer que seja o tema, e nenhum bloco é cortado no
  meio por quebra de página.

**Fora de escopo:** narrativa gerada por IA; botão de acesso no painel.

---

## Step 4 — Ausência declarada, franqueza e ressalvas

**Intenção:** implementar a renderização dos blocos ausentes e o rodapé fixo de
ressalvas. Bloco sem dado suficiente não vira vazio nem zero: aparece uma linha
nomeando o que falta ("Sentimento: não configurado", "Regional: abaixo do piso
de 30 comentários com sinal", "Fatia da conversa: sozinho na faixa comparável").
Queda de desempenho recebe o mesmo destaque visual que alta — o documento vai
para quem decide orçamento, e maquiar é o modo mais caro de errar. O rodapé
repete sempre: sentimento é indicativo; geografia é pista enviesada por
construção e sem margem de erro mensurável; compartilhamento público só existe
no TikTok e nas demais a mobilização é aproximada por comentários; e o
denominador da disputa ao lado de qualquer posição relativa.

**Aceite:**
- Nenhum caminho de renderização produz `0` para ausência de dado (inv. 2, 7, 13).
- Falha de consulta de uma rede não derruba o relatório das outras (M10) — a
  rede que falhou aparece nomeada como não coletada, com a data da última coleta
  bem-sucedida.
- As quatro ressalvas saem em todo relatório, não condicionalmente.

**Fora de escopo:** mudar o texto das ressalvas já usado no painel.

---

## Step 5 — Narrativa gerada por IA, sem texto de eleitor

**Intenção:** acrescentar o parágrafo de leitura do período, usando o
`ai-service.js` existente e a chave configurada pelo operador. A entrada do
modelo é o agregado do Step 2 — números e proporções. Nenhum comentário, nenhum
@, nenhuma citação entra no prompt nem sai no PDF. Sem chave configurada, o
bloco não é renderizado e o sumário registra "leitura do período: IA não
configurada" — nunca texto genérico de preenchimento.

**Aceite:**
- O corpo enviado ao provedor não contém nenhum texto de comentário nem
  identificador de autor (inv. 5, 10).
- A chave de IA não aparece no HTML gerado, no PDF, nem em log de console.
- Com IA desligada o relatório gera normalmente, com o bloco declarado ausente.

**Fora de escopo:** painel de administração da chave de IA (Fase 2).

---

## Step 6 — Acesso pelo painel e verificação ponta a ponta

**Intenção:** colocar no painel o acesso ao relatório (nova aba, período
corrente pré-preenchido) e escrever a verificação com Playwright, já
dependência de desenvolvimento: abrir a rota autenticada, gerar o PDF com
`page.pdf()` e inspecionar o conteúdo, inclusive para um período histórico.

**Aceite:**
- O PDF traz capa, veredito, ranking, conteúdos e saúde da coleta, ou a
  declaração de ausência de cada um.
- Um relatório de período passado reproduz os números daquela época, não os de
  hoje.
- O teste falha se qualquer texto de comentário aparecer no PDF; roda por
  `npm test` sem passo manual.

**Fora de escopo:** envio automático do PDF por e-mail.

---

## Step 7 — Atualizar a documentação

**Intenção:** mover C3 de COULD para requisito implementado em `docs/SPEC.md`,
registrar em `CLAUDE.md` as decisões fechadas "relatório em PDF por impressão
nativa, sem biblioteca" e "janela de tempo é parâmetro no SQL, nunca filtro no
JavaScript", mais a regra "PDF não carrega texto de eleitor" junto às
invariantes 5 e 10, e anotar em `docs/SPEC.md` § 10 que o relatório distribuído
é agregado anonimizado — compatível com a retenção de 02/01/2027.

**Aceite:**
- `docs/SPEC.md` § 6.3 não lista mais C3 como pendente.
- `CLAUDE.md` registra as duas decisões e a regra do texto de eleitor.
- Nenhuma outra seção da spec fica contradizendo o novo comportamento.

**Fora de escopo:** reescrever seções da spec não relacionadas ao relatório.
