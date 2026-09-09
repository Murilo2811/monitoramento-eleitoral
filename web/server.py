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
        self.send_error(404, "Endpoint nao encontrado")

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

            # Com corpo, e POST: e o caminho da analise de sentimento, que manda o
            # comentario para o modelo. Sem corpo, e GET (lista de modelos).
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
            # Geracao leva mais que listagem: 15s reprovava analise legitima.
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
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

def main():
    socketserver.TCPServer.allow_reuse_address = True
    try:
        with socketserver.TCPServer(("", PORT), LocalAppHandler) as httpd:
            print(f"Servidor Eleitoral ativo em http://127.0.0.1:{PORT}")
            print("Proxy de IA ativo para contornar CORS de APIs remotas.")
            print("Pressione Ctrl+C para encerrar.")
            try:
                httpd.serve_forever()
            except KeyboardInterrupt:
                print("\nServidor encerrado.")
    except OSError as e:
        if "10048" in str(e) or "already in use" in str(e).lower():
            print(f"\n=======================================================")
            print(f"Servidor Eleitoral ja esta ATIVO em http://127.0.0.1:{PORT}")
            print(f"O painel ja pode ser acessado no seu navegador.")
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
