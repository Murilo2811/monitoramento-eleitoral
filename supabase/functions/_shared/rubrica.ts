// Rubrica de sentimento do lado do servidor — Fase 2.
//
// ATENÇÃO, DIVERGÊNCIA CONTROLADA: o texto da rubrica existe duas vezes, aqui e
// em web/ai-service.js (a demonstração que roda no navegador com a chave do
// operador). Não é descuido: o navegador não importa TypeScript e a Edge Function
// não alcança arquivos fora de supabase/functions. O teste rubrica_test.ts compara
// os dois textos e falha se um for editado sem o outro — é o que impede a demo de
// mostrar uma classificação que o banco não reproduz.

export const RUBRICA_VERSAO = "pt-br-eleitoral-1";

// Categorias iguais ao enum `sentiment` do banco (migração 0001).
export const SENTIMENTOS = ["positivo", "negativo", "neutro", "ironico_indeterminado"] as const;
export type Sentimento = typeof SENTIMENTOS[number];

export interface Analise {
  sentimento: Sentimento;
  ironico: boolean;
  tema: string;
  localidade: string | null;
  resumo: string;
}

export function montarPromptRubrica(comentario: string): string {
  return `Você classifica comentários de eleitores em redes sociais brasileiras para um painel de campanha.

Regras da rubrica:
- "positivo": apoio, elogio, declaração de voto, defesa do candidato.
- "negativo": crítica, ataque, acusação, declaração de rejeição.
- "neutro": pergunta, cobrança factual, comentário sem carga avaliativa.
- "ironico_indeterminado": sarcasmo, deboche, riso ("kkk"), elogio que parece invertido, ou QUALQUER caso em que você não tem certeza entre positivo e negativo. Prefira esta categoria a chutar.

Extraia também:
- "tema": um tema de política pública em até 3 palavras (ex.: "Saúde", "Segurança pública", "Educação"), ou "Geral" se não houver.
- "localidade": o lugar mais específico citado no texto (bairro, cidade, região ou estado), exatamente como aparece; null se nenhum lugar for citado. Nunca deduza lugar a partir de sotaque, gíria ou suposição.
- "justificativa": uma frase curta explicando a classificação.

Responda SOMENTE com JSON no formato:
{"sentimento":"...","tema":"...","localidade":null,"justificativa":"..."}

Comentário a classificar:
"""
${comentario}
"""`;
}

/** Recusa resposta fora da rubrica em vez de "consertar" com palpite (inv. 13). */
export function interpretarRespostaRubrica(bruto: unknown): Analise {
  const texto = String(bruto ?? "").trim();
  if (!texto) throw new Error("o modelo respondeu vazio");

  const semCerca = texto.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const inicio = semCerca.indexOf("{");
  const fim = semCerca.lastIndexOf("}");
  if (inicio === -1 || fim <= inicio) {
    throw new Error(`o modelo não devolveu JSON: ${semCerca.slice(0, 120)}`);
  }

  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(semCerca.slice(inicio, fim + 1));
  } catch (e) {
    throw new Error(`JSON inválido na resposta do modelo: ${(e as Error).message}`);
  }

  const sentimento = String(obj.sentimento ?? "").toLowerCase().trim();
  if (!(SENTIMENTOS as readonly string[]).includes(sentimento)) {
    throw new Error(`categoria fora da rubrica: "${obj.sentimento}"`);
  }

  const localidade = obj.localidade === null || obj.localidade === undefined
    ? null
    : String(obj.localidade).trim() || null;

  return {
    sentimento: sentimento as Sentimento,
    ironico: sentimento === "ironico_indeterminado",
    tema: String(obj.tema ?? "Geral").trim() || "Geral",
    localidade,
    resumo: String(obj.justificativa ?? "").trim() || "sem justificativa declarada pelo modelo",
  };
}

// ---------------------------------------------------------------- chamada

const CHAT_OPENAI_COMPAT: Record<string, string> = {
  openai: "https://api.openai.com/v1/chat/completions",
  deepseek: "https://api.deepseek.com/chat/completions",
  kimi: "https://api.moonshot.cn/v1/chat/completions",
  nvidia: "https://integrate.api.nvidia.com/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
};

async function json(url: string, init: RequestInit) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`llm ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return await res.json();
}

/** Uma chamada, temperatura 0. Sem retentativa: a fila tenta de novo no próximo ciclo. */
export async function chamarLLM(
  provider: string,
  model: string,
  key: string,
  prompt: string,
): Promise<string> {
  if (provider === "gemini") {
    const r = await json(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0, responseMimeType: "application/json" },
        }),
      },
    );
    return r.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  }

  if (provider === "anthropic") {
    const r = await json("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 400,
        temperature: 0,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    return r.content?.map((c: { text?: string }) => c.text ?? "").join("") ?? "";
  }

  const url = CHAT_OPENAI_COMPAT[provider];
  if (!url) throw new Error(`provedor sem endpoint de análise: ${provider}`);

  const r = await json(url, {
    method: "POST",
    headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: provider === "openrouter" && (!model || model === "auto") ? "openrouter/auto" : model,
      temperature: 0,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  return r.choices?.[0]?.message?.content ?? "";
}
