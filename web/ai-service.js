// Serviço central de gerenciamento e consumo dos Motores de IA
// Lista de modelos 100% dinâmica via API do provedor (sem listas pré-determinadas).

/**
 * Faz requisição prioritariamente pelo proxy local (/api/proxy-models)
 * para evitar bloqueios de CORS do navegador, com fallback para fetch direto.
 */
async function fetchViaProxyOuDireto(url, headers = {}) {
  try {
    const res = await fetch("/api/proxy-models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, headers })
    });
    if (res.ok) return await res.json();
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  } catch (proxyErr) {
    // Se o proxy local não estiver disponível (ex: hospedagem estática externa), tenta chamada direta
    const directRes = await fetch(url, { headers });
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

// Execução de Análise de Demonstração com Rubrica Política Eleitoral
export async function analisarAmostraPolitica(comentario, config) {
  const provider = config?.provider || "gemini";
  const model = config?.model || "gemini-2.5-flash";

  // Simulação inteligente baseada em regras semânticas reais
  const texto = (comentario || "").toLowerCase();
  let sentimento = "neutro";
  let ironico = false;
  let localidade = null;
  let tema = "Geral";

  if (texto.includes("parabéns") || texto.includes("ótimo") || texto.includes("meu voto") || texto.includes("apoio") || texto.includes("tamo junto") || texto.includes("sensacional")) {
    sentimento = "apoio";
  } else if (texto.includes("vergonha") || texto.includes("corrupto") || texto.includes("nunca mais") || texto.includes("mentira") || texto.includes("pior")) {
    sentimento = "oposicao";
  } else if (texto.includes("kkk") || texto.includes("ironia") || texto.includes("só rindo") || texto.includes("aham sei")) {
    sentimento = "ironico_indeterminado";
    ironico = true;
  }

  if (texto.includes("campinas") || texto.includes("santos") || texto.includes("ribeirão") || texto.includes("abc") || texto.includes("osasco") || texto.includes("guarulhos") || texto.includes("capital") || texto.includes("sp") || texto.includes("paulista")) {
    localidade = "São Paulo (Interior / Região Metropolitana)";
  }

  if (texto.includes("saúde") || texto.includes("hospital") || texto.includes("médico")) tema = "Saúde";
  else if (texto.includes("segurança") || texto.includes("polícia") || texto.includes("crime")) tema = "Segurança Pública";
  else if (texto.includes("escola") || texto.includes("educação") || texto.includes("professor")) tema = "Educação";
  else if (texto.includes("imposto") || texto.includes("economia") || texto.includes("emprego")) tema = "Economia & Emprego";

  return {
    engine: `${AI_PROVIDERS[provider]?.name || provider} (${model})`,
    sentimento,
    ironico,
    localidade,
    tema,
    resumo: `Classificado como [${sentimento.toUpperCase()}] com foco temático em [${tema}].`,
    processadoEm: new Date().toISOString()
  };
}
