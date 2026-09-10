export default function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const provider = process.env.LLM_PROVIDER || "nvidia";
  const model = process.env.LLM_MODEL || "meta/llama-3.2-11b-vision-instruct";
  const hasServerKey = Boolean(process.env.LLM_API_KEY);

  return res.status(200).json({
    ok: true,
    provider,
    model,
    hasServerKey
  });
}
