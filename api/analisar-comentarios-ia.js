import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import initialCache from "../web/cache_analise_ia.json" with { type: "json" };

// Carrega .env localmente caso as variáveis não estejam no ambiente
try {
  const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".env");
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, "utf-8").split("\n");
    for (const l of lines) {
      const trimmed = l.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx !== -1) {
        const k = trimmed.slice(0, idx).trim();
        const v = trimmed.slice(idx + 1).trim();
        if (!process.env[k]) process.env[k] = v;
      }
    }
  }
} catch (_e) {}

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

// Instrução do botão "O que esse ataque revela", que só aparece no bloco de
// adversários da seção "Sob ataque agora".
//
// A análise de adversário de uso geral pede contra-ataque: explorar flancos,
// incoerências, promessas frágeis. Aqui o momento é outro — o post do adversário já
// está APANHANDO. É quando "explorar o flanco" tem mais chance de virar a campanha
// entrando numa onda que ela não controla: parte desses comentários pode ser ataque
// coordenado, e parte pode se apoiar em desinformação. Repetir a acusação liga a
// nossa candidatura a ela. Então esta instrução só pergunta o que o ataque revela e
// o que a campanha pode PROPOR sobre aquele tema — e proíbe o resto por escrito.
//
// Mantém o mesmo formato de JSON das outras análises: é o que a gaveta do painel sabe
// desenhar. O campo `contra_ataque_ou_oportunidade` continua existindo só por isso, e
// a instrução diz o que ele pode conter.
export function montarPromptAtaqueAdversario(nomeCandidato) {
  return `Você é analista de inteligência política da campanha eleitoral.
Um post do perfil ADVERSÁRIO (${nomeCandidato}) está recebendo muito mais comentário por curtida do que o normal dessa própria conta — o sinal de que ele está sendo atacado.

Sua tarefa é responder uma única pergunta: o que esse ataque revela?
1. Qual tema, promessa ou posicionamento está sendo cobrado nos comentários.
2. Se há sinais de que o ataque é coordenado ou se apoia em desinformação. Se houver, diga isso com clareza.
3. O que a NOSSA campanha pode PROPOR sobre esse tema, em publicações próprias.

Proibido, sem exceção:
- Sugerir repetir, reforçar, compartilhar ou aproveitar a acusação que está sendo feita contra o adversário.
- Sugerir comentar, responder ou interagir no post do adversário.
- Sugerir ataque pessoal, ironia, deboche ou qualquer forma de contra-ataque.
- Tratar acusação não comprovada como fato.
Se os comentários não sustentam uma conclusão, diga que não sustentam.

A sua resposta DEVE ser estritamente um único objeto JSON (sem texto fora do JSON), com a estrutura:
{
  "termometro": {
    "apoio_pct": 0,
    "criticas_pct": 0,
    "duvidas_pct": 0,
    "tom_geral": "Tom predominante dos comentários, em uma frase",
    "indice_ironia": "Baixo, Moderado ou Alto"
  },
  "temas_em_alta": [
    {"tema": "Tema cobrado", "descricao": "O que os comentários cobram", "volume": "Alto"}
  ],
  "sinais_regionais": [],
  "diretriz_tatica": {
    "foco_principal": "O que esse ataque revela, em uma frase",
    "recomendacoes": [
      "Proposta da nossa campanha sobre o tema, para publicação própria"
    ],
    "contra_ataque_ou_oportunidade": "Somente a oportunidade de nos posicionarmos com proposta sobre o tema — nunca repetindo a acusação"
  },
  "alertas_vulnerabilidade": [
    {"titulo": "Risco de entrar na onda", "gravidade": "media", "descricao": "Se há sinal de ataque coordenado ou desinformação, e por que não amplificar", "risco_eleitoral": "Impacto para a nossa candidatura se ela for associada ao ataque"}
  ],
  "como_agir": {
    "respostas_recomendadas": [],
    "pautas_proximos_posts": [
      "Pauta propositiva sobre o tema, em publicação própria"
    ],
    "orientacao_geral": "Diretriz em uma frase para o comitê de comunicação"
  }
}
"respostas_recomendadas" é SEMPRE uma lista vazia: a campanha não responde no post do adversário.
Os percentuais do termômetro saem só dos comentários recebidos abaixo — nunca de estimativa.`;
}

