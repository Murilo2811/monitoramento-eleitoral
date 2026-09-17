import assert from "node:assert/strict";
import handler, { montarPromptAtaqueAdversario, selecionarComentarios, extrairJsonSeguro, sanitizarAnaliseObj } from "./analisar-comentarios-ia.js";

const SAL_TESTE = "sal-de-teste-com-mais-de-16";

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(key, val) {
      this.headers[key] = val;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    end() {
      return this;
    }
  };
  return res;
}

// ------------------------------------------------------------------ rede simulada
//
// O caminho por post é testado com `fetch` simulado. Sem isso o teste dependia de
// rede de verdade: passava ou falhava conforme o Supabase respondesse, e o que ele
// provava era a disponibilidade da internet, não o comportamento da API.
const HOSTS_DE_IA = ["generativelanguage.googleapis.com", "api.anthropic.com", "api.openai.com",
  "integrate.api.nvidia.com", "openrouter.ai", "api.groq.com", "api.deepseek.com", "api.moonshot.cn"];

const resposta = ({ status = 200, body = [] }) => ({
  ok: status < 400,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

// A sessão simulada abaixo precisa ser de operador autorizado: desde a correção
// do achado A2, `isReadOnlyEmail` é lista de permissão e recusa por omissão, então
// sem isto todos os casos deste arquivo parariam em 403 e deixariam de testar o
// que pretendem testar.
process.env.OPERADORES_EMAILS = "operador@campanha.com.br";

function simularRede(rotas) {
  const chamadas = [];
  const todasRotas = [
    ["/auth/v1/user", { body: { id: "user-teste", email: "operador@campanha.com.br" } }],
    ...rotas
  ];
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    chamadas.push({ url: u, body: opts.body ? JSON.parse(opts.body) : null });
    for (const [trecho, r] of todasRotas) {
      if (u.includes(trecho)) return resposta(r);
    }
    return resposta({ status: 404, body: [] });
  };
  return {
    chamadas,
    chamadasDeIA: () => chamadas.filter((c) => HOSTS_DE_IA.some((h) => c.url.includes(h))),
  };
}

const ANALISE_VALIDA = {
  termometro: { apoio_pct: 20, criticas_pct: 70, duvidas_pct: 10, tom_geral: "Cobrança", indice_ironia: "Baixo" },
  temas_em_alta: [{ tema: "Transporte", descricao: "Cobram tarifa", volume: "Alto" }],
  sinais_regionais: [],
  diretriz_tatica: { foco_principal: "Tema transporte", recomendacoes: ["Proposta"], contra_ataque_ou_oportunidade: "Propor" },
  alertas_vulnerabilidade: [],
  como_agir: { respostas_recomendadas: [], pautas_proximos_posts: ["Pauta"], orientacao_geral: "Propor" },
};

// Rotas do Supabase para um post de ADVERSÁRIO.
const rotasPostAdversario = (comentarios) => [
  ["/rest/v1/posts?id=eq.", { body: [{ id: "post-rival-1", caption: "Vídeo do rival", url: "https://yt/1",
    network: "youtube", format: "short", published_at: "2026-09-09T20:01:00Z", account_id: "acc-rival" }] }],
  ["/rest/v1/monitored_accounts?id=eq.acc-rival", { body: [{ id: "acc-rival", handle: "rival",
    display_name: "Rival da Silva", network: "youtube", role: "par", arquivado_em: null }] }],
  ["/rest/v1/comment_queue", { body: comentarios.map((text) => ({ text })) }],
];

const iaResponde = (conteudo) => ["api.openai.com", {
  body: { choices: [{ message: { content: JSON.stringify(conteudo) } }] },
}];

const pedidoDePost = (postId, extra = {}) => ({
  method: "POST",
  headers: { authorization: "Bearer token-teste" },
  body: { postId, forcar: true, provider: "openai", model: "gpt-4o-mini", userKey: "sk-teste", ...extra },
});

async function runTests() {
  console.log("Iniciando testes de api/analisar-comentarios-ia.js...");
  const fetchReal = globalThis.fetch;

  // Teste 0: Sem autenticação deve retornar 401
  {
    const req = { method: "GET", headers: {} };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 401, "GET sem autenticação deve retornar 401");
    assert.equal(res.body.ok, false);
    console.log("✓ Teste 0: Rejeição correta com 401 sem autenticação Bearer.");
  }

  // Intercepta rede para testes com autenticação ativa
  simularRede([
    ["/rest/v1/comment_queue", { body: [{ text: "Excelente projeto de lei!" }] }],
    // A análise por rede lê só a conta TITULAR (commit f943f1a): sem ela no banco
    // simulado, o Teste 2 parava em "sem comentários" e nunca chegava ao modelo.
    ["/rest/v1/posts", { body: [{ id: "post-titular-1", caption: "Post", url: "https://ig/1",
      network: "instagram", format: "reel", published_at: "2026-09-15T12:00:00Z" }] }],
    ["/rest/v1/monitored_accounts", { body: [{ id: "acc-titular", handle: "titular",
      display_name: "Titular", network: "instagram", role: "proprio", arquivado_em: null }] }]
  ]);

  // Teste 1: GET autenticado retorna status e cache
  {
    const req = { method: "GET", headers: { authorization: "Bearer token-valido" } };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 200, "GET deve retornar 200");
    assert.equal(res.body.ok, true, "GET deve ter ok=true");
    assert.ok(typeof res.body.cache === "object", "GET deve retornar objeto de cache");
  }

  // Teste 2: modelo fora do ar na análise por rede vira AUSÊNCIA.
  //
  // Antes, a falha devolvia ok:true com um "diagnóstico de contingência": termômetro
  // de percentuais fixos apresentado como análise (inv. 13).
  {
    const req = {
      method: "POST",
      headers: { authorization: "Bearer token-valido" },
      body: {
        rede: "instagram",
        forcar: true,
        provider: "openai",
        model: "gpt-4o",
        userKey: "sk-fake-key-para-teste-de-resiliencia-graceful"
      }
    };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 502, "falha do modelo tem de virar ausência");
    assert.equal(res.body.ok, false);
    assert.equal(res.body.analise, undefined, "a falha voltou a trazer análise de contingência");
    assert.ok(!JSON.stringify(res.body).includes("apoio_pct"), "percentual apareceu numa resposta de falha");
    assert.match(res.body.error, /OpenAI/, "o motivo tem de dizer qual modelo falhou");
  }

  // Teste 3: POST com provedor Gemini
  {
    const req = {
      method: "POST",
      headers: { authorization: "Bearer token-valido" },
      body: {
        rede: "tiktok",
        forcar: true,
        provider: "gemini",
        model: "gemini-2.5-flash",
        userKey: "AIzaSyFakeKeyParaTeste"
      }
    };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 502, "falha do Gemini tem de virar ausência");
    assert.equal(res.body.ok, false);
    assert.equal(res.body.analise, undefined);
    assert.match(res.body.error, /Google Gemini/, "o motivo tem de dizer qual modelo falhou");
  }

  try {
    // Teste 4: post sem comentário coletado NÃO é analisado.
    //
    // Antes, a API inventava oito comentários de eleitor e mandava o modelo analisar
    // aquilo — o termômetro de apoio saía com número, calculado sobre texto que
    // ninguém escreveu. É a invariante 13 na forma mais cara: um número convincente
    // no lugar de "não há dado".
    {
      const rede = simularRede(rotasPostAdversario([]));
      const res = createMockRes();
      await handler(pedidoDePost("post-sem-comentario"), res);
      assert.equal(res.body.ok, false, "post sem comentário foi analisado mesmo assim");
      assert.equal(res.body.analise, undefined, "a resposta trouxe uma análise sem comentário nenhum");
      assert.match(res.body.error, /coment/i, "o motivo da ausência tem de estar escrito");
      assert.equal(rede.chamadasDeIA().length, 0,
        "o modelo foi chamado sem comentário real — a análise sairia de texto inventado");
    }

    // Teste 5: o botão de post descobre de quem é o post.
    //
    // Antes, só a análise por conta sabia o papel; no botão de post a conta nunca era
    // consultada e todo post de adversário recebia a análise escrita para a NOSSA
    // candidatura ("como sanar as dúvidas da base").
    {
      const rede = simularRede([...rotasPostAdversario(["Cadê a proposta de transporte?"]),
        iaResponde(ANALISE_VALIDA)]);
      const res = createMockRes();
      await handler(pedidoDePost("post-rival-geral"), res);
      assert.equal(res.body.ok, true, `análise de post de adversário falhou: ${res.body.error}`);
      const sistema = rede.chamadasDeIA()[0].body.messages[0].content;
      assert.ok(sistema.includes("ADVERSÁRIO"), "post de adversário recebeu a instrução de titular");
      assert.ok(!sistema.includes("candidatura TITULAR"), "post de adversário tratado como nosso");
    }

    // Teste 6: no bloco "Sob ataque" o adversário recebe "O que esse ataque revela".
    {
      const rede = simularRede([...rotasPostAdversario(["Isso é mentira, cadê o metrô prometido?"]),
        iaResponde(ANALISE_VALIDA)]);
      const res = createMockRes();
      await handler(pedidoDePost("post-rival-ataque", { modo: "ataque" }), res);
      assert.equal(res.body.ok, true, `modo ataque falhou: ${res.body.error}`);
      assert.equal(res.body.chave, "ataque:post-rival-ataque",
        "o modo ataque tem cache próprio — senão devolveria a análise geral do mesmo post");
      const sistema = rede.chamadasDeIA()[0].body.messages[0].content;
      assert.equal(sistema, montarPromptAtaqueAdversario("Rival da Silva"),
        "o modo ataque não usou a instrução propositiva");
      const usuario = rede.chamadasDeIA()[0].body.messages[1].content;
      assert.ok(usuario.includes("cadê o metrô"), "o modelo tem de receber os comentários reais do post");
    }

    // Teste 7: modelo fora do ar no caminho por post devolve ausência, não contingência.
    //
    // O diagnóstico de contingência é um termômetro com percentuais fixos ("68% de
    // apoio") apresentado como análise. Num post sob ataque, isso seria dizer que a
    // base está tranquila exatamente quando ela pode não estar.
    {
      const rede = simularRede([...rotasPostAdversario(["Comentário real"]),
        ["api.openai.com", { status: 500, body: { error: "fora do ar" } }]]);
      const res = createMockRes();
      await handler(pedidoDePost("post-ia-fora"), res);
      assert.equal(res.body.ok, false, "falha do modelo virou análise inventada");
      assert.equal(res.body.analise, undefined, "a resposta trouxe termômetro sem análise real");
      assert.ok(!JSON.stringify(res.body).includes("apoio_pct"),
        "percentual de apoio apareceu numa resposta de falha");
      assert.equal(rede.chamadasDeIA().length, 1);
    }

    // Teste 7.1: Ação completar permite inferência de modelo segura a partir do navegador sem CORS
    {
      simularRede([
        ["integrate.api.nvidia.com", {
          status: 200,
          body: {
            choices: [{ message: { content: '[{"ranking":1,"comment_id":"c1","categoria":"crise_ataque"}]' } }]
          }
        }]
      ]);
      const res = createMockRes();
      await handler({
        method: "POST",
        headers: { authorization: "Bearer token-valido" },
        body: {
          acao: "completar",
          provider: "nvidia",
          model: "meta/llama-3.2-11b-vision-instruct",
          prompt: "Analise os comentários",
          userKey: "nvapi-chave-teste"
        }
      }, res);
      assert.equal(res.statusCode, 200, "acao completar deve retornar 200");
      assert.equal(res.body.ok, true, "acao completar deve ter ok=true");
      assert.ok(res.body.resposta.includes("crise_ataque"), "resposta da NVIDIA deve ser devolvida intacta");
      assert.ok(res.body.engine.includes("NVIDIA"), "engine deve identificar NVIDIA");
    }

    // Teste 7.1.1: Ação modelos permite listar catálogo da NVIDIA com segurança via backend
    {
      simularRede([
        ["integrate.api.nvidia.com/v1/models", {
          status: 200,
          body: {
            data: [
              { id: "moonshotai/kimi-k3" },
              { id: "meta/llama-3.2-11b-vision-instruct" }
            ]
          }
        }]
      ]);
      const res = createMockRes();
      await handler({
        method: "POST",
        headers: { authorization: "Bearer token-valido" },
        body: {
          acao: "modelos",
          provider: "nvidia",
          userKey: "nvapi-chave-teste"
        }
      }, res);
      assert.equal(res.statusCode, 200, "acao modelos deve retornar 200");
      assert.equal(res.body.ok, true, "acao modelos deve ter ok=true");
      assert.ok(Array.isArray(res.body.models), "deve retornar lista de modelos");
      assert.equal(res.body.models.length, 2, "deve mapear os 2 modelos retornados");
      assert.equal(res.body.models[0].id, "moonshotai/kimi-k3");
    }

    // Teste 7.2: Coleta sob demanda de comentários relevantes no YouTube
    {
      const res = createMockRes();
      process.env.YOUTUBE_API_KEY = "yt-fake-key";
      process.env.COMMENT_HASH_SALT = SAL_TESTE;
      const rede = simularRede([
        ["/rest/v1/posts?id=eq.post-yt-sem-fila", {
          body: [{
            id: "post-yt-sem-fila",
            external_id: "VIDEO123456",
            caption: "Vídeo de debate",
            url: "https://www.youtube.com/watch?v=VIDEO123456",
            network: "youtube",
            format: "video",
            published_at: "2026-09-09T18:00:00Z",
            account_id: "acc-rival"
          }]
        }],
        ["/rest/v1/monitored_accounts?id=eq.acc-rival", {
          body: [{ id: "acc-rival", handle: "rival", display_name: "Rival Político", network: "youtube", role: "adversario" }]
        }],
        ["/rest/v1/comment_queue?select=text,comments!inner(post_id)&comments.post_id=eq.post-yt-sem-fila", {
          body: []
        }],
        ["googleapis.com/youtube/v3/commentThreads", {
          body: {
            items: [
              {
                id: "c_pouco_engajamento",
                snippet: {
                  topLevelComment: { snippet: { textOriginal: "Comentário comum", likeCount: 1, authorDisplayName: "Fulano" } },
                  totalReplyCount: 0
                }
              },
              {
                id: "c_mais_curtido",
                snippet: {
                  topLevelComment: { snippet: { textOriginal: "Comentário muito apoiado e curtido", likeCount: 500, authorDisplayName: "Ciclano" } },
                  totalReplyCount: 10
                }
              },
              {
                id: "c_mais_respondido",
                snippet: {
                  topLevelComment: { snippet: { textOriginal: "Comentário com debate acalorado e muitas respostas", likeCount: 100, authorDisplayName: "Beltrano" } },
                  totalReplyCount: 60
                }
              }
            ]
          }
        }],
        ["/rest/v1/comments?post_id=eq.post-yt-sem-fila", { body: [{ id: "uuid-1", external_id: "c_mais_curtido" }] }],
        ["/rest/v1/comments", { body: [] }],
        ["/rest/v1/comment_queue", { body: [] }],
        iaResponde(ANALISE_VALIDA)
      ]);

      await handler(pedidoDePost("post-yt-sem-fila"), res);
      assert.equal(res.statusCode, 200, "deve retornar 200 ao coletar sob demanda");
      assert.equal(res.body.ok, true, `a coleta sob demanda falhou: ${res.body.error}`);
      assert.ok(res.body.analise, "deve conter a análise gerada");

      const usuario = rede.chamadasDeIA()[0].body.messages[1].content;
      assert.ok(usuario.includes("Comentário muito apoiado e curtido"), "o modelo não recebeu os comentários do post");
      assert.equal(res.body.analise.origem.lidos, 3, "a gaveta tem de dizer quantos comentários foram lidos");
      assert.equal(res.body.analise.origem.fonte, "youtube_api");

      // inv. 5 e 10: `comments` guarda hash e URL; o texto vai só para a fila.
      const gravados = rede.chamadas.find((c) => c.url.includes("/rest/v1/comments?on_conflict")).body;
      assert.ok(gravados.every((c) => !("texto" in c) && /^[0-9a-f]{64}$/.test(c.author_hash)));
      assert.ok(!JSON.stringify(gravados).includes("Ciclano"), "o nome do comentarista foi gravado");
      const fila = rede.chamadas.find((c) => c.url.includes("/rest/v1/comment_queue?on_conflict")).body;
      assert.deepEqual(fila, [{ comment_id: "uuid-1", text: "Comentário muito apoiado e curtido" }]);
    }

    // Teste 7.3: 20 mais curtidos + 10 mais novos entre os que sobraram.
    {
      const lista = Array.from({ length: 40 }, (_, i) => ({
        id: `c${i}`, texto: `comentário ${i}`, curtidas: i,
        // Entre os 20 menos curtidos, o mais novo é o c19.
        publicado_em: `2026-09-10T00:00:${String(i).padStart(2, "0")}Z`,
      }));
      lista.push({ id: "c39", texto: "repetido", curtidas: 999 });
      lista.push({ id: "vazio", texto: "   ", curtidas: 1000 });

      const s = selecionarComentarios(lista);
      assert.equal(s.length, 30);
      assert.deepEqual(s.filter((c) => c.grupo === "relevante").map((c) => c.id),
        Array.from({ length: 20 }, (_, i) => `c${39 - i}`), "os 20 mais curtidos, em ordem");
      assert.deepEqual(s.filter((c) => c.grupo === "recente").map((c) => c.id),
        Array.from({ length: 10 }, (_, i) => `c${19 - i}`), "os 10 mais novos entre os que sobraram");
      assert.ok(!s.some((c) => c.id === "vazio"), "comentário sem texto entrou na amostra");
      assert.equal(s.find((c) => c.id === "c39").texto, "comentário 39", "id repetido contou duas vezes");
    }

    // Teste 7.4: Instagram busca pelo Apify, com teto de gasto e gasto no ledger.
    const rotasPostInstagram = (postId) => [
      [`/rest/v1/posts?id=eq.${postId}`, { body: [{ id: postId, caption: "Reel do rival",
        url: "https://www.instagram.com/p/ABC123/", network: "instagram", format: "reel",
        published_at: "2026-09-10T12:00:00Z", account_id: "acc-rival" }] }],
      ["/rest/v1/monitored_accounts?id=eq.acc-rival", { body: [{ id: "acc-rival", handle: "rival",
        display_name: "Rival da Silva", network: "instagram", role: "par", arquivado_em: null }] }],
    ];
    {
      process.env.APIFY_TOKEN = "apify-teste";
      const rede = simularRede([
        ...rotasPostInstagram("post-ig-1"),
        ["/rest/v1/rpc/budget_stage", { body: "ok" }],
        ["/rest/v1/rpc/registrar_gasto", { body: 0.01 }],
        ["api.apify.com/v2/acts/apify~instagram-comment-scraper/runs", {
          body: { data: { id: "run-1", status: "SUCCEEDED", defaultDatasetId: "ds-1", usageTotalUsd: 0 } } }],
        ["api.apify.com/v2/datasets/ds-1/items", { body: [
          { id: "ig1", text: "Cadê o hospital prometido?", ownerUsername: "eleitor1", likesCount: 50,
            timestamp: "2026-09-10T13:00:00Z", commentUrl: "https://www.instagram.com/p/ABC123/c/ig1/" },
          { id: "ig2", text: "Apoio total", ownerUsername: "eleitor2", likesCount: 3,
            timestamp: "2026-09-10T14:00:00Z", commentUrl: "https://www.instagram.com/p/ABC123/c/ig2/" },
        ] }],
        ["/rest/v1/comments?post_id=eq.post-ig-1", { body: [{ id: "uuid-1", external_id: "ig1" }, { id: "uuid-2", external_id: "ig2" }] }],
        ["/rest/v1/comments", { body: [] }],
        ["/rest/v1/comment_queue", { body: [] }],
        iaResponde({ ...ANALISE_VALIDA, como_agir: { ...ANALISE_VALIDA.como_agir,
          respostas_recomendadas: [{ contexto: "x", resposta_sugerida: "Responda no post dele" }] } }),
      ]);
      const res = createMockRes();
      await handler(pedidoDePost("post-ig-1"), res);
      assert.equal(res.body.ok, true, `análise de Instagram falhou: ${res.body.error}`);

      assert.ok(rede.chamadas.some((c) => c.url.includes("maxTotalChargeUsd=")), "execução do Apify saiu sem teto de gasto");
      const gasto = rede.chamadas.find((c) => c.url.includes("rpc/registrar_gasto"));
      assert.ok(gasto, "o gasto do Apify não entrou no ledger");
      assert.ok(Math.abs(gasto.body.usd - 2 * 0.0026) < 1e-9, `gasto registrado errado: ${gasto.body.usd}`);

      assert.ok(rede.chamadasDeIA()[0].body.messages[1].content.includes("Cadê o hospital prometido?"));
      assert.equal(res.body.analise.origem.fonte, "apify_instagram");
      assert.deepEqual(res.body.analise.origem.links,
        ["https://www.instagram.com/p/ABC123/c/ig1/", "https://www.instagram.com/p/ABC123/c/ig2/"]);
      assert.deepEqual(res.body.analise.como_agir.respostas_recomendadas, [],
        "post de adversário recebeu resposta sugerida — a campanha não responde no post dele");
      const gravados = rede.chamadas.find((c) => c.url.includes("/rest/v1/comments?on_conflict")).body;
      assert.ok(!JSON.stringify(gravados).includes("eleitor1"), "o @ do comentarista foi gravado (inv. 5)");
    }

    // Teste 7.5: orçamento acima de 90% não paga busca — ausência explicada.
    {
      const rede = simularRede([
        ...rotasPostInstagram("post-ig-2"),
        ["/rest/v1/rpc/budget_stage", { body: "proprio_apenas" }],
        ["/rest/v1/comment_queue", { body: [] }],
        iaResponde(ANALISE_VALIDA),
      ]);
      const res = createMockRes();
      await handler(pedidoDePost("post-ig-2"), res);
      assert.equal(res.body.ok, false, "busca paga passou com o orçamento acima de 90%");
      assert.match(res.body.error, /orçamento/);
      assert.ok(!rede.chamadas.some((c) => c.url.includes("api.apify.com")), "o Apify foi chamado com o teto estourando");
      assert.equal(rede.chamadasDeIA().length, 0);
    }
  } finally {
    globalThis.fetch = fetchReal;
  }

  // Teste 8: a instrução do bloco de adversários não pede contra-ataque.
  {
    const p = montarPromptAtaqueAdversario("Rival da Silva");
    assert.ok(!/DIRETRIZ TÁTICA DE CONTRA-ATAQUE/i.test(p), "a instrução ainda pede contra-ataque");
    assert.ok(!/explorar flancos/i.test(p), "a instrução ainda manda explorar flancos");
    assert.ok(/o que esse ataque revela/i.test(p), "a pergunta central sumiu da instrução");
    assert.ok(/Proibido/.test(p) && /repetir, reforçar, compartilhar/.test(p),
      "a proibição de amplificar a acusação tem de estar escrita");
    assert.ok(/comentar, responder ou interagir no post do adversário/.test(p),
      "a proibição de agir no post do adversário tem de estar escrita");
    assert.ok(/"respostas_recomendadas" é SEMPRE uma lista vazia/.test(p));
    assert.ok(p.includes("Rival da Silva"));
  }

  // Teste 9: Usuário em modo demonstração / somente leitura
  {
    const fetchReal2 = globalThis.fetch;
    try {
      globalThis.fetch = async (url) => {
        if (String(url).includes("/auth/v1/user")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: "usr-demo", email: "teste.painel@eleitoral2026.com" })
          };
        }
        return { ok: true, status: 200, json: async () => ([]) };
      };

      // 9.1: Ação "completar" retorna 403
      {
        const req = {
          method: "POST",
          headers: { authorization: "Bearer token-demo" },
          body: { acao: "completar", prompt: "Analise isso" }
        };
        const res = createMockRes();
        await handler(req, res);
        assert.equal(res.statusCode, 403, "Ação completar deve retornar 403 para read-only");
        assert.equal(res.body.ok, false);
      }

      // 9.2: Nova inferência sem cache retorna 403
      {
        const req = {
          method: "POST",
          headers: { authorization: "Bearer token-demo" },
          body: { rede: "rede_sem_cache_xyz", forcar: true }
        };
        const res = createMockRes();
        await handler(req, res);
        assert.equal(res.statusCode, 403, "Inferência sem cache deve retornar 403 para read-only");
        assert.equal(res.body.ok, false);
      }
    } finally {
      globalThis.fetch = fetchReal2;
    }
  }

  // Teste 10: Resiliência contra JSON truncado ou delimitado por texto/markdown
  {
    // 10.1: Parse de JSON com markdown incompleto e texto antes/depois
    const mdTexto = 'Aqui está a análise detalhada:\n```json\n{"leitura":"Crítica moderada","termometro":{"apoio":10,"criticas":5,"duvidas":2}}\n```\nEspero ter ajudado!';
    const extraido1 = extrairJsonSeguro(mdTexto);
    assert.ok(extraido1, "extrairJsonSeguro deve extrair JSON envolto em texto e markdown");
    assert.equal(extraido1.leitura, "Crítica moderada");
    assert.equal(extraido1.termometro.apoio, 10);

    // 10.2: Recuperação de JSON truncado por limite de tokens (caso real do erro reportado)
    const jsonTruncado = '{ "leitura": "Os comentários refletem forte crítica, humor e confusão sobre o tema do impedimento de ministros.", "termometro": { "apoio": 2, ';
    const extraido2 = extrairJsonSeguro(jsonTruncado);
    assert.ok(extraido2, "extrairJsonSeguro deve recuperar JSON truncado fechando aspas e chaves");
    assert.equal(extraido2.leitura, "Os comentários refletem forte crítica, humor e confusão sobre o tema do impedimento de ministros.");
    assert.equal(extraido2.termometro.apoio, 2);

    // 10.3: Handler completo processando retorno truncado da IA com status 200 e normalização defensiva
    {
      const rede = simularRede([
        ...rotasPostAdversario(["Comentário sobre ministros"]),
        iaResponde(jsonTruncado)
      ]);
      const res = createMockRes();
      await handler(pedidoDePost("post-recuperado-truncamento"), res);
      assert.equal(res.statusCode, 200, "handler deve retornar 200 recuperando JSON truncado");
      assert.equal(res.body.ok, true);
      assert.equal(res.body.analise.leitura, "Os comentários refletem forte crítica, humor e confusão sobre o tema do impedimento de ministros.");
      assert.equal(res.body.analise.termometro.apoio, 2);
      assert.equal(res.body.analise.termometro.criticas, 0);
      assert.ok(Array.isArray(res.body.analise.temas_em_alta));
      assert.ok(typeof res.body.analise.como_agir === "object");
    }

    // 10.4: Fast-path direto (0ms) para JSON limpo
    const jsonLimpo = '{"leitura":"Análise limpa e rápida","termometro":{"apoio":15,"criticas":2,"duvidas":1}}';
    const extraidoFast = extrairJsonSeguro(jsonLimpo);
    assert.equal(extraidoFast.leitura, "Análise limpa e rápida");
    assert.equal(extraidoFast.termometro.apoio, 15);

    // 10.5: Desempacotamento de string JSON com aspas externas
    const jsonEscapado = JSON.stringify(jsonLimpo);
    const extraidoEscapado = extrairJsonSeguro(jsonEscapado);
    assert.equal(extraidoEscapado.leitura, "Análise limpa e rápida");
    assert.equal(extraidoEscapado.termometro.apoio, 15);

    // 10.6: Modelo esgotou tokens raciocinando (content vazio com finish_reason length)
    {
      const rede = simularRede([
        ...rotasPostAdversario(["Comentário sobre ministros"]),
        ["api.openai.com", {
          body: {
            choices: [{
              finish_reason: "length",
              message: { content: "", reasoning_content: "Thought for too long..." }
            }]
          }
        }]
      ]);
      const res = createMockRes();
      await handler(pedidoDePost("post-esgotou-raciocinio"), res);
      assert.equal(res.statusCode, 502);
      assert.equal(res.body.ok, false);
      assert.match(res.body.error, /esgotou o limite de tokens raciocinando/i);
    }

    // 10.7: Modelo devolveu resposta vazia
    {
      const rede = simularRede([
        ...rotasPostAdversario(["Comentário sobre ministros"]),
        ["api.openai.com", {
          body: {
            choices: [{
              finish_reason: "stop",
              message: { content: "", reasoning_content: "" }
            }]
          }
        }]
      ]);
      const res = createMockRes();
      await handler(pedidoDePost("post-resposta-vazia"), res);
      assert.equal(res.statusCode, 502);
      assert.equal(res.body.ok, false);
      assert.match(res.body.error, /devolveu resposta vazia/i);
    }

    // 11. Auditoria 17/09 - A3: Sanitização estrita do output do modelo
    {
      const sujo = {
        campo_malicioso: "deve_ser_ignorado",
        termometro: {
          apoio: 15,
          criticas: 5,
          duvidas: 2,
          tom_geral: "Crítico " + "a".repeat(500),
          campo_injetado: "drop database"
        },
        temas_em_alta: [
          { tema: "Saúde", descricao: "Falta médico", volume: "Alto", extra_injection: true }
        ],
        como_agir: {
          respostas_recomendadas: [
            { contexto: "Cobrança", resposta_sugerida: "Estamos ampliando os postos." }
          ],
          pautas_proximos_posts: ["Nova UBS"],
          orientacao_geral: "Focar em propostas."
        }
      };

      // Caso 11.1: Post próprio - sanitiza, descarta campos desconhecidos e inclui aviso
      const limpoProprio = sanitizarAnaliseObj(sujo, { ehAdversario: false });
      assert.equal(limpoProprio.campo_malicioso, undefined);
      assert.equal(limpoProprio.termometro.campo_injetado, undefined);
      assert.ok(limpoProprio.termometro.tom_geral.length <= 300);
      assert.equal(limpoProprio.como_agir.respostas_recomendadas[0].aviso, "Gerada a partir de comentários públicos — revise antes de publicar.");

      // Caso 11.2: Post de adversário - esvazia respostas_recomendadas
      const limpoAdversario = sanitizarAnaliseObj(sujo, { ehAdversario: true });
      assert.deepEqual(limpoAdversario.como_agir.respostas_recomendadas, []);
    }

    // 12. Auditoria 17/09 - B2: Provedor e modelo seguros
    {
      // Provedor que é propriedade herdada de Object (ex: 'toString') cai com segurança para nvidia sem exceção
      const rede = simularRede([
        ...rotasPostAdversario(["Comentário teste"]),
        ["integrate.api.nvidia.com", {
          body: { choices: [{ message: { content: JSON.stringify(ANALISE_VALIDA) } }] }
        }]
      ]);
      const res = createMockRes();
      await handler({
        method: "POST",
        headers: { authorization: "Bearer token-teste" },
        body: { postId: "post-rival-1", forcar: true, provider: "toString", userKey: "nvapi-teste" }
      }, res);
      assert.equal(res.statusCode, 200);

      // Gemini com caracteres especiais no modelo é devidamente codificado (encodeURIComponent)
      const redeGemini = simularRede([
        ...rotasPostAdversario(["Comentário teste"]),
        ["models/gemini%2Fcustom%3Atest:generateContent", {
          body: { candidates: [{ content: { parts: [{ text: JSON.stringify(ANALISE_VALIDA) }] } }] }
        }]
      ]);
      const resGemini = createMockRes();
      await handler({
        method: "POST",
        headers: { authorization: "Bearer token-teste" },
        body: { postId: "post-rival-1", forcar: true, provider: "gemini", model: "gemini/custom:test", userKey: "gemini-key" }
      }, resGemini);
      assert.equal(resGemini.statusCode, 200);
    }
  }

  console.log("✓ Todos os testes de api/analisar-comentarios-ia.js passaram com sucesso!");
}

runTests().catch((err) => {
  console.error("✗ Falha nos testes de api/analisar-comentarios-ia.js:", err);
  process.exit(1);
});
