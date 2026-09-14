"""
Servidor HTTP local do Monitor de Engajamento Eleitoral.
Serve arquivos estáticos e atua como proxy transparente para APIs de IA
cujos endpoints bloqueiam preflight de CORS no navegador (ex: NVIDIA NIM).
"""

import http.server
import socketserver
import urllib.request
import urllib.error
import urllib.parse
import json
import os
import sys
import time

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8899
DIRECTORY = os.path.dirname(os.path.abspath(__file__))

def load_env():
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
    return env

class LocalAppHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        self.end_headers()

    def do_GET(self):
        clean_path = self.path.split('?')[0]
        if clean_path == '/api/analisar-comentarios-ia':
            self._handle_analisar_ia('GET')
            return
        if clean_path == '/api/status-coleta':
            self._handle_status_coleta('GET')
            return
        super().do_GET()

    def do_POST(self):
        clean_path = self.path.split('?')[0]
        if clean_path == '/api/analisar-comentarios-ia':
            self._handle_analisar_ia('POST')
            return
        if clean_path == '/api/validar-perfil-rede':
            self._handle_validar_perfil_rede()
            return
        if clean_path == '/api/excluir-candidato':
            self._handle_excluir_candidato()
            return
        if clean_path == '/api/executar-coleta':
            self._handle_executar_coleta()
            return
        if clean_path == '/api/status-coleta':
            self._handle_status_coleta('POST')
            return
        self.send_error(404, "Endpoint nao encontrado")

    def _exec_node_handler(self, script_import, req, timeout=60, err_label="operacao"):
        import subprocess
        code = f"""
import handler from '{script_import}';
let entrada = '';
process.stdin.on('data', (d) => {{ entrada += d; }}).on('end', async () => {{
  const res = {{ statusCode: 200, body: null, setHeader() {{ return this; }},
    status(c) {{ this.statusCode = c; return this; }}, json(b) {{ this.body = b; return this; }}, end() {{ return this; }} }};
  try {{
    await handler(JSON.parse(entrada), res);
    console.log('__RES_JSON_START__' + JSON.stringify({{ status: res.statusCode, body: res.body }}) + '__RES_JSON_END__');
  }} catch (err) {{
    console.log('__RES_JSON_START__' + JSON.stringify({{ status: 500, body: {{ ok: false, error: err.message }} }}) + '__RES_JSON_END__');
  }}
}});
"""
        try:
            proc = subprocess.run(['node', '--input-type=module', '-e', code], cwd=os.path.dirname(DIRECTORY),
                                  input=json.dumps(req), capture_output=True, text=True,
                                  encoding='utf-8', errors='replace', timeout=timeout)
            out = proc.stdout
            if '__RES_JSON_START__' in out and '__RES_JSON_END__' in out:
                json_str = out.split('__RES_JSON_START__', 1)[1].split('__RES_JSON_END__', 1)[0]
                saida = json.loads(json_str)
                self._send_json(saida.get("status", 200), saida.get("body", {}))
            else:
                self._send_json(200 if proc.returncode == 0 else 500, {"ok": proc.returncode == 0, "logs": out or proc.stderr})
        except subprocess.TimeoutExpired:
            self._send_json(504, {"ok": False, "error": f"A {err_label} excedeu o tempo limite de {timeout} segundos."})
        except Exception as e:
            self._send_json(500, {"ok": False, "error": f"Falha ao executar {err_label}: {e}"})

    def _handle_status_coleta(self, method='GET'):
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            raw_body = self.rfile.read(content_length) if content_length > 0 else b''
            req = {
                "method": method,
                "url": self.path,
                "headers": {"authorization": self.headers.get('Authorization', '')},
                "body": json.loads(raw_body.decode('utf-8') or '{}') if raw_body else {},
            }
            self._exec_node_handler('./api/status-coleta.js', req, timeout=30, err_label="consulta de status")
        except Exception as e:
            self._send_json(500, {"ok": False, "error": f"Falha na requisição de status: {e}"})

    def _handle_executar_coleta(self):
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            raw_body = self.rfile.read(content_length) if content_length > 0 else b''
            try:
                body_json = json.loads(raw_body.decode('utf-8')) if raw_body.strip() else {}
            except Exception:
                body_json = {}
            req = {
                "method": "POST",
                "headers": {"authorization": self.headers.get('Authorization', '')},
                "body": body_json,
            }
            self._exec_node_handler('./api/executar-coleta.js', req, timeout=120, err_label="sincronização")
        except Exception as e:
            self._send_json(500, {"ok": False, "error": f"Falha na requisição de sincronização: {e}"})

    def _handle_excluir_candidato(self):
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            raw_body = self.rfile.read(content_length) if content_length > 0 else b''
            req = {
                "method": "POST",
                "headers": {"authorization": self.headers.get('Authorization', '')},
                "body": json.loads(raw_body.decode('utf-8') or '{}'),
            }
            self._exec_node_handler('./api/excluir-candidato.js', req, timeout=60, err_label="exclusão")
        except Exception as e:
            self._send_json(500, {"ok": False, "error": f"Falha na requisição de exclusão: {e}"})

    def _handle_validar_perfil_rede(self):
        import subprocess
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            raw_body = self.rfile.read(content_length) if content_length > 0 else b'{}'
            payload = json.loads(raw_body.decode('utf-8')) if raw_body else {}

            root_dir = os.path.dirname(DIRECTORY)
            code = f"""
import {{ validarPerfilRede }} from './api/validar-perfil-rede.js';
const payload = {json.dumps(payload)};
validarPerfilRede(payload).then(res => {{
  console.log(JSON.stringify(res));
  process.exit(res.ok ? 0 : 1);
}}).catch(err => {{
  console.log(JSON.stringify({{ ok: false, error: err.message }}));
  process.exit(1);
}});
"""
            proc = subprocess.run(['node', '--input-type=module', '-e', code], cwd=root_dir, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=65)
            output_json = None
            if proc.stdout:
                try:
                    output_json = json.loads(proc.stdout.strip().split('\n')[-1])
                except Exception:
                    pass
            if not output_json:
                output_json = {"ok": False, "error": proc.stderr or proc.stdout or "Falha na validação"}

            status_code = 200 if output_json.get("ok") else 400
            self._send_json(status_code, output_json)
        except subprocess.TimeoutExpired:
            self._send_json(504, {"ok": False, "error": "A validação do perfil excedeu o tempo limite de 65 segundos."})
        except Exception as e:
            self._send_json(500, {"ok": False, "error": str(e)})

    # O servidor local nao reimplementa a analise: roda a MESMA rota do Vercel
    # (api/analisar-comentarios-ia.js). A copia em Python que existia aqui divergiu na
    # primeira mudanca -- e ainda inventava "68% de apoio" quando o modelo falhava.
    # O pedido vai pela entrada padrao, nunca colado no codigo do node.
    def _handle_analisar_ia(self, method):
        import subprocess
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            raw_body = self.rfile.read(content_length) if content_length > 0 else b''
            req = {
                "method": method,
                "headers": {"authorization": self.headers.get('Authorization', '')},
                "body": json.loads(raw_body.decode('utf-8') or '{}'),
            }
            code = """
import handler from './api/analisar-comentarios-ia.js';
let entrada = '';
process.stdin.on('data', (d) => { entrada += d; }).on('end', async () => {
  const res = { statusCode: 200, body: null, setHeader() { return this; },
    status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  await handler(JSON.parse(entrada), res);
  console.log(JSON.stringify({ status: res.statusCode, body: res.body }));
});
"""
            # 240 s: o Apify leva ate 150 s e o modelo ate 25 s.
            proc = subprocess.run(['node', '--input-type=module', '-e', code], cwd=os.path.dirname(DIRECTORY),
                                  input=json.dumps(req), capture_output=True, text=True,
                                  encoding='utf-8', errors='replace', timeout=240)
            saida = json.loads(proc.stdout.strip().splitlines()[-1])
            self._send_json(saida["status"], saida["body"])
        except subprocess.TimeoutExpired:
            self._send_json(504, {"ok": False, "error": "A analise passou de 4 minutos."})
        except Exception as e:
            self._send_json(500, {"ok": False, "error": f"Falha ao rodar a analise local: {e}"})

    def _send_json(self, status, obj):
        data = json.dumps(obj).encode('utf-8')
        try:
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError, OSError):
            pass

class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True

def main():
    with ThreadedTCPServer(("127.0.0.1", PORT), LocalAppHandler) as httpd:
        print(f"Servidor Eleitoral multi-thread ativo em http://127.0.0.1:{PORT}")
        print("Pressione Ctrl+C para encerrar.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServidor encerrado.")

if __name__ == '__main__':
    main()
