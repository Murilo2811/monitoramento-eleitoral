-- Fase 0 — Agendamento da coleta de YouTube e expurgo da fila de comentários.
--
-- Por que o pg_cron e não a Apify: o YouTube não passa pela Apify (§ 2.6b da spec).
-- A objeção do § 2.5 — função do Supabase morre no meio de uma coleta — vale para
-- scraping, que leva minutos. A chamada da API do YouTube leva ~2 segundos.
--
-- ANTES DE APLICAR, cadastre os dois segredos (uma vez, no SQL Editor do Supabase):
--
--   select vault.create_secret('https://SEU-PROJETO.supabase.co', 'project_url');
--   select vault.create_secret('SUA_SERVICE_ROLE_KEY',            'service_role_key');
--
-- A service_role_key fica no Vault, nunca no código nem no navegador.

begin;

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function trigger_edge_function(fn text)
returns bigint
language plpgsql
security definer
set search_path = public, vault, extensions
as $$
declare
  url text;
  key text;
begin
  select decrypted_secret into url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'service_role_key';

  if url is null or key is null then
    raise exception 'segredos project_url / service_role_key ausentes no Vault';
  end if;

  return net.http_post(
    url     := url || '/functions/v1/' || fn,
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || key
    ),
    body    := '{}'::jsonb,
    -- Timeout generoso: a chamada leva ~2s, mas API lenta nao pode virar falha
    -- fantasma. Falha de verdade a propria funcao registra em collection_runs.
    timeout_milliseconds := 30000
  );
end;
$$;

comment on function trigger_edge_function is
  'Dispara uma Edge Function pelo pg_cron. Le a URL e a chave do Vault: nenhuma '
  'credencial fica no codigo desta migracao nem chega ao navegador.';

-- Coleta a cada 3 horas (§ 13, tabela de frequencia).
-- Oito pontos por dia sustentam curva de crescimento legitima. Para subir a
-- horaria, trocar por '0 * * * *' — o YouTube e gratuito, entao a unica razao
-- para nao fazer isso hoje e o tamanho da tabela, nao o custo.
select cron.schedule(
  'coleta-youtube',
  '0 */3 * * *',
  $$ select trigger_edge_function('collect-youtube'); $$
);

-- inv. 10: texto escrito por eleitor vive no maximo 7 dias.
-- Isto nao e faxina opcional: e o mecanismo que faz a invariante ser verdadeira
-- mesmo que o analisador de sentimento nunca chegue a rodar. Sem chave de LLM a
-- fila enche e precisa esvaziar sozinha.
select cron.schedule(
  'expurgo-fila-comentarios',
  '17 4 * * *',
  $$ delete from comment_queue where expires_at < now(); $$
);

commit;
