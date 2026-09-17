// Teste da migração 0023: A fila de análise passa a conter só texto de eleitor do titular
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const DIR = dirname(fileURLToPath(import.meta.url));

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
  "0017_diretrizes_taticas_conta.sql",
  "0018_reforco_seguranca.sql",
  "0019_analise_por_post.sql",
  "0020_sem_acesso_anonimo.sql",
  "0022_operadores_rls.sql",
];

const db = await PGlite.create();
await db.exec("create role anon; create role authenticated; create role service_role;");
for (const arquivo of ORDEM) {
  await db.exec(readFileSync(join(DIR, arquivo), "utf8"));
}

console.log("Iniciando testes da migração 0023_fila_so_do_titular...");

const accPropria = "a0000000-0000-0000-0000-000000000001";
const accAdv = "a0000000-0000-0000-0000-000000000002";
const postProprio = "b0000000-0000-0000-0000-000000000001";
const postAdv = "b0000000-0000-0000-0000-000000000002";
const comProprio = "c0000000-0000-0000-0000-000000000001";
const comAdv = "c0000000-0000-0000-0000-000000000002";

// Popula dados de teste antes de rodar a 0023
await db.exec(`
  insert into monitored_accounts (id, network, handle, role, external_id) values
    ('${accPropria}', 'youtube', 'titular_canal', 'proprio', 'yt-proprio'),
    ('${accAdv}', 'youtube', 'adversario_canal', 'par', 'yt-adversario');

  insert into posts (id, account_id, network, external_id, url, published_at) values
    ('${postProprio}', '${accPropria}', 'youtube', 'yt-vid-1', 'https://youtube.com/watch?v=1', now()),
    ('${postAdv}', '${accAdv}', 'youtube', 'yt-vid-2', 'https://youtube.com/watch?v=2', now());

  insert into comments (id, post_id, external_id, author_hash, url, published_at, source) values
    ('${comProprio}', '${postProprio}', 'ext-1', 'hash1', 'https://youtube.com/comment/1', now(), 'youtube_api'),
    ('${comAdv}', '${postAdv}', 'ext-2', 'hash2', 'https://youtube.com/comment/2', now(), 'youtube_api');

  insert into comment_queue (comment_id, text) values
    ('${comProprio}', 'Apoio total ao titular!'),
    ('${comAdv}', 'Voto no adversário!');
`);

// Verifica estado antes da migração
const antes = await db.query(`select count(*) as count from comment_queue`);
assert.equal(Number(antes.rows[0].count), 2, "Devem haver 2 itens na fila antes da migração");

// Aplica a migração 0023
await db.exec(readFileSync(join(DIR, "0023_fila_so_do_titular.sql"), "utf8"));

// 1. Verifica que apenas o comentário do próprio titular sobreviveu na comment_queue
const depois = await db.query(`select comment_id, text from comment_queue`);
assert.equal(depois.rows.length, 1, "Apenas 1 item deve restar na comment_queue");
assert.equal(depois.rows[0].comment_id, comProprio);
assert.equal(depois.rows[0].text, "Apoio total ao titular!");
console.log("✓ Teste 1: Comentário do titular ('proprio') preservado na comment_queue.");

// 2. Verifica que comentário de adversário foi removido da comment_queue
const adv = await db.query(`select 1 from comment_queue where comment_id = '${comAdv}'`);
assert.equal(adv.rows.length, 0, "Comentários de adversário devem ter sido expurgados da fila");
console.log("✓ Teste 2: Comentário de adversário expurgado com sucesso da comment_queue.");

// 3. Verifica que a tabela comments do adversário segue intacta (nenhuma medição se perde)
const comAdvCheck = await db.query(`select id from comments where id = '${comAdv}'`);
assert.equal(comAdvCheck.rows.length, 1, "comments histórico permanece intacto para respeitar invariantes 1 e 9");
console.log("✓ Teste 3: Registro em 'comments' do adversário segue intacto para fins de métrica.");

console.log("0023_fila_so_do_titular: Todas as asserções passaram com 100% de sucesso!");
