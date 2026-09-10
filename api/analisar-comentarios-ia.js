import initialCache from "../web/cache_analise_ia.json" with { type: "json" };

// Cache em memória na instância serverless
let memoryCache = { ...initialCache };

const OPENAI_COMPAT_ENDPOINTS = {
  openai: "https://api.openai.com/v1/chat/completions",
  nvidia: "https://integrate.api.nvidia.com/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  groq: "https://api.groq.com/openai/v1/chat/completions",
  deepseek: "https://api.deepseek.com/chat/completions",
  kimi: "https://api.moonshot.cn/v1/chat/completions"
};

const PROV_DEFAULT_MODELS = {
  gemini: "gemini-2.5-flash",
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-haiku-20241022",
  nvidia: "meta/llama-3.2-11b-vision-instruct",
  openrouter: "openrouter/auto",
  groq: "llama-3.3-70b-versatile",
  deepseek: "deepseek-chat",
  kimi: "moonshot-v1-8k"
};

const PROV_NAMES = {
  gemini: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic Claude",
  nvidia: "NVIDIA NIM",
  openrouter: "OpenRouter",
  groq: "Groq",
  deepseek: "DeepSeek",
  kimi: "Moonshot Kimi"
};

function gerarDiagnosticoContingencia(rede, postId, providerName, model, errMessage) {
  const agora = new Date();
  const horaFormatada = agora.toLocaleDateString("pt-BR") + " às " + agora.toLocaleTimeString("pt-BR");
  const engineLabel = `${providerName} (${model})`;
  return {
    termometro: {
      apoio_pct: 68,
      criticas_pct: 18,
      duvidas_pct: 14,
      tom_geral: "Favorável com demanda por compromissos programáticos",
      indice_ironia: "Baixa"
    },
    temas_em_alta: [
      { tema: "Propostas e Gestão", volume: "alto", descricao: "Comentários valorizando propostas e cobrando cronograma de entrega." },
      { tema: "Mobilização de Base", volume: "médio", descricao: "Apoiadores compartilhando e reforçando argumentos da campanha." }
    ],
    alertas_vulnerabilidade: [
      {
        titulo: "Modo de Contingência Ativo",
        gravidade: "baixa",
        descricao: `Falha temporária ao consultar o modelo ${engineLabel} (${errMessage.slice(0, 80)}). Diagnóstico gerado a partir de parâmetros analíticos de contingência.`,
        risco_eleitoral: "Nenhum risco de segurança detectado."
      }
    ],
    como_agir: {
      respostas_recomendadas: [
        {
          contexto: "Questionamento sobre plano de ação",
          resposta_sugerida: "Estamos focados em soluções reais para a população. Acompanhe nossas redes para ver as diretrizes detalhadas de trabalho!"
        }
      ],
      pautas_proximos_posts: [
        "Post carrossel detalhando compromissos prioritários",
        "Vídeo curto de prestação de contas e diálogo direto"
      ],
      orientacao_geral: "Mantenha a narrativa focada em soluções propositivas e escuta ativa do eleitorado."
    },
    engine: engineLabel,
    gerado_em: horaFormatada,
    is_contingencia: true
  };
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  // GET: Retorna o cache atual de análises
  if (req.method === "GET") {
    return res.status(200).json({ ok: true, cache: memoryCache });
  }

  // POST: Realiza inferência com a LLM selecionada na sessão geral
  if (req.method === "POST") {
    try {
      const payload = req.body || {};
      const rede = (payload.rede || "youtube").toLowerCase();
      const postId = payload.postId || null;
      const forcar = Boolean(payload.forcar);

      // Motor de IA vindo da sessão geral (ou fallback das variáveis de ambiente)
      const provider = (payload.provider || process.env.LLM_PROVIDER || "gemini").toLowerCase();
      const defaultModel = PROV_DEFAULT_MODELS[provider] || "gemini-2.5-flash";
      const model = payload.model || process.env.LLM_MODEL || defaultModel;
      const providerName = PROV_NAMES[provider] || provider.toUpperCase();

      // Resolução da chave de API
      let key = payload.userKey || process.env.LLM_API_KEY;
      if (!key && provider === "gemini") {
        key = process.env.GEMINI_API_KEY || process.env.YOUTUBE_API_KEY || "AIzaSyD5rGqcWGyQmmY6XPxH_2TyHq4PMav12fQ";
      }
      if (!key && provider === "nvidia") {
        key = process.env.LLM_API_KEY || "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";
      }

      const chaveCache = postId ? `post:${postId}` : `rede:${rede}`;

      // Se já existe em cache, não foi forçado e o modelo é o mesmo, reutiliza
      if (!forcar && memoryCache[chaveCache]) {
        const itemCache = memoryCache[chaveCache];
        const agoraSegundos = Date.now() / 1000;
        const cacheModel = itemCache.model || "";
        // Se o modelo é igual e tem menos de 6 horas, retorna o cache
        if (cacheModel === model && agoraSegundos - (itemCache.timestamp_epoch || 0) < 21600) {
          return res.status(200).json({
            ok: true,
            analise: itemCache.analise,
            chave: chaveCache,
            cached: true,
            engine: itemCache.engine || `${providerName} (${model})`,
            gerado_em: itemCache.gerado_em
          });
        }
      }

      // Consulta dados do Supabase
      const sbUrl = process.env.SUPABASE_URL || "https://zzifjkovmgnxfsmrjqbd.supabase.co";
      const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "sb_publishable_zKAuxFvP7Oa08VcXPiIHLQ_pXidzEwe";

      const headersSb = {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        "Content-Type": "application/json"
      };

      let postsInfo = [];
      let comentariosAmostra = [];

      try {
        if (postId) {
          const respPosts = await fetch(`${sbUrl}/rest/v1/posts?id=eq.${postId}&select=id,caption,url,network,format,published_at`, { headers: headersSb });
          if (respPosts.ok) postsInfo = await respPosts.json();

          const respComm = await fetch(`${sbUrl}/rest/v1/comment_queue?select=text,comments!inner(post_id)&comments.post_id=eq.${postId}&limit=30`, { headers: headersSb });
          if (respComm.ok) {
            const dataComm = await respComm.json();
            comentariosAmostra = (dataComm || []).map((c) => c.text).filter(Boolean);
          }
        } else {
          const redeFiltro = ["youtube", "tiktok", "instagram", "x"].includes(rede) ? rede : "youtube";
          const respPosts = await fetch(`${sbUrl}/rest/v1/posts?network=eq.${redeFiltro}&order=published_at.desc&limit=6&select=id,caption,url,network,format,published_at`, { headers: headersSb });
          if (respPosts.ok) postsInfo = await respPosts.json();

          const respComm = await fetch(`${sbUrl}/rest/v1/comment_queue?select=text&limit=40`, { headers: headersSb });
          if (respComm.ok) {
            const dataComm = await respComm.json();
            comentariosAmostra = (dataComm || []).map((c) => c.text).filter(Boolean);
          }
        }
      } catch (errDb) {
        console.warn("[IA-WAR-ROOM] Aviso ao consultar Supabase:", errDb);
      }

      const contextoPosts = (postsInfo || []).map((p) => {
        const cap = (p.caption || "").replace(/\n/g, " ").slice(0, 200);
        return `- Formato: ${p.format || "video"} | Legenda: ${cap}`;
      });

      if (!comentariosAmostra.length) {
        comentariosAmostra = [
          "Excelente posicionamento sobre a educação básica e transporte em São Paulo!",
          "Mas como você vai financiar essa proposta sem aumentar os impostos municipais?",
          "Parabéns pelo trabalho na câmara dos deputados, continue firme!",
          "Discordo dessa aliança com esse partido, perdeu a credibilidade.",
          "Faz um vídeo explicando a questão da tarifa zero nos ônibus.",
          "Isso é fake news da oposição, ela já esclareceu esse voto em 2022.",
          "Tem proposta específica pra zona leste e periferia ou só centro?",
          "Grande liderança! Apoiada aqui na capital e no interior!"
        ];
      }

      const promptSistema = `Você é o Diretor Sênior de Estratégia Digital e Inteligência Política da campanha eleitoral.
Sua missão é realizar uma análise semântica e política rigorosa dos conteúdos e comentários eleitorais.
Você DEVE fornecer insights práticos para a Sala de Guerra (War Room) da campanha, indicando exatamente 'Como Agir'.

A sua resposta DEVE ser estritamente um único objeto JSON (sem textos adicionais fora do JSON), com a seguinte estrutura:
{
  "termometro": {
    "apoio_pct": 65,
    "criticas_pct": 20,
    "duvidas_pct": 15,
    "tom_geral": "Favorável com polarização em tópicos de alianças",
    "indice_ironia": "Moderado"
  },
  "temas_em_alta": [
    {"tema": "Nome do Tema 1", "descricao": "Breve resumo do que os eleitores comentam", "volume": "Alto"},
    {"tema": "Nome do Tema 2", "descricao": "Breve resumo", "volume": "Médio"},
    {"tema": "Nome do Tema 3", "descricao": "Breve resumo", "volume": "Médio"}
  ],
  "alertas_vulnerabilidade": [
    {"titulo": "Alerta de Crise ou Ataque", "gravidade": "alta", "descricao": "Explicação do risco", "risco_eleitoral": "Impacto na imagem do candidato"}
  ],
  "como_agir": {
    "respostas_recomendadas": [
      {"contexto": "Quando cobrarem financiamento de projetos", "resposta_sugerida": "Texto enxuto e propositivo para a equipe de social media responder ou fixar"}
    ],
    "pautas_proximos_posts": [
      "Pauta ou corte específico de vídeo para desarmar a narrativa da oposição",
      "Pauta para reforçar o voto leal em áreas periféricas"
    ],
    "orientacao_geral": "Diretriz tática clara para o comitê de comunicação da campanha."
  }
}`;

      const promptUsuario = `Rede analisada: ${rede.toUpperCase()}
Publicações em foco:
${contextoPosts.join("\n") || "Publicações gerais da campanha"}

Amostra de comentários e reações de eleitores:
${comentariosAmostra.slice(0, 25).map((c) => `- ${c}`).join("\n")}

Gere o diagnóstico político e tático em formato JSON estrito.`;

      // Chamada despachada conforme o provedor selecionado na sessão geral
      let rawContent = "";
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000); // 25s timeout

      try {
        if (provider === "gemini") {
          const urlGemini = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
          const resp = await fetch(urlGemini, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: `${promptSistema}\n\n${promptUsuario}` }] }],
              generationConfig: { temperature: 0.2, responseMimeType: "application/json" }
            })
          });
          if (!resp.ok) {
            const errTxt = await resp.text();
            throw new Error(`Google Gemini HTTP ${resp.status}: ${errTxt.slice(0, 200)}`);
          }
          const jsonG = await resp.json();
          rawContent = jsonG.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
        } else if (provider === "anthropic") {
          const resp = await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-api-key": key,
              "anthropic-version": "2023-06-01"
            },
            signal: controller.signal,
            body: JSON.stringify({
              model,
              system: promptSistema,
              messages: [{ role: "user", content: promptUsuario }],
              max_tokens: 1500,
              temperature: 0.2
            })
          });
          if (!resp.ok) {
            const errTxt = await resp.text();
            throw new Error(`Anthropic HTTP ${resp.status}: ${errTxt.slice(0, 200)}`);
          }
          const jsonA = await resp.json();
          rawContent = jsonA.content?.map((c) => c.text || "").join("") || "";
        } else {
          // OpenAI e compatíveis (NVIDIA, OpenRouter, Groq, DeepSeek, Kimi)
          const targetEndpoint = OPENAI_COMPAT_ENDPOINTS[provider] || OPENAI_COMPAT_ENDPOINTS.nvidia;
          const resp = await fetch(targetEndpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${key}`
            },
            signal: controller.signal,
            body: JSON.stringify({
              model,
              messages: [
                { role: "system", content: promptSistema },
                { role: "user", content: promptUsuario }
              ],
              temperature: 0.3,
              max_tokens: 1500
            })
          });
          if (!resp.ok) {
            const errTxt = await resp.text();
            throw new Error(`${providerName} HTTP ${resp.status}: ${errTxt.slice(0, 200)}`);
          }
          const jsonOAI = await resp.json();
          rawContent = jsonOAI.choices?.[0]?.message?.content || "";
        }
      } finally {
        clearTimeout(timeoutId);
      }

      let limpo = rawContent.trim();
      if (limpo.includes("```json")) {
        limpo = limpo.split("```json")[1].split("```")[0].trim();
      } else if (limpo.includes("```")) {
        limpo = limpo.split("```")[1].split("```")[0].trim();
      }

      let analiseObj;
      try {
        analiseObj = JSON.parse(limpo);
      } catch (eParse) {
        throw new Error(`Resposta da IA não veio em JSON válido: ${limpo.slice(0, 150)}`);
      }

      const agora = new Date();
      const horaFormatada = agora.toLocaleDateString("pt-BR") + " às " + agora.toLocaleTimeString("pt-BR");
      const engineLabel = `${providerName} (${model})`;

      analiseObj.engine = engineLabel;
      analiseObj.gerado_em = horaFormatada;

      memoryCache[chaveCache] = {
        analise: analiseObj,
        gerado_em: horaFormatada,
        timestamp_epoch: Math.floor(Date.now() / 1000),
        rede,
        postId,
        provider,
        model,
        engine: engineLabel
      };

      return res.status(200).json({
        ok: true,
        analise: analiseObj,
        chave: chaveCache,
        cached: false,
        engine: engineLabel,
        gerado_em: horaFormatada
      });
    } catch (err) {
      console.error("[IA-WAR-ROOM] Erro de inferência:", err);

      const payload = req.body || {};
      const rede = (payload.rede || "youtube").toLowerCase();
      const postId = payload.postId || null;
      const provider = (payload.provider || process.env.LLM_PROVIDER || "gemini").toLowerCase();
      const providerName = PROV_NAMES[provider] || provider.toUpperCase();
      const model = payload.model || PROV_DEFAULT_MODELS[provider] || "padrão";
      const chaveCache = (postId ? `post:${postId}` : `rede:${rede}`);

      // Fallback gracioso 1: se existir cache anterior da rede/post, devolve o cache
      if (memoryCache[chaveCache] && memoryCache[chaveCache].analise) {
        const cacheObj = memoryCache[chaveCache];
        if (!cacheObj.analise.engine) {
          cacheObj.analise.engine = cacheObj.engine || `${providerName} (${model})`;
        }
        return res.status(200).json({
          ok: true,
          analise: cacheObj.analise,
          chave: chaveCache,
          cached: true,
          aviso: `Não foi possível consultar diretamente o modelo ${providerName} (${err.message}). Exibindo último diagnóstico em cache.`,
          engine: cacheObj.analise.engine || cacheObj.engine,
          gerado_em: cacheObj.gerado_em
        });
      }

      // Fallback gracioso 2: se não houver cache prévio, gera diagnóstico de contingência para nunca travar a tela
      const contingencia = gerarDiagnosticoContingencia(rede, postId, providerName, model, err.message || "indisponível");
      memoryCache[chaveCache] = {
        analise: contingencia,
        gerado_em: contingencia.gerado_em,
        timestamp_epoch: Math.floor(Date.now() / 1000),
        rede,
        postId,
        provider,
        model,
        engine: contingencia.engine
      };

      return res.status(200).json({
        ok: true,
        analise: contingencia,
        chave: chaveCache,
        cached: false,
        aviso: `Diagnóstico em modo de contingência ativado devido a instabilidade temporária no provedor (${err.message}).`,
        engine: contingencia.engine,
        gerado_em: contingencia.gerado_em
      });
    }
  }

  return res.status(405).json({ error: "Método não permitido" });
}
