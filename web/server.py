"""
Servidor HTTP local do Monitor de Engajamento Eleitoral.
Serve arquivos estáticos e atua como proxy transparente para APIs de IA
cujos endpoints bloqueiam preflight de CORS no navegador (ex: NVIDIA NIM).
"""

import http.server
import socketserver
import urllib.request
import urllib.error
import json
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8899
DIRECTORY = os.path.dirname(os.path.abspath(__file__))

class LocalAppHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key, anthropic-version')
        self.end_headers()

    def do_GET(self):
        if self.path.startswith('/api/comentarios-fila'):
            self._handle_comentarios_fila()
            return
        if self.path.startswith('/api/config-ia'):
            self._handle_config_ia()
            return
        super().do_GET()

    def do_POST(self):
        if self.path in ('/api/proxy-models', '/api/proxy-llm'):
            self._handle_proxy_models()
            return
        if self.path == '/api/executar-coleta':
            self._handle_executar_coleta()
            return
        self.send_error(404, "Endpoint nao encontrado")

    def _handle_comentarios_fila(self):
        try:
            root_dir = os.path.dirname(DIRECTORY)
            env_path = os.path.join(root_dir, ".env")
            env = {}
            if os.path.exists(env_path):
                with open(env_path, "r", encoding="utf-8") as f:
                    for line in f:
                        l = line.trim() if hasattr(line, "trim") else line.strip()
                        if l and not l.startswith("#") and "=" in l:
                            k, v = l.split("=", 1)
                            env[k.strip()] = v.strip()
            
            sb_url = env.get("SUPABASE_URL")
            sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY") or env.get("SUPABASE_ANON_KEY")
            
            if not sb_url or not sb_key:
                self._send_json(500, {"ok": False, "error": "Credenciais do Supabase nao configuradas"})
                return

            req_url = f"{sb_url}/rest/v1/comment_queue?select=id,comment_id,text,comments(id,url,post_id,posts(caption,network))&limit=25"
            req = urllib.request.Request(req_url, headers={
                "apikey": sb_key,
                "Authorization": f"Bearer {sb_key}",
                "Content-Type": "application/json"
            })
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode('utf-8'))

            formatados = []
            for item in data:
                c = item.get("comments") or {}
                p = c.get("posts") or {}
                formatados.append({
                    "id": item.get("id"),
                    "comment_id": item.get("comment_id"),
                    "text": item.get("text"),
                    "url": c.get("url") or "#",
                    "post_caption": p.get("caption") or "Publicacao do Candidato",
                    "network": p.get("network") or "youtube"
                })

            self._send_json(200, {"ok": True, "comentarios": formatados, "total": len(formatados)})
        except Exception as e:
            self._send_json(500, {"ok": False, "error": str(e)})

    def _handle_executar_coleta(self):
        import subprocess
        import time
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            raw_body = self.rfile.read(content_length) if content_length > 0 else b'{}'
            payload = json.loads(raw_body.decode('utf-8')) if raw_body else {}
            tipo = payload.get('tipo', 'tse').lower()

            root_dir = os.path.dirname(DIRECTORY)
            comandos = {
                'tse': ['node', 'scripts/coletar-tse.mjs'],
                'youtube': ['node', 'scripts/executar-coleta-youtube.mjs'],
                'apify': ['node', 'scripts/executar-coleta-apify.mjs'],
                'historico_tse': ['node', 'scripts/carregar-historico-tse-2022.mjs'],
                'comentarios': ['node', 'scripts/coletar-comentarios-candidato.mjs']
            }

            if tipo not in comandos and tipo != 'todas':
                self._send_json(400, {"ok": False, "error": f"Tipo de coleta invalido: {tipo}. Use: tse, youtube, apify, historico_tse, comentarios ou todas."})
                return

            inicio = time.time()
            saidas = []
            execucoes = [tipo] if tipo != 'todas' else ['tse', 'youtube', 'comentarios', 'apify']

            for t in execucoes:
                cmd_list = comandos.get(t)
                if not cmd_list:
                    continue
                cmd_str = ' '.join(cmd_list)
                print(f"[COLETA] Disparando '{t}': {cmd_str}...")
                proc = subprocess.run(cmd_str, cwd=root_dir, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=180, shell=True)
                saidas.append({
                    "tipo": t,
                    "returncode": proc.returncode,
                    "stdout": proc.stdout[-300:] if proc.stdout else "",
                    "stderr": proc.stderr[-300:] if proc.stderr else ""
                })
                if proc.returncode != 0:
                    duracao = round(time.time() - inicio, 1)
                    print(f"[COLETA] Erro ao executar '{t}' (code {proc.returncode}): {proc.stderr[:200]}")
                    self._send_json(500, {
                        "ok": False,
                        "tipo": t,
                        "duracao_s": duracao,
                        "error": proc.stderr or proc.stdout or "Erro desconhecido",
                        "mensagem": f"Falha na execucao da coleta de {t}."
                    })
                    return

            duracao = round(time.time() - inicio, 1)
            print(f"[COLETA] Concluida com sucesso em {duracao}s: {tipo}")
            self._send_json(200, {
                "ok": True,
                "tipo": tipo,
                "duracao_s": duracao,
                "detalhes": saidas,
                "mensagem": f"Sincronizacao de {tipo.upper()} concluida com sucesso."
            })

        except subprocess.TimeoutExpired:
            self._send_json(504, {"ok": False, "error": "A coleta excedeu o tempo limite de 180 segundos."})
        except Exception as e:
            print(f"[COLETA] Excecao: {str(e)}")
            self._send_json(500, {"ok": False, "error": str(e)})

    def _handle_config_ia(self):
        try:
            root_dir = os.path.dirname(DIRECTORY)
            env_path = os.path.join(root_dir, ".env")
            env = {}
            if os.path.exists(env_path):
                with open(env_path, "r", encoding="utf-8") as f:
                    for line in f:
                        l = line.strip()
                        if l and not l.startswith("#") and "=" in l:
                            k, v = l.split("=", 1)
                            env[k.strip()] = v.strip()

            prov = env.get("LLM_PROVIDER", "nvidia")
            model = env.get("LLM_MODEL", "meta/llama-3.2-11b-vision-instruct")
            has_key = bool(env.get("LLM_API_KEY"))

            self._send_json(200, {
                "ok": True,
                "provider": prov,
                "model": model,
                "hasServerKey": has_key
            })
        except Exception as e:
            self._send_json(500, {"ok": False, "error": str(e)})

    def _handle_proxy_models(self):
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            raw_body = self.rfile.read(content_length)
            payload = json.loads(raw_body.decode('utf-8'))

            target_url = payload.get('url')
            headers = dict(payload.get('headers', {}))
            body = payload.get('body')

            if not target_url:
                self._send_json(400, {"error": "URL de destino nao informada"})
                return

            # Injeta chave do .env caso o cliente nao tenha passado ou tenha pedido chave do servidor
            root_dir = os.path.dirname(DIRECTORY)
            env_path = os.path.join(root_dir, ".env")
            env = {}
            if os.path.exists(env_path):
                with open(env_path, "r", encoding="utf-8") as f:
                    for line in f:
                        l = line.strip()
                        if l and not l.startswith("#") and "=" in l:
                            k, v = l.split("=", 1)
                            env[k.strip()] = v.strip()

            llm_key = env.get("LLM_API_KEY")
            if llm_key and ("integrate.api.nvidia.com" in target_url or "api.moonshot.cn" in target_url):
                auth = headers.get("Authorization") or headers.get("authorization")
                if not auth or "Bearer" not in auth or len(auth.split("Bearer")[-1].strip()) < 5:
                    headers["Authorization"] = f"Bearer {llm_key}"

            data = None
            if body is not None:
                data = json.dumps(body).encode('utf-8')
                headers['Content-Type'] = 'application/json'

            req = urllib.request.Request(
                target_url,
                data=data,
                headers=headers,
                method='POST' if data else 'GET',
            )
            with urllib.request.urlopen(req, timeout=60 if data else 15) as resp:
                resp_bytes = resp.read()
                self.send_response(resp.status)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(resp_bytes)

        except urllib.error.HTTPError as e:
            err_content = e.read().decode('utf-8', errors='ignore')
            self._send_json(e.code, {"error": f"HTTP {e.code}: {err_content}"})
        except Exception as e:
            self._send_json(500, {"error": str(e)})

    def _send_json(self, status, obj):
        data = json.dumps(obj).encode('utf-8')
        try:
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key, anthropic-version')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError, OSError):
            pass

class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = False
    daemon_threads = True

def main():
    try:
        with ThreadedTCPServer(("", PORT), LocalAppHandler) as httpd:
            print(f"Servidor Eleitoral multi-thread ativo em http://127.0.0.1:{PORT}")
            print("Endpoints: /api/proxy-models e /api/executar-coleta")
            print("Pressione Ctrl+C para encerrar.")
            try:
                httpd.serve_forever()
            except KeyboardInterrupt:
                print("\nServidor encerrado.")
    except OSError as e:
        if "10048" in str(e) or "already in use" in str(e).lower():
            print(f"\n=======================================================")
            print(f"Servidor Eleitoral ja esta ATIVO em http://127.0.0.1:{PORT}")
            print(f"=======================================================\n")
            try:
                import time
                while True:
                    time.sleep(1)
            except KeyboardInterrupt:
                pass
        else:
            raise e

if __name__ == '__main__':
    main()
