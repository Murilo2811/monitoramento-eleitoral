// Teste ponta a ponta do relatório: estrutura → HTML → PDF de verdade.
//
// Roda o Chromium do Playwright contra o HTML e o CSS REAIS, e gera um PDF A4 com
// `page.pdf()`. Sem servidor, sem Supabase e sem credencial — o render foi separado
// em render-relatorio.js exatamente para isto. Um teste que exigisse sessão do
// Supabase quebraria o `npm test` de qualquer pessoa que não tivesse login, e um
// teste que ninguém consegue rodar não protege nada.
//
// O que ele existe para pegar:
//   1. texto de eleitor aparecendo no PDF (inv. 5 e 10) — um PDF não expira
//   2. ausência impressa como 0 (inv. 2, 7 e 13)
//   3. o horário da coleta sumindo do documento (§ 7: o risco nº 1 do projeto)
//   4. os controles de tela vazando para o papel
//   5. a folha deixando de gerar PDF
//
// Rodar: node web/relatorio.e2e.test.mjs

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { montarRelatorio } from "./logic-relatorio.js";
import { renderizarRelatorio } from "./render-relatorio.js";

const DIR = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(DIR, "relatorio.css"), "utf8");

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  console.log("relatorio-e2e: playwright ausente — pulado (npm i para habilitar)");
  process.exit(0);
}

// ------------------------------------------------------------------- fixture
//
// Texto de eleitor entra DE PROPÓSITO na entrada, em todos os campos por onde ele
// poderia realisticamente chegar. Se qualquer um deles sair no PDF, o teste quebra.
const ISCA = "VOTO NESSE DAI COM CERTEZA";

const rel = montarRelatorio({
  inicio: new Date("2026-09-03T03:00:00Z"),
  fim: new Date("2026-09-11T02:59:59Z"),
  campanha: {
    candidato: "Fulana de Tal", cargo: "Deputado Federal", territorio: "SP",
    total_candidatos_disputa: 800,
  },
  diasDeSerie: 40,
  serieComecaEm: new Date("2026-08-01T00:00:00Z"),
  iaConfigurada: false,
  ranking: [
    { account_id: "a1", handle: "fulana", network: "instagram", role: "proprio",
      followers: 50000, posts: 6, faixa: 4, taxa_e_confiavel: true,
      taxa_de_vaidade: 0.021, taxa_de_mobilizacao_aprox: 0.004, mobilizacao_e_completa: false },
    { account_id: "a2", handle: "rival", network: "instagram", role: "par",
      followers: 42000, posts: null, faixa: 4, taxa_e_confiavel: true,
      taxa_de_vaidade: null, taxa_de_mobilizacao_aprox: null, mobilizacao_e_completa: false },
  ],
  posts: [
    { post_id: "p1", network: "instagram", published_at: "2026-09-05T13:00:00Z",
      format: "reel", likes: 4200, comments: 310, collected_at: "2026-09-10T21:00:00Z",
      caption: ISCA, comment_text: ISCA, author_hash: "deadbeef" },
    { post_id: "p2", network: "instagram", published_at: "2026-09-07T13:00:00Z",
      format: "foto", likes: 180, comments: 9, collected_at: "2026-09-10T21:00:00Z",
      caption: ISCA },
    { post_id: "p3", network: "instagram", published_at: "2026-09-08T13:00:00Z",
      format: "carrossel", likes: 900, comments: 40, collected_at: "2026-09-10T21:00:00Z" },
    { post_id: "p4", network: "instagram", published_at: "2026-09-09T13:00:00Z",
      format: "reel", likes: 1500, comments: 120, collected_at: "2026-09-10T21:00:00Z" },
  ],
  saude: [
    { network: "instagram", last_success_at: "2026-09-10T21:00:00Z", consecutive_failures: 0 },
    { network: "tiktok", last_success_at: "2026-09-06T21:00:00Z", consecutive_failures: 4 },
  ],
  fatia: [],
  formato: [],
  sentimento: [],
  regional: [],
});

const html = renderizarRelatorio(rel, { agora: "2026-09-11T12:00:00Z" });

