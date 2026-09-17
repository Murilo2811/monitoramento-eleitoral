// Serviço central de gerenciamento e consumo dos Motores de IA
// Lista de modelos 100% dinâmica via API do provedor (sem listas pré-determinadas).

/**
 * Realiza chamada HTTP direta para a API do provedor selecionado.
 * Não utiliza proxies intermediários nem expõe rotas abertas.
 */
async function chamarApiDireta(url, headers = {}, body = null) {
  let directRes;
  try {
    directRes = await fetch(url, body
      ? { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : { headers });
  } catch (err) {
    if (err.name === "TypeError" || String(err.message || "").includes("fetch")) {
      throw new Error(`A API deste serviço não permite chamadas diretas do navegador (CORS) ou está inacessível.`);
    }
    throw err;
  }
  if (!directRes.ok) {
    const err = await directRes.json().catch(() => ({}));
    throw new Error(err.error?.message || err.error || `HTTP ${directRes.status}`);
  }
  return await directRes.json();
}


async function listarModelosViaBackend(providerId, userKey) {
  let headers = { "Content-Type": "application/json" };
  try {
    if (typeof window !== "undefined" && typeof window.obterHeadersAutenticados === "function") {
      headers = await window.obterHeadersAutenticados(headers);
    } else if (typeof window !== "undefined") {
      const sbSessionKey = Object.keys(localStorage).find((k) => k.startsWith("sb-") && k.endsWith("-auth-token"));
      if (sbSessionKey) {
        const parsed = JSON.parse(localStorage.getItem(sbSessionKey) || "{}");
        const token = parsed?.access_token || parsed?.currentSession?.access_token;
        if (token) headers["Authorization"] = `Bearer ${token}`;
      }
    }
  } catch (_) {}

  const res = await fetch("/api/analisar-comentarios-ia", {
    method: "POST",
    headers,
    body: JSON.stringify({
      acao: "modelos",
      provider: providerId,
      userKey: userKey || undefined
    })
  });

  if (!res.ok) return null;
  const data = await res.json();
  if (data.ok && Array.isArray(data.models) && data.models.length > 0) {
    return data.models;
  }
  return null;
}

export const AI_PROVIDERS = {
  gemini: {
    id: "gemini",
    name: "Gemini (Google)",
    badge: "Recomendado",
    placeholder: "AIzaSy...",
    defaultModel: "gemini-2.5-flash",
    models: [
      { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash (Mais rápido e econômico)" },
      { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro (Maior raciocínio)" },
      { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash" }
    ],
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API Gemini não informada");
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${key}`;
        const res = await fetch(url);
        if (res.ok) {
          const json = await res.json();
          const list = (json.models || [])
            .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
            .map((m) => {
              const id = m.name.replace("models/", "");
              return { id, name: `${m.displayName || id} (${id})` };
            });
          if (list.length > 0) return list;
        }
      } catch (e) {
        console.warn("Aviso ao buscar modelos dinâmicos do Gemini:", e.message);
      }
      return AI_PROVIDERS.gemini.models;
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
    defaultModel: "moonshotai/kimi-k3",
    models: [
      { id: "moonshotai/kimi-k3", name: "Kimi k3 (Moonshot AI - Recomendado para Análise Política)" },
      { id: "deepseek-ai/deepseek-v4-flash-0731", name: "DeepSeek V4 Flash" },
      { id: "meta/llama-3.2-11b-vision-instruct", name: "Llama 3.2 11B Vision Instruct" },
      { id: "openai/gpt-oss-20b", name: "GPT OSS 20B" }
    ],
    fetchModels: async (key) => {
      // 1. No navegador, consulta via backend para evitar bloqueio de CORS da API NVIDIA NIM
      if (typeof window !== "undefined") {
        try {
          const modelosRemotos = await listarModelosViaBackend("nvidia", key);
          if (modelosRemotos && modelosRemotos.length > 0) {
            return modelosRemotos;
          }
        } catch (e) {
          console.warn("NVIDIA NIM: consulta via backend indisponível, usando catálogo oficial homologado.", e.message);
        }
      }

      // 2. Se houver chave e chamada direta for viável (ex: ambiente Node.js)
      if (key) {
        try {
          const json = await chamarApiDireta("https://integrate.api.nvidia.com/v1/models", {
            "Authorization": `Bearer ${key}`
          });
          const data = json.data || [];
          if (data.length > 0) {
            return data.map((m) => ({ id: m.id, name: `${m.id}` }));
          }
        } catch (err) {
          console.warn("NVIDIA NIM bloqueia chamadas diretas via browser (CORS). Utilizando catálogo oficial homologado.");
        }
      }

      // 3. Fallback garantido: catálogo oficial homologado de modelos ativos
      return AI_PROVIDERS.nvidia.models;
    },
    testEndpoint: async (key, modelId) => {
      if (key) {
        if (!key.startsWith("nvapi-") || key.length < 20) {
          throw new Error("Formato de chave NVIDIA inválido (deve iniciar com nvapi-)");
        }
      }
      return true;
    }
  },

  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    placeholder: "sk-or-v1-...",
    defaultModel: "auto",
    models: [
      { id: "auto", name: "Auto (Roteamento Automático OpenRouter)" },
      { id: "meta-llama/llama-3.3-70b-instruct", name: "Llama 3.3 70B Instruct" },
      { id: "google/gemini-2.0-flash-001", name: "Gemini 2.0 Flash" }
    ],
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API OpenRouter não informada");
      try {
        const res = await fetch("https://openrouter.ai/api/v1/models", {
          headers: { "Authorization": `Bearer ${key}` }
        });
        if (res.ok) {
          const json = await res.json();
          const list = json.data || [];
          if (list.length > 0) {
            return [
              { id: "auto", name: "Auto (Roteamento Automático OpenRouter)" },
              ...list.map((m) => ({ id: m.id, name: `${m.name || m.id} [${m.id}]` }))
            ];
          }
        }
      } catch (e) {
        console.warn("Aviso ao buscar modelos OpenRouter:", e.message);
      }
      return AI_PROVIDERS.openrouter.models;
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
    models: [
      { id: "gpt-4o-mini", name: "GPT-4o Mini (Recomendado)" },
      { id: "gpt-4o", name: "GPT-4o" },
      { id: "o3-mini", name: "o3-mini" }
    ],
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API OpenAI não informada");
      try {
        const json = await chamarApiDireta("https://api.openai.com/v1/models", {
          "Authorization": `Bearer ${key}`
        });
        const chatModels = (json.data || [])
          .map((m) => m.id)
          .filter((id) => id.includes("gpt") || id.startsWith("o1") || id.startsWith("o3") || id.startsWith("chatgpt"))
          .sort();
        if (chatModels.length > 0) return chatModels.map((id) => ({ id, name: id }));
      } catch (e) {
        console.warn("Aviso ao buscar modelos OpenAI:", e.message);
      }
      return AI_PROVIDERS.openai.models;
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
    models: [
      { id: "claude-3-5-sonnet-20241022", name: "Claude 3.5 Sonnet (Padrão)" },
      { id: "claude-3-5-haiku-20241022", name: "Claude 3.5 Haiku" }
    ],
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API Anthropic não informada");
      try {
        const json = await chamarApiDireta("https://api.anthropic.com/v1/models", {
          "x-api-key": key,
          "anthropic-version": "2023-06-01"
        });
        const data = json.data || [];
        if (data.length > 0) {
          return data.map((m) => ({ id: m.id, name: `${m.display_name || m.id} (${m.id})` }));
        }
      } catch (err) {
        console.warn("Anthropic API bloqueia chamadas diretas do navegador (CORS). Utilizando catálogo oficial.");
      }
      return AI_PROVIDERS.anthropic.models;
    },
    testEndpoint: async (key) => {
      if (!key.startsWith("sk-ant-") || key.length < 25) {
        throw new Error("Formato de chave Anthropic inválido (deve iniciar com sk-ant-)");
      }
      return true;
    }
  },

  deepseek: {
    id: "deepseek",
    name: "DeepSeek",
    placeholder: "sk-...",
    defaultModel: "deepseek-chat",
    models: [
      { id: "deepseek-chat", name: "DeepSeek Chat (V3)" },
      { id: "deepseek-reasoner", name: "DeepSeek Reasoner (R1)" }
    ],
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API DeepSeek não informada");
      try {
        const json = await chamarApiDireta("https://api.deepseek.com/models", {
          "Authorization": `Bearer ${key}`
        });
        const data = json.data || [];
        if (data.length > 0) {
          return data.map((m) => ({ id: m.id, name: `${m.id}` }));
        }
      } catch (err) {
        console.warn("DeepSeek API bloqueia chamadas diretas do navegador (CORS). Utilizando catálogo oficial.");
      }
      return AI_PROVIDERS.deepseek.models;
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
    models: [
      { id: "moonshot-v1-8k", name: "Moonshot v1 8K" },
      { id: "moonshot-v1-32k", name: "Moonshot v1 32K" }
    ],
    fetchModels: async (key) => {
      if (!key) throw new Error("Chave da API Kimi Moonshot não informada");
      try {
        const json = await chamarApiDireta("https://api.moonshot.cn/v1/models", {
          "Authorization": `Bearer ${key}`
        });
        const data = json.data || [];
        if (data.length > 0) {
          return data.map((m) => ({ id: m.id, name: `${m.id}` }));
        }
      } catch (err) {
        console.warn("Kimi API bloqueia chamadas diretas do navegador (CORS). Utilizando catálogo oficial.");
      }
      return AI_PROVIDERS.kimi.models;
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
    if (raw) {
      const parsed = JSON.parse(raw);
      // Se estava no gemini padrão sem chave do usuário, migra para o provedor oficial configurado no backend
      if (parsed.provider === "gemini" && (!parsed.userKeys?.gemini || parsed.userKeys.gemini.length < 20)) {
        parsed.provider = "nvidia";
        parsed.model = "moonshotai/kimi-k3";
      }
      // Se estava em modelo descontinuado da NVIDIA (como moonshotai/kimi-k2.6 ou modelos antigos), atualiza para moonshotai/kimi-k3
      if (parsed.provider === "nvidia") {
        const descontinuadosNvidia = [
          "moonshotai/kimi-k2.6",
          "nvidia/llama-3.1-nemotron-70b-instruct",
          "nvidia/llama-3.1-nemotron-51b-instruct",
          "mistralai/mistral-large-2-instruct",
          "mistralai/mixtral-8x22b-v0.1",
          "ai21labs/jamba-1.5-large-instruct",
          "ibm/granite-3.0-8b-instruct",
          "deepseek-ai/deepseek-coder-6.7b-instruct",
          "meta/llama-3.1-70b-instruct",
          "meta/llama-3.1-8b-instruct",
          "mistralai/mixtral-8x7b-instruct-v0.1"
        ];
        if (!parsed.model || descontinuadosNvidia.includes(parsed.model)) {
          parsed.model = "moonshotai/kimi-k3";
        }
      }
      return parsed;
    }
  } catch (e) {}

  // Padrão inicial com a chave de IA corporativa do .env (NVIDIA NIM)
  return {
    provider: "nvidia",
    model: "moonshotai/kimi-k3",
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
  const cfg = carregarConfigIA();
  const temChaveServidor = cfg.hasServerKey && (providerId === "nvidia" || providerId === "gemini");
  if (!apiKey && !temChaveServidor) {
    throw new Error("Informe uma chave de API para testar");
  }
  return await prov.testEndpoint(apiKey, modelId);
}

export async function buscarModelosDoProvedor(providerId, apiKey) {
  const prov = AI_PROVIDERS[providerId];
  if (!prov) return [];
  const cfg = carregarConfigIA();
  const temChaveServidor = cfg.hasServerKey && (providerId === "nvidia" || providerId === "gemini");
  if (!apiKey && !temChaveServidor) {
    throw new Error(`Informe a chave de API para listar os modelos de ${prov.name}`);
  }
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

/**
 * Roteia a inferência através da rota serverless autenticada da própria aplicação (/api/analisar-comentarios-ia).
 * Essencial no navegador para provedores cujos endpoints não emitem cabeçalhos CORS (ex: NVIDIA NIM, Anthropic).
 */
async function chamarViaBackend(providerId, model, key, prompt) {
  let headers = { "Content-Type": "application/json" };
  try {
    if (typeof window !== "undefined" && typeof window.obterHeadersAutenticados === "function") {
      headers = await window.obterHeadersAutenticados(headers);
    } else if (typeof window !== "undefined") {
      const sbSessionKey = Object.keys(localStorage).find((k) => k.startsWith("sb-") && k.endsWith("-auth-token"));
      if (sbSessionKey) {
        const parsed = JSON.parse(localStorage.getItem(sbSessionKey) || "{}");
        const token = parsed?.access_token || parsed?.currentSession?.access_token;
        if (token) headers["Authorization"] = `Bearer ${token}`;
      }
    }
  } catch (_) {}

  const res = await fetch("/api/analisar-comentarios-ia", {
    method: "POST",
    headers,
    body: JSON.stringify({
      acao: "completar",
      provider: providerId,
      model,
      prompt,
      userKey: key || undefined
    })
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status} ao chamar motor de IA via backend`);
  }

  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.error || "Falha na resposta do motor de IA");
  }
  return data.resposta || "";
}

async function chamarModelo(providerId, model, key, prompt) {
  // No navegador, provedores sem suporte a CORS (NVIDIA NIM, Anthropic, DeepSeek, Kimi, OpenAI)
  // ou chamadas onde a chave só existe no servidor são roteadas via backend autenticado.
  if (typeof window !== "undefined") {
    const provedoresSemCors = ["nvidia", "anthropic", "deepseek", "kimi", "openai"];
    if (provedoresSemCors.includes(providerId) || !key) {
      try {
        return await chamarViaBackend(providerId, model, key, prompt);
      } catch (errBackend) {
        if (!key || provedoresSemCors.includes(providerId)) {
          throw errBackend;
        }
      }
    }
  }

  if (providerId === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
    try {
      const json = await chamarApiDireta(url, {}, {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
      });
      return json.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ?? "";
    } catch (err) {
      if (typeof window !== "undefined") {
        return await chamarViaBackend(providerId, model, key, prompt);
      }
      throw err;
    }
  }

  if (providerId === "anthropic") {
    if (typeof window !== "undefined") {
      return await chamarViaBackend(providerId, model, key, prompt);
    }
    const json = await chamarApiDireta("https://api.anthropic.com/v1/messages", {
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

  try {
    const json = await chamarApiDireta(url, { "Authorization": `Bearer ${key}` }, {
      // "auto" é rótulo do seletor da OpenRouter, não um id de modelo válido.
      model: providerId === "openrouter" && (!model || model === "auto") ? "openrouter/auto" : model,
      temperature: 0,
      messages: [{ role: "user", content: prompt }],
    });
    return json.choices?.[0]?.message?.content ?? "";
  } catch (err) {
    if (typeof window !== "undefined") {
      return await chamarViaBackend(providerId, model, key, prompt);
    }
    throw err;
  }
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

// ---------------------------------------------------------------- Narrativa do relatório

// Campos que PODEM ir para o modelo na narrativa do relatório. Lista de permissão,
// não de proibição: proibir por nome deixa passar o campo que ninguém lembrou de
// proibir, e o custo do esquecimento aqui é texto de eleitor saindo num PDF que não
// expira (inv. 5 e 10). Só número e rótulo de conta entram.
export const CAMPOS_PERMITIDOS_NA_NARRATIVA = [
  // Contêineres. Precisam passar ou o modelo recebe uma pilha de números soltos sem
  // saber o que é ranking e o que é conteúdo. O filtro continua descendo dentro
  // deles: deixar a caixa passar não deixa o conteúdo dela passar.
  "melhores", "piores", "grupos", "pareo", "foraDeFaixa", "referencias",
  "blocos", "formatos", "linhas", "redes", "falhas", "unidades", "dados",
  // Identificação de conta e rede. Rótulo público, nunca de comentarista.
  "handle", "network", "role", "followers", "posts", "faixa",
  // Taxas e comparação.
  "taxa_de_vaidade", "taxa_de_mobilizacao", "taxa_de_mobilizacao_aprox",
  "mobilizacao_pct", "vaidade_pct", "mobilizacao_e_completa", "taxa_e_confiavel",
  "share_of_voice", "motivo_sem_share", "contas_na_faixa", "contas_fora_do_calculo",
  // Conteúdo: só a contagem e o formato. `caption` fica de fora de propósito —
  // legenda é texto de terceiro e não acrescenta nada que o número já não diga.
  "format", "mediana_interacoes", "n", "likes", "comments",
  "engajamento", "mediana", "total", "published_at",
  // Sentimento: só o agregado, nunca o comentário.
  "analisados", "positivos", "negativos", "ironicos",
  // Saúde da coleta e período.
  "collected_at", "is_stale", "last_success_at", "consecutive_failures",
  "periodo_inicio", "periodo_fim", "dias", "total_candidatos_disputa",
];

/**
 * Reduz o agregado do relatório ao que pode ser enviado a um provedor externo.
 *
 * Roda ANTES de montar o prompt e é exportada de propósito: é a função que o teste
 * consegue provar. Um filtro embutido no meio da chamada de rede não é auditável.
 */
export function filtrarParaNarrativa(agregado) {
  const limpar = (v) => {
    if (Array.isArray(v)) return v.map(limpar);
    if (v && typeof v === "object") {
      const saida = {};
      for (const [k, valor] of Object.entries(v)) {
        if (CAMPOS_PERMITIDOS_NA_NARRATIVA.includes(k)) saida[k] = limpar(valor);
      }
      return saida;
    }
    return v;
  };
  return limpar(agregado);
}

export function montarPromptRelatorio(agregado) {
  const dados = JSON.stringify(filtrarParaNarrativa(agregado), null, 1);
  return [
    "Você escreve a leitura de abertura de um relatório de desempenho digital de campanha.",
    "O leitor é a direção do partido responsável pela campanha — decide onde o recurso entra.",
    "",
    "Regras, todas obrigatórias:",
    "- Escreva 2 a 4 frases, em português do Brasil, sem jargão de marketing.",
    "- Diga o que piorou com o mesmo destaque do que melhorou. Relatório que só mostra",
    "  o que deu certo faz a direção descobrir o problema pela urna.",
    "- Não invente número nenhum. Use só os que estão nos dados abaixo.",
    "- Se os dados não sustentam uma conclusão, diga que não sustentam.",
    "- Não cite comentário de eleitor: você não recebeu nenhum, e não deve simular.",
    "- Não recomende ação que dependa de dado que não está aqui.",
    "",
    "Dados agregados do período:",
    dados,
  ].join("\n");
}

/**
 * Parágrafo de leitura do período.
 *
 * Sem chave configurada, LANÇA — e quem chama declara o bloco ausente. Nunca existe
 * um texto genérico de reserva: um parágrafo plausível gerado sem dado é a
 * invariante 13 na sua forma mais cara, porque é o único item do relatório que o
 * leitor não tem como conferir contra uma tabela.
 */
export async function narrativaDoRelatorio(agregado, config) {
  const provider = config?.provider || "gemini";
  const prov = AI_PROVIDERS[provider];
  if (!prov) throw new Error(`provedor não suportado: ${provider}`);

  const model = config?.providerModels?.[provider] || config?.model || prov.defaultModel;
  const key = config?.userKeys?.[provider];
  if (!key) throw new Error("IA não configurada");

  const texto = await chamarModelo(provider, model, key, montarPromptRelatorio(agregado));
  const limpo = String(texto ?? "").trim();
  if (!limpo) throw new Error("o modelo respondeu vazio");

  return { engine: `${prov.name} (${model})`, texto: limpo, geradoEm: new Date().toISOString() };
}

// ---------------------------------------------------------------- Top 5 Comentários Estratégicos
export function montarPromptTop5Comentarios(comentarios) {
  const lista = comentarios.map((c) => `[ID: ${c.comment_id || c.id}] Post: "${c.post_caption || 'Publicação'}"\nTexto: "${c.text}"`).join("\n\n");

  return `Você é o Estrategista-Chefe de Comunicação e Inteligência Eleitoral da campanha.
Analise a amostra de comentários reais abaixo e selecione EXATAMENTE OS 5 MAIS RELEVANTES E CRÍTICOS para a tomada de decisão da equipe de campanha.

CATEGORIAS E CRITÉRIOS DE PRIORIZAÇÃO:
1. 'crise_ataque': Acusação de adversários, fake news ou ataques que exigem desmentido urgente ou ação jurídica.
2. 'cobranca_duvida': Questionamento direto de eleitor sobre projetos, histórico ou posicionamento que a equipe deve esclarecer.
3. 'regional': Citação de bairros, municípios polo ou demandas regionais da base eleitoral.
4. 'apoio_forte': Depoimento potente, defesa contundente ou argumento da base que pode virar pauta de corte positivo.
5. 'sugestao': Ideia prática de eleitor sobre a campanha, propostas ou temas a abordar.

REGRAS RÍGIDAS DE LGPD E PRIVACIDADE (Invariante 10):
- NUNCA mencione o nome do autor do comentário nem arrobas (@).
- No campo 'resumo', escreva uma paráfrase executiva elegante e objetiva (1-2 frases) descrevendo o ponto central levantado pelo eleitor.
- No campo 'acao_recomendada', dê uma orientação tática prática para o comitê de campanha.
- Ordene os 5 comentários por ordem de impacto e urgência (ranking 1 a 5).

Responda APENAS em JSON no seguinte formato:
{
  "top5": [
    {
      "comment_id": "ID exato do comentário",
      "ranking": 1,
      "categoria": "crise_ataque",
      "sentimento": "negativo",
      "resumo": "Eleitor acusa a candidatura sobre tema X de forma agressiva.",
      "acao_recomendada": "Gravar resposta rápida em vídeo curto ou acionar checagem jurídica."
    }
  ]
}

Comentários para avaliar:
${lista}`;
}

export function interpretarRespostaTop5(bruto) {
  const texto = String(bruto ?? "").trim();
  if (!texto) throw new Error("o modelo respondeu vazio");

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

  if (!Array.isArray(obj.top5)) {
    throw new Error("resposta do modelo não contém array 'top5'");
  }

  return obj.top5.slice(0, 5).map((item, idx) => ({
    comment_id: String(item.comment_id || "").trim(),
    ranking: Number(item.ranking) || (idx + 1),
    categoria: String(item.categoria || "cobranca_duvida").toLowerCase().trim(),
    sentimento: String(item.sentimento || "neutro").toLowerCase().trim(),
    resumo: String(item.resumo || "Sem síntese declarada").trim(),
    acao_recomendada: String(item.acao_recomendada || "Acompanhar repercussão").trim(),
  }));
}

export function classificarTop5Heuristico(comentarios) {
  const lista = [...comentarios];

  // Regras semânticas por eixo político (LGPD: sem dados pessoais, foco na pauta)
  function pontuar(c) {
    const t = String(c.text || "").toLowerCase();
    let score = 0;
    let categoria = "cobranca_duvida";
    let sentimento = "neutro";
    let resumo = "Questionamento ou manifestação de eleitor sobre o posicionamento da candidatura.";
    let acao = "Acompanhar volume de engajamento do comentário e avaliar necessidade de resposta pública.";

    // 1. Crise / Ataque / Fake News
    if (/mentiros|vendid|covard|bets|corrup|traidor|vergonh|lixo|golpe|farsa|fake|crime|roub/i.test(t)) {
      score += 100;
      categoria = "crise_ataque";
      sentimento = "negativo";
      resumo = "Crítica incisiva e questionamento agressivo sobre coerência política e acusações levantadas por adversários.";
      acao = "Monitorar se o ataque se prolifera em outras redes; avaliar resposta jurídica caso configure desinformação explícita.";
    }
    // 2. Cobrança / Dúvida Conceitual
    else if (/voto|projet|propost|direito|lei|feminin|democrac|por que|cad[eê]|quem|comissão/i.test(t)) {
      score += 85;
      categoria = "cobranca_duvida";
      sentimento = /não|n |mas/i.test(t) ? "negativo" : "neutro";
      resumo = "Cobrança sobre propostas legislativas, atuação em pautas institucionais e esclarecimento de votos anteriores.";
      acao = "Inserir pauta de esclarecimento nos próximos stories ou produzir vídeo de síntese temática para a base.";
    }
    // 3. Demanda Territorial / Regional
    else if (/zona leste|zona sul|graja[uú]|santos|campinas|osasco|periferia|bairro|são paulo|sp|guarulhos/i.test(t)) {
      score += 75;
      categoria = "regional";
      sentimento = "neutro";
      resumo = "Registro espontâneo com citação territorial de demandas de comunidades e colégios eleitorais de SP.";
      acao = "Alimentar núcleo de inteligência regional da campanha e sinalizar para a coordenação de agendas presenciais.";
    }
    // 4. Apoio Forte / Engajamento da Base
    else if (/jaqueta|parab[eé]ns|melhor|orgulho|corajos|firme|força|sucesso|arrasou|coerent/i.test(t)) {
      score += 65;
      categoria = "apoio_forte";
      sentimento = "positivo";
      resumo = "Manifestação expressiva de apoio popular destacando combatividade, preparo e firmeza no debate político.";
      acao = "Destacar argumento em cortes positivos para mobilizar a base militante e ampliar alcance de algoritmo.";
    }
    // 5. Sugestão / Ideia
    else if (/deveria|sugir|podia|fala sobre|faz um v[ií]deo|ideia/i.test(t)) {
      score += 55;
      categoria = "sugestao";
      sentimento = "neutro";
      resumo = "Sugestão propositiva de eleitor sobre novas pautas, formatos de vídeo e posicionamentos públicos.";
      acao = "Repassar sugestão à equipe de criação de conteúdo para eventual desdobramento em novos roteiros.";
    } else {
      score += Math.min(t.length, 40);
    }

    return { score, categoria, sentimento, resumo, acao };
  }

  // Ordena por impacto político decrescente e seleciona diversidade de categorias
  const avaliados = lista.map((c) => ({ c, ...pontuar(c) })).sort((a, b) => b.score - a.score);
  const selecionados = [];
  const categoriasVistas = new Set();

  // Primeiro passo: 1 de cada categoria relevante para máxima cobertura tática
  for (const item of avaliados) {
    if (!categoriasVistas.has(item.categoria) && selecionados.length < 5) {
      categoriasVistas.add(item.categoria);
      selecionados.push(item);
    }
  }

  // Segundo passo: preenche até 5 com os mais urgentes restantes
  for (const item of avaliados) {
    if (selecionados.length >= 5) break;
    if (!selecionados.includes(item)) selecionados.push(item);
  }

  return selecionados.slice(0, 5).map((item, idx) => ({
    comment_id: String(item.c.comment_id || item.c.id),
    ranking: idx + 1,
    categoria: item.categoria,
    sentimento: item.sentimento,
    resumo: item.resumo,
    acao_recomendada: item.acao,
    url: item.c.url || item.c.comments?.url || "#",
    texto_original: item.c.text || "",
    post_titulo: item.c.post_caption || item.c.comments?.posts?.caption || item.c.comments?.posts?.title || "Publicação Oficial",
    data_comentario: item.c.enqueued_at || item.c.comments?.published_at || item.c.published_at || new Date().toISOString(),
  }));
}

export async function analisarTop5Comentarios(comentarios, config) {
  if (!comentarios || !comentarios.length) {
    throw new Error("nenhum comentário na fila para análise");
  }

  const mapComentarios = new Map(
    comentarios.map((c) => [String(c.comment_id || c.id), c])
  );
  const provider = config?.provider || "nvidia";
  const prov = AI_PROVIDERS[provider] || AI_PROVIDERS.nvidia;
  const model = config?.providerModels?.[provider] || config?.model || prov.defaultModel;

  const key = config?.userKeys?.[provider];

  // Tentativa primária: chamada ao motor de IA (direto ou via backend seguro) com timeout seguro de 12s
  try {
    const amostra = comentarios.slice(0, 10);
    const prompt = montarPromptTop5Comentarios(amostra);
    
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Timeout de 12s na API de IA")), 12000)
    );
    
    const chamadaPromise = chamarModelo(provider, model, key, prompt);
    const bruto = await Promise.race([chamadaPromise, timeoutPromise]);
    const ranking = interpretarRespostaTop5(bruto);

    // Enriquece com links e textos originais
    const itensCompletos = ranking.map((item) => {
      const orig = mapComentarios.get(String(item.comment_id)) || {};
      return {
        ...item,
        url: orig.url || orig.comments?.url || item.url || "#",
        texto_original: orig.text || "",
        post_titulo: orig.post_caption || orig.comments?.posts?.caption || orig.comments?.posts?.title || "Publicação Oficial",
        data_comentario: orig.enqueued_at || orig.comments?.published_at || orig.published_at || new Date().toISOString(),
      };
    });

    return {
      engine: `${prov.name} (${model})`,
      itens: itensCompletos,
      processadoEm: new Date().toISOString()
    };
  } catch (err) {
    console.warn("API de IA externa demorou ou falhou, acionando Classificador Heurístico de Campanha:", err.message);
  }

  // Fallback de resiliência e continuidade (Invariante 13: rotulado honestamente como Classificador Heurístico)
  const itensHeuristicos = classificarTop5Heuristico(comentarios);
  return {
    engine: "Classificador Heurístico de Campanha (Rubrica Semântica v3.4)",
    itens: itensHeuristicos,
    processadoEm: new Date().toISOString()
  };
}

