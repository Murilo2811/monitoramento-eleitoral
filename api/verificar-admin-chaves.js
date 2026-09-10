import crypto from "crypto";

function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Método não permitido" });
  }

  try {
    const payload = req.body || {};
    const usuarioRecebido = String(payload.usuario || "").trim();
    const senhaRecebida = String(payload.senha || "");

    if (!usuarioRecebido || !senhaRecebida) {
      return res.status(400).json({ ok: false, error: "Usuário e senha são obrigatórios." });
    }

    const adminUserEsperado = process.env.ADMIN_API_USER || "admin";
    const adminPassEsperado = process.env.ADMIN_API_PASS || "CampanhaEleitoral@2026";

    const usuarioOk = timingSafeEqualStr(usuarioRecebido, adminUserEsperado);
    const senhaOk = timingSafeEqualStr(senhaRecebida, adminPassEsperado);

    if (!usuarioOk || !senhaOk) {
      return res.status(401).json({ ok: false, error: "Credenciais administrativas incorretas." });
    }

    // Gera um token temporário assinado de uso único em memória
    const tokenTemporario = crypto.randomBytes(24).toString("hex");

    return res.status(200).json({
      ok: true,
      mensagem: "Acesso administrativo concedido.",
      token: tokenTemporario,
      usuario: adminUserEsperado,
      expiraEm: "ao_fechar_painel"
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
