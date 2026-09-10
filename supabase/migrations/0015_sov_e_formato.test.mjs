// Teste das views da 0015 (v_share_of_voice e v_rendimento_por_formato).
//
// Roda Postgres de verdade em WASM (PGlite) contra as MIGRAÇÕES REAIS deste
// repositório — não contra um schema copiado. Cópia de schema sempre deriva do
// original e o teste passa a provar a cópia, não o banco.
//
// O que este teste existe para pegar: as views calculam a fatia de um candidato
// contra os adversários. O modo de falha caro não é o número sair errado — é ele
// sair BONITO quando não deveria existir. Fatia de 100% porque o rival não foi
// coletado, ou fatia que cresce porque uma conta sumiu do denominador, são
// exatamente as mentiras das invariantes 2, 7, 9 e 12. Cada uma tem asserção aqui.
//
// Rodar: node supabase/migrations/0015_sov_e_formato.test.mjs

import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const DIR = dirname(fileURLToPath(import.meta.url));

// Migrações que não rodam fora do Supabase, e por quê. Nenhuma delas cria objeto
// que a 0015 use: são agendamento (pg_cron) e a 0005, que a 0007 substituiu.
const SO_NO_SUPABASE = {
  "0002_agendamento.sql": "pg_cron",
  "0008_gasto_e_alerta.sql": "cron.schedule",
  "0009_analise_comentarios.sql": "cron.schedule",
  "0011_expurgo_pos_eleicao.sql": "cron.schedule",
  "0005_desempenho_regional.sql": "substituida pela 0007 (geo generico)",
};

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
];

const db = await PGlite.create();
await db.exec("create role anon; create role authenticated; create role service_role;");

for (const arquivo of ORDEM) {
  await db.exec(readFileSync(join(DIR, arquivo), "utf8"));
}

// ------------------------------------------------------------------- fixtures
//
// Sete contas montadas para que cada guarda da view tenha um caso que o dispara.
const conta = async (handle, network, role, followers) => {
  const { rows } = await db.query(
    `insert into monitored_accounts (network, handle, role, active)
     values ($1, $2, $3, true) returning id`,
    [network, handle, role],
  );
  const id = rows[0].id;
  if (followers !== null) {
    await db.query(
      `insert into account_metrics (account_id, collected_at, followers, source)
       values ($1, now() - interval '1 hour', $2, 'teste')`,
      [id, followers],
    );
  }
  return id;
};

// medicoes vazio -> post existe mas NAO foi medido (o caso da invariante 2)
const post = async (accountId, network, format, publicadoHaHoras, medicoes) => {
  const { rows } = await db.query(
    `insert into posts (account_id, network, external_id, published_at, format)
     values ($1, $2, $3, now() - ($4 || ' hours')::interval, $5) returning id`,
    [accountId, network, `ext-${Math.random()}`, String(publicadoHaHoras), format],
  );
  const id = rows[0].id;
  for (const [haHoras, likes, comments] of medicoes) {
    await db.query(
      `insert into post_metrics (post_id, collected_at, likes, comments, source)
       values ($1, now() - ($2 || ' hours')::interval, $3, $4, 'teste')`,
      [id, String(haHoras), likes, comments],
    );
  }
  return id;
};

const A = await conta("propria", "instagram", "proprio", 10_000);        // faixa 4
const B = await conta("rival", "instagram", "par", 20_000);              // faixa 4
const C = await conta("gigante", "instagram", "lider", 2_000_000);       // faixa 6, sozinho
const D = await conta("sem_seguidor", "instagram", "par", null);         // sem account_metrics
const E = await conta("tiktoker", "tiktok", "proprio", 10_000);          // faixa 4
const F = await conta("naocoletado", "tiktok", "par", 10_000);           // faixa 4, sem medicao
const G = await conta("canal", "youtube", "proprio", 10_000);

// A: tres posts na janela. O 'reel' tem DUAS medicoes — a view tem de usar a mais
// recente (100), nunca a antiga (90) nem a soma.
await post(A, "instagram", "reel", 20, [[18, 90, 8], [2, 100, 10]]);     // 110
await post(A, "instagram", "foto", 20, [[2, 50, 5]]);                    //  55
await post(A, "instagram", null, 20, [[2, 30, 0]]);                      //  30  (formato desconhecido)
// Post velho com numero enorme: fora da janela de 7 dias, nao pode entrar na fatia.
await post(A, "instagram", "reel", 24 * 30, [[1, 999_999, 999]]);

await post(B, "instagram", "reel", 20, [[2, 300, 35]]);                  // 335
await post(C, "instagram", "reel", 20, [[2, 5_000, 100]]);
await post(D, "instagram", "reel", 20, [[2, 999, 1]]);                   // medido, mas sem seguidor

await post(E, "tiktok", "video", 20, [[2, 400, 20]]);
await post(F, "tiktok", "video", 20, []);                                // post sem medicao nenhuma

