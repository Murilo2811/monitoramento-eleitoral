// Esta função decide quem gasta dinheiro e quem apaga cadastro. O teste anterior
// afirmava o contrário do que o sistema precisa: que um e-mail desconhecido
// (`coord@campanha.com.br`) tinha escrita liberada. Era o achado A2 da auditoria
// de 15/09/2026 escrito como asserção — e, com o cadastro público do Supabase
// aberto, "desconhecido" quer dizer "qualquer estranho que criou uma conta".
//
// O caso que não pode voltar é o primeiro: e-mail fora da lista de operadores tem
// de ser restrito.
import assert from "node:assert/strict";
import { isReadOnlyEmail, ERRO_READONLY_MSG } from "./auth-permissions.js";

// --- o caso que motivou a mudança

delete process.env.OPERADORES_EMAILS;
delete process.env.READONLY_EMAILS;

// Sem lista de operadores configurada, ninguém escreve. Fecha por falta de
// configuração: implantar sem a variável deixa o painel em 403, não em aberto.
assert.equal(isReadOnlyEmail("coord@campanha.com.br"), true,
  "sem OPERADORES_EMAILS, nenhuma identidade escreve");

process.env.OPERADORES_EMAILS = "operadora@exemplo.org, chefe@exemplo.org";

// O estranho que criou a própria conta não está na lista, e por isso não escreve.
assert.equal(isReadOnlyEmail("estranho@exemplo.org"), true,
  "quem não é operador é restrito — este é o achado A2");

// E quem é operador continua trabalhando.
assert.equal(isReadOnlyEmail("operadora@exemplo.org"), false);
assert.equal(isReadOnlyEmail("chefe@exemplo.org"), false);

// --- normalização (comportamento que já existia e não pode se perder)

assert.equal(isReadOnlyEmail("OPERADORA@EXEMPLO.ORG"), false, "insensível a maiúsculas");
assert.equal(isReadOnlyEmail("  operadora@exemplo.org  "), false, "ignora espaços");

// --- ausência de identidade

// Token sem e-mail não é identidade para autorizar. Antes isto liberava escrita.
assert.equal(isReadOnlyEmail(""), true, "e-mail vazio não escreve");
assert.equal(isReadOnlyEmail(null), true, "sem e-mail não escreve");
assert.equal(isReadOnlyEmail(undefined), true);
assert.equal(isReadOnlyEmail(42), true, "tipo errado não escreve");

// --- conta de demonstração

// A proibição explícita vence a permissão: a conta de demonstração existe para ser
// entregue a um cliente em potencial, e não pode gastar o orçamento da coleta nem
// se alguém a colocar por engano na lista de operadores.
process.env.OPERADORES_EMAILS = "operadora@exemplo.org, teste.painel@eleitoral2026.com";
assert.equal(isReadOnlyEmail("teste.painel@eleitoral2026.com"), true,
  "demonstração continua somente leitura mesmo listada como operadora");
assert.equal(isReadOnlyEmail("TESTE.PAINEL@ELEITORAL2026.COM"), true);

// READONLY_EMAILS acrescenta contas de demonstração sem tocar no código.
process.env.OPERADORES_EMAILS = "operadora@exemplo.org, visitante@exemplo.org";
process.env.READONLY_EMAILS = "visitante@exemplo.org";
assert.equal(isReadOnlyEmail("visitante@exemplo.org"), true,
  "READONLY_EMAILS restringe mesmo quem está em OPERADORES_EMAILS");
assert.equal(isReadOnlyEmail("operadora@exemplo.org"), false);

// --- a mensagem precisa dizer o que fazer

assert.ok(ERRO_READONLY_MSG.includes("OPERADORES_EMAILS"),
  "quem receber o 403 tem de saber qual variável configurar");

console.log("auth-permissions: ok");
