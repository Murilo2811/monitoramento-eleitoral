// Analisador da fila de comentários — Fase 2.
//
// Este é o arquivo que faz a invariante 10 ser verdade em vez de intenção: o texto
// escrito por eleitor entra na `comment_queue`, é lido aqui, e a linha é APAGADA no
// mesmo ciclo. Depois disso o banco tem categoria, tema, sinal geográfico e a URL
// do comentário — nenhuma palavra de eleitor.
//
// Sem chave de LLM configurada esta função não faz nada e diz isso. A fila vence
// sozinha em 7 dias (migração 0002) e o painel mostra "sentimento não configurado".
// Nunca zero, nunca categoria chutada.
//
// Segredos (Supabase → Edge Functions → Secrets):
//   LLM_PROVIDER   gemini | openai | anthropic | deepseek | kimi | nvidia | openrouter
//   LLM_MODEL      id do modelo no provedor
//   LLM_API_KEY    chave do provedor

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { normalizarNomeLugar } from "../_shared/amostragem.ts";
import {
  chamarLLM,
  interpretarRespostaRubrica,
  montarPromptRubrica,
  RUBRICA_VERSAO,
} from "../_shared/rubrica.ts";
import { verificarServiceRole } from "../_shared/auth.ts";

// Teto por execução. Existe para o custo do modelo ser previsível e para a função
// não estourar o tempo dela: o que sobrar é analisado no ciclo seguinte, e o que
// não for analisado em 7 dias é apagado sem análise, de propósito.
const LOTE = 25;

interface LinhaFila {
  id: string;
  comment_id: string;
  text: string;
  comments: { post_id: string; posts: { account_id: string } | null } | null;
}

/**
 * Casa o lugar citado com a hierarquia declarada em `unidades_geograficas`.
 *
 * Sem correspondência exata de nome, devolve null e o sinal geográfico fica só
 * como texto em `comment_analysis.geo_signal`. Adivinhar a unidade por semelhança
 * ("Santo André" virando "Santos") produziria mapa errado com cara de certo — e o
 * mapa é a tela em que ninguém desconfia do número.
 */
function casarUnidade(localidade: string | null, porNome: Map<string, string>): string | null {
  if (!localidade) return null;
  return porNome.get(normalizarNomeLugar(localidade)) ?? null;
}

async function analisarLinha(
  db: SupabaseClient,
  linha: LinhaFila,
  cfg: { provider: string; model: string; key: string },
  porNome: Map<string, string>,
): Promise<"analisado" | "erro"> {
  try {
    const bruto = await chamarLLM(
      cfg.provider,
      cfg.model,
      cfg.key,
      montarPromptRubrica(linha.text),
    );
    const a = interpretarRespostaRubrica(bruto);

    const { error } = await db.from("comment_analysis").upsert({
      comment_id: linha.comment_id,
      sentiment: a.sentimento,
      themes: a.tema && a.tema !== "Geral" ? [a.tema] : [],
      geo_signal: a.localidade,
      model: `${cfg.provider}:${cfg.model}`,
      rubric_version: RUBRICA_VERSAO,
    }, { onConflict: "comment_id,rubric_version", ignoreDuplicates: true });
    if (error) throw new Error(`comment_analysis: ${error.message}`);

    // Sinal geográfico agregável, quando o lugar citado é uma unidade conhecida.
    const unidadeId = casarUnidade(a.localidade, porNome);
    const postId = linha.comments?.post_id;
    const accountId = linha.comments?.posts?.account_id;
    if (unidadeId && postId && accountId) {
      await db.from("post_geo_signals").upsert({
        post_id: postId,
        account_id: accountId,
        unidade_id: unidadeId,
        source: "comment_ner",
        // Sinal de comentário é enviesado por construção (§ 2.4): quem comenta
        // dizendo o lugar não é amostra da audiência. Confiança abaixo de 1 é o
        // registro disso no próprio dado, não número decorativo.
        confidence: 0.5,
      }, { onConflict: "post_id,unidade_id,source", ignoreDuplicates: true });
    }

    // inv. 10: o texto sai do banco agora, não "depois".
    await db.from("comment_queue").delete().eq("id", linha.id);
    return "analisado";
  } catch (_e) {
    // Linha fica na fila: o próximo ciclo tenta de novo, e se nunca der, ela vence
    // em 7 dias e é apagada sem análise. Nenhuma categoria é inventada aqui.
    return "erro";
  }
}

Deno.serve(async (req) => {
  if (!verificarServiceRole(req)) {
    return Response.json({ error: "não autorizado" }, { status: 401 });
  }

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const provider = Deno.env.get("LLM_PROVIDER") ?? "";
  const model = Deno.env.get("LLM_MODEL") ?? "";
  const key = Deno.env.get("LLM_API_KEY") ?? "";

  if (!provider || !model || !key) {
    // 200 com motivo declarado: não é falha de coleta, é recurso desligado.
    return Response.json({
      ok: false,
      motivo: "sentimento não configurado (LLM_PROVIDER / LLM_MODEL / LLM_API_KEY)",
      analisados: 0,
    });
  }

  const { data: fila, error } = await db
    .from("comment_queue")
    .select("id, comment_id, text, comments(post_id, posts(account_id))")
    .gt("expires_at", new Date().toISOString())
    .order("enqueued_at", { ascending: true })
    .limit(LOTE);

  if (error) return Response.json({ error: error.message }, { status: 500 });

  const { data: unidades } = await db.from("unidades_geograficas").select("id, nome");

  const porNome = new Map(
    (unidades ?? []).map((u: { id: string; nome: string }) => [normalizarNomeLugar(u.nome), u.id]),
  );

  let analisados = 0;
  let erros = 0;
  for (const linha of (fila ?? []) as unknown as LinhaFila[]) {
    if (await analisarLinha(db, linha, { provider, model, key }, porNome) === "analisado") {
      analisados++;
    } else {
      erros++;
    }
  }

  return Response.json({
    ok: true,
    lote: (fila ?? []).length,
    analisados,
    erros,
    rubrica: RUBRICA_VERSAO,
  });
});
