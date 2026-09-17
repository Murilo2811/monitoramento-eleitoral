// Disparo de Instagram e TikTok — camada por idade do post (§ 13 da spec).
//
// O que esta função resolve. Até aqui quem disparava eram dois agendamentos
// criados à mão na Apify, com a lista de contas escrita dentro do agendamento.
// Isso tinha dois defeitos: cadastrar uma conta nova no painel não a colocava na
// coleta (o agendamento continuava apontando para os handles digitados no dia em
// que foi criado), e a coleta era uma só por dia — um post publicado às 8h só era
// medido no dia seguinte, e a curva das primeiras horas, que é o único sinal
// deste sistema que chega antes de a semana fechar (migração 0010), nunca existia.
//
// Quem agenda continua não sendo servidor nosso: é o pg_cron do Supabase, que já
// agenda o YouTube desde a migração 0002. A objeção do § 2.5 — Edge Function
// morre no meio de um scraping de minutos — não se aplica: esta função só dispara
// o ator e devolve em ~1s. Quem faz o scraping é a Apify, e quem grava o resultado
// continua sendo o webhook (ingest-apify).
//
// Dois modos, porque a camada por idade é o que faz o teto de USD 5 caber no mês:
//   completo  — todas as contas do estágio de orçamento, 12 posts. 1x/dia.
//   arranque  — só contas próprias que têm post com menos de 24h, 3 posts. 2x/dia.
//
// Segredos (Supabase → Edge Functions → Secrets):
//   APIFY_TOKEN   token de API da Apify
//
// Invariantes que este arquivo carrega:
//   inv. 2   falha não vira zero  -> disparo que falha grava status='falha' e items_collected=0
//   inv. 3   origem declarada     -> quem grava medição é o ingest-apify, com source='apify_*'
//   inv. 4   UTC                  -> todo horário em ISO 8601 Z
//  M12       trava de orçamento   -> budget_stage() consultado ANTES de gastar

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  entrada,
  LIMITE_POSTS,
  selecionarContas,
  type Conta,
  type Modo,
  type Rede,
} from "./logica.ts";
import { verificarServiceRole } from "../_shared/auth.ts";

const APIFY = "https://api.apify.com/v2";

// Os mesmos atores aos quais os webhooks de ingestão estão presos. Webhook na
// Apify é por ator, não por agendamento: qualquer execução destes dois cai no
// ingest-apify, venha ela daqui, do botão do painel ou da mão do operador.
const ATOR: Record<Rede, string> = {
  instagram: "apify~instagram-scraper",
  tiktok: "clockworks~tiktok-profile-scraper",
};

/**
 * Contas que têm post publicado nas últimas 24 horas.
 *
 * É o que dá sentido ao modo arranque: em dia sem publicação nova não há curva
 * de primeiras horas para medir, e disparar mesmo assim seria pagar para remedir
 * post que já está na camada diária. Dia sem post novo custa zero.
 */
async function comPostRecente(db: SupabaseClient): Promise<Set<string>> {
  const desde = new Date(Date.now() - 86_400_000).toISOString();
  const { data } = await db
    .from("posts")
    .select("account_id")
    .gte("published_at", desde)
    .is("removed_at", null);
  return new Set((data ?? []).map((p: { account_id: string }) => p.account_id));
}

Deno.serve(async (req) => {
  if (!verificarServiceRole(req)) {
    return Response.json({ error: "não autorizado" }, { status: 401 });
  }

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const corpo = await req.json().catch(() => ({} as Record<string, unknown>));
  const modo: Modo = corpo.modo === "arranque" ? "arranque" : "completo";
  const token = Deno.env.get("APIFY_TOKEN");

  const { data: estagio } = await db.rpc("budget_stage");

  // M12, estágio de 100%: para tudo. Consultado ANTES de disparar, não depois de
  // pagar. O desligamento de agendamento no ingest-apify só age depois que o
  // crédito já saiu; aqui o gasto simplesmente não acontece.
  if (estagio === "parado") {
    return Response.json({ ok: false, pulado: "teto de orçamento atingido" }, { status: 200 });
  }

  const { data: todas, error } = await db
    .from("monitored_accounts")
    .select("id, network, handle, role")
    .in("network", ["instagram", "tiktok"])
    .eq("active", true)
    .is("arquivado_em", null);

  if (error) return Response.json({ error: error.message }, { status: 500 });

  const recentes = modo === "arranque" ? await comPostRecente(db) : new Set<string>();
  const contas = selecionarContas((todas ?? []) as Conta[], modo, estagio, recentes);

  // Nada a coletar não é falha: é o modo arranque num dia sem post novo fazendo
  // exatamente o que deve. Gravar 'falha' aqui encheria a tela de saúde de alarme
  // falso e esconderia a falha de verdade quando ela viesse (inv. 2 pelo avesso).
  if (contas.length === 0) {
    return Response.json({ ok: true, modo, disparados: 0, pulado: "nenhuma conta elegível" });
  }

  const resultados: Record<string, unknown>[] = [];

  for (const rede of ["instagram", "tiktok"] as Rede[]) {
    const daRede = contas.filter((c) => c.network === rede);
    if (daRede.length === 0) continue;

    const handles = daRede.map((c) => c.handle.replace(/^@/, "").trim().toLowerCase());
    let status = "falha";
    let erro: string | null = null;
    let actorRunId: string | null = null;

    try {
      if (!token) throw new Error("APIFY_TOKEN não configurada");

      const res = await fetch(
        `${APIFY}/acts/${ATOR[rede]}/runs?token=${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(entrada(rede, handles, LIMITE_POSTS[modo])),
        },
      );
      if (!res.ok) throw new Error(`Apify respondeu HTTP ${res.status}`);

      const body = await res.json();
      actorRunId = body.data?.id ?? null;
      // 'parcial': o ator foi aceito e está rodando. Quem fecha como sucesso ou
      // falha é o webhook, quando o dataset chega.
      status = "parcial";
    } catch (e) {
      erro = `${rede}: ${e instanceof Error ? e.message : String(e)}`;
    }

    // items_collected fica no default 0 — a constraint falha_nao_coleta exige isso.
    await db.from("collection_runs").insert({
      network: rede,
      target: `apify-${modo}:${handles.join(",")}`,
      status,
      actor_run_id: actorRunId,
      error_message: erro,
    });

    resultados.push({ rede, ok: erro === null, run: actorRunId, erro });
  }

  const disparados = resultados.filter((r) => r.ok).length;
  return Response.json({
    ok: disparados > 0,
    modo,
    estagio,
    disparados,
    resultados,
  }, { status: 200 });
});
