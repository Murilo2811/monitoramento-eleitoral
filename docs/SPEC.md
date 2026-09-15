# Spec — Monitor de Engajamento Eleitoral

**Versão:** 1.1
**Data:** 08/09/2026
**Responsável técnico:** Claude
**Eleição (1º turno):** 04/10/2026
**Status:** validada. Contexto revisado — ver § 0.

---

## 0. Revisão 1.1 — o que mudou e por quê

A versão 1.0 foi escrita assumindo uma campanha contratada, com prazo de 5 dias e
orçamento aprovado. **Nenhuma das três coisas é verdade.** Este sistema é hoje uma peça
de venda: existe para conquistar o cliente, não para servir um que já existe.

Isso muda menos do que parece na arquitetura e muda tudo na priorização. As nove mudanças:

| # | Mudança | Onde | Motivo |
|---|---|---|---|
| 1 | **O § 14 não bloqueia mais a implementação** | § 14 | A Fase 0 inteira roda sem nenhum dado do cliente. Só o cadastro depende dele. |
| 2 | **§ 13 reescrito — erro meu** | § 13 | Eu afirmei que o plano gratuito da Apify não sustenta coleta agendada. **É falso:** ele permite até 100 agendamentos. O item de USD 39 sai do orçamento. |
| 3 | **YouTube sai da Apify** | § 4.1, § 5.1 | API oficial do YouTube: gratuita, sem credencial da conta, mais confiável que scraper. |
| 4 | **Teto travado em USD 5/mês** | § 13, M12 | Custo real da demo: ~USD 4,65. Cabe no crédito gratuito. |
| 5 | **Multi-cliente: um banco por campanha** | § 2.6, § 4.2 | Substitui "multi-tenant fora de escopo" por uma estratégia explícita. |
| 6 | **Alerta por e-mail, não WhatsApp** | § 6.1 M9, § 9 | A API de negócios da Meta exige CNPJ verificado e dias de aprovação. |
| 7 | **Post removido congela a série** | § 5.1, § 5.2 | Buraco da 1.0. Sem isso, a semana em que a campanha apaga um post melhora sozinha. |
| 8 | **Texto de comentário nunca persiste** | § 5.1, § 10 | Fila com validade de 7 dias. O banco não guarda uma palavra escrita por eleitor. |
| 9 | **§ 6.1.1 validado como escrito** | § 6.1.1 | Deixa de ser proposta. É a definição de sucesso adotada. |

### 0.1 Correção de 15/09/2026 — frequência de coleta e preço medido

Três afirmações desta spec estavam erradas, e só apareceram quando a coleta de fato ligou.

| # | O que dizia | O que é verdade |
|---|---|---|
| 1 | M3: posts com menos de 24h coletados **a cada hora** | Custaria ~USD 29/mês, seis vezes o teto. Adotado: **3×/dia**. O § 13 já dizia "a cada 3h" — a spec se contradizia, e a implementação seguia o número mais barato dos dois sem dizer por quê. |
| 2 | § 7: latência de **90 minutos** para post recente | Era derivada da coleta horária que o orçamento não paga. Real: **10 horas**. |
| 3 | § 13: Instagram a **USD 0,001 por post** | Preço de loja, de um ator que não é o que usamos. Medido no ator real: **USD 0,013–0,032 por disparo**, dominado por tempo de máquina, não por número de posts. |

O erro de fundo é o mesmo nos três: **frequência prometida sem a conta do custo ao lado.**
O que estava certo e continua: a camada por idade do post, que é o que faz o teto caber —
o que mudou foi só o número de pontos na camada mais nova.

Mudança de arquitetura que veio junto (§ 2.5): quem *dispara* Instagram e TikTok passou a
ser o `pg_cron` do Supabase, porque o agendamento da Apify guardava a lista de contas
dentro dele e ignorava conta cadastrada depois. Quem *coleta* continua sendo a Apify.

---

## 1. Suposições — confirme ou corrija

Estas são afirmações que estou tratando como verdadeiras porque não tive resposta.
Se alguma estiver errada, a spec muda. Marquei o impacto de cada uma.

| # | Suposição | Impacto se estiver errada |
|---|---|---|
| S1 | Deputado federal não tem 2º turno. O sistema tem valor até 04/10/2026 e depois vira arquivo. | Muda o plano de retenção de dados, não a arquitetura. **Baixo.** |
| S2 | É uma candidatura única, não uma coligação com vários candidatos no mesmo painel. | Se forem vários, o modelo de dados já suporta, mas o painel precisa de mais uma camada de navegação. **Médio.** |
| S3 | Ninguém da equipe abre terminal ou edita arquivo. Trocar concorrente ou termo monitorado é feito por mim, por enquanto. | Se a equipe precisar autonomia, entra uma tela de configuração — 1 dia de trabalho. **Médio.** |
| S4 | Não existe histórico coletado. A série temporal começa no dia 1. | Nenhum. Já é o pior caso. |
| S5 | Volume alto de publicação (>20 posts/dia somando as redes). | Se for muito menor, sobra orçamento e a coleta fica mais densa. **Baixo — assumi o cenário caro.** |
| S6 | ~~Orçamento apertado (USD 50 total).~~ **Revisado na 1.1:** teto de USD 5/mês, dentro do crédito gratuito da Apify. | Resolvido. Ver § 13. |
| S7 | Acesso administrativo às contas não vai acontecer antes da eleição. | Se acontecer, a Fase 3 é ativada sem reescrever nada. **Baixo, por desenho.** |
| S8 | Não existe site próprio nem operação de links organizada. | Medição de WhatsApp por UTM sai do MVP (§ 4.2). **Baixo.** |
| S9 | ~~"Semana boa" ainda não foi definida.~~ **Resolvido na 1.1:** § 6.1.1 validado. | Nenhum. |
| S10 | Este sistema é peça de venda, não entrega contratada. As contas monitoradas são de deputados federais reais, escolhidos para se parecerem com o prospect. | Se um cliente fechar, troco o cadastro — é editar linhas numa tabela. **Baixo, por desenho.** |
| S11 | Não há data de apresentação marcada. A coleta começa antes do painel ficar pronto, para que o histórico exista quando a data for marcada. | Se a data for em menos de 8 dias, a tela principal não tem semana anterior para comparar e o bloco de veredito aparece esmaecido. **Alto se acontecer.** |

---

## 2. Onde eu discordo do briefing

O briefing pediu discordância explícita. Aqui está.

### 2.1 Cortar X e Facebook do MVP — entram só na Fase 2

**O briefing coloca cinco redes no escopo do MVP. Eu entrego três: Instagram, TikTok e YouTube.**

Por quê: o YouTube tem API oficial gratuita e estável. Instagram e TikTok têm coletores públicos maduros e testados. X (Twitter) fechou o acesso público e a coleta hoje é cara e frágil; Facebook o próprio briefing já reconhece como instável.

O que ganhamos: três redes funcionando bem em 5 dias, com dados em que a coordenação pode confiar.

O que perdemos: dois canais no primeiro painel.

