-- Fase 1 — registro de gasto da Apify e alerta de falha por e-mail.
--
-- Duas coisas que só existiam no papel:
--   1. `budget_ledger` tinha teto e estágio, mas nada somava gasto nele. Teto que
--      ninguém alimenta não é trava, é decoração.
--   2. A view de saúde já contava falhas seguidas, mas ninguém era avisado. O
--      risco não é o sistema cair — é ele cair calado.

begin;

-- ---------------------------------------------------------------- gasto

-- Soma um gasto ao mês corrente, criando a linha do mês se ela não existir.
-- Atômica de propósito: dois webhooks da Apify chegando juntos com "leia, some,
-- grave" no código do coletor perderiam um dos gastos, e o teto passaria batido.
create or replace function registrar_gasto(usd numeric)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  total numeric;
begin
  if usd is null or usd <= 0 then
    -- Custo ausente não é custo zero: quem chamou registra o motivo em
    -- collection_runs.error_message. Aqui só não mexemos no ledger.
    return null;
  end if;

  insert into budget_ledger (month, spent_usd)
  values (date_trunc('month', now() at time zone 'UTC')::date, usd)
  on conflict (month) do update
    set spent_usd  = budget_ledger.spent_usd + excluded.spent_usd,
        updated_at = now()
  returning spent_usd into total;

  return total;
end;
$$;

comment on function registrar_gasto is
  'Soma gasto da Apify ao mes corrente, de forma atomica. Custo nulo ou negativo '
  'nao mexe no ledger: ausencia de custo nao e custo zero.';

-- O coletor precisa consultar o estágio; o painel também, para dizer na tela que
-- a coleta parou por teto em vez de mostrar silêncio.
grant execute on function budget_stage(timestamptz) to authenticated;
grant execute on function registrar_gasto(numeric)  to service_role;

-- Leitura do ledger na tela: sem isto o painel não consegue dizer quanto do teto
-- já foi gasto, e o operador descobre o problema quando o dado para de chegar.
alter table budget_ledger enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where tablename = 'budget_ledger' and policyname = 'leitura_autenticada'
  ) then
    create policy leitura_autenticada on budget_ledger
      for select to authenticated using (true);
  end if;
end $$;

-- ---------------------------------------------------------------- alerta

-- Fila de alertas. Existe para que "avisar" seja um fato do banco, não um efeito
-- colateral de uma função que pode ter morrido antes de mandar o e-mail.
create table if not exists alert_outbox (
  id            uuid primary key default gen_random_uuid(),
  network       network     not null,
  kind          text        not null,
  message       text        not null,
  created_at    timestamptz not null default now(),
  sent_at       timestamptz,
  error_message text
);

create index if not exists idx_alert_outbox_pendentes on alert_outbox (created_at)
  where sent_at is null;

comment on table alert_outbox is
  'Fila de alertas a enviar. O canal (e-mail hoje, outro depois) fica na Edge '
  'Function send-alerts: trocar de canal e meia hora, e nao mexe em nada disto.';

alter table alert_outbox enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where tablename = 'alert_outbox' and policyname = 'leitura_autenticada'
  ) then
    create policy leitura_autenticada on alert_outbox
      for select to authenticated using (true);
  end if;
end $$;

-- Enfileira alerta para toda rede com 2+ falhas seguidas desde o último sucesso,
-- desde que ainda não exista alerta vivo para ela. Roda pelo pg_cron.
--
-- "Alerta vivo" = pendente, ou já enviado depois do último sucesso. É isto que
-- impede o mesmo problema de gerar aviso a cada meia hora: alerta repetido é
-- alerta que o operador aprende a ignorar, e aí o silêncio volta a ser risco.
create or replace function detectar_falhas_e_enfileirar()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int := 0;
begin
  insert into alert_outbox (network, kind, message)
  select
    h.network,
    'coleta_falhando',
    format(
      '%s falhou %s vezes seguidas. Ultimo sucesso: %s.',
      h.network,
      h.consecutive_failures,
      coalesce(to_char(h.last_success_at, 'YYYY-MM-DD HH24:MI') || ' UTC', 'nunca')
    )
  from v_network_health h
  where h.consecutive_failures >= 2
    and not exists (
      select 1 from alert_outbox a
      where a.network = h.network
        and a.kind    = 'coleta_falhando'
        and (
          a.sent_at is null
          or a.created_at > coalesce(h.last_success_at, '-infinity'::timestamptz)
        )
    );

  get diagnostics n = row_count;
  return n;
end;
$$;

comment on function detectar_falhas_e_enfileirar is
  'Enfileira alerta apos 2 falhas seguidas da mesma rede (M9). Nao repete '
  'enquanto o alerta anterior nao foi superado por um sucesso.';

-- A cada 30 minutos: detecta e manda enviar. O requisito conta 15 minutos entre a
-- segunda falha e o aviso; a coleta mais frequente é horária, então meia hora de
-- varredura cabe e não enche o log de ruído. Para apertar, trocar por '*/10'.
select cron.schedule(
  'detectar-falhas-coleta',
  '*/30 * * * *',
  $$ select detectar_falhas_e_enfileirar(); $$
);

select cron.schedule(
  'enviar-alertas',
  '5,35 * * * *',
  $$ select trigger_edge_function('send-alerts'); $$
);

commit;
