-- ==============================================================================
-- CONSOLIDAÇÃO IDEMPOTENTE: MIGRAÇÕES 0008 A 0011
-- Monitor de Engajamento Eleitoral
--
-- Conteúdo:
--   0008_gasto_e_alerta.sql       (Registro atômico de gasto e fila alert_outbox)
--   0009_analise_comentarios.sql  (Agendamento de análise e view v_post_sentiment)
--   0010_arranque_6h.sql          (Métricas das primeiras 6 horas e medianas)
--   0011_expurgo_pos_eleicao.sql  (Expurgo automatizado pós-eleição - LGPD)
--
-- Instruções:
--   1. Abra o Supabase Dashboard -> SQL Editor
--   2. Cole todo este script e clique em RUN
-- ==============================================================================

begin;

-- ==============================================================================
-- PARTE 1: MIGRAÇÃO 0008 (Gasto Apify e Alerta de Falha)
-- ==============================================================================

-- 1.1 Função atômica para registrar gastos da Apify no budget_ledger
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
  'Soma gasto da Apify ao mes corrente de forma atomica.';

grant execute on function budget_stage(timestamptz) to authenticated;
grant execute on function registrar_gasto(numeric)  to service_role;

-- 1.2 RLS no budget_ledger para leitura autenticada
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

-- 1.3 Fila de alertas (alert_outbox)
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

-- 1.4 Detecção de falhas consecutivas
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

-- 1.5 Agendamento pg_cron para detecção de falhas e envio de alertas
do $$
begin
  perform cron.unschedule('detectar-falhas-coleta');
exception when others then null;
end $$;

select cron.schedule(
  'detectar-falhas-coleta',
  '*/30 * * * *',
  $$ select detectar_falhas_e_enfileirar(); $$
);

do $$
begin
  perform cron.unschedule('enviar-alertas');
exception when others then null;
end $$;

select cron.schedule(
  'enviar-alertas',
  '5,35 * * * *',
  $$ select trigger_edge_function('send-alerts'); $$
);


-- ==============================================================================
-- PARTE 2: MIGRAÇÃO 0009 (Análise de Comentários e View de Sentimento)
-- ==============================================================================

-- 2.1 Agendamento pg_cron do analisador de comentários
do $$
begin
  perform cron.unschedule('analisar-comentarios');
exception when others then null;
end $$;

select cron.schedule(
  'analisar-comentarios',
  '*/20 * * * *',
  $$ select trigger_edge_function('analyze-comments'); $$
);

-- 2.2 View agregada de sentimento por post
drop view if exists v_post_sentiment cascade;

create view v_post_sentiment with (security_invoker = true) as
select
  c.post_id,
  count(*)                                                      as analisados,
  count(*) filter (where a.sentiment = 'positivo')              as positivos,
  count(*) filter (where a.sentiment = 'negativo')              as negativos,
  count(*) filter (where a.sentiment = 'neutro')                as neutros,
  count(*) filter (where a.sentiment = 'ironico_indeterminado') as ironicos,
  max(a.analyzed_at)                                            as ultima_analise
from comment_analysis a
join comments c on c.id = a.comment_id
group by c.post_id;

comment on view v_post_sentiment is
  'Sentimento agregado por post. Exibe contagem de analisados para calibrar percentual.';

-- 2.3 RLS para leitura de comments e comment_analysis
do $$
begin
  if not exists (
    select 1 from pg_policies where tablename = 'comments' and policyname = 'leitura_autenticada'
  ) then
    create policy leitura_autenticada on comments for select to authenticated using (true);
  end if;
  if not exists (
    select 1 from pg_policies where tablename = 'comment_analysis' and policyname = 'leitura_autenticada'
  ) then
    create policy leitura_autenticada on comment_analysis for select to authenticated using (true);
  end if;
end $$;


-- ==============================================================================
-- PARTE 3: MIGRAÇÃO 0010 (Arranque das Primeiras 6 Horas)
-- ==============================================================================

