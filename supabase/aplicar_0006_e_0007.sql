-- ============================================================================
-- SCRIPT CONSOLIDADO: MIGRAÇÕES 0006 (MULTICARGO) E 0007 (GEO GENÉRICO)
-- Execute este bloco inteiro diretamente no SQL Editor do Supabase (zzifjkovmgnxfsmrjqbd)
-- ============================================================================

-- ============================================================================
-- PARTE 1: Migração 0006 — Generalização Multicargo e Tabela Campanha
-- ============================================================================

begin;

-- Tabela campanha (linha única de configuração)
create table if not exists campanha (
  id                       boolean primary key default true check (id),
  candidato                text,
  cargo                    text,        -- texto livre
  territorio               text,        -- 'Sorocaba/SP', 'São Paulo', 'Brasil'
  subdivisoes              text[] not null default '{}',
  data_1_turno             date,
  data_2_turno             date,
  total_candidatos_disputa int,
  atualizado_em            timestamptz not null default now()
);

comment on table campanha is 'Configuração da instalação (linha única).';

insert into campanha (id) values (true)
on conflict (id) do nothing;

-- Coluna município em contas monitoradas
alter table monitored_accounts add column if not exists municipio text;

-- View de saúde da rede
drop view if exists v_network_health cascade;

create view v_network_health with (security_invoker = true) as
select
  n.network,
  max(r.finished_at) filter (where r.status = 'sucesso') as last_success_at,
  count(*) filter (
    where r.status = 'falha'
      and r.started_at > coalesce(
        (select max(r2.finished_at) from collection_runs r2
          where r2.network = n.network and r2.status = 'sucesso'),
        '-infinity'::timestamptz)
  ) as consecutive_failures
from (select distinct network from monitored_accounts where active) n
left join collection_runs r on r.network = n.network
group by n.network;

-- View de ranking normalizado
drop view if exists v_normalized_ranking cascade;

create view v_normalized_ranking with (security_invoker = true) as
with latest_followers as (
  select distinct on (account_id) account_id, followers, collected_at
  from account_metrics
  order by account_id, collected_at desc
),
week as (
  select
    p.account_id,
    sum(l.likes)               as likes,
    sum(coalesce(l.shares, 0)) as shares,
    sum(coalesce(l.saves, 0))  as saves,
    sum(l.comments)            as comments,
    count(*)                   as posts
  from v_post_latest l
  join posts p on p.id = l.post_id
  where p.published_at > now() - interval '7 days'
  group by p.account_id
)
select
  a.id as account_id,
  a.handle,
  a.network,
  a.role,
  f.followers,
  w.posts,
  floor(log(10, greatest(f.followers, 1)))::int as faixa,
  f.followers >= 1000 as taxa_e_confiavel,
  case when f.followers >= 1000
       then w.likes::numeric / f.followers end                  as taxa_de_vaidade,
  case when f.followers >= 1000 and a.network = 'tiktok'
       then (w.shares + w.saves)::numeric / f.followers end     as taxa_de_mobilizacao,
  case when f.followers >= 1000 and a.network <> 'tiktok'
       then w.comments::numeric / f.followers end               as taxa_de_mobilizacao_aprox,
  a.network = 'tiktok'                                          as mobilizacao_e_completa
from monitored_accounts a
join latest_followers f on f.account_id = a.id
left join week w on w.account_id = a.id
where a.active;

-- RLS para campanha
alter table campanha enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'campanha' and policyname = 'leitura_autenticada') then
    create policy leitura_autenticada on campanha for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'campanha' and policyname = 'campanha_edita') then
    create policy campanha_edita on campanha for update to authenticated using (true) with check (true);
  end if;
end $$;

commit;

-- ============================================================================
-- PARTE 2: Migração 0007 — Generalização Regional / Unidades Geográficas
-- ============================================================================

begin;

