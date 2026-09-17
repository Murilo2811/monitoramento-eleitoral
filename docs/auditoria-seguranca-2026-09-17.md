# Auditoria de segurança — 17/09/2026

Revisão nas seis frentes (autenticação/autorização, injeção, prompt injection, segredos,
dependências, configuração). Sucessora de
[auditoria-seguranca-2026-09-15.md](auditoria-seguranca-2026-09-15.md): cada achado de lá
foi reconferido, e os novos recebem prefixo **N**.

**"Medido"** = verificado contra o sistema real, com leitura sem efeito colateral.
**"A confirmar"** = falta um teste que eu não fiz de propósito, porque ele dispararia
execução paga ou envio de e-mail em produção.

---

## 1. Resumo executivo

| Severidade | Quantidade |
|---|---|
| Crítico | 0 |
| Alto | 3 |
| Médio | 5 |
| Baixo | 5 |

**Risco geral: médio-alto.** Houve avanço real desde 15/09: o cadastro público foi
desligado (C1, **medido**), a lista de permissão de operadores existe e é chamada nas APIs
(A2), os links passam por `urlSegura` (M1) e não há nenhuma dependência vulnerável.

O furo que sobrou é o **mesmo desenho do C1, uma camada abaixo**: a regra "só operador
escreve" vive nas APIs da Vercel, mas o banco continua dizendo "qualquer sessão escreve".
A tela de cadastro grava direto no banco pelo navegador, sem passar pelas APIs. Então a
conta de demonstração — que o código declara somente leitura — edita, arquiva e cria
candidatos e muda os dados da campanha. E duas chaves de API que vazaram no histórico do
git continuam válidas.

---

## 2. Achados

### A1 (persiste, agravado) — Duas chaves no histórico do git, as duas ainda válidas

**Severidade: Alto** · Segredos expostos
**Onde:** histórico do git — chave Google `AIzaSyD5rG…v12fQ` desde `9a2fd0a` (08/09),
chave NVIDIA `nvapi-DL8W…Kac` desde `a5fca86` (10/09), em `api/analisar-comentarios-ia.js`,
`web/ai-service.js`, `web/server.py` e `web/shared.js`.

**Medido hoje:**
- Chave Google: a API do YouTube respondeu **HTTP 200**. **Não foi revogada.** Ela continua
  no `.env` como `YOUTUBE_API_KEY`. (Na API Gemini ela responde 403, então já tem alguma
  restrição de API — isso reduz o estrago, não o elimina.)
- Chave NVIDIA: `GET /v1/models` respondeu **HTTP 200**. **Achado novo:** essa chave *não*
  está no `.env`. É uma chave esquecida, ativa, fora do controle de quem opera, que a
  auditoria anterior não listou.

**Por que é explorável.** O repositório é privado (medido), e é isso que segura em Alto.
Mas todo clone, todo colaborador adicionado e todo serviço de CI conectado recebe o
histórico inteiro, e `git log -p` devolve as duas chaves em segundos. Tirar a chave do
código num commit novo não a apaga dos antigos.

**Impacto.** Com a chave Google, qualquer um gasta a cota do YouTube e a coleta da única
rede gratuita para de funcionar. Com a da NVIDIA, gasta créditos de inferência na conta
de quem a gerou.

**Correção:** revogar as duas agora (Google Cloud Console → Credenciais; NVIDIA → API
Keys), gerar uma chave Google nova restrita a *YouTube Data API v3* e colocá-la no `.env`
e na Vercel. Reescrever o histórico continua sendo desnecessário depois da revogação.

---

### N1 — A conta de demonstração escreve no banco direto, sem passar pela lista de operadores

