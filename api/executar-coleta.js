export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  // No Vercel Serverless (read-only filesystem e limites de tempo de 10-15s),
  // scripts pesados de web scraping (Puppeteer/Apify/Node subprocess) devem rodar
  // via Apify Webhooks, GitHub Actions ou localmente via npm run collect:*.
  return res.status(200).json({
    ok: true,
    aviso: "Em ambiente de nuvem Vercel, coletas massivas de dados (TSE/Apify/YouTube) são executadas via rotina agendada (Cron/GitHub Actions). Para rodar sob demanda imediata, execute localmente: npm run collect:youtube",
    tipo: req.body?.tipo || "tse",
    duracao_s: 0.1
  });
}
