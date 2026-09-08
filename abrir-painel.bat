@echo off
REM Abre o painel localmente. Clique duas vezes neste arquivo.
REM
REM Por que isto existe: o painel usa modulos JavaScript, e navegador nenhum
REM carrega modulo a partir de arquivo local (file://) — a pagina abre em branco.
REM Servido por http, funciona. Depois de publicado na Cloudflare Pages, este
REM arquivo deixa de ser necessario: la e https e o problema nao existe.

cd /d "%~dp0web"
start "" http://127.0.0.1:8899/index.html
echo Painel em http://127.0.0.1:8899/index.html
echo Feche esta janela para desligar o servidor.
python -m http.server 8899
