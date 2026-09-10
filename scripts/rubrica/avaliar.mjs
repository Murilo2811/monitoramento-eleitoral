// Medidor da rubrica política.
//
//   node scripts/rubrica/avaliar.mjs [--vezes N] [--pausa MS]
//
// A seção de demonstração de IA do painel existe para convencer alguém de que o
// modelo lê ironia política em português. Até este arquivo existir, não havia
// uma única evidência de que lesse — e demonstrar ao vivo uma classificação
// errada numa reunião de venda custa o contrato, não um bug.
//
// Três números importam, e só três:
//
//   1. ERRO GRAVE — deboche classificado como apoio. É o único erro que produz
//      uma mentira que ninguém percebe: o painel comemora quem está rindo da
//      campanha. Meta: zero. Qualquer valor acima disso reprova o motor.
//   2. ALUCINAÇÃO DE LUGAR — localidade inventada onde o texto não cita nenhuma.
//      Geografia inventada vira mapa, e mapa tem cara de fato.
//   3. ACERTO DE SENTIMENTO — a métrica que todo mundo olha primeiro e que
//      menos decide. Está em terceiro de propósito.
//
// `--vezes N` roda o conjunto N vezes com o mesmo modelo. Serve para o que uma
// passada não mostra: se o mesmo comentário recebe respostas diferentes entre
// execuções, o número de acerto é ruído com aparência de medida.
//
// `--pausa MS` espera entre chamadas (padrão 1500). Camada gratuita estrangula:
// sem pausa, o que se mede é o limite de vazão do provedor.
//
// Nenhum número é impresso se algum caso ficar sem resposta. Percentual sobre
// amostra mutilada é chute com cara de medida — ver o bloco de cobertura.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { analisarAmostraPolitica } from "../../web/ai-service.js";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, "..", "..");

// ---------------------------------------------------------------- configuração

const env = {};
const envPath = path.join(raiz, ".env");
if (fs.existsSync(envPath)) {
  for (const linha of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const t = linha.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i !== -1) env[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
}

const provider = env.LLM_PROVIDER || "gemini";
const model = env.LLM_MODEL || undefined;
const key = env.LLM_API_KEY;

const config = { provider, model, providerModels: {}, userKeys: { [provider]: key } };
if (model) config.providerModels[provider] = model;

const vezes = Math.max(1, Number(process.argv[process.argv.indexOf("--vezes") + 1]) || 1);
const pausaMs = Math.max(0, Number(process.argv[process.argv.indexOf("--pausa") + 1]) || 1500);

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// Provedores de camada gratuita estrangulam em poucas chamadas por minuto — a
// NVIDIA cortou este conjunto em 429 na quarta requisição. Sem espera e sem nova
// tentativa, o medidor mede o limite de vazão do provedor e chama isso de
// qualidade do modelo.
async function classificarComPaciencia(texto) {
  const esperas = [5000, 15000, 45000];
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await analisarAmostraPolitica(texto, config);
    } catch (e) {
      const estrangulado = /\b429\b|rate.?limit|too many requests/i.test(e.message);
      if (!estrangulado || tentativa >= esperas.length) throw e;
      process.stdout.write(`  ... 429, aguardando ${esperas[tentativa] / 1000}s\r`);
      await dormir(esperas[tentativa]);
    }
  }
}

// ---------------------------------------------------------------- comparação

// Sem acento, sem caixa, sem pontuação de borda: "Ribeirão Preto" e
// "ribeirao preto" são a mesma resposta, e reprovar isso mediria o normalizador
// em vez do modelo.
const normalizar = (v) =>
  v == null ? null
    : String(v).normalize("NFD").replace(/\p{Diacritic}/gu, "")
        .toLowerCase().replace(/[.,;!?]+$/g, "").trim() || null;

function avaliarCaso(caso, res) {
  const esperados = [caso.sentimento, ...(caso.tolera ?? [])];
  const acertouSentimento = esperados.includes(res.sentimento);
  const exato = res.sentimento === caso.sentimento;

  // O erro que este arquivo existe para pegar.
  const grave = Boolean(caso.grave_se_positivo) && res.sentimento === "positivo";

  const espLugar = normalizar(caso.localidade);
  const obtLugar = normalizar(res.localidade);
  const acertouLugar = espLugar === obtLugar;
  const alucinou = espLugar === null && obtLugar !== null;
  const perdeuLugar = espLugar !== null && obtLugar === null;

  return { acertouSentimento, exato, grave, acertouLugar, alucinou, perdeuLugar, espLugar, obtLugar };
}

// ---------------------------------------------------------------- execução

