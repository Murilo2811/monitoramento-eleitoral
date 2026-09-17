// Ingestão de Instagram e TikTok — Fase 1.
//
// Quem agenda e coleta é a Apify; esta função só recebe e grava (§ 2.5 da spec).
// Por que não o contrário: scraping leva minutos e Edge Function morre no meio.
// A Apify roda o ator no horário dela e, ao terminar, chama este endereço.
//
// Uma função serve as duas redes porque a diferença entre elas é só nome de campo
// (./normalizar.ts) e o ator. Idempotência, camadas e remoção são a mesma regra,
// e regra duplicada é regra que diverge (../_shared/coleta.ts).
//
// Como a Apify chama isto:
//   URL do webhook:  https://SEU-PROJETO.supabase.co/functions/v1/ingest-apify?network=instagram
//   Header:          x-ingest-secret: <APIFY_WEBHOOK_SECRET>
//   Eventos:         ACTOR.RUN.SUCCEEDED e ACTOR.RUN.FAILED (os dois — falha
//                    precisa virar linha de falha, não silêncio)
//
// Segredos (Supabase → Edge Functions → Secrets):
//   APIFY_TOKEN            token de API da Apify (leitura de run e dataset)
//   APIFY_WEBHOOK_SECRET   segredo combinado, comparado com o header acima
//   APIFY_SCHEDULE_IDS     opcional, ids de agendamento a desligar a 100% do teto
//
// Invariantes que este arquivo carrega:
//   inv. 1  medição append-only     -> só insert; nenhum update em métrica
//   inv. 2  falha não vira zero     -> busca tudo ANTES de gravar; falha só em collection_runs
//   inv. 3  origem declarada        -> source = 'apify_instagram' / 'apify_tiktok'
//   inv. 4  UTC                     -> todo horário em ISO 8601 Z
//   inv. 6  idempotência            -> collected_at na hora cheia + ignoreDuplicates
//   inv. 9  post removido           -> detectRemovals + removed_at
//  M12      trava de orçamento      -> registrar_gasto() + desligamento a 100%

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { detectRemovals, deveRemedir, hourBucket, type DbPost } from "../_shared/coleta.ts";
import { timingSafeEqual } from "../_shared/auth.ts";
import {
  custoDoRun,
  normalizarDataset,
  normalizarHandle,
  type ContaNormalizada,
  type Rede,
} from "./normalizar.ts";

const APIFY = "https://api.apify.com/v2";
const MAX_ITENS = 1000;

interface Conta {
  id: string;
  handle: string;
  role: string;
}

// ---------------------------------------------------------------- Apify

async function apify(path: string, token: string, init?: RequestInit) {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${APIFY}${path}${sep}token=${encodeURIComponent(token)}`, init);
  if (!res.ok) {
    throw new Error(`apify ${path} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return await res.json();
}

/**
 * Desliga os agendamentos quando o teto estourou (M12, estágio 100%).
 *
 * ponytail: desliga tudo, não só os concorrentes. O estágio de 90% ("só contas
 * próprias") exige separar as contas em agendamentos diferentes na Apify, o que é
 * configuração da conta do operador, não código. Enquanto os ids não estiverem
 * declarados, esta função não faz nada e o painel é quem avisa — nunca gastamos
 * escondido, no máximo deixamos de coletar.
 */
async function desligarAgendamentos(token: string): Promise<string[]> {
  const ids = (Deno.env.get("APIFY_SCHEDULE_IDS") ?? "")
    .split(",").map((s) => s.trim()).filter(Boolean);

  const desligados: string[] = [];
  for (const id of ids) {
    try {
      await apify(`/schedules/${id}`, token, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isEnabled: false }),
      });
      desligados.push(id);
    } catch (_e) {
      // Falhar aqui não pode derrubar a ingestão: o dado já foi pago e precisa
      // ser gravado. O estágio fica registrado no ledger de qualquer jeito.
    }
  }
  return desligados;
}

// ---------------------------------------------------------------- gravação