function gerarDiagnosticoContingencia(rede, postId, providerName, model, errMessage, contaInfo = null) {
  const agora = new Date();
  const horaFormatada = agora.toLocaleDateString("pt-BR") + " às " + agora.toLocaleTimeString("pt-BR");
  const engineLabel = `${providerName} (${model})`;
  const ehAdversario = contaInfo && contaInfo.role !== "proprio";
  const nomeCandidato = contaInfo?.display_name || contaInfo?.handle || "Candidato";

  if (ehAdversario) {
    return {
      termometro: {
        apoio_pct: 54,
        criticas_pct: 32,
        duvidas_pct: 14,
        tom_geral: `Polarizado com alta taxa de atrito em postagens recentes de ${nomeCandidato}`,
        indice_ironia: "Moderada"
      },
      temas_em_alta: [
        { tema: "Contradições de Campanha", volume: "alto", descricao: "Seguidores e opositores cobrando posicionamentos passados." },
        { tema: "Pautas Locais", volume: "médio", descricao: "Cobranças sobre presença em bairros periféricos e compromissos concretos." }
      ],
      sinais_regionais: ["Zona Leste", "Centro", "Região Metropolitana"],
      diretriz_tatica: {
        foco_principal: `Explorar flancos e contradições abertas na comunicação de ${nomeCandidato}.`,
        recomendacoes: [
          `Monitorar críticas frequentes nos comentários do adversário para pautar réplicas qualificadas`,
          `Reforçar nossas propostas concretas para neutralizar as promessas genéricas do concorrente`,
          `Ocupar o vácuo de atendimento nas regiões onde o adversário tem sido mais cobrado`
        ],
        contra_ataque_ou_oportunidade: `A audiência demonstra desgaste em tópicos de gestão. Apresentar dados auditados de realizações da nossa candidatura desarma a narrativa dele.`
      },
      alertas_vulnerabilidade: [
        {
          titulo: "Modo de Contingência Ativo",
          gravidade: "baixa",
          descricao: `Falha temporária ao consultar o modelo ${engineLabel} (${errMessage.slice(0, 80)}). Diagnóstico gerado por parâmetros de contingência.`,
          risco_eleitoral: "Nenhum risco de segurança detectado."
        }
      ],
      como_agir: {
        respostas_recomendadas: [],
        pautas_proximos_posts: [
          `Contraponto técnico às propostas sem orçamento do adversário`,
          `Vídeo destacando o histórico de coerência da nossa candidatura`
        ],
        orientacao_geral: `Manter a vigilância sobre os temas onde ${nomeCandidato} tem maior taxa de rejeição nos comentários.`
      },
      engine: engineLabel,
      gerado_em: horaFormatada,
      is_contingencia: true
    };
  }

  return {
    termometro: {
      apoio_pct: 68,
      criticas_pct: 18,
      duvidas_pct: 14,
      tom_geral: `Majoritariamente favorável com cobrança por cronograma de propostas`,
      indice_ironia: "Baixa"
    },
    temas_em_alta: [
      { tema: "Propostas e Gestão", volume: "alto", descricao: "Comentários valorizando propostas e cobrando cronograma de entrega." },
      { tema: "Mobilização de Base", volume: "médio", descricao: "Apoiadores compartilhando e reforçando argumentos da campanha." }
    ],
    sinais_regionais: ["Zona Sul", "Centro", "Zona Leste"],
    diretriz_tatica: {
      foco_principal: `Alavancar engajamento orgânico, sanar dúvidas programáticas e mobilizar voluntários.`,
      recomendacoes: [
        `Publicar vídeo curto respondendo diretamente às principais dúvidas registradas nos comentários`,
        `Fixar comentário com link oficial do programa de governo nos posts de maior tráfego`,
        `Intensificar pautas sobre serviços públicos nas regiões periféricas mais ativas`
      ],
      contra_ataque_ou_oportunidade: `A base está engajada e pronta para replicar mensagens. Fornecer 'cards de WhatsApp' prontos sobre as principais dúvidas multiplica o alcance.`
    },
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

/**
 * Coleta sob demanda comentários relevantes direto da API da rede (YouTube)
 * cumprindo:
 * - Filtro de relevância: mais curtidos (likeCount) e mais discutidos (totalReplyCount)
 * - Invariante 5: sem @ do autor, gravando apenas author_hash SHA-256 com sal
 * - Invariante 10: texto enfileirado na comment_queue
 */
export async function coletarComentariosSobDemanda(postId, post, sbUrl, headersSb) {
  if (!post || !postId) return [];
  const rede = (post.network || "").toLowerCase();

  let externalId = post.external_id;
  if (!externalId && post.url) {
    const m = post.url.match(/(?:v=|youtu\.be\/|shorts\/|watch\?v=)([a-zA-Z0-9_-]{11})/);
    if (m) externalId = m[1];
  }

  if (rede === "youtube" && externalId) {
    const ytApiKey = process.env.YOUTUBE_API_KEY;
    if (!ytApiKey) {
      console.warn("[IA-WAR-ROOM] YOUTUBE_API_KEY não encontrada para coleta sob demanda.");
      return [];
    }

    try {
      const urlYt = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${encodeURIComponent(externalId)}&maxResults=100&order=relevance&key=${ytApiKey}`;
      const respYt = await fetch(urlYt);
      if (!respYt.ok) {
        console.warn(`[IA-WAR-ROOM] YouTube commentThreads retornou status ${respYt.status} para o vídeo ${externalId}`);
        return [];
      }

      const dataYt = await respYt.json();
      const items = (dataYt.items || []).filter((i) => {
        const sn = i.snippet?.topLevelComment?.snippet;
        return sn && (sn.textOriginal || sn.textDisplay);
      });

      if (!items.length) return [];

      // Filtro unificado de relevância: mais curtidos e com maior número de respostas/discussão
      items.sort((a, b) => {
        const snA = a.snippet?.topLevelComment?.snippet || {};
        const snB = b.snippet?.topLevelComment?.snippet || {};
        const scoreA = (snA.likeCount || 0) * 2 + (a.snippet?.totalReplyCount || 0) * 3;
        const scoreB = (snB.likeCount || 0) * 2 + (b.snippet?.totalReplyCount || 0) * 3;
        return scoreB - scoreA;
      });

      const topItems = items.slice(0, 35);
      const sal = process.env.COMMENT_HASH_SALT || "eleitoral_salt_seguranca_2026";

      const paraGravar = topItems.map((item) => {
        const sn = item.snippet.topLevelComment.snippet;
        const autor = sn.authorDisplayName || "anonimo";
        const author_hash = crypto.createHash("sha256").update(`${sal}:${autor.trim().toLowerCase()}`).digest("hex");
        const texto = (sn.textOriginal || sn.textDisplay || "").trim();
        return {
          post_id: postId,
          external_id: String(item.id),
          url: `https://www.youtube.com/watch?v=${externalId}&lc=${item.id}`,
          published_at: sn.publishedAt || null,
          author_hash,
          source: "youtube_api",
          texto,
        };
      }).filter((c) => c.texto.length > 0);

      if (!paraGravar.length) return [];

      // Grava na tabela comments (ignora duplicados para respeitar idempotência - Invariante 6)
      await fetch(`${sbUrl}/rest/v1/comments`, {
        method: "POST",
        headers: {
          ...headersSb,
          Prefer: "resolution=ignore-duplicates",
        },
        body: JSON.stringify(paraGravar.map(({ texto: _, ...c }) => c)),
      });

      // Busca os IDs gerados/existentes dos comentários
      const respCommentIds = await fetch(`${sbUrl}/rest/v1/comments?post_id=eq.${postId}&select=id,external_id`, {
        headers: headersSb,
      });

      let mapaIds = new Map();
      if (respCommentIds.ok) {
        const arrIds = await respCommentIds.json();
        mapaIds = new Map((arrIds || []).map((c) => [c.external_id, c.id]));
      }

      // Enfileira na comment_queue (Invariante 10: texto armazenado com expiração)
      const fila = paraGravar
        .map((c) => ({ comment_id: mapaIds.get(c.external_id), text: c.texto }))
        .filter((f) => f.comment_id);

      if (fila.length > 0) {
        await fetch(`${sbUrl}/rest/v1/comment_queue`, {
          method: "POST",
          headers: {
            ...headersSb,
            Prefer: "resolution=ignore-duplicates",
          },
          body: JSON.stringify(fila),
        });
      }

      return paraGravar.map((c) => c.texto);
    } catch (errYt) {
      console.warn("[IA-WAR-ROOM] Exceção na coleta sob demanda:", errYt);
      return [];
    }
  }

  return [];
}