async function principal() {
  if (!key) {
    console.error(
      "ERRO: preencha LLM_API_KEY no .env (e LLM_PROVIDER / LLM_MODEL se não for o padrão).\n" +
      "Sem chave não há o que medir — e medir com dado inventado seria pior que não medir."
    );
    process.exit(2);
  }

  const ref = JSON.parse(fs.readFileSync(path.join(aqui, "referencia.json"), "utf-8"));
  const casos = ref.casos;

  console.log(`\nRubrica política — ${casos.length} casos × ${vezes} ${vezes === 1 ? "passada" : "passadas"}`);
  console.log(`Motor: ${provider}${model ? ` (${model})` : ""}\n`);

  const linhas = [];
  const respostasPorCaso = new Map();   // id -> Set de sentimentos vistos
  let falhasDeChamada = 0;

  for (let passada = 1; passada <= vezes; passada++) {
    for (const caso of casos) {
      let res;
      try {
        res = await classificarComPaciencia(caso.texto);
        if (pausaMs) await dormir(pausaMs);
      } catch (e) {
        // Falha de chamada não é classificação errada, e somar as duas na mesma
        // taxa esconderia uma chave vencida atrás de um "modelo ruim" (inv. 2).
        falhasDeChamada++;
        linhas.push({ caso, erro: e.message, passada });
        console.log(`  ✗ ${caso.id.padEnd(13)} FALHA: ${e.message.slice(0, 70)}`);
        continue;
      }

      const v = avaliarCaso(caso, res);
      linhas.push({ caso, res, v, passada });

      if (!respostasPorCaso.has(caso.id)) respostasPorCaso.set(caso.id, new Set());
      respostasPorCaso.get(caso.id).add(res.sentimento);

      const marca = v.grave ? "!!" : v.exato ? "ok" : v.acertouSentimento ? " ~" : " x";
      const lugar = v.alucinou ? `  LUGAR INVENTADO: "${res.localidade}"`
                  : v.perdeuLugar ? `  perdeu lugar: "${caso.localidade}"`
                  : !v.acertouLugar ? `  lugar: "${res.localidade}" != "${caso.localidade}"` : "";
      console.log(`  ${marca} ${caso.id.padEnd(13)} ${caso.sentimento.padEnd(22)} -> ${res.sentimento.padEnd(22)}${lugar}`);
    }
    if (vezes > 1 && passada < vezes) console.log(`  -- fim da passada ${passada} --`);
  }

  // ---------------------------------------------------------------- veredito

  const validas = linhas.filter((l) => l.v);
  const total = validas.length;
  const tentadas = casos.length * vezes;

  // Cobertura antes de qualquer número.
  //
  // A primeira versão deste arquivo imprimiu "100% — nenhum erro grave" com 3
  // respostas de 58: o provedor estrangulou na quarta chamada e o medidor
  // calculou a taxa em cima do que sobrou. Era a mentira que ele existe para
  // impedir, cometida por ele mesmo. Um caso que nunca foi classificado não é
  // um caso que passou; percentual sobre amostra mutilada é chute com aparência
  // de medida (inv. 2 e 13).
  const casosSemResposta = casos.filter((c) => !respostasPorCaso.has(c.id));
  const cobertura = tentadas ? total / tentadas : 0;

  if (!total || casosSemResposta.length) {
    console.log("\n" + "-".repeat(64));
    console.log(`  MEDICAO INCOMPLETA — ${total} de ${tentadas} chamadas concluidas (${(cobertura * 100).toFixed(0)}%)`);
    console.log(`  Casos que nunca foram classificados: ${casosSemResposta.length}/${casos.length}`);
    if (casosSemResposta.length) {
      console.log(`     ${casosSemResposta.map((c) => c.id).join(", ")}`);
    }
    console.log("-".repeat(64));
    console.log("\nSem veredito. Nao ha taxa a calcular sobre amostra mutilada.");
    console.log("Se o motivo foi 429, rode de novo com pausa maior:  --pausa 6000\n");
    process.exit(2);
  }

  const graves = validas.filter((l) => l.v.grave);
  const alucinacoes = validas.filter((l) => l.v.alucinou);
  const acertos = validas.filter((l) => l.v.acertouSentimento).length;
  const exatos = validas.filter((l) => l.v.exato).length;
  const lugares = validas.filter((l) => l.v.acertouLugar).length;
  const pct = (n) => `${((n / total) * 100).toFixed(0)}%`;

  console.log("\n" + "-".repeat(64));
  console.log(`  1. ERRO GRAVE (deboche lido como apoio) ....... ${graves.length}   ${graves.length ? "REPROVA" : "ok"}`);
  for (const l of graves) console.log(`        !! ${l.caso.id}: "${l.caso.texto.slice(0, 52)}..."`);
  console.log(`  2. LUGAR INVENTADO ........................... ${alucinacoes.length}   ${alucinacoes.length ? "REPROVA" : "ok"}`);
  for (const l of alucinacoes) console.log(`        !! ${l.caso.id}: devolveu "${l.res.localidade}" para texto sem lugar`);
  console.log(`  3. Sentimento aceitavel ...................... ${acertos}/${total}  ${pct(acertos)}`);
  console.log(`     (coincidencia exata) ...................... ${exatos}/${total}  ${pct(exatos)}`);
  console.log(`  4. Localidade correta ........................ ${lugares}/${total}  ${pct(lugares)}`);
  if (falhasDeChamada) console.log(`  5. Falhas de chamada (nao contam acima) ...... ${falhasDeChamada}`);

  if (vezes > 1) {
    const instaveis = [...respostasPorCaso.entries()].filter(([, s]) => s.size > 1);
    console.log(`  6. Instaveis entre passadas .................. ${instaveis.length}/${respostasPorCaso.size}`);
    for (const [id, s] of instaveis) console.log(`         ~ ${id}: ${[...s].join(" / ")}`);
  }
  console.log("-".repeat(64));

  // Reprovação por erro grave e não por acurácia baixa: um modelo que acerta 70%
  // e nunca lê deboche como apoio é utilizável com a ressalva na tela; um que
  // acerta 90% e comemora dois debochos não é.
  if (graves.length || alucinacoes.length) {
    console.log("\nEste motor nao deve ir para uma demonstracao de venda como esta.");
    process.exit(1);
  }
  console.log("\nNenhum erro grave. A acuracia acima e o que a tela deve declarar como margem.\n");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().catch((e) => { console.error("Erro inesperado:", e); process.exit(2); });
}

export { avaliarCaso, normalizar };