O que aconteceria do outro jeito: cinco coletores meia-boca, dois deles quebrando toda semana, e a equipe perdendo confiança no painel inteiro por causa dos dois piores. Painel em que ninguém confia é painel que ninguém abre — e aí perdemos os cinco, não os dois.

X e Facebook entram na Fase 2 (dias 6–10), se o orçamento e a estabilidade permitirem, e são marcados no painel como "fonte instável".

### 2.2 A Decisão 8 do briefing (senha do Vercel) tem um buraco de segurança

O briefing combina duas coisas que não podem coexistir:

- **Decisão 7:** o frontend lê o Supabase diretamente com uma chave pública embutida na página.
- **Decisão 8:** a proteção é a senha nativa do Vercel.

O problema: a senha do Vercel protege a **página**. Ela não protege o **banco**. A chave de leitura fica visível no código da página para quem souber onde olhar, e com ela qualquer pessoa lê o banco inteiro por fora do painel — inclusive comentários de eleitores e a análise de sentimento sobre eles. Numa campanha, esse vazamento não é um incidente técnico, é uma manchete.

Há ainda um problema de custo: a proteção por senha do Vercel não está no plano gratuito, e o valor do complemento é alto o suficiente para inviabilizar o orçamento sozinho.

**O que eu faço em vez disso:** login com e-mail e senha usando o Supabase Auth, com as contas **criadas por mim à mão** — 5 a 8 pessoas. Sem tela de cadastro, sem recuperação de senha, sem hierarquia de permissões. As regras de acesso do banco liberam leitura apenas para quem está logado.

Isso preserva integralmente a intenção da Decisão 8 — não construir um sistema de contas — mas fecha o banco. Custo: zero. Trabalho: cerca de duas horas, contra os "dias" que o briefing temia.

### 2.3 A amostragem de comentários não deve ser aleatória

Concordo com a Decisão 6 (classificação por LLM com rubrica, temas além de polaridade, comentário original a um clique). Mudo só a amostragem.

Amostra aleatória gasta orçamento medindo o que já é morno. O que a campanha precisa saber está nos extremos: o post que explodiu e o post que virou alvo.

**Amostragem estratificada:** todos os comentários dos posts do topo (maior engajamento e maior taxa de comentário por visualização) + amostra menor do restante + todos os comentários de qualquer post cuja proporção de comentários por curtida disparar em relação à média — que é a assinatura de um post sendo atacado.

Mesmo custo. Muito mais sinal.

### 2.4 A exigência de geografia não tem como ser cumprida com dados públicos — e preciso ser franco sobre isso

O briefing diz, corretamente, que geografia importa mais que volume para deputado federal. Concordo com o princípio e não consigo entregá-lo com honestidade nesta fase.

Instagram, TikTok e YouTube **não expõem publicamente a localização da audiência**. Esse dado só existe dentro das contas oficiais (Instagram Insights, YouTube Analytics). Sem o acesso administrativo, ele não existe para nós.

O que dá para fazer, e que vou fazer, é um **indicador direcional a partir dos comentários**: o LLM que já lê cada comentário extrai qualquer sinal geográfico explícito (menção a cidade, bairro, evento local, regionalismo). Isso produz uma frase do tipo "de 340 comentários analisados, 41 trazem sinal geográfico; destes, 78% apontam para o estado".

**Margem de erro: não mensurável.** A amostra é enviesada por construção — quem comenta mencionando a própria cidade não representa quem só assiste. O painel vai apresentar isso como pista, nunca como percentual de audiência, e com o aviso escrito na tela.

Geografia de verdade é Fase 3, e depende da campanha liberar as contas.

### 2.5 O agendamento deve ficar na Apify, não no Supabase

Refinamento da Decisão 7, na mesma direção que ela aponta.

O briefing sugere agendar a coleta por funções do Supabase. Funciona, mas as funções do Supabase têm limite de tempo de execução curto, e uma coleta da Apify leva minutos. A função morreria no meio, esperando.

**O desenho correto:** a Apify agenda e executa a coleta — é o que ela faz, já estamos pagando por isso, e o agendador dela é confiável. Quando termina, ela avisa uma função do Supabase, que só recebe o resultado e grava: trabalho de segundos.

Mesmo número de peças de infraestrutura, cada uma fazendo o que faz bem. Nenhum servidor próprio, como o briefing exige.

**Correção de 15/09/2026 — quem *dispara* voltou para o Supabase; quem *coleta* continua
na Apify.** O agendamento da Apify guarda a lista de contas dentro dele, escrita à mão no
dia em que foi criado. Com isso, cadastrar uma conta nova no painel não a colocava na
coleta, e o defeito é silencioso: a conta simplesmente não teria série, e "sem dados" na
tela pareceria a conta não ter movimento. Desde a migração 0021 quem agenda é o `pg_cron`
— o mesmo que já agenda o YouTube desde a 0002 —, chamando a função `dispatch-apify`, que
lê as contas do banco a cada execução.

Isso **não** reabre a objeção acima, e a distinção é a coisa toda: a função só *dispara* o
ator e devolve em cerca de um segundo. Quem fica os minutos raspando é a Apify, e quem
grava o resultado continua sendo o webhook. Nenhuma função do Supabase espera scraping
terminar, que era o problema real.

Efeito colateral aceito: sem agendamentos na Apify, o desligamento por teto do M12 (que
desligava agendamentos pelo `APIFY_SCHEDULE_IDS`) fica sem alvo. A trava não se perde —
melhora de lugar. O `dispatch-apify` consulta `budget_stage()` **antes** de disparar,
então o gasto deixa de acontecer, em vez de ser interrompido depois de o crédito já ter
saído.

### 2.6 Onde eu discordo de mim mesmo (novo na 1.1)

Três coisas que eu escrevi na versão 1.0 e que estavam erradas.

**a) "O plano gratuito da Apify não sustenta coleta agendada."** É falso. A documentação
da Apify mostra o plano gratuito com `maxScheduleCount: 100` — cem agendamentos. Essa
frase sustentava sozinha o item de USD 39 do orçamento, e o orçamento inteiro estava
errado por causa dela. Ver § 13.

**b) O YouTube não deveria passar pela Apify.** A API oficial do YouTube (Data API v3) é
gratuita até 10.000 unidades por dia, contra o nosso consumo de cerca de 200, e **não
exige credencial da conta do candidato** — só uma chave de projeto, que é nossa. Um
scraper de YouTube custa dinheiro, quebra quando a página muda, e entrega menos dado que
a API pública. Eu classifiquei coleta pública e API oficial como se fossem a mesma
categoria de dificuldade; não são. Só Instagram e TikTok precisam de scraper.

**c) O § 14 não bloqueia a implementação.** Eu escrevi que sem o @ do candidato a coleta
não começa. Não é verdade: o esquema, a função de gravação, a trava de orçamento e o
coletor de YouTube não dependem de saber quem é o candidato. O que o § 14 bloqueia é o
*cadastro*, que é a última coisa a entrar. A consequência prática é grande: a Fase 0
começa hoje.

### 2.7 Multi-cliente: um banco por campanha (novo na 1.1)

A versão 1.0 cortou multi-tenant do escopo. Estava certo para um cliente contratado e
errado para uma peça de venda: se a demo funcionar, o segundo cliente chega antes de
haver tempo de reescrever.

