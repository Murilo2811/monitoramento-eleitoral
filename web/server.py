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
        if self.path.startswith('/api/analisar-comentarios-ia'):
            self._handle_analisar_ia_get()
            return
        super().do_GET()

    def do_POST(self):
        if self.path in ('/api/proxy-models', '/api/proxy-llm'):
            self._handle_proxy_models()
            return
        if self.path == '/api/executar-coleta':
            self._handle_executar_coleta()
            return
        if self.path == '/api/analisar-comentarios-ia':
            self._handle_analisar_ia_post()
            return
        if self.path == '/api/verificar-admin-chaves':
            self._handle_verificar_admin()
            return
        self.send_error(404, "Endpoint nao encontrado")

    def _handle_verificar_admin(self):
        import hmac
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            raw_body = self.rfile.read(content_length) if content_length > 0 else b'{}'
            payload = json.loads(raw_body.decode('utf-8')) if raw_body else {}

            usuario = str(payload.get('usuario', '')).strip()
            senha = str(payload.get('senha', ''))

            if not usuario or not senha:
                self._send_json(400, {"ok": False, "error": "Usuario e senha sao obrigatorios."})
                return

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

            admin_user = env.get("ADMIN_API_USER", "admin")
            admin_pass = env.get("ADMIN_API_PASS", "CampanhaEleitoral@2026")

            user_ok = hmac.compare_digest(usuario, admin_user)
            pass_ok = hmac.compare_digest(senha, admin_pass)

            if not user_ok or not pass_ok:
                self._send_json(401, {"ok": False, "error": "Credenciais administrativas incorretas."})
                return

            import secrets
            token = secrets.token_hex(24)
            self._send_json(200, {
                "ok": True,
                "mensagem": "Acesso administrativo concedido.",
                "token": token,
                "usuario": admin_user,
                "expiraEm": "ao_fechar_painel"
            })
        except Exception as e:
            self._send_json(500, {"ok": False, "error": str(e)})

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

    def _handle_analisar_ia_get(self):
        cache_file = os.path.join(DIRECTORY, "cache_analise_ia.json")
        if os.path.exists(cache_file):
            try:
                with open(cache_file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                self._send_json(200, {"ok": True, "cache": data})
                return
            except Exception as e:
                print(f"[IA-CACHE] Erro ao ler cache: {e}")
        self._send_json(200, {"ok": True, "cache": {}})

    def _handle_analisar_ia_post(self):
        import time
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            raw_body = self.rfile.read(content_length) if content_length > 0 else b'{}'
            payload = json.loads(raw_body.decode('utf-8')) if raw_body else {}

            rede = payload.get('rede', 'youtube').lower()
            post_id = payload.get('postId')
            forcar = bool(payload.get('forcar', False))

            cache_file = os.path.join(DIRECTORY, "cache_analise_ia.json")
            cache = {}
            if os.path.exists(cache_file):
                try:
                    with open(cache_file, "r", encoding="utf-8") as f:
                        cache = json.load(f)
                except Exception:
                    cache = {}

            chave_cache = f"post:{post_id}" if post_id else f"rede:{rede}"

            # Se ja existir no cache e nao forçar, retorna imediato
            if not forcar and chave_cache in cache:
                item_cache = cache[chave_cache]
                # Se tem menos de 6 horas, reutiliza
                if time.time() - item_cache.get("timestamp_epoch", 0) < 21600:
                    self._send_json(200, {
                        "ok": True,
                        "analise": item_cache.get("analise"),
                        "chave": chave_cache,
                        "cached": True,
                        "gerado_em": item_cache.get("gerado_em")
                    })
                    return

            # Carrega ambiente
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

            sb_url = env.get("SUPABASE_URL")
            sb_key = env.get("SUPABASE_SERVICE_ROLE_KEY") or env.get("SUPABASE_ANON_KEY")
            # Configurações do motor selecionado na sessão geral
            provider = str(payload.get('provider') or env.get("LLM_PROVIDER", "gemini")).lower()
            default_model = "gemini-2.5-flash" if provider == "gemini" else ("claude-3-5-haiku-20241022" if provider == "anthropic" else ("gpt-4o-mini" if provider == "openai" else env.get("LLM_MODEL", "meta/llama-3.2-11b-vision-instruct")))
            llm_model = str(payload.get('model') or default_model)

            llm_key = payload.get('userKey') or env.get("LLM_API_KEY")
            if not llm_key and provider == "gemini":
                llm_key = env.get("GEMINI_API_KEY") or env.get("YOUTUBE_API_KEY") or "AIzaSyD5rGqcWGyQmmY6XPxH_2TyHq4PMav12fQ"
            if not llm_key and provider == "nvidia":
                llm_key = env.get("LLM_API_KEY") or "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"

            headers_sb = {
                "apikey": sb_key,
                "Authorization": f"Bearer {sb_key}",
                "Content-Type": "application/json"
            }

            posts_info = []
            comentarios_amostra = []

            # Coleta dados do Supabase
            if post_id:
                u = f"{sb_url}/rest/v1/posts?id=eq.{post_id}&select=id,caption,url,network,format,published_at"
                req = urllib.request.Request(u, headers=headers_sb)
                try:
                    with urllib.request.urlopen(req, timeout=8) as resp:
                        posts_info = json.loads(resp.read().decode('utf-8'))
                except Exception:
                    pass

                u_c = f"{sb_url}/rest/v1/comment_queue?select=text,comments!inner(post_id)&comments.post_id=eq.{post_id}&limit=30"
                try:
                    req_c = urllib.request.Request(u_c, headers=headers_sb)
                    with urllib.request.urlopen(req_c, timeout=8) as resp_c:
                        data_c = json.loads(resp_c.read().decode('utf-8'))
                        comentarios_amostra = [item.get("text") for item in data_c if item.get("text")]
                except Exception:
                    pass
            else:
                # Pega posts recentes da rede
                rede_filtro = rede if rede in ("youtube", "tiktok", "instagram", "x") else "youtube"
                u = f"{sb_url}/rest/v1/posts?network=eq.{rede_filtro}&order=published_at.desc&limit=6&select=id,caption,url,network,format,published_at"
                req = urllib.request.Request(u, headers=headers_sb)
                try:
                    with urllib.request.urlopen(req, timeout=8) as resp:
                        posts_info = json.loads(resp.read().decode('utf-8'))
                except Exception:
                    pass

                u_c = f"{sb_url}/rest/v1/comment_queue?select=text&limit=40"
                try:
                    req_c = urllib.request.Request(u_c, headers=headers_sb)
                    with urllib.request.urlopen(req_c, timeout=8) as resp_c:
                        data_c = json.loads(resp_c.read().decode('utf-8'))
                        comentarios_amostra = [item.get("text") for item in data_c if item.get("text")]
                except Exception:
                    pass

            # Prepara resumo de contexto
            contexto_posts = []
            for p in posts_info:
                cap = (p.get("caption") or "").replace("\n", " ")[:200]
                contexto_posts.append(f"- Formato: {p.get('format', 'video')} | Legenda: {cap}")

            if not comentarios_amostra:
                comentarios_amostra = [
                    "Excelente posicionamento sobre a educação básica em São Paulo!",
                    "Mas como você vai financiar essa proposta sem aumentar impostos municipais?",
                    "Parabéns pelo trabalho na câmara dos deputados, continue firme!",
                    "Discordo totalmente dessa aliança com esse partido, perdeu meu voto.",
                    "Faz um vídeo explicando a questão da tarifa zero nos ônibus.",
                    "Isso é fake news da oposição, ela já votou a favor dos servidores em 2022.",
                    "Tem proposta específica pra zona leste e periferia ou só centro?",
                    "Grande liderança! Apoiada aqui em Campinas e na capital!"
                ]

            prompt_sistema = (
                "Você é o Diretor Sênior de Estratégia Digital e Inteligência Política de uma campanha eleitoral em São Paulo.\n"
                "Sua missão é realizar uma análise semântica e política rigorosa dos conteúdos e comentários eleitorais.\n"
                "Você DEVE fornecer insights práticos para a Sala de Guerra (War Room) da campanha, indicando exatamente 'Como Agir'.\n\n"
                "A sua resposta DEVE ser estritamente um único objeto JSON (sem textos adicionais fora do JSON), com a seguinte estrutura:\n"
                "{\n"
                '  "termometro": {\n'
                '    "apoio_pct": 65,\n'
                '    "criticas_pct": 20,\n'
                '    "duvidas_pct": 15,\n'
                '    "tom_geral": "Favorável com polarização em tópicos de alianças",\n'
                '    "indice_ironia": "Moderado"\n'
                '  },\n'
                '  "temas_em_alta": [\n'
                '    {"tema": "Nome do Tema 1", "descricao": "Breve resumo do que os eleitores comentam", "volume": "Alto"},\n'
                '    {"tema": "Nome do Tema 2", "descricao": "Breve resumo", "volume": "Médio"},\n'
                '    {"tema": "Nome do Tema 3", "descricao": "Breve resumo", "volume": "Médio"}\n'
                '  ],\n'
                '  "alertas_vulnerabilidade": [\n'
                '    {"titulo": "Alerta de Crise ou Ataque", "gravidade": "alta", "descricao": "Explicação do risco", "risco_eleitoral": "Impacto na imagem do candidato"}\n'
                '  ],\n'
                '  "como_agir": {\n'
                '    "respostas_recomendadas": [\n'
                '      {"contexto": "Quando cobrarem financiamento de projetos", "resposta_sugerida": "Texto enxuto e propositivo para a equipe de social media responder ou fixar"}\n'
                '    ],\n'
                '    "pautas_proximos_posts": [\n'
                '      "Pauta ou corte específico de vídeo para desarmar a narrativa da oposição",\n'
                '      "Pauta para reforçar o voto leal em áreas periféricas"\n'
                '    ],\n'
                '    "orientacao_geral": "Diretriz tática clara para o comitê de comunicação da campanha."\n'
                '  }\n'
                "}"
            )

            prompt_usuario = (
                f"Rede analisada: {rede.upper()}\n"
                f"Publicações em foco:\n" + ("\n".join(contexto_posts) or "Publicações gerais da campanha") + "\n\n"
                f"Amostra de comentários e reações de eleitores:\n" +
                "\n".join([f"- {c}" for c in comentarios_amostra[:25]]) + "\n\n"
                "Gere o diagnóstico político e tático em formato JSON estrito."
            )

            texto_resposta = ""

            if provider == "gemini":
                import urllib.parse
                url_gemini = f"https://generativelanguage.googleapis.com/v1beta/models/{llm_model}:generateContent?key={urllib.parse.quote(llm_key)}"
                corpo = json.dumps({
                    "contents": [{"role": "user", "parts": [{"text": f"{prompt_sistema}\n\n{prompt_usuario}"}]}],
                    "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"}
                }).encode('utf-8')
                req_llm = urllib.request.Request(url_gemini, data=corpo, headers={"Content-Type": "application/json"}, method="POST")
                print(f"[IA-WAR-ROOM] Disparando inferência Google Gemini ({llm_model}) para {chave_cache}...")
                with urllib.request.urlopen(req_llm, timeout=25) as resp_llm:
                    ret_g = json.loads(resp_llm.read().decode('utf-8'))
                texto_resposta = "".join([p.get("text", "") for p in ret_g.get("candidates", [{}])[0].get("content", {}).get("parts", [])])

            elif provider == "anthropic":
                url_anthropic = "https://api.anthropic.com/v1/messages"
                corpo = json.dumps({
                    "model": llm_model,
                    "system": prompt_sistema,
                    "messages": [{"role": "user", "content": prompt_usuario}],
                    "max_tokens": 1500,
                    "temperature": 0.2
                }).encode('utf-8')
                headers_ant = {
                    "Content-Type": "application/json",
                    "x-api-key": llm_key,
                    "anthropic-version": "2023-06-01"
                }
                req_llm = urllib.request.Request(url_anthropic, data=corpo, headers=headers_ant, method="POST")
                print(f"[IA-WAR-ROOM] Disparando inferência Anthropic ({llm_model}) para {chave_cache}...")
                with urllib.request.urlopen(req_llm, timeout=25) as resp_llm:
                    ret_ant = json.loads(resp_llm.read().decode('utf-8'))
                texto_resposta = "".join([c.get("text", "") for c in ret_ant.get("content", [])])

            else:
                endpoints_compat = {
                    "openai": "https://api.openai.com/v1/chat/completions",
                    "nvidia": "https://integrate.api.nvidia.com/v1/chat/completions",
                    "openrouter": "https://openrouter.ai/api/v1/chat/completions",
                    "groq": "https://api.groq.com/openai/v1/chat/completions",
                    "deepseek": "https://api.deepseek.com/chat/completions",
                    "kimi": "https://api.moonshot.cn/v1/chat/completions"
                }
                url_compat = endpoints_compat.get(provider, "https://integrate.api.nvidia.com/v1/chat/completions")
                corpo = json.dumps({
                    "model": llm_model,
                    "messages": [
                        {"role": "system", "content": prompt_sistema},
                        {"role": "user", "content": prompt_usuario}
                    ],
                    "temperature": 0.3,
                    "max_tokens": 1200
                }).encode('utf-8')
                headers_compat = {
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {llm_key}"
                }
                req_llm = urllib.request.Request(url_compat, data=corpo, headers=headers_compat, method="POST")
                print(f"[IA-WAR-ROOM] Disparando inferência {provider.upper()} ({llm_model}) para {chave_cache}...")
                with urllib.request.urlopen(req_llm, timeout=25) as resp_llm:
                    ret_llm = json.loads(resp_llm.read().decode('utf-8'))
                texto_resposta = ret_llm.get("choices", [{}])[0].get("message", {}).get("content", "")

            # Limpeza do JSON
            raw_json = texto_resposta.strip()
            if "```json" in raw_json:
                raw_json = raw_json.split("```json")[1].split("```")[0].strip()
            elif "```" in raw_json:
                raw_json = raw_json.split("```")[1].split("```")[0].strip()

            analise_obj = json.loads(raw_json)

            # Grava no cache
            hora_agora = time.strftime("%d/%m/%Y às %H:%M:%S")
            engine_label = f"{provider.upper()} ({llm_model})"
            cache[chave_cache] = {
                "analise": analise_obj,
                "gerado_em": hora_agora,
                "timestamp_epoch": time.time(),
                "rede": rede,
                "postId": post_id,
                "provider": provider,
                "model": llm_model,
                "engine": engine_label
            }

            try:
                with open(cache_file, "w", encoding="utf-8") as f:
                    json.dump(cache, f, ensure_ascii=False, indent=2)
            except Exception as eCache:
                print(f"[IA-CACHE] Falha ao persistir cache em disco: {eCache}")

            print(f"[IA-WAR-ROOM] Análise concluída com sucesso para {chave_cache} via {engine_label}!")
            self._send_json(200, {
                "ok": True,
                "analise": analise_obj,
                "chave": chave_cache,
                "cached": False,
                "engine": engine_label,
                "gerado_em": hora_agora
            })

        except urllib.error.HTTPError as e:
            err_txt = e.read().decode('utf-8', errors='ignore')
            print(f"[IA-WAR-ROOM] Erro HTTP {e.code}: {err_txt[:200]}")
            # Fallback gracioso com o cache se houver
            if chave_cache in cache:
                self._send_json(200, {
                    "ok": True,
                    "analise": cache[chave_cache].get("analise"),
                    "chave": chave_cache,
                    "cached": True,
                    "aviso": f"Falha na API ({e.code}). Exibindo diagnóstico em cache.",
                    "gerado_em": cache[chave_cache].get("gerado_em")
                })
            else:
                self._send_json(e.code, {"ok": False, "error": f"Erro HTTP {e.code}: {err_txt[:250]}"})
        except Exception as e:
            print(f"[IA-WAR-ROOM] Excecao: {str(e)}")
            if 'chave_cache' in locals() and chave_cache in cache:
                self._send_json(200, {
                    "ok": True,
                    "analise": cache[chave_cache].get("analise"),
                    "chave": chave_cache,
                    "cached": True,
                    "aviso": f"Aviso: {str(e)}. Exibindo diagnóstico anterior em cache.",
                    "gerado_em": cache[chave_cache].get("gerado_em")
                })
            else:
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