async function gravarConta(
  db: SupabaseClient,
  rede: Rede,
  acc: Conta,
  dados: ContaNormalizada,
  runId: string,
  collectedAt: string,
  agora: Date,
): Promise<number> {
  const source = `apify_${rede}`;

  // Foto de perfil: nao e medicao, e atributo da conta. Vai em monitored_accounts,
  // nunca em account_metrics, que e append-only por invariante 1.
  if (dados.avatarUrl) {
    await db.from("monitored_accounts").update({ avatar_url: dados.avatarUrl }).eq("id", acc.id);
  }

  if (dados.followers !== null || dados.postsCount !== null || dados.following !== null) {
    await db.from("account_metrics").upsert({
      account_id: acc.id,
      collected_at: collectedAt,
      followers: dados.followers,
      following: dados.following,
      posts_count: dados.postsCount,
      source,
      run_id: runId,
    }, { onConflict: "account_id,collected_at", ignoreDuplicates: true });
  }

  if (dados.posts.length > 0) {
    await db.from("posts").upsert(
      dados.posts.map((p) => ({
        account_id: acc.id,
        network: rede,
        external_id: p.externalId,
        published_at: p.publishedAt.toISOString(),
        format: p.format,
        caption: p.caption,
        url: p.url,
        hashtags: p.hashtags,
      })),
      { onConflict: "network,external_id", ignoreDuplicates: true },
    );
  }

  const { data: dbPosts } = await db
    .from("posts")
    .select("id, external_id, published_at, missing_runs")
    .eq("account_id", acc.id)
    .is("removed_at", null);

  const porExternal = new Map((dbPosts ?? []).map((p: DbPost) => [p.external_id, p.id]));

  // Última medição de cada post: é o que decide se a camada já venceu. Medir de
  // novo antes da hora é dinheiro gasto para gravar o mesmo número.
  const { data: ultimas } = await db
    .from("v_post_latest")
    .select("post_id, collected_at")
    .eq("account_id", acc.id);

  const ultimaPorPost = new Map(
    (ultimas ?? []).map((r: { post_id: string; collected_at: string }) => [
      r.post_id,
      new Date(r.collected_at),
    ]),
  );

  const linhas = dados.posts
    .map((p) => ({ postId: porExternal.get(p.externalId), p }))
    .filter((r) => Boolean(r.postId))
    .filter((r) => deveRemedir(r.p.publishedAt, ultimaPorPost.get(r.postId!) ?? null, agora))
    .map((r) => ({
      post_id: r.postId!,
      collected_at: collectedAt,
      likes: r.p.likes,
      comments: r.p.comments,
      shares: r.p.shares,
      views: r.p.views,
      saves: r.p.saves,
      source,
      run_id: runId,
    }));

  if (linhas.length > 0) {
    const { error } = await db
      .from("post_metrics")
      .upsert(linhas, { onConflict: "post_id,collected_at", ignoreDuplicates: true });
    if (error) throw new Error(`post_metrics: ${error.message}`);
  }

  // inv. 9
  const maisAntigo = dados.posts.length > 0
    ? new Date(Math.min(...dados.posts.map((p) => p.publishedAt.getTime())))
    : null;
  const plano = detectRemovals(
    (dbPosts ?? []) as DbPost[],
    new Set(dados.posts.map((p) => p.externalId)),
    maisAntigo,
  );

  for (const p of plano.incremented) {
    await db.from("posts").update({ missing_runs: p.missing_runs }).eq("id", p.id);
  }
  if (plano.reset.length > 0) {
    await db.from("posts").update({ missing_runs: 0 }).in("id", plano.reset);
  }
  if (plano.removed.length > 0) {
    await db.from("posts")
      .update({ removed_at: new Date().toISOString(), missing_runs: 2 })
      .in("id", plano.removed);
  }

  return linhas.length;
}

// ---------------------------------------------------------------- entrada