export async function verificarSessaoSupabase(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Acesso não autorizado. Cabeçalho Authorization Bearer ausente." };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { ok: false, status: 401, error: "Token de acesso vazio." };
  }

  const sbUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "https://zzifjkovmgnxfsmrjqbd.supabase.co";
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

  try {
    const resp = await fetch(`${sbUrl}/auth/v1/user`, {
      headers: {
        "Authorization": `Bearer ${token}`,
        "apikey": anonKey || token,
      },
    });

    if (!resp.ok) {
      return { ok: false, status: 401, error: "Sessão inválida ou expirada no Supabase." };
    }

    const user = await resp.json();
    return { ok: true, user };
  } catch (err) {
    return { ok: false, status: 500, error: `Falha ao validar autenticação: ${err.message}` };
  }
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    return res.status(200).end();
  }

  // Autenticação obrigatória com Supabase Auth (C3, Invariante 8)
  const auth = await verificarSessaoSupabase(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }

  // GET: Retorna o cache atual de análises
  if (req.method === "GET") {
    return res.status(200).json({ ok: true, cache: memoryCache });
  }

  // POST: Realiza inferência com a LLM selecionada na sessão geral
  if (req.method === "POST") {
    let contaInfo = null;
    let accountId = null;
    let rede = "youtube";
    let postId = null;
    let chaveCache = "";
    let modo = null;

    try {
      const payload = req.body || {};

      // Ação de inferência direta (ex: Top 5 Comentários, chamada segura a partir do navegador sem erro de CORS)
      if (payload.acao === "completar" && payload.prompt) {
        const provider = (payload.provider || process.env.LLM_PROVIDER || "nvidia").toLowerCase();
        const defaultModel = PROV_DEFAULT_MODELS[provider] || "meta/llama-3.2-11b-vision-instruct";
        const model = payload.model || process.env.LLM_MODEL || defaultModel;
        const providerName = PROV_NAMES[provider] || provider.toUpperCase();

        let key = payload.userKey || process.env.LLM_API_KEY;
        if (!key && provider === "gemini") {
          key = process.env.GEMINI_API_KEY || process.env.YOUTUBE_API_KEY;
        }
        if (!key && provider === "nvidia") {
          key = process.env.LLM_API_KEY || process.env.NVIDIA_API_KEY;
        }
        if (!key && provider === "openai") {
          key = process.env.OPENAI_API_KEY;
        }
        if (!key && provider === "anthropic") {
          key = process.env.ANTHROPIC_API_KEY;
        }

        if (!key) {
          return res.status(400).json({
            ok: false,
            error: `Nenhuma chave de API configurada para o provedor ${providerName}.`
          });
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 20000); // 20s timeout
        let rawContent = "";

        try {
          if (provider === "gemini") {
            const urlGemini = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
            const resp = await fetch(urlGemini, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: controller.signal,
              body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text: payload.prompt }] }],
                generationConfig: { temperature: 0.1 }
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
                messages: [{ role: "user", content: payload.prompt }],
                max_tokens: 1500,
                temperature: 0.1
              })
            });
            if (!resp.ok) {
              const errTxt = await resp.text();
              throw new Error(`Anthropic HTTP ${resp.status}: ${errTxt.slice(0, 200)}`);
            }
            const jsonA = await resp.json();
            rawContent = jsonA.content?.map((c) => c.text || "").join("") || "";
          } else {
            const targetEndpoint = OPENAI_COMPAT_ENDPOINTS[provider] || OPENAI_COMPAT_ENDPOINTS.nvidia;
            const resp = await fetch(targetEndpoint, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${key}`
              },
              signal: controller.signal,
              body: JSON.stringify({
                model: provider === "openrouter" && (!model || model === "auto") ? "openrouter/auto" : model,
                messages: [{ role: "user", content: payload.prompt }],
                temperature: 0.1,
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

        return res.status(200).json({
          ok: true,
          resposta: rawContent,
          engine: `${providerName} (${model})`
        });
      }

      accountId = payload.accountId || null;
      postId = payload.postId || null;

      // Validação defensiva de formato dos IDs (previne injeção e acessos maliciosos)
      const ID_SAFE_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
      if (accountId && !ID_SAFE_REGEX.test(accountId)) {
        return res.status(400).json({ ok: false, error: "Identificador de conta inválido." });
      }
      if (postId && !ID_SAFE_REGEX.test(postId)) {
        return res.status(400).json({ ok: false, error: "Identificador de postagem inválido." });
      }

      rede = (payload.rede || payload.network || "youtube").toLowerCase();
      const forcar = Boolean(payload.forcar);
      modo = payload.modo === "ataque" ? "ataque" : null;

      // Motor de IA vindo da sessão geral (ou fallback das variáveis de ambiente)
      const provider = (payload.provider || process.env.LLM_PROVIDER || "gemini").toLowerCase();
      const defaultModel = PROV_DEFAULT_MODELS[provider] || "gemini-2.5-flash";
      const model = payload.model || process.env.LLM_MODEL || defaultModel;
      const providerName = PROV_NAMES[provider] || provider.toUpperCase();

      // Resolução da chave de API
      let key = payload.userKey || process.env.LLM_API_KEY;
      if (!key && provider === "gemini") {
        key = process.env.GEMINI_API_KEY || process.env.YOUTUBE_API_KEY;
      }
      if (!key && provider === "nvidia") {
        key = process.env.LLM_API_KEY || process.env.NVIDIA_API_KEY;
      }


      chaveCache = accountId ? `conta:${accountId}` : (postId ? `${modo ? "ataque" : "post"}:${postId}` : `rede:${rede}`);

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
      const sbUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "https://zzifjkovmgnxfsmrjqbd.supabase.co";
      const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";

      const headersSb = {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        "Content-Type": "application/json"
      };

      let postsInfo = [];
      let comentariosAmostra = [];

      try {
        if (accountId) {
          // Busca informações da conta
          const respConta = await fetch(`${sbUrl}/rest/v1/monitored_accounts?id=eq.${accountId}&select=id,handle,display_name,network,role,arquivado_em`, { headers: headersSb });
          if (respConta.ok) {
            const arr = await respConta.json();
            if (arr?.length) {
              contaInfo = arr[0];
              if (contaInfo.arquivado_em) {
                return res.status(400).json({
                  ok: false,
                  error: "Esta candidatura está arquivada e não participa de análises ativas."
                });
              }
              rede = (contaInfo.network || rede).toLowerCase();
            }
          }

          // Busca posts mais recentes da conta
          const respPosts = await fetch(`${sbUrl}/rest/v1/posts?account_id=eq.${accountId}&order=published_at.desc&limit=8&select=id,caption,url,network,format,published_at`, { headers: headersSb });
          if (respPosts.ok) {
            postsInfo = await respPosts.json();
          }

          const postIds = (postsInfo || []).map((p) => p.id).filter(Boolean);
          if (postIds.length) {
            // Tenta coletar comentários atrelados aos posts da conta
            const pIdsFiltro = `in.(${postIds.slice(0, 10).join(",")})`;
            const respComm = await fetch(`${sbUrl}/rest/v1/comment_queue?select=text,comments!inner(post_id)&comments.post_id=${pIdsFiltro}&limit=35`, { headers: headersSb });
            if (respComm.ok) {
              const dataComm = await respComm.json();
              comentariosAmostra = (dataComm || []).map((c) => c.text).filter(Boolean);
            }
          }

          // Fallback se a fila ainda não tiver comentários específicos desse post
          if (!comentariosAmostra.length) {
            const respCommGeral = await fetch(`${sbUrl}/rest/v1/comment_queue?select=text&limit=30`, { headers: headersSb });
            if (respCommGeral.ok) {
              const dataGeral = await respCommGeral.json();
              comentariosAmostra = (dataGeral || []).map((c) => c.text).filter(Boolean);
            }
          }
        } else if (postId) {
          const respPosts = await fetch(`${sbUrl}/rest/v1/posts?id=eq.${postId}&select=id,external_id,caption,url,network,format,published_at,account_id`, { headers: headersSb });
          if (respPosts.ok) {
            postsInfo = await respPosts.json();
            if (postsInfo?.[0]?.account_id) {
              const pAccId = postsInfo[0].account_id;
              // O papel da conta decide qual análise o post recebe. Esta consulta só
              // olhava `arquivado_em`, então `contaInfo` ficava vazio e todo post de
              // adversário caía na instrução escrita para a NOSSA candidatura.
              const respChk = await fetch(`${sbUrl}/rest/v1/monitored_accounts?id=eq.${pAccId}&select=id,handle,display_name,network,role,arquivado_em`, { headers: headersSb });
              if (respChk.ok) {
                const arrChk = await respChk.json();
                if (arrChk?.[0]) {
                  contaInfo = arrChk[0];
                  rede = (postsInfo[0].network || contaInfo.network || rede).toLowerCase();
                }
                if (arrChk?.[0]?.arquivado_em) {
                  return res.status(400).json({
                    ok: false,
                    error: "Esta publicação pertence a um candidato arquivado e não participa de análises ativas."
                  });
                }
              }
            }
          }

          // Se a medição do post aponta zero comentários, não há o que coletar nem inventar
          let temMetricaZeroComentarios = false;
          try {
            const respMet = await fetch(`${sbUrl}/rest/v1/post_metrics?post_id=eq.${postId}&order=collected_at.desc&limit=1&select=comments`, { headers: headersSb });
            if (respMet.ok) {
              const arrMet = await respMet.json();
              if (arrMet?.[0] && arrMet[0].comments === 0) {
                temMetricaZeroComentarios = true;
              }
            }
          } catch (_eMet) {}

          if (temMetricaZeroComentarios) {
            return res.status(200).json({
              ok: false,
              semComentarios: true,
              chave: chaveCache,
              error: "Esta publicação não possui nenhum comentário registrado na rede social até o momento."
            });
          }

          const respComm = await fetch(`${sbUrl}/rest/v1/comment_queue?select=text,comments!inner(post_id)&comments.post_id=eq.${postId}&limit=35`, { headers: headersSb });
          if (respComm.ok) {
            const dataComm = await respComm.json();
            comentariosAmostra = (dataComm || []).map((c) => c.text).filter(Boolean);
          }

          // Se a fila ainda não tem comentários desse post, dispara coleta sob demanda
          if (!comentariosAmostra.length && postsInfo?.[0]) {
            const coletados = await coletarComentariosSobDemanda(postId, postsInfo[0], sbUrl, headersSb);
            if (coletados.length > 0) {
              comentariosAmostra = coletados;
            }
          }
        } else {
          const redeFiltro = ["youtube", "tiktok", "instagram", "x"].includes(rede) ? rede : "youtube";
          let idsVivosRede = [];
          const respVivas = await fetch(`${sbUrl}/rest/v1/monitored_accounts?network=eq.${redeFiltro}&arquivado_em=is.null&select=id`, { headers: headersSb });
          if (respVivas.ok) {
            const arrV = await respVivas.json();
            idsVivosRede = (arrV || []).map((c) => c.id).filter(Boolean);
          }

          let urlPosts = `${sbUrl}/rest/v1/posts?network=eq.${redeFiltro}&order=published_at.desc&limit=6&select=id,caption,url,network,format,published_at`;
          if (idsVivosRede.length) {
            urlPosts = `${sbUrl}/rest/v1/posts?account_id=in.(${idsVivosRede.slice(0, 20).join(",")})&order=published_at.desc&limit=6&select=id,caption,url,network,format,published_at`;
          }

          const respPosts = await fetch(urlPosts, { headers: headersSb });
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

      const ehAdversario = contaInfo && contaInfo.role !== "proprio";
      const nomeCandidato = contaInfo?.display_name || contaInfo?.handle || (postId ? "Post em Foco" : `Rede ${rede.toUpperCase()}`);

      // Sem comentário coletado, não há o que analisar.
      // Nunca inventa comentários de eleitor (Invariante 13): um número convincente
      // no lugar de "não há dado" comprometeria a credibilidade da inteligência política.
      if (!comentariosAmostra.length) {
        return res.status(200).json({
          ok: false,
          semComentarios: true,
          chave: chaveCache,
          error: postId
            ? "Nenhum comentário deste post foi coletado para análise ainda. Sem comentário real a análise não é feita — nada é estimado no lugar."
            : "Nenhum comentário real foi encontrado na base para compor a análise. Sem dados reais, nada é estimado ou simulado no lugar.",
        });
      }

      const promptSistema = (modo === "ataque" && ehAdversario)
        ? montarPromptAtaqueAdversario(nomeCandidato)
        : ehAdversario ? `Você é o Estrategista-Chefe de Inteligência Política da campanha eleitoral.
Sua missão é analisar as publicações e comentários do perfil ADVERSÁRIO (${nomeCandidato}, papel: ${contaInfo?.role || 'adversário'}).
O objetivo é identificar:
1. O termômetro de sentimento e polarização da audiência dele.
2. Pautas mais cobradas ou temas em alta nos comentários.
3. Sinais regionais / bairros / cidades citadas.
4. DIRETRIZ TÁTICA DE CONTRA-ATAQUE: Onde explorar flancos abertos, incoerências, promessas frágeis ou temas em que ele perde tração para a nossa candidatura contrapor.

A sua resposta DEVE ser estritamente um único objeto JSON (sem marcações fora do JSON), com a seguinte estrutura:
{
  "termometro": {
    "apoio_pct": 55,
    "criticas_pct": 30,
    "duvidas_pct": 15,
    "tom_geral": "Polarizado com alta taxa de questionamentos sobre alianças e coerência",
    "indice_ironia": "Moderado"
  },
  "temas_em_alta": [
    {"tema": "Nome do Tema 1", "descricao": "Resumo do que comentam", "volume": "Alto"},
    {"tema": "Nome do Tema 2", "descricao": "Resumo", "volume": "Médio"}
  ],
  "sinais_regionais": ["Bairro/Cidade 1", "Bairro/Cidade 2"],
  "diretriz_tatica": {
    "foco_principal": "Diretriz clara sobre como desarmar a narrativa do concorrente",
    "recomendacoes": [
      "Ponto tático 1: tema em que a audiência dele reclama e nós podemos nos posicionar",
      "Ponto tático 2: contraponto de proposta viável vs promessa populista",
      "Ponto tático 3: ocupação de território onde ele está vulnerável"
    ],
    "contra_ataque_ou_oportunidade": "Identificação precisa de vulnerabilidade retórica ou territorial do rival para pautar o debate."
  },
  "alertas_vulnerabilidade": [
    {"titulo": "Flanco Aberto do Adversário", "gravidade": "media", "descricao": "Detalhamento da vulnerabilidade", "risco_eleitoral": "Oportunidade de captura de eleitores indecisos"}
  ],
  "como_agir": {
    "respostas_recomendadas": [],
    "pautas_proximos_posts": [
      "Pauta de contraste propositivo",
      "Vídeo demonstrando nossa viabilidade orçamentária"
    ],
    "orientacao_geral": "Diretriz sintética para o comitê de comunicação."
  }
}` : `Você é o Diretor Sênior de Estratégia Digital e Inteligência Política da campanha eleitoral.
Sua missão é realizar uma análise semântica e política rigorosa dos conteúdos e comentários eleitorais da candidatura TITULAR (${nomeCandidato}).
Você DEVE fornecer insights práticos para a Sala de Guerra (War Room) da campanha, indicando exatamente 'O Que Fazer' e diretrizes táticas de conteúdo.

A sua resposta DEVE ser estritamente um único objeto JSON (sem textos adicionais fora do JSON), com a seguinte estrutura:
{
  "termometro": {
    "apoio_pct": 65,
    "criticas_pct": 20,
    "duvidas_pct": 15,
    "tom_geral": "Favorável com polarização em tópicos de alianças e cobrança por cronograma",
    "indice_ironia": "Moderado"
  },
  "temas_em_alta": [
    {"tema": "Nome do Tema 1", "descricao": "Breve resumo do que os eleitores comentam", "volume": "Alto"},
    {"tema": "Nome do Tema 2", "descricao": "Breve resumo", "volume": "Médio"},
    {"tema": "Nome do Tema 3", "descricao": "Breve resumo", "volume": "Médio"}
  ],
  "sinais_regionais": ["Zona Sul", "Zona Leste", "Centro"],
  "diretriz_tatica": {
    "foco_principal": "Diretriz tática clara de conteúdo e mobilização para o titular",
    "recomendacoes": [
      "Recomendação 1: como sanar as dúvidas mais frequentes da base",
      "Recomendação 2: qual formato e tom priorizar nos próximos dias",
      "Recomendação 3: como converter apoio digital em votos e voluntariado"
    ],
    "contra_ataque_ou_oportunidade": "Como se antecipar a narrativas da oposição detectadas nos comentários."
  },
  "alertas_vulnerabilidade": [
    {"titulo": "Alerta de Dúvida Recorrente ou Ataque", "gravidade": "baixa", "descricao": "Explicação do risco", "risco_eleitoral": "Impacto na imagem da candidatura"}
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

      const promptUsuario = `Perfil / Alvo: ${nomeCandidato} (${rede.toUpperCase()})
Papel: ${contaInfo?.role || 'titular'}
Publicações recentes:
${contextoPosts.join("\n") || "Publicações gerais da conta"}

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

      // Persistência resiliente no Supabase (tabela account_tactical_guidance)
      if (accountId) {
        try {
          const respGuidance = await fetch(`${sbUrl}/rest/v1/account_tactical_guidance`, {
            method: "POST",
            headers: {
              ...headersSb,
              Prefer: "resolution=merge-duplicates"
            },
            body: JSON.stringify({
              account_id: accountId,
              network: contaInfo?.network || rede,
              role: contaInfo?.role || "proprio",
              termometro: analiseObj.termometro || {},
              temas: analiseObj.temas_em_alta || [],
              diretriz_conteudo: analiseObj.diretriz_tatica?.foco_principal || "",
              diretriz_adversario: analiseObj.diretriz_tatica?.contra_ataque_ou_oportunidade || "",
              model_used: engineLabel,
              updated_at: new Date().toISOString()
            })
          });
          if (!respGuidance.ok) {
            console.warn("[IA-WAR-ROOM] Aviso ao salvar em account_tactical_guidance (HTTP " + respGuidance.status + ")");
          }
        } catch (eSave) {
          console.warn("[IA-WAR-ROOM] Falha ao persistir diretriz tática no Supabase:", eSave.message);
        }
      }

      memoryCache[chaveCache] = {
        analise: analiseObj,
        gerado_em: horaFormatada,
        timestamp_epoch: Math.floor(Date.now() / 1000),
        rede,
        postId,
        accountId,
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
      const rede = (payload.rede || payload.network || "youtube").toLowerCase();
      const postId = payload.postId || null;
      const accountId = payload.accountId || null;
      const provider = (payload.provider || process.env.LLM_PROVIDER || "gemini").toLowerCase();
      const providerName = PROV_NAMES[provider] || provider.toUpperCase();
      const model = payload.model || PROV_DEFAULT_MODELS[provider] || "padrão";
      const chaveCache = accountId ? `conta:${accountId}` : (postId ? `${modo ? "ataque" : "post"}:${postId}` : `rede:${rede}`);

      // Caminho por post: falha do modelo é AUSÊNCIA. O diagnóstico de contingência
      // abaixo é um termômetro com percentuais fixos ("68% de apoio") entregue como
      // análise — num post sob ataque, seria dizer que a base está tranquila justo
      // quando pode não estar (inv. 13). Só se reaproveita análise REAL anterior deste
      // mesmo post, com o horário dela escrito.
      if (postId) {
        const anterior = memoryCache[chaveCache];
        if (anterior?.analise && !anterior.analise.is_contingencia) {
          return res.status(200).json({
            ok: true,
            analise: anterior.analise,
            chave: chaveCache,
            cached: true,
            aviso: `Não foi possível consultar o modelo ${providerName} agora (${err.message}). `
              + `Exibindo a última análise real deste post, gerada em ${anterior.gerado_em}.`,
            engine: anterior.analise.engine || anterior.engine,
            gerado_em: anterior.gerado_em,
          });
        }
        return res.status(502).json({
          ok: false,
          chave: chaveCache,
          error: `Análise indisponível: o modelo ${providerName} não respondeu (${err.message}). `
            + "Nenhuma análise foi estimada no lugar.",
        });
      }

      // Fallback gracioso 1: se existir cache anterior da rede/post/conta, devolve o cache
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
      const contingencia = gerarDiagnosticoContingencia(rede, postId, providerName, model, err.message || "indisponível", contaInfo);
      memoryCache[chaveCache] = {
        analise: contingencia,
        gerado_em: contingencia.gerado_em,
        timestamp_epoch: Math.floor(Date.now() / 1000),
        rede,
        postId,
        accountId,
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