**Severidade: Alto** · Autorização
**Onde:** [0003_cadastro.sql:10-17](../supabase/migrations/0003_cadastro.sql#L10),
[0006_multicargo.sql:184](../supabase/migrations/0006_multicargo.sql#L184),
[0014_edicao_de_candidatos.sql:61](../supabase/migrations/0014_edicao_de_candidatos.sql#L61);
escritas feitas pelo navegador em
[cadastro.html:933, 1218, 1324, 1399, 1424, 1472, 1590, 1722](../web/cadastro.html#L1218).

**Confirmado pela leitura do código (não medido: exigiria logar com a conta de demonstração
e alterar produção).** As políticas do banco são:

```sql
create policy cadastro_insere on monitored_accounts for insert to authenticated with check (true);
create policy cadastro_edita  on monitored_accounts for update to authenticated using (true) with check (true);
create policy campanha_edita  on campanha           for update to authenticated using (true) with check (true);
```

Ou seja: basta estar logado, com qualquer conta. O `isReadOnlyEmail` e a
`OPERADORES_EMAILS` protegem só os cinco endpoints de `api/`. A tela de cadastro usa o
cliente Supabase do navegador e fala direto com o banco, então essa proteção nunca é
consultada. O cabeçalho de
[auth-permissions.js:23-25](../api/_shared/auth-permissions.js#L23) já avisa que leitura é
controlada pelo RLS; o problema é que a **escrita** também é, e nesse ponto o RLS não sabe
quem é operador.

**Por que é explorável.** Nem exige habilidade técnica: quem recebe a conta
`teste.painel@eleitoral2026.com` abre a tela de cadastro e usa os botões. Pelo console do
navegador, dá para fazer ainda mais:
- `update monitored_accounts set active=false` → **a coleta para** para todas as contas, e
  a série temporal ganha um buraco que não se recupera.
- trocar `role` de um adversário para `proprio` → o ranking e as análises de IA passam a
  tratar o adversário como a nossa campanha.
- trocar `handle` → a coleta paga passa a raspar outra conta.
- editar `campanha` → data da eleição, território e `total_candidatos_disputa`, que é o
  denominador de todo "à frente de X dos N".

**Impacto.** A conta existe para ser entregue a um cliente em potencial. Um prospect
curioso — ou um concorrente que a recebeu — consegue corromper o dado que é o produto
vendido, sem deixar alerta.

**Correção recomendada:** levar a lista de operadores para dentro do banco, onde o RLS
consegue enxergá-la.
1. Tabela `operadores (email text primary key)`, sem política de leitura/escrita para o
   navegador, preenchida à mão.
2. Função `eh_operador()` com `security definer` que confere
   `auth.jwt() ->> 'email'` contra a tabela.
3. Trocar `with check (true)` / `using (true)` por `eh_operador()` nas três políticas
   (insert, update e delete de `monitored_accounts`, update de `campanha`).
4. Manter o `isReadOnlyEmail` nas APIs: as duas camadas passam a dizer a mesma coisa. Vale
   considerar fazer as APIs lerem a mesma tabela, para não existirem duas listas que
   divergem.

---

### N2 — Validar perfil dispara scraping pago para quem não é operador, sem trava de orçamento

**Severidade: Alto** · Autorização / custo
**Onde:** [api/validar-perfil-rede.js:392-396](../api/validar-perfil-rede.js#L392)

```js
if (isReadOnlyEmail(auth.user?.email) && payload.accountId) {   // só bloqueia COM accountId
  return res.status(403)...
}
const resultado = await validarPerfilRede(payload);
```

A trava só barra quando o pedido tenta gravar a foto (`accountId`). Sem `accountId`, uma
conta que não é operadora — a de demonstração — dispara normalmente os atores da Apify
de Instagram, TikTok e X (linhas 183, 241, 293). Esse caminho **não consulta
`budget_stage`** nem chama `registrar_gasto`, então o gasto não aparece no livro de
orçamento e o teto de 90%/100% não o enxerga. O ator de TikTok usado aqui,
`clockworks~tiktok-scraper`, é o de cobrança fixa que
[executar-coleta.js:177](../api/executar-coleta.js#L177) abandonou por causa do preço.

**Por que é explorável.** Um laço com a sessão de demonstração:
`POST /api/validar-perfil-rede {"network":"instagram","handle":"qualquer"}`. Cada chamada
é uma execução paga. Não há limite de taxa (M3).

**Impacto.** O crédito da Apify acaba sem o sistema registrar o gasto. A coleta do mês para,
e a tela não explica o motivo, porque o livro de orçamento diz que sobrou dinheiro.

**Correção:** trocar a condição por `if (isReadOnlyEmail(auth.user?.email))`, sem o
`&& payload.accountId`. Validar perfil só existe na tela de cadastro, que é tarefa de
operador. Além disso, antes de disparar a Apify, conferir `budget_stage` e registrar o
gasto, como `buscarComentariosApify` já faz em
[analisar-comentarios-ia.js:393-436](../api/analisar-comentarios-ia.js#L393).

---

### N3 — As funções do Supabase não conferem quem as chama

**Severidade: Médio (a confirmar)** · Autenticação
**Onde:** [collect-youtube/index.ts:340](../supabase/functions/collect-youtube/index.ts#L340),
[analyze-comments/index.ts:103](../supabase/functions/analyze-comments/index.ts#L103),
[send-alerts/index.ts:48](../supabase/functions/send-alerts/index.ts#L48),
[dispatch-apify/index.ts:67](../supabase/functions/dispatch-apify/index.ts#L67)

Só a `ingest-apify` confere um segredo. As outras quatro começam com
`Deno.serve(async () => …)` e partem direto para o trabalho, com a service role. A
proteção depende inteiramente da opção `verify_jwt`, definida na hora de publicar a
função. Não existe `supabase/config.toml` no repositório, então não há como saber pelo
código se ela está ligada.

- **Se `verify_jwt` estiver ligada:** o gateway exige um JWT válido. A chave anônima antiga
  (formato JWT) é pública por desenho e passaria. A nova chave publicável
  (`sb_publishable_…`) não é JWT e não passaria.
- **Se foi publicada com `--no-verify-jwt`:** qualquer pessoa na internet chama.

**A confirmar.** Não testei: a chamada de teste executaria a função de verdade (coleta
paga, análise de LLM ou envio de e-mail). Dá para conferir sem efeito colateral em
Supabase → Edge Functions → cada função → *Verify JWT*.

**Impacto, se estiverem abertas:** `dispatch-apify` gasta Apify (limitada pelo teto),
`analyze-comments` gasta LLM, `send-alerts` manda e-mail de alerta a pedido de qualquer um.

**Correção:** o mesmo padrão da `ingest-apify` — um segredo em header, conferido na
primeira linha. O `trigger_edge_function` do pg_cron
([0002_agendamento.sql:40](../supabase/migrations/0002_agendamento.sql#L40)) já manda a
service role no `Authorization`: basta a função recusar qualquer outro Bearer.

---

### N4 — Servidor local: validação de perfil sem login, alcançável por qualquer site aberto

**Severidade: Médio** · Autorização / CSRF
**Onde:** [web/server.py:148-167](../web/server.py#L148)

As outras quatro rotas do `server.py` repassam o `Authorization` para o manipulador da
Vercel, que confere a sessão. Esta não: chama `validarPerfilRede(payload)` direto e pula
a autenticação.

**Por que é explorável mesmo em `127.0.0.1`.** Enquanto o operador estiver com o servidor
local rodando, qualquer página aberta no navegador dele pode enviar
`fetch("http://127.0.0.1:8899/api/validar-perfil-rede", {method:"POST", body:"{…}"})`.
Sem `Content-Type` JSON, é uma "requisição simples", que não passa por preflight de CORS.
O navegador não entrega a resposta ao site, mas a requisição chega, e o `server.py` lê o
corpo como JSON sem olhar o tipo. Resultado: execução paga na Apify e, com `accountId`,
um `PATCH` com service role em `monitored_accounts`. O `accountId` entra sem validação no
filtro ([validar-perfil-rede.js:342](../api/validar-perfil-rede.js#L342)).

**Correção:** rotear esta rota igual às outras
(`_exec_node_handler('./api/validar-perfil-rede.js', req)` com o `Authorization`). A
função do `server.py` encolhe, em vez de crescer.

---

### A3 (parcialmente corrigido) — Saída do modelo não é validada

**Severidade: Médio** · Prompt injection
**Onde:** [analisar-comentarios-ia.js:1349-1375](../api/analisar-comentarios-ia.js#L1349)

**Corrigido:** os comentários agora vão delimitados por `<comentario>`, com a tag
imitada removida do texto e a instrução explícita de tratar o conteúdo como dado
(linhas 276-286 e 1228-1229). Era a camada mais importante.

**Ainda aberto:**
1. O objeto devolvido pelo modelo é gravado **inteiro** em `post_analise_ia` e
   `account_tactical_guidance`. A normalização garante chaves mínimas, mas não descarta as
   desconhecidas. O `...analiseObj.termometro` da linha 1361 inclusive sobrescreve os
   padrões com o que veio do modelo.
2. `respostas_recomendadas` do post **próprio** — o lugar onde adversários comentam — chega
   à tela como texto sugerido para publicar, sem aviso de que foi gerado a partir de texto
   de terceiros.

**Correção:** montar o objeto final campo a campo, só com as chaves de
`FORMATO_ANALISE_POST`, strings cortadas no tamanho, e exibir as respostas sugeridas com
o aviso "gerada a partir de comentários públicos — revise antes de publicar".

---

### M2 (aberto) — CSP com `unsafe-inline`

**Severidade: Médio** · Configuração · [vercel.json:16](../vercel.json#L16)

Sem mudança desde 15/09. Continua sendo defesa em profundidade: com o M1 corrigido, a
urgência caiu. Observação nova: a política também libera `https://esm.sh` e
`https://*.esm.sh` em `script-src`. Qualquer pacote publicado no npm é servido por esse
domínio, então a lista de origens sozinha não impede um script arbitrário. Se o painel
não carrega mais nada de lá, remova.

---

### M3 (aberto, risco menor) — Nenhum limite de taxa em endpoints que gastam

**Severidade: Médio** · Configuração / custo

Continua sem limite. O risco caiu, porque agora só operadores chegam aos caminhos pagos —
**com exceção do N2**, que é exatamente o endpoint sem trava. Corrigido o N2, este desce
para Baixo.

---

### N5 — Identificadores vindos do pedido montados em filtros com service role

**Severidade: Baixo** · Injeção (filtro PostgREST)
**Onde:** [excluir-candidato.js:169-254](../api/excluir-candidato.js#L169) (`accountIds`),
[validar-perfil-rede.js:342](../api/validar-perfil-rede.js#L342) (`accountId`)

`accountIds.join(",")` entra em `id=in.(…)` sem validação. Um valor com `)` ou `&` altera a
consulta executada com a service role, que ignora o RLS. É Baixo porque só operadores
chegam aqui, e eles já podem arquivar qualquer conta. O
[analisar-comentarios-ia.js:750](../api/analisar-comentarios-ia.js#L750) já faz o certo
(`ID_SAFE_REGEX`). Aplique o mesmo, ou valide formato UUID, nos dois pontos.

### B1 (aberto) — Texto de erro de terceiros devolvido ao navegador

**Severidade: Baixo.** Continua em `analisar-comentarios-ia.js` e agora também em
[validar-perfil-rede.js:195, 251, 304](../api/validar-perfil-rede.js#L195), que devolve o
corpo bruto da resposta da Apify. Registrar no log e devolver mensagem genérica.

### B2 (aberto) — `provider` e `model` do cliente usados sem lista fechada

**Severidade: Baixo.** `OPENAI_COMPAT_ENDPOINTS[provider]` continua sem `Object.hasOwn`.
Novo detalhe: `model` vem do pedido e entra **no caminho** da URL do Gemini, com a chave
na query ([linhas 651 e 1242](../api/analisar-comentarios-ia.js#L1242)). O host é fixo,
então não há SSRF, mas um `model` com `?`, `#` ou `../` redireciona a chamada (com a sua
chave) para outro recurso do mesmo serviço. Use `encodeURIComponent(model)`. Só
operadores chegam aqui.

### M4 (mitigado) — Prompt livre com a chave do servidor

**Severidade: Baixo** (era Médio). A ação `completar` agora exige operador
([linha 609](../api/analisar-comentarios-ia.js#L609)). Continua usando a chave do servidor
quando o cliente não manda a própria; como só operador chega aqui, é aceitável.
Observação: a ação `modelos` ([linha 582](../api/analisar-comentarios-ia.js#L582)) não tem
trava e usa a chave do servidor para listar modelos. Não gera custo, mas qualquer sessão
consegue confirmar se a chave é válida.

### N6 — Segredo do webhook comparado com `!==`

**Severidade: Baixo** ·
[ingest-apify/index.ts:217](../supabase/functions/ingest-apify/index.ts#L217). A comparação
comum termina no primeiro caractere diferente, o que em tese permite descobrir o segredo
medindo o tempo de resposta. Pela internet, com a variação de rede, é impraticável.
Correção de uma linha: comparar os hashes SHA-256 dos dois valores, ou usar
`timingSafeEqual`.

---

## 3. Ponto de negócio, não de código

**A conta de demonstração lê texto de eleitor.** `comment_queue` libera `select` para
qualquer sessão ([0018_reforco_seguranca.sql:39](../supabase/migrations/0018_reforco_seguranca.sql#L39)).
Quem opera a campanha ler comentários é a finalidade declarada. Um *prospect* ler, com a
conta de demonstração, é terceiro acessando dado pessoal fora dessa finalidade (LGPD,
princípio da finalidade). Não classifiquei como vulnerabilidade, porque depende de uma
decisão sua: **a demonstração deve mostrar comentários reais?** Se não, a mesma
`eh_operador()` do N1 resolve.

---

## 4. Situação dos achados de 15/09

| Achado | Estado | Como foi conferido |
|---|---|---|
| C1 — cadastro público aberto | **Corrigido** | Medido: `disable_signup: true` |
| A1 — chave Google no histórico | **Aberto**, e há uma segunda chave | Medido: as duas respondem 200 |
| A2 — trava ausente nos endpoints que gastam | **Corrigido nas APIs**; o banco ainda escreve sem trava (N1), e a validação de perfil tem brecha (N2) | Leitura do código |
| A3 — prompt injection | **Parcial** | Delimitação feita; validação da saída não |
| M1 — `javascript:` em links | **Corrigido** | Todos os `href` de dado externo passam por `urlSegura` |
| M2 — CSP `unsafe-inline` | Aberto | — |
| M3 — sem limite de taxa | Aberto, risco menor | — |
| M4 — prompt livre com chave do servidor | Mitigado → Baixo | Exige operador |
| B1, B2 | Abertos | — |

**Dependências:** `npm audit` → **0 vulnerabilidades** (medido). O projeto tem só duas
dependências, ambas de desenvolvimento (`@electric-sql/pglite`, `playwright`). As funções
Deno importam `jsr:@supabase/supabase-js@2`, sem versão fixa de patch: é aceitável, mas
fixar a versão evita que uma publicação nova entre sem revisão.

**Também verificado e não encontrado:** SQL injection (todo acesso ao banco passa pelo
REST do Supabase), injeção de comando (`execFile` recebe caminho de uma lista fechada, e
o `server.py` envia o pedido pela entrada padrão, não colado no código), travessia de
caminho, segredo em arquivo rastreado hoje (`git grep`: só chaves falsas de teste), e
`.env` versionado (nunca foi).

---

## 5. Próximos passos, em ordem

| # | Ação | Esforço | Por que nesta posição |
|---|---|---|---|
| 1 | **Revogar as chaves Google e NVIDIA** (A1) | 5 min, sem código | Estão válidas agora; nada no código fecha isso |
| 2 | **Conferir *Verify JWT* nas 4 funções** (N3) | 2 min, sem código | Diz se o N3 é Médio ou Alto |
| 3 | **Tirar `&& payload.accountId` da trava** (N2) | 1 linha | O menor diff da lista, e fecha gasto invisível ao orçamento |
| 4 | **Operadores dentro do banco** (N1) | ~1 h, uma migração | A conta de demonstração deixa de conseguir corromper o cadastro |
| 5 | **Rota local com autenticação** (N4) | ~15 min | Reaproveita o `_exec_node_handler` que já existe |
| 6 | **Segredo nas funções do Supabase** (N3) | ~30 min | Independe do que o painel mostrar no passo 2 |
| 7 | **Montar a saída do modelo campo a campo** (A3) | ~1 h | Fecha o prompt injection de ponta a ponta |
| 8 | **Validar IDs, `encodeURIComponent(model)`, erros genéricos** (N5, B1, B2) | ~30 min | Higiene |
| 9 | **CSP** (M2) e **limite de taxa** (M3) | ~3 h | Defesa em profundidade |

**Os passos 1 e 2 eu não executei:** são ações em contas suas (revogar chave em uso,
painel do Supabase). Os passos 3 a 9 são código deste repositório e posso fazê-los quando
você mandar.