E o modelo de dados da 1.0 **quebra** com dois clientes no mesmo banco: a coluna `role`
marca uma conta como `proprio` — próprio de quem, se houver duas campanhas?

**A decisão:** cada cliente ganha um projeto Supabase próprio. Mesmo esquema, mesmo
código, dados fisicamente separados. Clonar leva cerca de vinte minutos.

O que ganhamos: é impossível uma campanha ver o painel de outra. Numa eleição, duas
campanhas rivais compartilhando banco não é risco de bug, é risco de processo — e nenhuma
regra de acesso por linha me deixaria dormir tranquilo com isso.

O que perdemos: a partir do terceiro cliente vira trabalho manual repetido, e aí sim vale
construir multi-tenant de verdade — com receita pagando por ele.

O que aconteceria do outro jeito: dois a três dias gastos agora em escopo por campanha,
regras de acesso por linha e tela de seleção de cliente, para resolver um problema que
ainda não existe, criando o único bug capaz de acabar com o negócio.

---

## 3. Problema e usuários

### O problema

Uma campanha para deputado federal publica conteúdo em várias redes e não sabe, de forma tempestiva e comparável, o que está funcionando. As decisões de conteúdo dos próximos dias estão sendo tomadas por impressão — e faltam 26 dias.

### A pergunta que o produto responde

> "O que publicamos está performando, como isso se compara com os concorrentes da mesma disputa, e onde devemos concentrar esforço nos próximos dias?"

### Usuários

| Usuário | Contexto de uso | O que precisa |
|---|---|---|
| **Coordenação de campanha** | Celular, 30 a 60 segundos, entre compromissos | Um veredito: a semana foi boa ou ruim, e por quê |
| **Equipe de conteúdo** | Desktop ou celular, alguns minutos, diariamente | Qual formato e qual tema estão rendendo; o que o concorrente fez que funcionou |
| **Operador (não técnico)** | Uma olhada por dia | Se a coleta está saudável; se não estiver, para quem ligar |

Nenhum deles é técnico. Nenhum deles vai ler um manual.

### Não-usuários

O candidato. O painel não é feito para ele. Se ele abrir, deve entender — mas as decisões de projeto são tomadas para a coordenação.

---

## 4. Escopo

### 4.1 Dentro

**Coleta pública de métricas** — Fase 1: Instagram, TikTok, YouTube. Fase 2: X, Facebook.

| Rede | Métricas por post | Métricas de perfil | Fase |
|---|---|---|---|
| Instagram | curtidas, comentários, visualizações (Reels), legenda, hashtags | seguidores | 1 |
| TikTok | visualizações, curtidas, comentários, **compartilhamentos** | seguidores | 1 |
| YouTube | visualizações, curtidas, comentários | inscritos | 1 |
| X | curtidas, reposts, respostas, visualizações | seguidores | 2 |
| Facebook | reações, comentários | seguidores da página | 2 |

**Como cada rede é coletada (revisado na 1.1):** Instagram e TikTok por scraper na Apify,
pagos por resultado. **YouTube pela API oficial do Google — gratuita, e sem nenhuma
credencial da conta do candidato.** Isso não é uma antecipação da Fase 3: a API pública do
YouTube entrega métricas de vídeo público a qualquer pessoa com uma chave de projeto. O que
depende da conta são os dados de audiência (geografia, retenção), e esses continuam na
Fase 3.

- Benchmark contra 3 a 5 concorrentes, cada um classificado como **par**, **líder** ou **mesmo eleitor**
- Share of voice normalizado dentro do conjunto monitorado
- Análise de menções: volume, temas recorrentes, sentimento indicativo
- Biblioteca de Anúncios da Meta: presença e volume de anúncios ativos dos concorrentes
- Painel de saúde da coleta na tela principal
- Alerta de falha por WhatsApp e faixa no painel
- Trava de orçamento no código

### 4.2 Fora, explicitamente

- Publicação ou agendamento de posts
- Gestão ou criação de anúncios
- Aplicativo mobile nativo
- Multi-tenant ou hierarquia de permissões — **substituído na 1.1 por um banco por cliente, ver § 2.7**
- Métricas diretas de WhatsApp
- **Medição indireta de WhatsApp por UTM** — cortada do MVP. Depende de um site e de um processo de geração de links que não existem hoje (S8). Especificada na Fase 4; se surgir um site, são cerca de 4 horas de trabalho.
- Qualquer coleta de dado pessoal além do publicamente visível
- Stories do Instagram — não são acessíveis publicamente e expiram em 24h
- Métricas de audiência por geografia, idade ou gênero — não existem publicamente (§ 2.4)

---

## 5. Modelo de dados

O princípio central, herdado da Decisão 1 do briefing e que eu endosso sem ressalva:
**o que é fato sobre o conteúdo fica numa tabela; o que é medição fica em outra, e medição nunca é sobrescrita.**

### 5.1 Tabelas

**`monitored_accounts`** — quem estamos monitorando

```
id, network, handle, display_name,
role          -- 'proprio' | 'par' | 'lider' | 'mesmo_eleitor'
uf, cargo, active, created_at
```

A coluna `role` é o que resolve a sua resposta sobre concorrentes: um mesmo painel compara maçãs com maçãs (`par`), mostra o teto da disputa (`lider`) e vigia quem briga pelo mesmo eleitor (`mesmo_eleitor`), sem virar três painéis.

**`account_metrics`** — série temporal do perfil

```
id, account_id, collected_at, followers, following, posts_count,
source, run_id
```

**`posts`** — imutável, o que não muda

```
id, account_id, network, external_id, published_at,
format,       -- 'reel' | 'video' | 'foto' | 'carrossel' | 'texto' | 'short'
caption, url, hashtags[], first_seen_at,
removed_at,   -- NULL enquanto o post existe. Ver § 5.2, regra 4.
missing_runs  -- coletas seguidas em que o post não apareceu
```

A coluna `removed_at` é nova na 1.1 e fecha um buraco sério da 1.0 — ver § 5.2, regra 4.

**`post_metrics`** — append-only. **Nunca UPDATE.**

```
id, post_id, collected_at, likes, comments, shares, views, saves,
source,       -- 'apify_instagram' | 'apify_tiktok' | 'youtube_api' | 'meta_api' | ...
run_id
```

**`comments`** — amostra estratificada. **Sem texto, revisado na 1.1.**

```
id, post_id, external_id, url, published_at,
author_hash,  -- hash com sal. O @ do autor NUNCA é gravado. Ver § 10.
collected_at, source
```

O texto do comentário **não fica aqui**. O que fica é a URL — e é ela que atende o
requisito S2 ("comentário original a um clique"), abrindo o comentário na própria rede,
que é uma fonte mais confiável que a nossa cópia.

**`comment_queue`** — fila de análise, com validade. **Nova na 1.1.**

```
id, comment_id, text, enqueued_at,
expires_at    -- enqueued_at + 7 dias. Linha apagada na expiração ou na análise.
```

