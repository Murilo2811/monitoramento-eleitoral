// Envio dos alertas da fila — Fase 1 (M9).
//
// O canal vive isolado nesta função de propósito. Era WhatsApp na spec 1.0: a API
// de negócios da Meta exige CNPJ verificado e dias de aprovação, então virou
// e-mail. Trocar de novo é mexer só em `enviar()` — quem decide QUANDO alertar é
// o banco (detectar_falhas_e_enfileirar, migração 0008), e isso não muda.
//
// Segredos (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY    chave da Resend (plano gratuito: 100 e-mails/dia, sobra)
//   ALERT_EMAIL_TO    destinatário, ou vários separados por vírgula
//   ALERT_EMAIL_FROM  remetente verificado na Resend
//
// Sem os três, a função não finge sucesso: registra o motivo na própria linha da
// fila e a deixa pendente. Alerta que se dá por enviado sem sair é pior que
// alerta nenhum, porque cria confiança falsa em quem opera.

import { createClient } from "jsr:@supabase/supabase-js@2";
import { verificarServiceRole } from "../_shared/auth.ts";

interface Alerta {
  id: string;
  network: string;
  kind: string;
  message: string;
  created_at: string;
}

async function enviar(assunto: string, corpo: string): Promise<void> {
  const key = Deno.env.get("RESEND_API_KEY");
  const para = (Deno.env.get("ALERT_EMAIL_TO") ?? "")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const de = Deno.env.get("ALERT_EMAIL_FROM");

  if (!key || para.length === 0 || !de) {
    throw new Error(
      "canal de alerta não configurado (RESEND_API_KEY / ALERT_EMAIL_TO / ALERT_EMAIL_FROM)",
    );
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: de, to: para, subject: assunto, text: corpo }),
  });

  if (!res.ok) throw new Error(`resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

Deno.serve(async (req) => {
  if (!verificarServiceRole(req)) {
    return Response.json({ error: "não autorizado" }, { status: 401 });
  }

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: pendentes, error } = await db
    .from("alert_outbox")
    .select("id, network, kind, message, created_at")
    .is("sent_at", null)
    .order("created_at", { ascending: true })
    .limit(20);

  if (error) return Response.json({ error: error.message }, { status: 500 });

  const resultados: Record<string, unknown>[] = [];

  for (const a of (pendentes ?? []) as Alerta[]) {
    try {
      await enviar(
        `[Monitor Eleitoral] ${a.network}: coleta falhando`,
        `${a.message}\n\nAbra o painel para ver a saúde das outras redes.\n` +
          `Este aviso foi gerado em ${a.created_at} (UTC).`,
      );
      await db.from("alert_outbox")
        .update({ sent_at: new Date().toISOString(), error_message: null })
        .eq("id", a.id);
      resultados.push({ id: a.id, ok: true });
    } catch (e) {
      const msg = String(e instanceof Error ? e.message : e).slice(0, 500);
      // Continua pendente: a próxima varredura tenta de novo. É a diferença entre
      // "não conseguimos avisar ainda" e "avisamos" — e só a primeira é verdade.
      await db.from("alert_outbox").update({ error_message: msg }).eq("id", a.id);
      resultados.push({ id: a.id, ok: false, error: msg });
    }
  }

  return Response.json({ pendentes: (pendentes ?? []).length, resultados });
});