// G (YouTube): tres videos longos com 10 / 20 / 300 de interacao e um short.
await post(G, "youtube", "video", 20, [[2, 10, 0]]);
await post(G, "youtube", "video", 21, [[2, 20, 0]]);
await post(G, "youtube", "video", 22, [[2, 300, 0]]);
await post(G, "youtube", "short", 23, [[2, 77, 3]]);

await db.exec("update campanha set total_candidatos_disputa = 800");

// --------------------------------------------------------------- share of voice
const sov = Object.fromEntries(
  (await db.query("select * from v_share_of_voice")).rows.map((r) => [r.handle, r]),
);

// 1. Fatia normal: A e B disputam a mesma faixa, e as duas fatias fecham em 1.
const A_INTERACOES = 110 + 55 + 30;
assert.equal(Number(sov.propria.interacoes), A_INTERACOES, "post fora da janela de 7d entrou na fatia");
assert.equal(Number(sov.rival.interacoes), 335);
assert.equal(Number(sov.propria.share_of_voice) + Number(sov.rival.share_of_voice), 1);
assert.equal(Number(sov.propria.share_of_voice), A_INTERACOES / (A_INTERACOES + 335));

// 2. inv. 12 — porte diferente nao divide denominador. O gigante nao dilui A e B.
assert.equal(sov.gigante.faixa, 6);
assert.equal(sov.propria.faixa, 4);
assert.equal(sov.gigante.share_of_voice, null);
assert.equal(sov.gigante.motivo_sem_share, "sozinho na faixa comparavel");

// 3. inv. 9 aplicada ao ranking — conta sem seguidor medido NAO some em silencio.
//    Ela aparece, fica fora do calculo com motivo, e a tela e avisada de quantas sao.
assert.ok(sov.sem_seguidor, "conta sem seguidor sumiu da view: o denominador infla sozinho");
assert.equal(sov.sem_seguidor.share_of_voice, null);
assert.equal(sov.sem_seguidor.motivo_sem_share, "sem medicao de seguidores");
assert.ok(Number(sov.propria.contas_fora_do_calculo) >= 1);

// 4. inv. 2 e 7 — post sem medicao nao vira zero, e a unica conta medida da rede
//    NAO recebe 100% da conversa por isso.
assert.equal(sov.naocoletado.motivo_sem_share, "sem medicao de post na janela");
assert.equal(sov.naocoletado.share_of_voice, null);
assert.equal(Number(sov.naocoletado.posts), 1, "o post existe e tem de ser contado");
assert.equal(Number(sov.naocoletado.posts_medidos), 0);
assert.equal(sov.naocoletado.interacoes, null, "ausencia de medicao virou zero");
assert.equal(sov.tiktoker.share_of_voice, null, "conta sozinha com medicao recebeu 100% da conversa");
assert.equal(sov.tiktoker.motivo_sem_share, "sozinho na faixa comparavel");

// 5. O denominador da disputa viaja junto do numero.
assert.equal(Number(sov.propria.total_candidatos_disputa), 800);

// ------------------------------------------------------- rendimento por formato
const fmt = (await db.query("select * from v_rendimento_por_formato")).rows;
const linha = (accountId, format) =>
  fmt.find((r) => r.account_id === accountId && r.format === format);

// 6. Mediana, nao media: 10 / 20 / 300 tem mediana 20 e media 110.
const ytVideo = linha(G, "video");
assert.equal(Number(ytVideo.n), 3);
assert.equal(Number(ytVideo.mediana_interacoes), 20, "media viral no lugar da mediana");
assert.equal(Number(ytVideo.melhor_post), 300);

// 7. 'video' do TikTok e 'video' do YouTube sao linhas SEPARADAS. Somar as duas
//    juntaria um clipe de 45s com um video longo sob um rotulo so.
const tkVideo = linha(E, "video");
assert.ok(tkVideo && ytVideo, "faltou uma das linhas de 'video'");
assert.equal(tkVideo.network, "tiktok");
assert.equal(ytVideo.network, "youtube");
assert.notEqual(Number(tkVideo.mediana_interacoes), Number(ytVideo.mediana_interacoes));

// 8. TikTok cai fora do bloco sozinho, por ter um formato so — sem regra escrita.
assert.equal(Number(tkVideo.formatos_na_rede), 1);
assert.equal(Number(ytVideo.formatos_na_rede), 2, "YouTube compara short com video longo");

// 9. Formato desconhecido e grupo proprio e NAO conta como formato comparavel.
const igSemFormato = linha(A, null);
assert.ok(igSemFormato, "post sem formato sumiu: foi somado a algum formato que ele nao tem");
assert.equal(Number(igSemFormato.n), 1);
assert.equal(Number(linha(A, "reel").formatos_na_rede), 2, "formato NULL entrou na contagem de comparaveis");

console.log(
  `ok — ${ORDEM.length} migracoes reais aplicadas, ` +
  `${Object.keys(SO_NO_SUPABASE).length} puladas (so-Supabase), 9 grupos de assercao`,
);
