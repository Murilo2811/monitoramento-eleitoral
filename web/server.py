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

    def do_POST(self):
        if self.path == '/api/proxy-models':
            self._handle_proxy_models()
            return
        if self.path == '/api/executar-coleta':
            self._handle_executar_coleta()
            return
        self.send_error(404, "Endpoint nao encontrado")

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
                'historico_tse': ['node', 'scripts/carregar-historico-tse-2022.mjs']
            }

            if tipo not in comandos and tipo != 'todas':
                self._send_json(400, {"ok": False, "error": f"Tipo de coleta invalido: {tipo}. Use: tse, youtube, apify, historico_tse ou todas."})
                return

            inicio = time.time()
            saidas = []
            execucoes = [tipo] if tipo != 'todas' else ['tse', 'youtube', 'apify']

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
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key, anthropic-version')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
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