-- Hierarquia Geográfica
create table if not exists unidades_geograficas (
  id          text primary key,
  nivel       text not null check (nivel in ('pais','uf','regiao','municipio','bairro')),
  nome        text not null,
  pai_id      text references unidades_geograficas (id),
  codigo_ibge int  unique,
  eleitorado  int
);

create index if not exists idx_unidades_geograficas_pai on unidades_geograficas (pai_id);
create index if not exists idx_unidades_geograficas_nivel on unidades_geograficas (nivel);

create table if not exists votos_historicos (
  id          uuid primary key default gen_random_uuid(),
  unidade_id  text   not null references unidades_geograficas (id),
  cargo       text   not null,
  ano         int    not null,
  votos       bigint not null default 0,
  unique (unidade_id, cargo, ano)
);

create index if not exists idx_votos_historicos_cargo_ano on votos_historicos (cargo, ano);

-- Migração condicional da 0005 se existia algo
do $$
begin
  if to_regclass('public.geo_ufs') is not null then
    insert into unidades_geograficas (id, nivel, nome, pai_id, eleitorado)
    select lower(sigla), 'uf', nome, null, total_eleitores_2022 from geo_ufs
    on conflict (id) do nothing;
  end if;

  if to_regclass('public.geo_regioes') is not null then
    insert into unidades_geograficas (id, nivel, nome, pai_id)
    select id, 'regiao', nome, lower(uf) from geo_regioes
    on conflict (id) do nothing;
  end if;

  if to_regclass('public.geo_municipios') is not null then
    insert into unidades_geograficas (id, nivel, nome, pai_id, codigo_ibge, eleitorado)
    select 'ibge_' || codigo_ibge, 'municipio', nome, regiao_id, codigo_ibge, eleitorado_2022
    from geo_municipios
    on conflict (id) do nothing;
  end if;

  if to_regclass('public.tse_votos_deputados_2022') is not null then
    insert into votos_historicos (unidade_id, cargo, ano, votos)
    select 'ibge_' || codigo_ibge, 'deputado_federal', 2022, votos_eleitos
    from tse_votos_deputados_2022
    on conflict (unidade_id, cargo, ano) do nothing;
  end if;
end $$;

-- Sinais geográficos
do $$
begin
  if not exists (select 1 from pg_type where typname = 'geo_signal_source') then
    create type geo_signal_source as enum ('post_caption', 'comment_ner', 'check_in');
  end if;

  if to_regclass('public.post_geo_signals') is null then
    create table post_geo_signals (
      id            uuid primary key default gen_random_uuid(),
      post_id       uuid not null references posts (id) on delete cascade,
      account_id    uuid not null references monitored_accounts (id),
      unidade_id    text not null references unidades_geograficas (id),
      source        geo_signal_source not null,
      confidence    numeric(3,2) not null default 1.0,
      detected_at   timestamptz not null default now(),
      unique (post_id, unidade_id, source)
    );
  else
    if not exists (
      select 1 from information_schema.columns 
      where table_name = 'post_geo_signals' and column_name = 'unidade_id'
    ) then
      alter table post_geo_signals add column unidade_id text references unidades_geograficas (id);
      update post_geo_signals set unidade_id = 'ibge_' || codigo_ibge where unidade_id is null;
      alter table post_geo_signals drop column if exists codigo_ibge;
      alter table post_geo_signals alter column unidade_id set not null;
      alter table post_geo_signals add unique (post_id, unidade_id, source);
    end if;
  end if;
end $$;

create index if not exists idx_post_geo_signals_unidade on post_geo_signals (unidade_id);

-- Nível de análise na campanha
alter table campanha add column if not exists nivel_analise text not null default 'regiao'
  check (nivel_analise in ('uf','regiao','municipio','bairro'));

-- View de quadrantes regionais
drop view if exists v_regional_quadrants cascade;

