// Serviço central de gerenciamento e consumo dos Motores de IA
// Lista de modelos 100% dinâmica via API do provedor (sem listas pré-determinadas).

/**
 * Faz requisição prioritariamente pelo proxy local (/api/proxy-models)
 * para evitar bloqueios de CORS do navegador, com fallback para fetch direto.
 *
 * Com `body`, a chamada é POST — é o caminho da análise de sentimento, que
 * precisa mandar o comentário para o modelo. Sem `body`, é GET (lista de modelos).
 */
async function fetchViaProxyOuDireto(url, headers = {}, body = null) {
  try {
    const res = await fetch("/api/proxy-models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, headers, body })
    });
    if (res.ok) return await res.json();
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  } catch (proxyErr) {
    // Se o proxy local não estiver disponível (ex: hospedagem estática externa), tenta chamada direta
    const directRes = await fetch(url, body
      ? { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : { headers });
    if (!directRes.ok) {
      const err = await directRes.json().catch(() => ({}));
      throw new Error(err.error?.message || err.error || `HTTP ${directRes.status}`);
    }
    return await directRes.json();
  }
}

export const AI_PROVIDERS = {
  gemini: {
    id: "gemini",
    name: "Gemini (Google)",
    badge: "Recomendado",
    placeholder: "AIzaSy...",
    defaultModel: "gemini-2.5-flash",
    models: [], // Sem lista pré-determinada: preenchida exclusivamente pela API do Google
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API Gemini não informada");
      const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${key}`;
      const res = await fetch(url);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error?.message || `Erro ${res.status}: Chave Gemini inválida`);
      }
      const json = await res.json();
      const list = (json.models || [])
        .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
        .map((m) => {
          const id = m.name.replace("models/", "");
          return { id, name: `${m.displayName || id} (${id})` };
        });
      if (list.length === 0) throw new Error("Nenhum modelo de texto disponível retornado pelo Google Gemini");
      return list;
    },
    testEndpoint: async (key) => {
      const modelos = await AI_PROVIDERS.gemini.fetchModels(key);
      return modelos.length > 0;
    }
  },

  nvidia: {
    id: "nvidia",
    name: "NVIDIA",
    placeholder: "nvapi-...",
    defaultModel: "meta/llama-3.3-70b-instruct",
    models: [], // Sem lista pré-determinada: preenchida exclusivamente pela API da NVIDIA NIM
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API NVIDIA não informada");
      const json = await fetchViaProxyOuDireto("https://integrate.api.nvidia.com/v1/models", {
        "Authorization": `Bearer ${key}`
      });
      const data = json.data || [];
      if (data.length === 0) throw new Error("A API da NVIDIA não retornou modelos para esta chave");
      return data.map((m) => ({ id: m.id, name: `${m.id}` }));
    },
    testEndpoint: async (key) => {
      if (!key.startsWith("nvapi-") || key.length < 20) {
        throw new Error("Formato de chave NVIDIA inválido (deve iniciar com nvapi-)");
      }
      const modelos = await AI_PROVIDERS.nvidia.fetchModels(key);
      return modelos.length > 0;
    }
  },

  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    placeholder: "sk-or-v1-...",
    defaultModel: "auto",
    models: [], // Sem lista pré-determinada: preenchida exclusivamente pela API da OpenRouter
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API OpenRouter não informada");
      const res = await fetch("https://openrouter.ai/api/v1/models", {
        headers: { "Authorization": `Bearer ${key}` }
      });
      if (!res.ok) throw new Error(`Erro ${res.status}: Chave OpenRouter inválida ou falha na API`);
      const json = await res.json();
      const list = json.data || [];
      if (list.length === 0) throw new Error("A API da OpenRouter não retornou modelos para esta chave");
      return [
        { id: "auto", name: "Auto (Roteamento Automático OpenRouter)" },
        ...list.map((m) => ({ id: m.id, name: `${m.name || m.id} [${m.id}]` }))
      ];
    },
    testEndpoint: async (key) => {
      const res = await fetch("https://openrouter.ai/api/v1/auth/key", {
        headers: { "Authorization": `Bearer ${key}` }
      });
      if (!res.ok) throw new Error(`Erro ${res.status}: Chave OpenRouter inválida`);
      return true;
    }
  },

  openai: {
    id: "openai",
    name: "OpenAI",
    placeholder: "sk-proj-...",
    defaultModel: "gpt-4o-mini",
    models: [], // Sem lista pré-determinada: preenchida exclusivamente pela API da OpenAI
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API OpenAI não informada");
      const json = await fetchViaProxyOuDireto("https://api.openai.com/v1/models", {
        "Authorization": `Bearer ${key}`
      });
      const chatModels = (json.data || [])
        .map((m) => m.id)
        .filter((id) => id.includes("gpt") || id.startsWith("o1") || id.startsWith("o3") || id.startsWith("chatgpt"))
        .sort();
      if (chatModels.length === 0) throw new Error("Nenhum modelo de chat retornado pela API da OpenAI");
      return chatModels.map((id) => ({ id, name: id }));
    },
    testEndpoint: async (key) => {
      const modelos = await AI_PROVIDERS.openai.fetchModels(key);
      return modelos.length > 0;
    }
  },

  anthropic: {
    id: "anthropic",
    name: "Anthropic (Claude)",
    placeholder: "sk-ant-...",
    defaultModel: "claude-3-5-sonnet-20241022",
    models: [], // Sem lista pré-determinada: preenchida exclusivamente pela API da Anthropic
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API Anthropic não informada");
      const json = await fetchViaProxyOuDireto("https://api.anthropic.com/v1/models", {
        "x-api-key": key,
        "anthropic-version": "2023-06-01"
      });
      const data = json.data || [];
      if (data.length === 0) throw new Error("Nenhum modelo retornado pela API da Anthropic");
      return data.map((m) => ({ id: m.id, name: `${m.display_name || m.id} (${m.id})` }));
    },
    testEndpoint: async (key) => {
      if (!key.startsWith("sk-ant-") || key.length < 25) {
        throw new Error("Formato de chave Anthropic inválido (deve iniciar com sk-ant-)");
      }
      const modelos = await AI_PROVIDERS.anthropic.fetchModels(key);
      return modelos.length > 0;
    }
  },

  deepseek: {
    id: "deepseek",
    name: "DeepSeek",
    placeholder: "sk-...",
    defaultModel: "deepseek-chat",
    models: [], // Sem lista pré-determinada: preenchida exclusivamente pela API da DeepSeek
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API DeepSeek não informada");
      const json = await fetchViaProxyOuDireto("https://api.deepseek.com/models", {
        "Authorization": `Bearer ${key}`
      });
      const data = json.data || [];
      if (data.length === 0) throw new Error("Nenhum modelo retornado pela API da DeepSeek");
      return data.map((m) => ({ id: m.id, name: `${m.id}` }));
    },
    testEndpoint: async (key) => {
      const modelos = await AI_PROVIDERS.deepseek.fetchModels(key);
      return modelos.length > 0;
    }
  },

  kimi: {
    id: "kimi",
    name: "Kimi (Moonshot AI)",
    placeholder: "sk-...",
    defaultModel: "moonshot-v1-8k",
    models: [], // Sem lista pré-determinada: preenchida exclusivamente pela API do Kimi
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API Kimi Moonshot não informada");
      const json = await fetchViaProxyOuDireto("https://api.moonshot.cn/v1/models", {
        "Authorization": `Bearer ${key}`
      });
      const data = json.data || [];
      if (data.length === 0) throw new Error("Nenhum modelo retornado pela API da Moonshot");
      return data.map((m) => ({ id: m.id, name: `${m.id}` }));
    },
    testEndpoint: async (key) => {
      const modelos = await AI_PROVIDERS.kimi.fetchModels(key);
      return modelos.length > 0;
    }
  }
};

const STORAGE_KEY = "eleitoral_ai_config";

export function carregarConfigIA() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}

  // Padrão inicial
  return {
    provider: "gemini",
    model: "gemini-2.5-flash",
    hasServerKey: true,
    userKeys: {},
    providerModels: {},
    cachedModels: {}
  };
}

export function salvarConfigIA(config) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export async function testarConexaoIA(providerId, apiKey, modelId) {
  const prov = AI_PROVIDERS[providerId];
  if (!prov) throw new Error("Provedor não suportado");
  if (!apiKey) throw new Error("Informe uma chave de API para testar");
  return await prov.testEndpoint(apiKey, modelId);
}

export async function buscarModelosDoProvedor(providerId, apiKey) {
  const prov = AI_PROVIDERS[providerId];
  if (!prov) return [];
  if (!apiKey) throw new Error(`Informe a chave de API para listar os modelos de ${prov.name}`);
  return await prov.fetchModels(apiKey);
}

// ---------------------------------------------------------------- rubrica

// Categorias iguais ao enum `sentiment` do banco (migração 0001). Se a análise
// vai um dia gravar em `comment_analysis`, não pode existir um vocabulário da
// tela diferente do vocabulário da coluna.
export const SENTIMENTOS = ["positivo", "negativo", "neutro", "ironico_indeterminado"];

// A rubrica é escrita, não implícita: modelo genérico erra ironia em português
// político, e a categoria de dúvida existe justamente para ele ter para onde
// fugir em vez de chutar positivo ou negativo (§ 2.3 da spec).
export function montarPromptRubrica(comentario) {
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

// Separada da chamada HTTP para poder ser testada sem rede: é aqui que mora a
// decisão de recusar resposta fora da rubrica em vez de "consertar" com palpite.
export function interpretarRespostaRubrica(bruto) {
  const texto = String(bruto ?? "").trim();
  if (!texto) throw new Error("o modelo respondeu vazio");

  // Modelos costumam embrulhar JSON em ```json ... ``` mesmo quando proibidos.
  const semCerca = texto.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const inicio = semCerca.indexOf("{");
  const fim = semCerca.lastIndexOf("}");
  if (inicio === -1 || fim <= inicio) {
    throw new Error(`o modelo não devolveu JSON: ${semCerca.slice(0, 120)}`);
  }

  let obj;
  try {
    obj = JSON.parse(semCerca.slice(inicio, fim + 1));
  } catch (e) {
    throw new Error(`JSON inválido na resposta do modelo: ${e.message}`);
  }

  const sentimento = String(obj.sentimento ?? "").toLowerCase().trim();
  if (!SENTIMENTOS.includes(sentimento)) {
    // inv. 13: categoria fora da rubrica é ausência de análise, não um chute
    // convertido em "neutro" — neutro é uma afirmação, e seria falsa.
    throw new Error(`categoria fora da rubrica: "${obj.sentimento}"`);
  }

  const localidade = obj.localidade === null || obj.localidade === undefined
    ? null
    : String(obj.localidade).trim() || null;

  return {
    sentimento,
    ironico: sentimento === "ironico_indeterminado",
    tema: String(obj.tema ?? "Geral").trim() || "Geral",
    localidade,
    resumo: String(obj.justificativa ?? "").trim() || "sem justificativa declarada pelo modelo",
  };
}

// ---------------------------------------------------------------- chamada

// Quase todo provedor fala o dialeto /chat/completions da OpenAI. Gemini e
// Anthropic não — são os dois casos especiais abaixo, e nada mais.
const CHAT_OPENAI_COMPAT = {
  openai:     "https://api.openai.com/v1/chat/completions",
  deepseek:   "https://api.deepseek.com/chat/completions",
  kimi:       "https://api.moonshot.cn/v1/chat/completions",
  nvidia:     "https://integrate.api.nvidia.com/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
};

async function chamarModelo(providerId, model, key, prompt) {
  if (providerId === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
    const json = await fetchViaProxyOuDireto(url, {}, {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0, responseMimeType: "application/json" },
    });
    return json.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ?? "";
  }

  if (providerId === "anthropic") {
    const json = await fetchViaProxyOuDireto("https://api.anthropic.com/v1/messages", {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    }, {
      model,
      max_tokens: 400,
      temperature: 0,
      messages: [{ role: "user", content: prompt }],
    });
    return json.content?.map((c) => c.text ?? "").join("") ?? "";
  }

  const url = CHAT_OPENAI_COMPAT[providerId];
  if (!url) throw new Error(`provedor sem endpoint de análise: ${providerId}`);

  const json = await fetchViaProxyOuDireto(url, { "Authorization": `Bearer ${key}` }, {
    // "auto" é rótulo do seletor da OpenRouter, não um id de modelo válido.
    model: providerId === "openrouter" && (!model || model === "auto") ? "openrouter/auto" : model,
    temperature: 0,
    messages: [{ role: "user", content: prompt }],
  });
  return json.choices?.[0]?.message?.content ?? "";
}

// Análise de sentimento pela rubrica política, no modelo que o operador configurou.
//
// Não existe caminho de fallback aqui, de propósito: sem chave, sem rede ou com
// resposta fora da rubrica, esta função lança. Quem chama mostra ausência. Um
// classificador local por palavra-chave devolvendo o nome do modelo no rótulo
// seria número inventado com cara de análise — exatamente o que a invariante 13
// proíbe, e o mais caro de todos os erros possíveis numa peça de venda.
export async function analisarAmostraPolitica(comentario, config) {
  const texto = String(comentario ?? "").trim();
  if (!texto) throw new Error("nenhum comentário informado");

  const provider = config?.provider || "gemini";
  const prov = AI_PROVIDERS[provider];
  if (!prov) throw new Error(`provedor não suportado: ${provider}`);

  const model = config?.providerModels?.[provider] || config?.model || prov.defaultModel;
  const key = config?.userKeys?.[provider];
  if (!key) {
    throw new Error(`sentimento não configurado: cadastre a chave de ${prov.name} em "Trocar Motor de I.A."`);
  }

  const bruto = await chamarModelo(provider, model, key, montarPromptRubrica(texto));
  const analise = interpretarRespostaRubrica(bruto);

  return {
    engine: `${prov.name} (${model})`,
    ...analise,
    processadoEm: new Date().toISOString(),
  };
}
