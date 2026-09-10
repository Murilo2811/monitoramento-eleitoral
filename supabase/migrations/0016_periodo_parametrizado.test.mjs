// Teste da 0016 (janela de tempo como parâmetro).
//
// Roda Postgres de verdade em WASM (PGlite) contra as MIGRAÇÕES REAIS, no mesmo
// padrão da 0015.
//
// O que este teste existe para pegar, em ordem de quanto custa errar:
//
//   1. O painel quebrar em silêncio. As views viraram invólucro de função; se
//      qualquer coluna mudou de nome, ordem ou tipo, `create or replace view`
//      recusa e a migração nem aplica. Rodar as migrações JÁ é essa asserção.
//
//   2. Relatório de período passado mostrar número de hoje. É a invariante 9 pelo
//      avesso: o post continuou acumulando curtida depois da data pedida, e agosto
//      apareceria melhor do que foi. Ninguém notaria — o número está certo, só não
//      é daquela data.
//
//   3. Post apagado sumir do relatório retroativo. Post removido DEPOIS do fim do
//      período tem de continuar contando naquele período (inv. 1 e 9).
//
//   4. Taxa antiga calculada com seguidor de hoje. Taxa é curtida sobre seguidor;
//      usar o seguidor de hoje num numerador de agosto encolhe a taxa de agosto na
//      proporção em que a conta cresceu desde então.
//
// Rodar: node supabase/migrations/0016_periodo_parametrizado.test.mjs

import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const DIR = dirname(fileURLToPath(import.meta.url));

// Mesma lista da 0015, mais a 0016. As ausentes dependem de pg_cron, que não existe
// fora do Supabase, e nenhuma delas cria objeto que a 0016 use.
const ORDEM = [
  "0001_fundacao.sql",
  "0003_cadastro.sql",
  "0004_endurecimento.sql",
  "0006_multicargo.sql",
  "0007_geo_generico.sql",
  "0010_arranque_6h.sql",
  "0012_foto_candidato.sql",
  "0013_tse_campos_oficiais.sql",
  "0014_edicao_de_candidatos.sql",
  "0015_sov_e_formato.sql",
  "0016_periodo_parametrizado.sql",
];

const db = await PGlite.create();
await db.exec("create role anon; create role authenticated; create role service_role;");

for (const arquivo of ORDEM) {
  await db.exec(readFileSync(join(DIR, arquivo), "utf8"));
}

console.log("ok  migrações aplicam — as 4 views mantiveram nome, ordem e tipo de coluna");

// ------------------------------------------------------------------- fixtures
//
// Uma conta que CRESCEU e um post que continuou acumulando curtida depois da janela.
// Os números são escolhidos para que a taxa da época e a taxa calculada com dado de
// hoje NÃO coincidam por acaso.

await db.exec(`
  insert into campanha (id, candidato, cargo, territorio, total_candidatos_disputa)
  values (true, 'Fulana de Tal', 'Deputado Federal', 'SP', 800)
  on conflict (id) do update set total_candidatos_disputa = 800;
`);

const { rows: [conta] } = await db.query(
  `insert into monitored_accounts (network, handle, role, active)
   values ('instagram', 'campanha_propria', 'proprio', true) returning id`,
);

// Seguidores: 1.000 há 40 dias, 4.000 agora.
await db.query(
  `insert into account_metrics (account_id, collected_at, followers, source) values
     ($1, now() - interval '40 days', 1000, 'teste'),
     ($1, now() - interval '1 hour',  4000, 'teste')`,
  [conta.id],
);

// Post vivo, publicado há 20 dias.
const { rows: [vivo] } = await db.query(
  `insert into posts (account_id, network, external_id, published_at, format)
   values ($1, 'instagram', 'post-vivo', now() - interval '20 days', 'reel') returning id`,
  [conta.id],
);

// Duas medições: 100 curtidas há 19 dias, 800 agora. O post continuou crescendo.
await db.query(
  `insert into post_metrics (post_id, collected_at, likes, comments, source) values
     ($1, now() - interval '19 days', 100, 10, 'teste'),
     ($1, now() - interval '1 hour',  800, 90, 'teste')`,
  [vivo.id],
);

// Post APAGADO há 5 dias, publicado há 20. Tinha 50 curtidas na época.
const { rows: [apagado] } = await db.query(
  `insert into posts (account_id, network, external_id, published_at, format, removed_at)
   values ($1, 'instagram', 'post-apagado', now() - interval '20 days', 'foto',
           now() - interval '5 days') returning id`,
  [conta.id],
);
await db.query(
  `insert into post_metrics (post_id, collected_at, likes, comments, source)
   values ($1, now() - interval '19 days', 50, 5, 'teste')`,
  [apagado.id],
);

// A janela histórica usada em todo o teste: de 25 a 15 dias atrás. Os posts foram
// publicados há 20 dias (dentro) e cresceram depois (fora).
const INICIO = "now() - interval '25 days'";
const FIM = "now() - interval '15 days'";

// ------------------------------------------------- 2. medição da época, não de hoje

const { rows: naEpoca } = await db.query(
  `select likes, comments from f_post_latest(${FIM}) where post_id = $1`,
  [vivo.id],
);
assert.equal(naEpoca.length, 1, "o post publicado dentro da janela tem de aparecer");
assert.equal(Number(naEpoca[0].likes), 100,
  "f_post_latest(fim) devolveu a medição de HOJE (800) no lugar da vigente na data (100)");
assert.equal(Number(naEpoca[0].comments), 10);

