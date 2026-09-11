export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const sbUrl = process.env.SUPABASE_URL || "https://zzifjkovmgnxfsmrjqbd.supabase.co";
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || "sb_publishable_zKAuxFvP7Oa08VcXPiIHLQ_pXidzEwe";

  try {
    // 1. Busca contas ativas e vigentes (não arquivadas)
    const respContas = await fetch(`${sbUrl}/rest/v1/monitored_accounts?arquivado_em=is.null&select=id`, {
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        "Content-Type": "application/json"
      }
    });

    const contasAtivas = respContas.ok ? await respContas.json() : [];
    const idsAtivos = new Set((contasAtivas || []).map((c) => c.id));

    const targetUrl = `${sbUrl}/rest/v1/comment_queue?select=id,comment_id,text,comments(id,url,post_id,posts(account_id,caption,network))&limit=50`;
    const resp = await fetch(targetUrl, {
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        "Content-Type": "application/json"
      }
    });

    if (!resp.ok) {
      const errText = await resp.text();
      return res.status(resp.status).json({ ok: false, error: errText });
    }

    const data = await resp.json();
    const formatados = (data || [])
      .filter((item) => {
        const accId = item?.comments?.posts?.account_id;
        return !accId || idsAtivos.has(accId);
      })
      .slice(0, 25)
      .map((item) => {
        const c = item.comments || {};
        const p = c.posts || {};
        return {
          id: item.id,
          comment_id: item.comment_id,
          text: item.text,
          url: c.url || "#",
          post_caption: p.caption || "Publicação do Candidato",
          network: p.network || "youtube"
        };
      });

    return res.status(200).json({ ok: true, comentarios: formatados, total: formatados.length });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
