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
];

const db = await PGlite.create();
await db.exec("create role anon; create role authenticated; create role service_role;");

for (const arquivo of ORDEM) {
  await db.exec(readFileSync(join(DIR, arquivo), "utf8"));
}

console.log("ok  todas as migrações até 0017 aplicaram com sucesso");

// Inserir conta teste e diretriz
const { rows: [acc] } = await db.query(`
  insert into monitored_accounts (network, handle, role, display_name)
  values ('tiktok', 'teste_candidato', 'proprio', 'Candidato Teste')
  returning id;
`);

await db.query(`
  insert into account_tactical_guidance (account_id, network, role, termometro, temas, diretriz_conteudo)
  values ($1, 'tiktok', 'proprio', '{"apoio_pct": 70, "criticas_pct": 20}'::jsonb, '[{"tema": "Educação"}]'::jsonb, 'Reforçar propostas de educação na zona leste')
`, [acc.id]);

const res = await db.query(`select * from account_tactical_guidance where account_id = $1`, [acc.id]);
assert.equal(res.rows.length, 1);
assert.equal(res.rows[0].role, "proprio");
assert.equal(res.rows[0].diretriz_conteudo, "Reforçar propostas de educação na zona leste");

console.log("0017_diretrizes_taticas_conta: asserções passaram com 100% de sucesso!");