const { rows: hoje } = await db.query(
  `select likes from f_post_latest(now()) where post_id = $1`, [vivo.id],
);
assert.equal(Number(hoje[0].likes), 800, "com ate = now() tem de devolver a medição atual");

console.log("ok  f_post_latest(t) devolve a medição vigente em t, não a de hoje");

// ------------------------------------------- 3. post apagado continua no retroativo

const { rows: apagadoNaJanela } = await db.query(
  `select likes, removed_at from f_post_latest(${FIM}) where post_id = $1`,
  [apagado.id],
);
assert.equal(apagadoNaJanela.length, 1,
  "post removido DEPOIS do fim da janela sumiu do relatório daquela janela (inv. 1 e 9)");
assert.equal(Number(apagadoNaJanela[0].likes), 50);
assert.ok(apagadoNaJanela[0].removed_at, "removed_at continua visível para a tela avisar");

console.log("ok  post apagado depois do período continua contando dentro do período");

// ------------------------------------------ 4. taxa da época usa seguidor da época

const { rows: [rank] } = await db.query(
  `select followers, posts, taxa_de_vaidade, taxa_e_confiavel
   from f_normalized_ranking(${INICIO}, ${FIM}) where account_id = $1`,
  [conta.id],
);
assert.equal(Number(rank.followers), 1000,
  "usou o seguidor de HOJE (4000) numa janela de 20 dias atrás");
assert.equal(Number(rank.posts), 2, "os dois posts da janela têm de entrar, inclusive o apagado");
// (100 + 50) curtidas sobre 1.000 seguidores.
assert.equal(Number(rank.taxa_de_vaidade), 0.15,
  "taxa da época calculada com números de hoje");
assert.equal(rank.taxa_e_confiavel, true);

console.log("ok  ranking de período usa seguidores e medições vigentes naquele período");

// ------------------------------------------------- 5. janela padrão não mudou nada
//
// A v_normalized_ranking continua sendo a janela de 7 dias: os dois posts têm 20
// dias, então nenhum entra e `posts` é NULL — ausência, nunca 0 (inv. 2 e 7).

const { rows: [viewPadrao] } = await db.query(
  `select followers, posts from v_normalized_ranking where account_id = $1`, [conta.id],
);
assert.equal(Number(viewPadrao.followers), 4000, "a view continua usando o dado de hoje");
assert.equal(viewPadrao.posts, null,
  "post de 20 dias não pode entrar na janela de 7 dias — e ausência é NULL, nunca 0");

console.log("ok  v_normalized_ranking preserva a janela de 7 dias e o NULL de ausência");

// ---------------------------------------------- 6. ausência continua sendo ausência
//
// Janela sem post nenhum. O modo de falha caro seria devolver zero: zero é uma
// afirmação, e falsa (inv. 2, 7 e 13).

const { rows: [vazia] } = await db.query(
  `select posts, taxa_de_vaidade
   from f_normalized_ranking(now() - interval '3 days', now() - interval '2 days')
   where account_id = $1`,
  [conta.id],
);
assert.equal(vazia.posts, null, "janela sem post devolveu 0 no lugar de ausência");
assert.equal(vazia.taxa_de_vaidade, null, "taxa sem post medido tem de ser ausência");

console.log("ok  janela sem dado devolve ausência, nunca zero");

// --------------------------------------------- 7. share of voice sem par comparável
//
// Uma conta só na faixa não é disputa. A recusa da 0015 tem de sobreviver à
// parametrização.

const { rows: [sov] } = await db.query(
  `select share_of_voice, motivo_sem_share, total_candidatos_disputa
   from f_share_of_voice(${INICIO}, ${FIM}) where account_id = $1`,
  [conta.id],
);
assert.equal(sov.share_of_voice, null, "conta sozinha na faixa não tem fatia — nem 100%");
assert.equal(sov.motivo_sem_share, "sozinho na faixa comparavel");
assert.equal(Number(sov.total_candidatos_disputa), 800,
  "o denominador da disputa tem de viajar junto da posição relativa");

console.log("ok  share of voice mantém as recusas de comparar da 0015");

// -------------------------------------------------- 8. rendimento por formato

const { rows: formatos } = await db.query(
  `select format, n, mediana_interacoes, formatos_na_rede
   from f_rendimento_por_formato(${INICIO}, ${FIM})
   where account_id = $1 order by format`,
  [conta.id],
);
assert.equal(formatos.length, 2, "reel e foto são formatos distintos na janela");
assert.equal(Number(formatos.find((f) => f.format === "reel").mediana_interacoes), 110,
  "reel: 100 curtidas + 10 comentários, na medição da época");
assert.equal(Number(formatos.find((f) => f.format === "foto").mediana_interacoes), 55,
  "foto: 50 curtidas + 5 comentários");

console.log("ok  rendimento por formato respeita a janela e usa a medição da época");

// ------------------------------------------------------------ 9. invariante 8
//
// Função SECURITY DEFINER contornaria o RLS das tabelas de baixo — a mesma porta
// que a 0001 fechou. Nenhuma das quatro pode ser.

const { rows: definers } = await db.query(
  `select proname from pg_proc
   where proname in ('f_post_latest','f_normalized_ranking',
                     'f_share_of_voice','f_rendimento_por_formato')
     and prosecdef`,
);
assert.equal(definers.length, 0,
  `função SECURITY DEFINER contorna o RLS (inv. 8): ${definers.map((d) => d.proname)}`);

console.log("ok  nenhuma função é SECURITY DEFINER (inv. 8)");

await db.close();
console.log("\nTodas as asserções da 0016 passaram.");