Esta é a única tabela do sistema que contém texto escrito por um eleitor, e ela é
temporária por construção. O analisador consome a linha, grava o resultado em
`comment_analysis` e **apaga a linha imediatamente**. O que não for analisado em 7 dias é
apagado sem análise.

Por que ela existe: o texto precisa existir por alguns instantes para o modelo poder lê-lo,
e a chave do LLM pode não estar configurada no momento da coleta (§ 13). Sem a fila, ou o
comentário seria perdido para sempre, ou o texto ficaria guardado indefinidamente. A fila
é o que faz as duas exigências conviverem.

Sem chave de LLM configurada, a fila simplesmente vence e esvazia sozinha, e o painel
mostra *"sentimento não configurado"* — nunca zero, nunca vazio sem explicação
(requisito M11).

**`comment_analysis`** — resultado do LLM

```
id, comment_id, sentiment,   -- 'positivo'|'negativo'|'neutro'|'ironico_indeterminado'
confidence, themes[], geo_signal, model, rubric_version, analyzed_at
```

A categoria `ironico_indeterminado` existe de propósito: em comentário político brasileiro, o modelo vai errar ironia. Prefiro que ele declare a dúvida a fabricar uma polaridade.

**`mentions`** — citações fora dos perfis monitorados

```
id, network, external_id, text, published_at, author_hash,
matched_term, url, collected_at, source
```

**`collection_runs`** — saúde e custo, uma linha por ciclo

```
id, network, target, started_at, finished_at,
status,       -- 'sucesso' | 'falha' | 'parcial'
items_collected, error_message, cost_usd, actor_run_id
```

**`ad_library_snapshots`**

```
id, account_id, collected_at, active_ads_count, raw, source
```

**`budget_ledger`**

```
month, spent_usd, updated_at
```

### 5.2 As três regras invioláveis do modelo

1. **Falha não vira zero.** Coleta que falha grava uma linha em `collection_runs` com `status='falha'`. **Nenhuma** linha entra em `post_metrics`. Zero significa "ninguém interagiu" — é uma afirmação, e uma afirmação falsa apresentada à coordenação da campanha.
2. **Toda medição declara sua origem.** A coluna `source` é o que permite ligar as APIs oficiais depois sem tocar em nada: os dados novos entram nas mesmas tabelas e as consultas passam a preferir a fonte oficial quando ela existir.
3. **Todo horário é gravado em UTC.** A conversão para São Paulo acontece só na tela. A regra das primeiras 6 horas depende de aritmética de fuso correta.
4. **Post que desaparece congela a série; nunca apaga medição.** *(Nova na 1.1 — a 1.0 era omissa e isso é um buraco sério.)* Quando um post some (apagado pelo autor, perfil fechado, removido por denúncia), o coletor incrementa `missing_runs`. Na **segunda** coleta seguida sem o post — uma só pode ser falha do scraper — grava-se `removed_at`. As medições já coletadas **permanecem no banco para sempre** e continuam contando nas médias históricas até a data de remoção. O post some das telas de "conteúdo atual" e passa a aparecer marcado como removido.

   **Por que isso importa mais do que parece:** posts apagados são, quase por definição, os que deram errado. Se eles sumissem da série, a média da semana **melhoraria sozinha** — e o painel mostraria uma campanha indo bem exatamente na semana em que ela apagou o post que causou problema. É a mentira mais cara que este sistema pode contar, e ela não dispararia nenhum alerta.
5. **Texto escrito por eleitor não é persistido.** *(Nova na 1.1.)* Só a `comment_queue` contém texto, por no máximo 7 dias. Ver § 5.1 e § 10.

### 5.3 Leituras derivadas

- `v_post_latest`: última medição de cada post, com marcação de dado velho (`is_stale`)
- `v_network_health`: última coleta bem-sucedida por rede, e quantas falhas seguidas
- `v_normalized_ranking`: comparação entre contas por taxa, nunca por número absoluto

**Normalização** (requisito 3 do briefing): concorrentes de tamanhos diferentes se comparam por

```
taxa_de_vaidade      = curtidas / seguidores
taxa_de_mobilizacao  = (compartilhamentos + salvamentos) / seguidores
```

Duas taxas separadas, não um índice ponderado. Índice ponderado esconde qual dos dois números se moveu, e é justamente isso que a equipe de conteúdo precisa saber.

**Ressalva honesta:** compartilhamento público só existe no TikTok. Instagram e YouTube não expõem esse número sem acesso à conta. Logo, a taxa de mobilização é **completa no TikTok e parcial nas demais** — no Instagram e no YouTube ela é aproximada por comentários, que são o sinal mais próximo de "custou algo para a pessoa". O painel diz isso na tela, ao lado do número.

---

## 6. Requisitos funcionais

Priorização: **Must** = sem isso não há produto. **Should** = entra até o dia 10. **Could** = se sobrar tempo, ou depois da eleição.

### 6.1 MUST

| # | Requisito |
|---|---|
| M1 | **Tela principal com veredito em 30 segundos.** Ver § 6.1.1 |
| M2 | Série temporal de métricas por post, append-only, com origem declarada |
| M3 | Coleta em camadas por idade do post: <24h três vezes ao dia; 1–7 dias uma vez ao dia; >7 dias semanal; >30 dias congela. **"A cada hora" era o texto original e não cabe no teto** — ver § 13, *Frequência adotada* |
| M4 | Dados do dia anterior consolidados e disponíveis **até as 8h de Brasília**, todo dia |
| M5 | Ranking normalizado por taxa contra os concorrentes, com o papel de cada um visível (par / líder / mesmo eleitor) |
| M6 | "Melhor conteúdo dos últimos 15 dias e por quê" — lista ordenada por taxa, com formato, tema e horário de publicação |
| M7 | "Estamos crescendo mais ou menos que o concorrente X" — curva comparada de seguidores e de taxa média |
| M8 | Saúde da coleta na tela principal: última coleta bem-sucedida por rede, com data e hora |
| M9 | Alerta por **e-mail** e faixa vermelha no painel após 2 falhas seguidas da mesma rede. *(Revisado na 1.1: era WhatsApp. A API de negócios da Meta exige CNPJ verificado e dias de aprovação — custo puro numa demo. O canal fica isolado numa função só; trocar por WhatsApp quando houver cliente é meia hora.)* |
| M10 | Falha de uma rede não derruba o painel das outras — cada rede renderiza de forma independente |
| M11 | "Sem dados" visualmente distinto de um valor real baixo. Célula hachurada, nunca "0" |
| M12 | Trava de orçamento em dois estágios: a 90% do teto, coleta só as contas próprias; a 100%, para tudo e alerta. **Teto vigente: USD 5/mês** (§ 13). |
| M13 | Acesso restrito por login com contas pré-criadas; banco fechado para quem não está logado |

#### 6.1.1 O que a tela principal mostra — **validado na 1.1**

Esta seção era uma proposta aguardando decisão (S9). **Foi validada e passa a ser a definição de sucesso adotada.** A tela abre com **quatro blocos, nesta ordem**:

1. **Veredito da semana** — uma frase, em texto grande.
   Exemplo: *"Semana melhor que a anterior. Mobilização subiu 18%; ficamos à frente de 2 dos 3 pares."*
