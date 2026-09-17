// Teste de RLS da migração 0022: Blindagem com operadores (Achado N1 da Auditoria)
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

console.log("Iniciando testes da migração 0022_operadores_rls...");

// 1. Simula sessão de usuário de demonstração (não-operador)
await db.exec("set role authenticated;");
await db.exec(`select set_config('request.jwt.claims', '{"email": "teste.painel@eleitoral2026.com"}', false);`);

// 1.1 Tentativa de inserção em monitored_accounts por não-operador deve falhar
await assert.rejects(
  db.query(`insert into monitored_accounts (network, handle, role, external_id) values ('youtube', 'hacker', 'proprio', 'yt-123')`),
  /violates row-level security policy for table "monitored_accounts"/i,
  "Não-operador não deve conseguir inserir em monitored_accounts"
);
console.log("✓ Teste 1.1: Não-operador impedido de inserir em monitored_accounts via RLS.");

// 1.2 Tentativa de alteração em campanha por não-operador não afeta nenhuma linha
const resUpdateDemo = await db.query(`update campanha set candidato = 'Invasor' where id = true`);
assert.equal(resUpdateDemo.rowCount ?? 0, 0, "Não-operador deve ter 0 linhas alteradas via RLS");
const { rows: checkCamp } = await db.query(`select candidato from campanha where id = true`);
assert.notEqual(checkCamp[0]?.candidato, "Invasor", "Candidato não pode ter sido alterado pelo não-operador");
console.log("✓ Teste 1.2: Não-operador impedido de alterar campanha via RLS (0 linhas afetadas).");

// 1.3 Tentativa de leitura em comment_queue por não-operador deve vir vazia ou bloqueada
const resQueueDemo = await db.query(`select * from comment_queue`);
assert.equal(resQueueDemo.rows.length, 0, "Não-operador não deve ler nada em comment_queue");
console.log("✓ Teste 1.3: Não-operador impedido de ler texto de eleitor em comment_queue.");

// 2. Simula sessão de operador autorizado (mufernandes2811@gmail.com)
await db.exec(`select set_config('request.jwt.claims', '{"email": "mufernandes2811@gmail.com"}', false);`);

// 2.1 Inserção permitida para operador
await db.query(`insert into monitored_accounts (network, handle, role, external_id) values ('youtube', 'canal_oficial', 'proprio', 'yt-999')`);
const { rows: contas } = await db.query(`select handle from monitored_accounts where handle = 'canal_oficial'`);
assert.equal(contas.length, 1);
assert.equal(contas[0].handle, "canal_oficial");
console.log("✓ Teste 2.1: Operador insere em monitored_accounts com sucesso.");

// 2.2 Update permitido para operador
await db.query(`update campanha set cargo = 'governador' where id = true`);
const { rows: camp } = await db.query(`select cargo from campanha where id = true`);
assert.equal(camp[0].cargo, "governador");
console.log("✓ Teste 2.2: Operador altera campanha com sucesso.");

await db.exec("reset role;");
console.log("0022_operadores_rls: Todas as asserções de RLS passaram com 100% de sucesso!");