drop view if exists v_conta_arranque_mediano cascade;
drop view if exists v_post_arranque cascade;

-- 3.1 View do arranque de cada post dentro das primeiras 6 horas
create view v_post_arranque with (security_invoker = true) as
with janela as (
  select
    p.id          as post_id,
    p.account_id,
    p.published_at,
    m.collected_at,
    m.likes,
    m.comments,
    m.views,
    row_number() over (
      partition by p.id order by m.collected_at desc
    ) as recencia
  from posts p
  join post_metrics m on m.post_id = p.id
  where m.collected_at >= p.published_at
    and m.collected_at <= p.published_at + interval '6 hours'
),
ultima as (
  select * from janela where recencia = 1
),
contagem as (
  select post_id, count(*) as medicoes from janela group by post_id
)
select
  u.post_id,
  u.account_id,
  u.published_at,
  c.medicoes,
  round((extract(epoch from (u.collected_at - u.published_at)) / 3600.0)::numeric, 1)
    as horas_cobertas,
  u.likes    as curtidas_arranque,
  u.comments as comentarios_arranque,
  u.views    as views_arranque
from ultima u
join contagem c on c.post_id = u.post_id;

comment on view v_post_arranque is
  'Ultima medicao realizada dentro das primeiras 6 horas de cada postagem.';

-- 3.2 View da mediana histórica de arranque por conta monitorada
create view v_conta_arranque_mediano with (security_invoker = true) as
select
  account_id,
  count(*)                                                          as posts_com_arranque,
  percentile_cont(0.5) within group (order by curtidas_arranque)    as mediana_curtidas,
  percentile_cont(0.5) within group (order by comentarios_arranque) as mediana_comentarios
from v_post_arranque
where curtidas_arranque is not null
group by account_id;

comment on view v_conta_arranque_mediano is
  'Mediana de arranque da propria conta para comparacao relativa de novos posts.';


-- ==============================================================================
-- PARTE 4: MIGRAÇÃO 0011 (Expurgo Automatizado Pós-Eleição - LGPD)
-- ==============================================================================

create or replace function expurgar_dados_pessoais(forcar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  corte       date;
  fila        int := 0;
  comentarios int := 0;
  mencoes     int := 0;
begin
  select data_1_turno + 90 into corte from campanha limit 1;

  if corte is null then
    return jsonb_build_object(
      'executado', false,
      'motivo', 'campanha.data_1_turno nao declarada'
    );
  end if;

  if not forcar and now() < corte::timestamptz then
    return jsonb_build_object(
      'executado', false,
      'motivo', 'antes do marco de retencao',
      'expurgo_em', corte
    );
  end if;

  -- Apaga toda a fila temporária de comentários (Invariante 10)
  delete from comment_queue;
  get diagnostics fila = row_count;

  -- Anonimiza comentários (preserva métricas e análises agregadas sem dados pessoais)
  update comments
     set author_hash = 'expurgado',
         url         = null
   where author_hash <> 'expurgado';
  get diagnostics comentarios = row_count;

  -- Anonimiza menções caso a tabela exista
  if exists (select 1 from information_schema.tables where table_name = 'mentions') then
    execute 'update mentions set author_hash = ''expurgado'', url = null where author_hash <> ''expurgado''';
    get diagnostics mencoes = row_count;
  end if;

  return jsonb_build_object(
    'executado', true,
    'corte', corte,
    'fila_apagada', fila,
    'comentarios_anonimizados', comentarios,
    'mencoes_anonimizadas', mencoes
  );
end;
$$;

comment on function expurgar_dados_pessoais is
  'Expurgo de dados pessoais 90 dias apos a eleicao, mantendo metricas anonimizadas.';

-- 4.2 Agendamento diário de expurgo às 03:40 UTC
do $$
begin
  perform cron.unschedule('expurgo-pos-eleicao');
exception when others then null;
end $$;

select cron.schedule(
  'expurgo-pos-eleicao',
  '40 3 * * *',
  $$ select expurgar_dados_pessoais(); $$
);

commit;
