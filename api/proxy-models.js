export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, x-api-key, anthropic-version");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const payload = req.body || {};
  const targetUrl = payload.url;
  const headers = { ...(payload.headers || {}) };
  const body = payload.body;

  if (!targetUrl) {
    return res.status(400).json({ error: "URL de destino não informada" });
  }

  const llmKey = process.env.LLM_API_KEY;
  if (llmKey && (targetUrl.includes("integrate.api.nvidia.com") || targetUrl.includes("api.moonshot.cn"))) {
    const auth = headers.Authorization || headers.authorization;
    if (!auth || !auth.includes("Bearer") || auth.replace("Bearer", "").trim().length < 5) {
      headers["Authorization"] = `Bearer ${llmKey}`;
    }
  }

  try {
    const fetchOptions = {
      method: body ? "POST" : "GET",
      headers: {
        ...headers,
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    };

    const upstream = await fetch(targetUrl, fetchOptions);
    const contentType = upstream.headers.get("content-type") || "application/json";
    const dataText = await upstream.text();

    res.status(upstream.status);
    res.setHeader("Content-Type", contentType);
    return res.send(dataText);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