2. **Como estamos contra o conjunto** — barra por conta, taxa de mobilização, papel indicado por cor e por rótulo.
3. **Os 3 melhores e os 3 piores conteúdos da semana** — com miniatura, formato e a taxa.
4. **Saúde da coleta** — uma linha por rede: nome, indicador verde ou vermelho, "última coleta às 06:12".

O bloco 4 fica na tela principal, não escondido. O risco real deste projeto não é o sistema cair — é ele mostrar dado de três dias atrás com cara de dado de hoje.

**A definição de sucesso que estou adotando, na ausência de outra:** crescimento da taxa de mobilização em relação à semana anterior, e posição relativa aos pares. Não uso número absoluto de seguidores como métrica principal — ele cresce sozinho com o horário eleitoral e não informa nada sobre qualidade de conteúdo.

### 6.2 SHOULD

| # | Requisito |
|---|---|
| S1 | Análise de menções: volume diário, temas recorrentes, sentimento indicativo |
| S2 | Comentário original sempre a um clique do número de sentimento |
| S3 | Biblioteca de Anúncios da Meta: quantos anúncios ativos cada concorrente tem, ao longo do tempo |
| S4 | Indicador direcional de geografia a partir dos comentários, com aviso de margem na tela (§ 2.4) |
| S5 | Curva de crescimento das primeiras 6 horas de cada post, comparada com a mediana da conta |
| S6 | Redes X e Facebook, marcadas como fonte instável |
| S7 | Detecção de post sob ataque: proporção comentários/curtidas muito acima da mediana |

### 6.3 COULD

| # | Requisito |
|---|---|
| C1 | Tela de configuração para a equipe editar concorrentes e termos sem me acionar |
| C2 | Medição de WhatsApp por links com UTM (depende de existir um site) |
| ~~C3~~ | ~~Exportação em PDF do resumo semanal~~ — **implementado**, ver § 6.4 |
| C4 | Comparação de desempenho por horário de publicação |
| C5 | Alerta positivo: "post X está performando 3x acima da mediana" |

### 6.4 Relatório em PDF — **implementado, promovido do C3**

Destinatário: **os responsáveis pela campanha no partido**. É público que decide
alocação de recurso, não militância — e isso governa três decisões:

1. **O documento é franco.** Queda tem o mesmo destaque visual que alta. Relatório que
   só mostra o que deu certo faz a direção descobrir o problema pela urna.
2. **Toda posição relativa carrega o denominador da disputa.** Esta é exatamente a
   audiência que leria "à frente de 3 dos 5 monitorados" como "à frente".
3. **A régua de comparação aparece escrita**: quem está na faixa de porte, quem ficou
   fora e por quê.

**Período é editável** — atalhos de 7/15/30 dias e datas livres, interpretadas em
America/Sao_Paulo e convertidas para UTC na consulta. Isso exigiu a migração 0016;
ver § 8, decisão 15.

**O PDF não carrega palavra de eleitor.** Nem citação, nem @, nem print de
comentário: só o agregado. O painel mostra comentário e está certo, porque é tela
com login e a fila expira em 7 dias (invariante 10). Um PDF encaminhado não expira,
não tem login e não tem como ser corrigido depois — o mesmo dado que é aceitável na
tela é uma violação no papel. `web/ai-service.js` filtra por **lista de permissão**
antes de qualquer envio ao modelo, e `web/relatorio.e2e.test.mjs` falha se qualquer
texto de comentário aparecer no PDF gerado.

**Geração:** impressão nativa do navegador (§ 8, decisão 14). Arquivos:
`web/relatorio.html` (sessão, período e consulta), `web/logic-relatorio.js`
(estrutura, com todo bloco presente ou ausente-com-motivo), `web/render-relatorio.js`
(HTML, testável fora do navegador), `web/relatorio.css` (folha A4).

---

## 7. Requisitos não funcionais

| Área | Requisito |
|---|---|
| **Disponibilidade** | O painel lê o banco. Se toda a coleta parar, o painel continua abrindo e mostrando o último dado válido, com o aviso de quando ele foi coletado. |
| **Latência do dado** | Post com menos de 24h: no máximo 10 horas de defasagem (três coletas por dia, § 13). Demais: no máximo 26 horas. **Os 90 minutos da versão 1.1 eram derivados da coleta horária que o orçamento não paga** — prometer latência que o teto não sustenta é prometer dado que não chega. |
| **Latência da tela** | Primeira renderização em menos de 3 segundos em 4G, num celular mediano. |
| **Operação** | Zero intervenção em terminal no dia a dia. Nenhum plantão. Nenhum passo manual recorrente. |
| **Custo** | Teto mensal travado no código, com registro de gasto por ciclo de coleta (§ 13). |
| **Integridade** | Medição jamais sobrescrita. Toda linha rastreável até o ciclo de coleta que a produziu. |
| **Evolução** | Ligar uma API oficial não altera nenhuma tabela nem nenhuma consulta — só acrescenta um valor na coluna `source`. |
| **Segurança** | Banco inacessível sem sessão autenticada. Nenhuma credencial de conta social armazenada em lugar nenhum. |
| **Fuso** | UTC no banco, America/Sao_Paulo na tela, sem exceção. |
| **Acessibilidade** | Nenhuma informação transmitida apenas por cor — verde/vermelho sempre acompanhados de texto ou ícone. |

---

## 8. Decisões técnicas, com justificativa

As dez decisões do briefing, o que eu faço com cada uma, e as que eu acrescento.

