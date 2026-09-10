import urllib.request
import urllib.error
import json
import os

env_path = ".env"
env = {}
if os.path.exists(env_path):
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            l = line.strip()
            if l and not l.startswith("#") and "=" in l:
                k, v = l.split("=", 1)
                env[k.strip()] = v.strip()

key = env.get("LLM_API_KEY")
model = env.get("LLM_MODEL", "meta/llama-3.2-11b-vision-instruct")

url = "https://integrate.api.nvidia.com/v1/chat/completions"
body = json.dumps({
    "model": model,
    "messages": [{"role": "user", "content": "Responda apenas: {\"status\": \"OK\"}"}],
    "temperature": 0.2,
    "max_tokens": 50
}).encode("utf-8")

req = urllib.request.Request(url, data=body, headers={
    "Content-Type": "application/json",
    "Authorization": f"Bearer {key}"
})

try:
    with urllib.request.urlopen(req, timeout=30) as r:
        print("Status:", r.status)
        resp = json.loads(r.read().decode("utf-8"))
        print("Conteudo:", resp["choices"][0]["message"]["content"])
except urllib.error.HTTPError as e:
    print("Erro HTTP:", e.code, e.read().decode("utf-8"))
except Exception as e:
    print("Erro:", str(e))
