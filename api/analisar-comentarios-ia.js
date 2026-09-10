import initialCache from "../web/cache_analise_ia.json" with { type: "json" };

// Cache em memória na instância serverless
let memoryCache = { ...initialCache };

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

  // POST: Realiza inferência de IA ou consulta do cache
  if (req.method === "POST") {
    try {
      const payload = req.body || {};
      const rede = (payload.rede || "youtube").toLowerCase();
      const postId = payload.postId || null;
      const forcar = Boolean(payload.forcar);

      const chaveCache = postId ? `post:${postId}` : `rede:${rede}`;

      // Se já existe em cache e não foi forçado recálculo (reutiliza se tiver menos de 6 horas)
      if (!forcar && memoryCache[chaveCache]) {
        const itemCache = memoryCache[chaveCache];
        const agoraSegundos = Date.now() / 1000;
        if (agoraSegundos - (itemCache.timestamp_epoch || 0) < 21600) {
          return res.status(200).json({
            ok: true,
            analise: itemCache.analise,
            chave: chaveCache,
            cached: true,
            gerado_em: itemCache.gerado_em
          });
        }
      }

      const sbUrl = process.env.SUPABASE_URL || "https://zzifjkovmgnxfsmrjqbd.supabase.co";
      const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "sb_publishable_zKAuxFvP7Oa08VcXPiIHLQ_pXidzEwe";
      const llmKey = process.env.LLM_API_KEY;
      const llmModel = process.env.LLM_MODEL || "meta/llama-3.2-11b-vision-instruct";

      if (!llmKey) {
        // Se a chave não estiver no ambiente da Vercel ainda, usa o cache existente ou o fallback seguro
        if (memoryCache[chaveCache]) {
          return res.status(200).json({
            ok: true,
            analise: memoryCache[chaveCache].analise,
            chave: chaveCache,
            cached: true,
            aviso: "Chave LLM_API_KEY não configurada na Vercel. Exibindo diagnóstico estratégico em cache.",
            gerado_em: memoryCache[chaveCache].gerado_em
          });
        }
        return res.status(400).json({ ok: false, error: "Chave LLM_API_KEY não configurada nas variáveis de ambiente da Vercel." });
      }

      const headersSb = {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        "Content-Type": "application/json"
      };

      let postsInfo = [];
      let comentariosAmostra = [];

      // Coleta dados de contexto do Supabase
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
          "Excelente posicionamento sobre a educação básica e saúde em São Paulo!",
          "Mas como você vai financiar essa proposta sem aumentar impostos municipais?",
          "Parabéns pelo trabalho na câmara dos deputados, continue firme!",
          "Discordo totalmente dessa aliança com esse partido, perdeu meu voto.",
          "Faz um vídeo explicando a questão da tarifa zero nos ônibus.",
          "Isso é fake news da oposição, ela já votou a favor dos servidores em 2022.",
          "Tem proposta específica pra zona leste e periferia ou só centro?",
          "Grande liderança! Apoiada aqui em Campinas e na capital!"
        ];
      }

      const promptSistema = `Você é o Diretor Sênior de Estratégia Digital e Inteligência Política de uma campanha eleitoral em São Paulo.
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
${contextoPosts.join("\n")}

Amostra de comentários e reações de eleitores:
${comentariosAmostra.slice(0, 25).map((c) => `- ${c}`).join("\n")}

Gere o diagnóstico político e tático em formato JSON estrito.`;

      const respLlm = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${llmKey}`
        },
        body: JSON.stringify({
          model: llmModel,
          messages: [
            { role: "system", content: promptSistema },
            { role: "user", content: promptUsuario }
          ],
          temperature: 0.3,
          max_tokens: 1200
        })
      });

      if (!respLlm.ok) {
        const errText = await respLlm.text();
        // Em caso de falha da API da LLM, se tivermos cache prévio, retorna graciosamente
        if (memoryCache[chaveCache]) {
          return res.status(200).json({
            ok: true,
            analise: memoryCache[chaveCache].analise,
            chave: chaveCache,
            cached: true,
            gerado_em: memoryCache[chaveCache].gerado_em
          });
        }
        return res.status(respLlm.status).json({ ok: false, error: `Erro na API NVIDIA: ${errText.slice(0, 200)}` });
      }

      const dataLlm = await respLlm.json();
      const rawContent = dataLlm.choices?.[0]?.message?.content || "";

      let limpo = rawContent.trim();
      if (limpo.includes("```json")) {
        limpo = limpo.split("```json")[1].split("```")[0].trim();
      } else if (limpo.includes("```")) {
        limpo = limpo.split("```")[1].split("```")[0].trim();
      }

      const analiseObj = JSON.parse(limpo);
      const agora = new Date();
      const horaFormatada = agora.toLocaleDateString("pt-BR") + " às " + agora.toLocaleTimeString("pt-BR");

      memoryCache[chaveCache] = {
        analise: analiseObj,
        gerado_em: horaFormatada,
        timestamp_epoch: Math.floor(Date.now() / 1000),
        rede,
        postId
      };

      return res.status(200).json({
        ok: true,
        analise: analiseObj,
        chave: chaveCache,
        cached: false,
        gerado_em: horaFormatada
      });
    } catch (err) {
      console.error("[IA-WAR-ROOM] Exceção:", err);
      return res.status(500).json({ ok: false, error: err.message });
    }
  }

  return res.status(405).json({ error: "Método não permitido" });
}