| # | Decisão | Veredito | Justificativa |
|---|---|---|---|
| 1 | Métrica como série temporal, nunca sobrescrita | **Adoto integralmente** | A curva de crescimento sai de graça, coleta que falha não corrompe histórico, e todo número é auditável. Sobrescrever perderia exatamente a evolução, que é o que interessa numa campanha. |
| 2 | Coluna de origem em cada medição | **Adoto integralmente** | Sem ela, ganhar acesso às contas viraria reescrita — no meio da campanha, o pior momento possível. Custo hoje: uma coluna. |
| 3 | Coleta em camadas por idade | **Adoto integralmente** | O engajamento das primeiras horas prevê o alcance final; é ali que a resolução precisa ser alta. Coletar post de três semanas de hora em hora só queima orçamento. Corta ~90% do custo sem perder sinal. |
| 4 | Ausência de dado ≠ zero | **Adoto integralmente** | Zero é uma afirmação, e falsa. Vai parar na frente da coordenação e produzir decisão errada. |
| 5 | Saúde da coleta na tela principal | **Adoto integralmente** | Scraper de rede social quebra — é certeza, não hipótese. O risco não é o sistema cair, é ele mentir com cara de verdade. |
| 6 | Sentimento por LLM, com temas | **Adoto, mudo a amostragem** | Ver § 2.3 — estratificada em vez de aleatória. Modelo genérico de sentimento erra feio em português político porque ironia domina; rubrica escrita e categoria de dúvida explícita são obrigatórias. |
| 7 | Sem servidor próprio | **Adoto, refino o agendamento** | Ver § 2.5 — quem agenda é a Apify, quem grava é o Supabase. Cada peça a mais de infraestrutura é mais uma coisa para cair às 2h de um domingo de eleição. |
| 8 | Senha do Vercel, sem login | **Discordo** | Ver § 2.2 — não protege o banco e custa caro. Substituo por login do Supabase com contas criadas à mão: mesma simplicidade operacional, banco fechado, custo zero. |
| 9 | Trava de orçamento no código | **Adoto e reforço** | Dois estágios em vez de um: a 90% desliga a coleta dos concorrentes e preserva a das contas próprias. Se o dinheiro acabar, o que sobra tem que ser o nosso dado, não o do adversário. |
| 10 | UTC no banco, São Paulo na tela | **Adoto integralmente** | Parece detalhe e não é. A regra das primeiras 6 horas depende disso, e erro de fuso passa despercebido até virar número errado. |
| **11** | **Cortar X e Facebook do MVP** | **Acrescento** | Ver § 2.1 — três redes confiáveis valem mais que cinco duvidosas. |
| **12** | **Nenhum @ de comentarista é gravado** | **Acrescento** | Só o hash com sal. Ver § 10 — é o que torna a coleta de comentários defensável perante a LGPD sem perder nenhuma funcionalidade do produto. |
| **13** | **Coleta idempotente por `(post_id, collected_at)`** | **Acrescento** | Repetir um ciclo de coleta que falhou pela metade não pode duplicar medição. Sem isso, uma reexecução envenena a curva de crescimento. |
| **14** | **PDF por impressão nativa do navegador, sem biblioteca** | **Acrescento** | Uma página A4 e o Ctrl+P do próprio navegador. Ganhamos texto vetorial (dá para buscar dentro do PDF), zero dependência, zero custo de servidor, e o número impresso é o mesmo da tela porque vem da mesma consulta e do mesmo CSS. Perdemos um clique manual — que não é operação de terminal e cabe na restrição de "zero terminal no dia a dia". `jsPDF`/`html2canvas` transformariam tudo em imagem, com ~1 MB de biblioteca carregada por quem só quer ver o painel; Chromium no servidor custaria execução, cold start de segundos e exigiria levar a sessão do usuário para o servidor — mais superfície de segurança em troca de nada que o Ctrl+P já não resolva. |
| **15** | **Janela de tempo é parâmetro no SQL, nunca filtro no JavaScript** | **Acrescento** | Migração 0016. Duas razões. A primeira: as views gastam mais linhas se **recusando** a comparar do que comparando — faixa de porte, `motivo_sem_share`, `contas_fora_do_calculo`. Reimplementar o corte na tela criaria uma segunda definição de "quando não dá para comparar", e as duas divergiriam no primeiro caso de borda (invariante 12 em dois lugares é invariante em lugar nenhum). A segunda, e mais grave: `v_post_latest` devolve a **última** medição de cada post. Filtrar só por data de publicação faria um relatório de agosto gerado em setembro mostrar os posts de agosto com os números de setembro — o post continuou acumulando curtida por trinta dias, e agosto apareceria melhor do que foi. Ninguém notaria: o número está certo, só não é daquela data. É a invariante 9 pelo avesso. Num banco append-only, período significa "a medição como ela estava no fim do período", e é isso que `f_post_latest(ate)` entrega. |

---

## 9. Riscos e mitigação

Ordenados por probabilidade de acontecer nos próximos 26 dias.

| Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|
| **Um coletor quebra** (mudança na rede social) | **Alta — vai acontecer** | Rede fica sem dado | Saúde na tela principal + alerta em WhatsApp após 2 falhas. Cada rede é independente (M10). Coletor alternativo mapeado para Instagram e TikTok antes do dia 5. |
| **Painel mostra dado velho com cara de novo** | **Alta se não tratado** | Decisão errada da coordenação | É o risco número 1 deste projeto. Cada número na tela carrega o horário da coleta. Dado com mais de 26h aparece esmaecido, com aviso. |
| **Orçamento estoura por erro de configuração** | Média | Conta alta, coleta desligada | Trava em dois estágios (M12) + registro de custo por ciclo + alerta a 75% do teto. |
| **Orçamento de USD 50 não cobre o necessário** | **Alta** | Menos redes ou menos frequência | Ver § 13. Precisa de decisão sua esta semana. |
| **Bloqueio por excesso de coleta** | Média | Rede fica sem dado por horas | Coleta em camadas já reduz muito o volume. Intervalos aleatorizados. Se persistir, cai para uma coleta a cada 3h nas primeiras 24h. |
| **LLM classifica ironia como elogio** | **Alta** | Sentimento enganoso | Categoria `ironico_indeterminado` explícita, sentimento sempre rotulado como indicativo, comentário original a um clique (S2). Nunca é métrica de topo. |
| **Vazamento do banco** | Baixa, com § 2.2 | Manchete | Login obrigatório, regras de acesso por linha, nenhum @ de eleitor armazenado. |
| **Concorrente muda de @ ou fica privado** | Média | Série da conta interrompe | `monitored_accounts` guarda o identificador interno da rede, não só o @. Conta privada gera falha registrada, não zero. |
| **Pessoa que opera não vê o alerta** | Média | Falha passa o fim de semana | Foi por isso que você escolheu WhatsApp **e** painel. O alerta repete a cada 6h enquanto a falha persistir. |
| **Biblioteca de Anúncios muda de formato** | Média | Perde-se o dado de investimento pago | Baixa criticidade. É "should", não "must". Falha isolada. |
| **Post apagado some da série e a média da semana melhora sozinha** *(novo na 1.1)* | **Alta — campanha apaga post ruim** | Painel mostra semana boa exatamente quando ela foi ruim | Regra 4 do § 5.2: `removed_at` congela a série, medição nunca é apagada, remoção só é declarada após 2 coletas seguidas sem o post. |
| **Crédito gratuito da Apify acaba no meio do mês** *(novo na 1.1)* | Média | Coleta para até o ciclo virar | Trava do M12 em dois estágios sobre teto de USD 5. Coleta para e o painel avisa — nunca cobrança surpresa. Instagram e TikTok param antes do YouTube, que é gratuito e continua. |

---

## 10. LGPD e legislação eleitoral

O sistema coleta manifestações públicas de eleitores. Isso é tratamento de dado pessoal, mesmo o dado sendo público.

### Finalidade

Análise agregada de engajamento e de percepção pública sobre candidaturas, para orientar produção de conteúdo. **Não** para contato individual, **não** para segmentação de anúncios, **não** para formação de base de eleitores.

### Minimização — o que decidi não guardar

- **O @ do comentarista nunca é gravado.** Guardamos um hash com sal, que serve para contar pessoas distintas e detectar robôs, e não permite voltar ao perfil.
- **O texto do comentário nunca é persistido.** *(Novo na 1.1.)* Ele existe apenas na `comment_queue`, por no máximo 7 dias, o tempo de o modelo lê-lo. Depois disso o banco contém o resultado da análise e a URL do comentário — **nenhuma palavra escrita por um eleitor.**
- Nenhuma foto, nenhum link de perfil, nenhum dado de bio.
- Nenhum dado de menor, nenhum dado sensível — e se aparecer no texto de um comentário, ele é analisado em lote e não é destacado individualmente no painel.

