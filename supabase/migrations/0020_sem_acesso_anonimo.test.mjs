// Inv. 8: sem sessão autenticada, o banco não responde. Monta as migrações do zero —
// como no banco de uma campanha nova — e confere que nenhum objeto do schema public
// ficou legível ou gravável por `anon`.
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const DIR = dirname(fileURLToPath(import.meta.url));

// Mesma ordem do teste da 0017 (as migrações de pg_cron/pg_net não rodam no PGlite).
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
];

const db = await PGlite.create();
await db.exec("create role anon; create role authenticated; create role service_role;");
for (const arquivo of ORDEM) {
  await db.exec(readFileSync(join(DIR, arquivo), "utf8"));
}

const { rows: abertos } = await db.query(`
  select c.relname, p.priv
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) as p(priv)
  where n.nspname = 'public'
    and c.relkind in ('r', 'v', 'm')
    and has_table_privilege('anon', c.oid, p.priv)
  order by 1, 2`);
assert.deepEqual(abertos, [], `anon tem acesso a: ${JSON.stringify(abertos)}`);

const { rows: politicas } = await db.query(
  `select tablename, policyname from pg_policies where 'anon' = any(roles)`);
assert.deepEqual(politicas, [], `policy ainda cita anon: ${JSON.stringify(politicas)}`);

// Fechar para anon não pode fechar para quem está logado.
for (const t of ["account_tactical_guidance", "unidades_geograficas", "votos_historicos", "post_analise_ia"]) {
  const { rows: [r] } = await db.query(`select has_table_privilege('authenticated', $1, 'SELECT') as ok`, [t]);
  assert.ok(r.ok, `${t} perdeu a leitura de quem está logado`);
}

console.log("0020_sem_acesso_anonimo: nenhum objeto do schema public responde a anon.");