create view v_regional_quadrants with (security_invoker = true) as
with recursive nivel as (
  select coalesce(nivel_analise, 'regiao') as nivel_analise from campanha limit 1
),
subida (origem_id, atual_id) as (
  select u.id, u.id from unidades_geograficas u
  union all
  select s.origem_id, u.pai_id
  from subida s
  join unidades_geograficas u on u.id = s.atual_id
  where u.pai_id is not null
),
ancestral as (
  select distinct on (s.origem_id) s.origem_id, s.atual_id as unidade_id
  from subida s
  join unidades_geograficas u on u.id = s.atual_id
  where u.nivel = (select nivel_analise from nivel)
),
unidades as (
  select u.id, u.nome from unidades_geograficas u
  where u.nivel = (select nivel_analise from nivel)
),
votos as (
  select a.unidade_id, sum(v.votos) as votos
  from votos_historicos v
  join ancestral a on a.origem_id = v.unidade_id
  group by a.unidade_id
),
sinais as (
  select
    a.unidade_id,
    count(*) filter (where acc.role =  'proprio') as sinais_proprio,
    count(*) filter (where acc.role <> 'proprio') as sinais_concorrentes
  from post_geo_signals s
  join ancestral a on a.origem_id = s.unidade_id
  join monitored_accounts acc on acc.id = s.account_id
  group by a.unidade_id
),
base as (
  select
    u.id                               as unidade_id,
    u.nome                             as unidade_nome,
    coalesce(v.votos, 0)               as total_votos_tse,
    coalesce(s.sinais_proprio, 0)      as sinais_proprio,
    coalesce(s.sinais_concorrentes, 0) as sinais_concorrentes,
    round(coalesce(v.votos, 0)::numeric
          / nullif(sum(coalesce(v.votos, 0)) over (), 0) * 100, 2) as pct_votos_territorio
  from unidades u
  left join votos  v on v.unidade_id = u.id
  left join sinais s on s.unidade_id = u.id
),
corte as (
  select
    percentile_cont(0.5) within group (order by pct_votos_territorio) as mediana_votos,
    percentile_cont(0.5) within group (order by sinais_proprio)       as mediana_sinais
  from base
)
select
  b.unidade_id,
  b.unidade_nome,
  b.total_votos_tse,
  b.pct_votos_territorio,
  b.sinais_proprio,
  b.sinais_concorrentes,
  case
    when b.pct_votos_territorio is null then 'sem_dado_eleitoral'
    when b.pct_votos_territorio >= c.mediana_votos
     and b.sinais_proprio > 0 and b.sinais_proprio >= c.mediana_sinais then 'fortaleza'
    when b.pct_votos_territorio >= c.mediana_votos then 'ponto_cego'
    when b.sinais_proprio > 0 and b.sinais_proprio >= c.mediana_sinais then 'mobilizacao_emergente'
    else 'monitoramento_neutro'
  end as quadrante,
  (b.sinais_concorrentes >= 5 and b.sinais_proprio = 0)
    or (b.sinais_concorrentes >= 8 and b.sinais_proprio * 2 < b.sinais_concorrentes)
    as ameaca_concorrente
from base b
cross join corte c;

-- Limpeza de tabelas temporárias/antigas
drop table if exists tse_votos_deputados_2022;
drop table if exists geo_municipios;
drop table if exists geo_regioes;
drop table if exists geo_ufs;

-- RLS
alter table unidades_geograficas enable row level security;
alter table votos_historicos     enable row level security;
alter table post_geo_signals     enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'unidades_geograficas' and policyname = 'leitura_autenticada') then
    create policy leitura_autenticada on unidades_geograficas for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'votos_historicos' and policyname = 'leitura_autenticada') then
    create policy leitura_autenticada on votos_historicos for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'post_geo_signals' and policyname = 'leitura_autenticada') then
    create policy leitura_autenticada on post_geo_signals for select to authenticated using (true);
  end if;
end $$;

commit;