// Falta de navegador não é falha de código. Quem clonou o repositório e não rodou
// `npx playwright install chromium` ainda precisa que o `npm test` passe — teste que
// quebra por causa do ambiente ensina a equipe a ignorar o resultado do teste.
let navegador;
try {
  navegador = await chromium.launch();
} catch (e) {
  if (!/Executable doesn't exist/.test(String(e))) throw e;
  console.log("relatorio-e2e: Chromium não instalado — pulado "
    + "(`npx playwright install chromium` para habilitar)");
  process.exit(0);
}
const pagina = await navegador.newPage();
await pagina.setContent(
  `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${css}</style></head>`
  + '<body><div class="controles so-tela"><button>Salvar em PDF</button>'
  + '<input type="date" value="2026-09-03"></div>'
  + `<div class="folha">${html}</div></body></html>`,
  { waitUntil: "load" },
);

const texto = await pagina.evaluate(() => document.body.innerText);

// ------------------------------------------------- 1. nenhum texto de eleitor
assert.ok(!texto.includes(ISCA),
  "texto de eleitor apareceu no relatório — um PDF não expira, e a inv. 10 deixa de "
  + "valer no instante em que ele é encaminhado");
assert.ok(!texto.includes("deadbeef"), "hash de autor apareceu no relatório (inv. 5)");
assert.ok(!html.includes(ISCA), "texto de eleitor está no HTML, mesmo que invisível");

// ------------------------------------------------- 2. ausência nunca vira zero
//
// A conta 'rival' tem posts null e as duas taxas null. As três células têm de sair
// como ausência declarada, não como 0.
assert.ok(texto.includes("sem dados"), "célula sem medição não foi marcada como ausente");
assert.ok(!/\b0,00%/.test(texto),
  "taxa ausente foi impressa como 0,00% — zero é uma afirmação, e falsa");

const celulasAusentes = await pagina.evaluate(() =>
  [...document.querySelectorAll(".sem-dados")].map((e) => e.textContent.trim()));
assert.ok(celulasAusentes.length >= 3,
  `esperava ao menos 3 células de ausência, achei ${celulasAusentes.length}`);
assert.ok(celulasAusentes.every((t) => t === "sem dados"),
  "alguma célula de ausência renderizou outra coisa que não o aviso");

// ------------------------------------------- 3. horário da coleta no documento
assert.match(texto, /coletado \d{2}\/\d{2}/,
  "post sem horário de coleta impresso — o risco nº 1 é dado velho com cara de novo");
assert.ok(texto.includes("Gerado em"), "o documento não diz quando foi gerado");
assert.ok(texto.includes("Brasília"),
  "o horário precisa dizer o fuso: UTC no banco, São Paulo na tela (inv. 4)");

// --------------------------------------------------- 4. seções e ressalvas
for (const secao of ["Leitura do período", "Como estamos contra o páreo",
  "O que rendeu e o que não rendeu", "Saúde da coleta", "Como ler estes números"]) {
  assert.ok(texto.includes(secao), `seção ausente do relatório: ${secao}`);
}
assert.equal(rel.ressalvas.length, 4);
for (const r of rel.ressalvas) {
  assert.ok(texto.includes(r.slice(0, 40)), "ressalva não saiu no rodapé");
}
assert.ok(texto.includes("800 candidatos"),
  "o denominador da disputa sumiu — 'à frente de 1 de 2' sem ele mente por omissão");

// A rede que parou tem de aparecer nomeada, não sumir com o próprio silêncio.
assert.ok(texto.includes("tiktok") && texto.includes("Pelo menos uma rede parou"),
  "rede com falha de coleta não foi denunciada no relatório");

// Blocos sem base saem como ausência escrita, com motivo.
assert.ok(texto.includes("Sem dado"), "bloco vazio não declarou ausência");
assert.ok(texto.includes("IA não configurada") || texto.includes("indisponível"),
  "sem chave de IA o bloco de leitura tem de se declarar ausente");

// ------------------------------------------------ 5. o PDF sai de verdade
const pdf = await pagina.pdf({ format: "A4", printBackground: true });
assert.ok(pdf.length > 5000, `PDF pequeno demais para ter conteúdo: ${pdf.length} bytes`);
assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-", "o arquivo gerado não é um PDF");

// Os controles são de tela e não podem ir para o papel.
const naTela = await pagina.evaluate(() =>
  getComputedStyle(document.querySelector(".controles")).display);
await pagina.emulateMedia({ media: "print" });
const noPapel = await pagina.evaluate(() =>
  getComputedStyle(document.querySelector(".controles")).display);
assert.notEqual(naTela, "none", "os controles somem também na tela — a página fica inútil");
assert.equal(noPapel, "none", "o seletor de data foi impresso dentro do PDF");

await navegador.close();

console.log(`relatorio-e2e: PDF de ${(pdf.length / 1024).toFixed(0)} KB gerado`);
console.log("ok  sem texto de eleitor, sem zero de ausência, com horário de coleta, A4");