### Base legal

Legítimo interesse (Art. 7º, IX da LGPD) para dado manifestamente público, com a finalidade restrita acima. **A avaliação formal de legítimo interesse deve ser feita pelo jurídico da campanha — eu especifico a arquitetura, não substituo o parecer.**

### Retenção

- Texto bruto de comentários e menções: **não existe para expurgar.** *(Revisado na 1.1.)* A regra de 90 dias após a eleição foi substituída por algo mais forte: o texto vive no máximo 7 dias, na `comment_queue`, e some por conta própria.

  **Por que ficou mais restritivo:** a base legal do § 10 foi escrita para uma campanha analisando a própria audiência. Enquanto não houver campanha contratante, quem trata os dados é o fornecedor, para vender um produto — legítimo interesse bem mais frágil, envolvendo pessoas que não são candidatas a nada. Não guardar o texto resolve o problema em vez de argumentar com ele.
- Análises agregadas (temas, sentimento, contagens): preservadas, já anonimizadas.
- Métricas de post e de perfil: preservadas — não são dado pessoal de terceiros.

### Legislação eleitoral

- O sistema **não realiza propaganda**. É ferramenta interna de análise. Não se enquadra em impulsionamento nem em propaganda paga.
- A leitura da Biblioteca de Anúncios da Meta é consulta a base pública mantida pela própria plataforma por exigência regulatória. Uso legítimo.
- **Restrição operacional que a campanha precisa respeitar:** os dados deste painel não podem ser usados para disparo em massa nem para montagem de lista de contatos. Isso não é uma limitação técnica que eu imponha — é vedação legal, e o desenho do sistema (§ minimização) torna essa violação tecnicamente inviável, de propósito.
- Despesas com a ferramenta podem precisar de registro na prestação de contas. **Confirme com o jurídico/contábil da campanha.**

---

## 11. Plano de fases

O corte entre o que funciona só com dado público e o que depende das contas está na Fase 3.

### Fase 0 — Fundação — **revisada na 1.1**

Provar que o dado chega ao banco. **Não depende de nenhum dado do § 14.**

- Estrutura das tabelas, com `removed_at`, `comment_queue` e as regras de acesso
- **Coleta de YouTube pela API oficial** — e não de Instagram, como dizia a 1.0. É a única
  rede que coleta sem escolher scraper, sem gastar crédito e sem chave de terceiros. Prova
  o caminho inteiro (coletar → gravar → ler) pelo trecho mais barato e mais estável.
- Trava de orçamento sobre o teto de USD 5
- Uma tela crua mostrando os números
- **Porta de saída:** vejo números reais de contas públicas numa tela, e uma coleta forjada
  para falhar não grava zero em lugar nenhum.

### Fase 1 — MVP navegável (dias 2 a 5) — *só dados públicos*

- Coletores de Instagram e TikTok na Apify (o YouTube já ficou pronto na Fase 0)
- Coleta em camadas agendada na Apify, rodando sozinha
- Login com contas pré-criadas
- Tela principal: veredito, ranking normalizado, melhores e piores conteúdos, saúde da coleta
- **Alerta por e-mail** *(era WhatsApp na 1.0 — ver M9)*
- Detecção de post removido (regra 4 do § 5.2)
- **Porta de saída (é o critério de aceite do briefing):** uma pessoa não técnica abre a URL e entende em 30 segundos se a semana foi boa ou ruim.

### Fase 2 — Estabilidade e profundidade (dias 6 a 10) — *só dados públicos*

- Coleta de menções por termo
- Análise de sentimento e temas por LLM, com amostragem estratificada
- Biblioteca de Anúncios da Meta
- Curva das primeiras 6 horas
- Indicador direcional de geografia
- X e Facebook, marcados como fonte instável
- Detecção de post sob ataque
- **Painel de administração para cadastrar a chave de LLM** — gravável, nunca legível de volta pelo navegador (§ 13)
- **Porta de saída:** o sistema roda 72 horas seguidas sem intervenção minha.

### Fase 3 — APIs oficiais (condicional — só se a campanha liberar as contas)

Não tem data. É acionada quando o acesso vier, e não bloqueia nada.

- Meta Graph (Instagram e Facebook), YouTube Data com credencial da conta, TikTok Business
- Os dados entram **nas mesmas tabelas**, com `source` diferente
- As consultas passam a preferir a fonte oficial quando ela existe
- **Só então:** geografia real da audiência, alcance, impressões, dados de Stories
- **Trabalho estimado: 1 a 2 dias.** Nenhuma tabela muda. Nenhuma tela é reescrita. Esse número curto é o retorno inteiro das Decisões 1 e 2.

### Fase 4 — Pós-eleição

- Expurgo automático de comentários e menções (90 dias após 04/10)
- Relatório consolidado da campanha
- Medição por UTM, se um site existir até lá

---

## 12. Critérios de aceite

### Do MVP (dia 5)

- [ ] Uma pessoa não técnica abre a URL e entende em 30 segundos se a semana foi boa ou ruim
- [ ] Os dados do dia anterior estão disponíveis até as 8h de Brasília
- [ ] É possível responder "qual foi nosso melhor conteúdo dos últimos 15 dias e por quê"
- [ ] É possível responder "estamos crescendo mais ou menos que o concorrente X"
- [ ] Desligar um coletor à força não derruba o painel das outras redes
- [ ] A tela principal mostra a última coleta bem-sucedida de cada rede, com hora
- [ ] Uma coleta forçada a falhar não grava zero em lugar nenhum
- [ ] Sem login, o painel não abre **e o banco não responde**

### Do sistema estável (dia 10)

- [ ] 72 horas de operação sem intervenção manual
- [ ] Duas falhas seguidas de uma rede disparam WhatsApp em menos de 15 minutos
- [ ] O gasto do mês bate com a soma dos ciclos de coleta registrados, com margem de 5%
- [ ] Todo número de sentimento tem o comentário original a um clique
- [ ] O indicador de geografia aparece na tela com o aviso de margem, sempre

---

## 13. Orçamento — **reescrito na 1.1**

A versão 1.0 dizia que USD 50/mês provavelmente não fechava, e pedia decisão entre pagar
USD 75 ou trocar de hospedagem. **Aquele cálculo estava errado**, por causa de uma
afirmação minha que eu não tinha verificado: a de que o plano gratuito da Apify não
sustenta coleta agendada. A documentação mostra o plano gratuito com até **100
agendamentos**. O item de USD 39 — o maior do orçamento — não existe.

### Custo real, com preços consultados na loja da Apify

| Item | Como | Custo/mês |
|---|---|---|
| **YouTube** | API oficial do Google. 10.000 unidades/dia contra consumo de ~200. | **USD 0** |
| **Instagram** | `apify/instagram-scraper` — **medido em USD 0,013–0,032 por disparo** | ~1,20 |
| **TikTok** | `clockworks/tiktok-profile-scraper` — **medido em USD 0,024 por disparo** | ~2,00 |
| **Agendamento** | `pg_cron` do Supabase, plano gratuito (§ 2.5) | 0 |
| **Banco** | Supabase, plano gratuito | 0 |
| **Hospedagem** | Cloudflare Pages, plano gratuito permite uso comercial | 0 |
| **LLM (sentimento)** | Modelo econômico, ~300 comentários/semana | < 1 |
| **Alerta** | E-mail | 0 |
| **Total** | 1 varredura/dia de todas as contas + 2 arranques/dia das próprias | **~USD 3,20** |

