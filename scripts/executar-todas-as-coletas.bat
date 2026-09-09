@echo off
REM ====================================================================
REM Monitor de Engajamento Eleitoral — Disparador de Coletas
REM Executa o coletor oficial do YouTube e os coletores da Apify
REM (Instagram, TikTok e X/Twitter) gravando tudo no Supabase.
REM ====================================================================

cd /d "%~dp0.."

echo.
echo ====================================================================
echo [1/2] Executando Coletor Oficial do YouTube (Google API v3)...
echo ====================================================================
node scripts/executar-coleta-youtube.mjs

echo.
echo ====================================================================
echo [2/2] Executando Coletor Apify (Instagram, TikTok e X/Twitter)...
echo ====================================================================
node scripts/executar-coleta-apify.mjs

echo.
echo ====================================================================
echo Ciclo de coleta finalizado. Atualize o painel no navegador!
echo ====================================================================
pause