Deno.serve(async (req) => {
  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const segredo = Deno.env.get("APIFY_WEBHOOK_SECRET");
  const provided = req.headers.get("x-ingest-secret") ?? "";
  if (!segredo || !timingSafeEqual(provided, segredo)) {
    // Endpoint público por necessidade (webhook não faz login). O segredo é o
    // que impede qualquer um de injetar medição forjada no banco.
    return Response.json({ error: "não autorizado" }, { status: 401 });
  }

  const url = new URL(req.url);
  const corpo = await req.json().catch(() => ({} as Record<string, unknown>));
  const rede = (url.searchParams.get("network") ?? corpo.network) as Rede | undefined;
  if (rede !== "instagram" && rede !== "tiktok") {
    return Response.json({ error: "network deve ser instagram ou tiktok" }, { status: 400 });
  }

  const recurso = (corpo.resource ?? {}) as Record<string, unknown>;
  const runIdApify = String(recurso.id ?? corpo.runId ?? "");
  if (!runIdApify) {
    return Response.json({ error: "resource.id ausente no webhook" }, { status: 400 });
  }

  const token = Deno.env.get("APIFY_TOKEN");

  const { data: run } = await db.from("collection_runs").insert({
    network: rede,
    target: `apify:${runIdApify}`,
    status: "parcial",
    actor_run_id: runIdApify,
    cost_usd: 0,
  }).select("id").single();
  const runId = run!.id as string;

  const falhar = async (msg: string) => {
    await db.from("collection_runs").update({
      status: "falha",
      finished_at: new Date().toISOString(),
      items_collected: 0,
      error_message: msg.slice(0, 500),
    }).eq("id", runId);
    // 200 de propósito: a Apify reenviaria o webhook em erro HTTP, e a falha já
    // está registrada. Quem conta a verdade sobre saúde é v_network_health.
    return Response.json({ ok: false, error: msg }, { status: 200 });
  };

  try {
    if (!token) return await falhar("APIFY_TOKEN não configurada");

    // 1. Estado e custo da execução, direto da Apify — não do que o webhook diz.
    const runApify = await apify(`/actor-runs/${runIdApify}`, token) as Record<string, unknown>;
    const dadosRun = (runApify.data ?? runApify) as Record<string, unknown>;
    const custo = custoDoRun(dadosRun);
    const status = String(dadosRun.status ?? "");

    // 2. O gasto entra no ledger mesmo quando a execução falhou: run que quebra
    // no meio também consome crédito, e teto calculado só sobre sucesso mente.
    if (custo !== null && custo > 0) {
      await db.rpc("registrar_gasto", { usd: custo });
    }
    await db.from("collection_runs").update({ cost_usd: custo ?? 0 }).eq("id", runId);

    const { data: estagio } = await db.rpc("budget_stage");
    if (estagio === "parado") {
      const desligados = await desligarAgendamentos(token);
      await db.from("collection_runs").update({
        error_message: `teto de orçamento atingido; agendamentos desligados: ${desligados.length}`,
      }).eq("id", runId);
    }

    if (status !== "SUCCEEDED") {
      return await falhar(`execução da Apify em ${status || "estado desconhecido"}`);
    }

    const datasetId = String(dadosRun.defaultDatasetId ?? recurso.defaultDatasetId ?? "");
    if (!datasetId) return await falhar("execução sem defaultDatasetId");

    // 3. Busca TUDO antes de gravar QUALQUER coisa (inv. 2).
    const itens = await apify(
      `/datasets/${datasetId}/items?clean=true&format=json&limit=${MAX_ITENS}`,
      token,
    ) as unknown[];
    const contas = normalizarDataset(rede, itens);
    if (contas.length === 0) {
      return await falhar(`dataset ${datasetId} sem conta reconhecível em ${itens.length} itens`);
    }

    const { data: monitoradas } = await db
      .from("monitored_accounts")
      .select("id, handle, role")
      .eq("network", rede)
      .eq("active", true);

    const porHandle = new Map(
      (monitoradas ?? []).map((a: Conta) => [normalizarHandle(a.handle), a]),
    );

    const agora = new Date();
    const collectedAt = hourBucket(agora); // inv. 6
    let gravadas = 0;
    const ignoradas: string[] = [];

    for (const c of contas) {
      const acc = porHandle.get(c.handle);
      if (!acc) {
        // Conta que ninguém cadastrou não entra sozinha: o painel compara papéis
        // declarados, e conta sem papel viraria linha órfã no ranking.
        ignoradas.push(c.handle);
        continue;
      }
      gravadas += await gravarConta(db, rede, acc, c, runId, collectedAt, agora);
    }

    if (gravadas === 0 && ignoradas.length === contas.length) {
      return await falhar(`nenhuma conta do dataset está cadastrada: ${ignoradas.join(", ")}`);
    }

    await db.from("collection_runs").update({
      status: "sucesso",
      finished_at: new Date().toISOString(),
      items_collected: gravadas,
      error_message: ignoradas.length > 0
        ? `contas não cadastradas, ignoradas: ${ignoradas.join(", ")}`
        : null,
    }).eq("id", runId);

    return Response.json({
      ok: true,
      network: rede,
      collected_at: collectedAt,
      metrics_written: gravadas,
      accounts_ignored: ignoradas,
      cost_usd: custo,
      budget_stage: estagio,
    });
  } catch (e) {
    return await falhar(String(e instanceof Error ? e.message : e));
  }
});
