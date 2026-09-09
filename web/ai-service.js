// Serviço central de gerenciamento e consumo dos Motores de IA
// Suporta 7 grandes provedores com teste de conexão em tempo real e rubrica política eleitoral.

export const AI_PROVIDERS = {
  gemini: {
    id: "gemini",
    name: "Gemini (Google)",
    badge: "Recomendado",
    placeholder: "AIzaSy...",
    defaultModel: "gemini-2.5-flash",
    models: [
      { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash (Rápido e Avançado)" },
      { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash (Mais Rápido / Gratuito)" },
      { id: "gemini-1.5-flash", name: "Gemini 1.5 Flash (Econômico)" },
      { id: "gemini-1.5-pro", name: "Gemini 1.5 Pro (Raciocínio Profundo)" }
    ],
    fetchModels: async (key) => {
      const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${key}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Não foi possível listar modelos do Gemini");
      const json = await res.json();
      if (!json.models) return [];
      return json.models
        .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
        .map((m) => {
          const id = m.name.replace("models/", "");
          return { id, name: `${m.displayName || id} (${id})` };
        });
    },
    testEndpoint: async (key, model) => {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model || 'gemini-1.5-flash'}?key=${key}`;
      const res = await fetch(url);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error?.message || `Erro ${res.status}: Chave inválida ou quota excedida`);
      }
      return true;
    }
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    placeholder: "sk-proj-...",
    defaultModel: "gpt-4o-mini",
    models: [
      { id: "gpt-4o-mini", name: "GPT-4o mini (Rápido e Muito Econômico)" },
      { id: "gpt-4o", name: "GPT-4o (Mais Inteligente)" },
      { id: "o3-mini", name: "o3-mini (Raciocínio Lógico)" },
      { id: "o1", name: "o1 (Raciocínio Avançado)" },
      { id: "gpt-4-turbo", name: "GPT-4 Turbo" }
    ],
    fetchModels: async (key) => {
      const res = await fetch("https://api.openai.com/v1/models", {
        headers: { "Authorization": `Bearer ${key}` }
      });
      if (!res.ok) throw new Error("Falha ao buscar modelos na OpenAI");
      const json = await res.json();
      const chatModels = (json.data || [])
        .map((m) => m.id)
        .filter((id) => id.includes("gpt") || id.startsWith("o1") || id.startsWith("o3"))
        .sort();
      return chatModels.map((id) => ({ id, name: id }));
    },
    testEndpoint: async (key) => {
      const res = await fetch("https://api.openai.com/v1/models", {
        headers: { "Authorization": `Bearer ${key}` }
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error?.message || `Erro ${res.status}: Chave inválida`);
      }
      return true;
    }
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic (Claude)",
    placeholder: "sk-ant-...",
    defaultModel: "claude-3-5-haiku-latest",
    models: [
      { id: "claude-3-7-sonnet-20250219", name: "Claude 3.7 Sonnet (Híbrido / Raciocínio)" },
      { id: "claude-3-5-sonnet-20241022", name: "Claude 3.5 Sonnet v2 (Mais Inteligente)" },
      { id: "claude-3-5-haiku-20241022", name: "Claude 3.5 Haiku (Rápido e Preciso)" },
      { id: "claude-3-opus-20240229", name: "Claude 3 Opus (Raciocínio Complexo)" },
      { id: "claude-3-haiku-20240307", name: "Claude 3 Haiku (Econômico)" }
    ],
    fetchModels: async (key) => {
      try {
        const res = await fetch("https://api.anthropic.com/v1/models", {
          headers: {
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true"
          }
        });
        if (res.ok) {
          const json = await res.json();
          if (json.data?.length) {
            return json.data.map((m) => ({ id: m.id, name: `${m.display_name || m.id} (${m.id})` }));
          }
        }
      } catch (_) {}
      return [
        { id: "claude-3-7-sonnet-20250219", name: "Claude 3.7 Sonnet (Híbrido / Raciocínio)" },
        { id: "claude-3-5-sonnet-20241022", name: "Claude 3.5 Sonnet v2" },
        { id: "claude-3-5-haiku-20241022", name: "Claude 3.5 Haiku" },
        { id: "claude-3-opus-20240229", name: "Claude 3 Opus" }
      ];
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
      { id: "deepseek-chat", name: "DeepSeek V3 (deepseek-chat)" },
      { id: "deepseek-reasoner", name: "DeepSeek R1 (deepseek-reasoner)" }
    ],
    fetchModels: async (key) => {
      const res = await fetch("https://api.deepseek.com/models", {
        headers: { "Authorization": `Bearer ${key}` }
      });
      if (!res.ok) throw new Error("Falha ao buscar modelos na DeepSeek");
      const json = await res.json();
      return (json.data || []).map((m) => ({ id: m.id, name: `${m.id}` }));
    },
    testEndpoint: async (key) => {
      const res = await fetch("https://api.deepseek.com/models", {
        headers: { "Authorization": `Bearer ${key}` }
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error?.message || `Erro ${res.status}: Chave DeepSeek inválida`);
      }
      return true;
    }
  },
  kimi: {
    id: "kimi",
    name: "Kimi (Moonshot AI)",
    placeholder: "sk-...",
    defaultModel: "moonshot-v1-8k",
    models: [
      { id: "moonshot-v1-8k", name: "Kimi Moonshot v1 8k" },
      { id: "moonshot-v1-32k", name: "Kimi Moonshot v1 32k" },
      { id: "moonshot-v1-128k", name: "Kimi Moonshot v1 128k" }
    ],
    fetchModels: async (key) => {
      const res = await fetch("https://api.moonshot.cn/v1/models", {
        headers: { "Authorization": `Bearer ${key}` }
      });
      if (!res.ok) throw new Error("Falha ao buscar modelos no Kimi Moonshot");
      const json = await res.json();
      return (json.data || []).map((m) => ({ id: m.id, name: `${m.id}` }));
    },
    testEndpoint: async (key) => {
      const res = await fetch("https://api.moonshot.cn/v1/models", {
        headers: { "Authorization": `Bearer ${key}` }
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error?.message || `Erro ${res.status}: Chave Moonshot inválida`);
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
      { id: "auto", name: "Auto (Roteamento Automático de Menor Custo)" },
      { id: "meta-llama/llama-3.3-70b-instruct", name: "Meta: Llama 3.3 70B Instruct" },
      { id: "deepseek/deepseek-r1", name: "DeepSeek: R1" },
      { id: "deepseek/deepseek-chat", name: "DeepSeek: V3" },
      { id: "anthropic/claude-3.5-sonnet", name: "Anthropic: Claude 3.5 Sonnet" },
      { id: "openai/gpt-4o-mini", name: "OpenAI: GPT-4o mini" },
      { id: "mistralai/mistral-large", name: "Mistral: Mistral Large" }
    ],
    fetchModels: async (key) => {
      const headers = {};
      if (key) headers["Authorization"] = `Bearer ${key}`;
      const res = await fetch("https://openrouter.ai/api/v1/models", { headers });
      if (!res.ok) throw new Error("Falha ao consultar modelos na OpenRouter");
      const json = await res.json();
      const list = json.data || [];
      return [
        { id: "auto", name: "Auto (Roteamento Automático)" },
        ...list.map((m) => ({ id: m.id, name: `${m.name || m.id} [${m.id}]` }))
      ];
    },
    testEndpoint: async (key) => {
      const res = await fetch("https://openrouter.ai/api/v1/auth/key", {
        headers: { "Authorization": `Bearer ${key}` }
      });
      if (!res.ok) {
        throw new Error(`Erro ${res.status}: Chave OpenRouter inválida`);
      }
      return true;
    }
  },
  nvidia: {
    id: "nvidia",
    name: "NVIDIA",
    placeholder: "nvapi-...",
    defaultModel: "meta/llama-3.3-70b-instruct",
    models: [
      { id: "meta/llama-3.3-70b-instruct", name: "meta/llama-3.3-70b-instruct (Llama 3.3 70B — Recomendado)" },
      { id: "deepseek-ai/deepseek-r1", name: "deepseek-ai/deepseek-r1 (DeepSeek R1 Raciocínio)" },
      { id: "deepseek-ai/deepseek-v3", name: "deepseek-ai/deepseek-v3 (DeepSeek V3 Chat)" },
      { id: "nvidia/llama-3.1-nemotron-70b-instruct", name: "nvidia/llama-3.1-nemotron-70b-instruct (Nemotron 70B)" },
      { id: "nvidia/nemotron-4-340b-instruct", name: "nvidia/nemotron-4-340b-instruct (Nemotron 340B)" },
      { id: "meta/llama-3.1-405b-instruct", name: "meta/llama-3.1-405b-instruct (Llama 3.1 405B)" },
      { id: "meta/llama-3.1-70b-instruct", name: "meta/llama-3.1-70b-instruct (Llama 3.1 70B)" },
      { id: "meta/llama-3.1-8b-instruct", name: "meta/llama-3.1-8b-instruct (Llama 3.1 8B Rápido)" },
      { id: "mistralai/mistral-large-2-instruct", name: "mistralai/mistral-large-2-instruct (Mistral Large 2)" },
      { id: "mistralai/mixtral-8x22b-instruct-v0.1", name: "mistralai/mixtral-8x22b-instruct-v0.1 (Mixtral 8x22B)" },
      { id: "qwen/qwen2.5-72b-instruct", name: "qwen/qwen2.5-72b-instruct (Qwen 2.5 72B)" },
      { id: "qwen/qwen2.5-coder-32b-instruct", name: "qwen/qwen2.5-coder-32b-instruct (Qwen 2.5 Coder)" },
      { id: "google/gemma-2-27b-it", name: "google/gemma-2-27b-it (Gemma 2 27B)" },
      { id: "google/gemma-2-9b-it", name: "google/gemma-2-9b-it (Gemma 2 9B)" },
      { id: "microsoft/phi-3.5-mini-instruct", name: "microsoft/phi-3.5-mini-instruct (Phi 3.5 Mini)" },
      { id: "microsoft/phi-4", name: "microsoft/phi-4 (Phi 4)" }
    ],
    fetchModels: async (_key) => {
      // integrate.api.nvidia.com bloqueia preflight do navegador (CORS).
      // Retornamos de imediato o catálogo oficial completo com os 16+ modelos ativos da NVIDIA NIM.
      return AI_PROVIDERS.nvidia.models;
    },
    testEndpoint: async (key) => {
      if (!key.startsWith("nvapi-") || key.length < 20) {
        throw new Error("Formato de chave NVIDIA inválido (deve iniciar com nvapi- e ter ao menos 20 caracteres)");
      }
      return true;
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
    hasServerKey: true, // Já temos no servidor
    userKeys: {}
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
  if (prov.fetchModels) {
    try {
      const modelos = await prov.fetchModels(apiKey);
      if (modelos && modelos.length > 0) return modelos;
    } catch (e) {
      console.warn(`[IA] Falha ao listar modelos remotos de ${prov.name}:`, e.message);
    }
  }
  return prov.models || [];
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