**Cabe no crédito gratuito de USD 5/mês da Apify**, com ~USD 1,80 de folga para os
disparos manuais do botão do painel e para a coleta de comentários. A demo custa zero.

**Os preços acima são medidos, não consultados na loja** (15/09/2026, na conta real). A
diferença importa: a tabela da 1.1 cobrava por post — USD 0,001 no Instagram —, e com isso
parecia que pedir 3 posts em vez de 12 baratearia quatro vezes. **Não bareteia.** O custo
é dominado por tempo de máquina do ator, não por número de resultados: dois disparos de 12
posts no mesmo perfil, no mesmo dia, custaram USD 0,0135 e USD 0,0324 — mais que o dobro
um do outro, com o mesmo pedido. Quem paga a conta é a **quantidade de disparos**, e é por
isso que a frequência, não o tamanho da coleta, é a variável de orçamento deste sistema.

### Teto e trava

**Teto travado no código: USD 5/mês.** A trava do M12 opera sobre ele:

- **90% (USD 4,50):** para de coletar concorrentes, mantém as contas próprias.
- **100% (USD 5,00):** para Instagram e TikTok e alerta. **O YouTube continua** — é
  gratuito e não consome crédito, então mesmo no pior caso o painel não fica cego.

Se o crédito acabar, a coleta simplesmente para. **Não há cartão cadastrado**, então não
existe cenário de conta alta — o modo de falha é ficar sem dado, nunca gastar sem querer.

### Frequência adotada

| Alvo | Instagram / TikTok | YouTube |
|---|---|---|
| Conta própria, posts < 24h | **3×/dia** — 06h, 12h e 17h de Brasília | a cada 3h |
| Concorrentes, posts < 24h | 1×/dia | a cada 3h (gratuito) |
| Posts de 1 a 7 dias | 1×/dia | 1×/dia |
| Posts > 7 dias | semanal | semanal |
| Posts > 30 dias | congelado | congelado |

Implementado na migração **0021** (`coleta-social-completa` às 09:00 UTC,
`coleta-social-arranque-*` às 15:00 e 20:00 UTC).

**Por que três e não de hora em hora.** A tabela do M3 dizia "a cada hora", e ela foi
escrita sem a conta do custo. Com os preços medidos acima, de hora em hora são 720 ciclos
por mês, cerca de **USD 29** — seis vezes o crédito. E USD 5 aqui é **teto físico, não
preferência**: é o crédito gratuito mensal da Apify, e não há cartão cadastrado, então não
existe a opção de estourar e pagar a diferença.

**O que três coletas por dia compram.** Um post publicado de manhã é medido três vezes no
mesmo dia, e duas dessas medições caem dentro da janela de 6 horas de que a
`v_post_arranque` (migração 0010) precisa. Aquela view existia desde a Fase 2 e vinha
**vazia** para Instagram e TikTok, porque com uma coleta por dia nenhuma medição caía na
janela. O ganho concreto desta mudança não é "dado mais fresco" em abstrato: é a métrica
de arranque deixando de não existir.

**O que elas não compram.** Não é curva desenhada — para desenhar a curva das primeiras
horas ainda faltariam pontos, e a 0010 já diz isso: a coluna `medicoes` declara quantas
medições a janela de fato teve, e a tela mostra o que foi medido, nunca o rótulo.

**Dia sem publicação custa zero.** Os dois disparos de arranque só acontecem se houver
post com menos de 24h numa conta própria; sem isso, a função não chama a Apify e não
grava nada — e não gravar aqui é decisão, não falha, então não entra na tela de saúde
como alarme (invariante 2 pelo avesso).

**Comprar mais frequência é uma linha de SQL, com preço conhecido.** Cada horário a mais
custa ~USD 1,20/mês. Com cliente pagante, `budget_ledger.cap_usd` sobe e a cadência sobe
junto. Sem ele, acrescentar um horário é gastar com frequência o orçamento que hoje paga
o monitoramento dos adversários — e essa é uma escolha de negócio, não técnica.

### Projeção para um cliente real

Com WhatsApp (~USD 5), volume maior de comentários e resolução horária, o custo fica
perto de **USD 20/mês** — e não entre USD 50 e 75, como a 1.0 estimava. É um número
melhor para vender, e é o número certo.

### Chave de LLM

Não há chave configurada. A análise de sentimento fica **desligada e pronta**: a
`comment_queue` (§ 5.1) recebe os comentários, vence em 7 dias sem análise, e o painel
mostra *"sentimento não configurado"*. Ligar depois é preencher a chave.

O painel de administração onde o operador cadastra a própria chave **fica na Fase 2**.
Ele faz sentido no modelo de um banco por cliente (§ 2.7), mas é meio dia de trabalho com
uma armadilha de segurança — a chave precisa ser gravável e **nunca legível de volta**
pelo navegador — e não desbloqueia nada da Fase 0 nem da Fase 1.

---

## 14. Pendências — **não bloqueiam mais a implementação** (revisado na 1.1)

A versão 1.0 dizia que sem estes dados a coleta não começa. **Estava errado.** O esquema do
banco, a função de gravação, a trava de orçamento e o coletor de YouTube não dependem de
saber quem é o candidato — a Fase 0 inteira roda sem nada disto. O que estes dados
bloqueiam é o **cadastro**, que é a última coisa a entrar, não a primeira.

Itens 5 e 6 foram **resolvidos** na 1.1. Restam:

1. **UF da disputa, nome do candidato e o @ de cada rede** (Instagram, TikTok, YouTube — as três da Fase 1). Qual delas é a principal?
2. **Os 3 a 5 concorrentes**, com o @ de cada um e o papel de cada um: `par` (mesmo porte, mesma disputa), `lider` (referência de teto) ou `mesmo_eleitor` (disputa a mesma base).
3. **Termos para monitorar menções:** nome completo, apelido de urna, número na urna, hashtags da campanha, e os erros de grafia mais comuns do nome.
4. **Número de WhatsApp** que recebe os alertas, e o nome da pessoa responsável.
5. ~~**Decisão de orçamento**~~ — **resolvido:** teto de USD 5/mês (§ 13).
6. ~~**Validação do § 6.1.1**~~ — **resolvido:** validado como escrito.

**O único item que ainda me falta para começar a coletar dado real é a UF do prospect**
(§ 2.7, S10). Com ela eu seleciono os 5 concorrentes reais e classifico o papel de cada um.
Sem ela, ligo a coleta com deputados de São Paulo e a troca depois é editar linhas.

---

## 15. O que esta etapa não inclui

Nenhum código. Nenhum scaffold. Nenhuma escolha de biblioteca detalhada além do necessário para justificar custo e prazo.

Próximo passo, depois que você validar esta spec: o plano de execução com as tarefas quebradas por dia.
