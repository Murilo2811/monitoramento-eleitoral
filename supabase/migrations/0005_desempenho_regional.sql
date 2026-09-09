-- Fase 2 — Avaliação de Performance Regional e Vazios Eleitorais.
-- Referência: Plano de Implementação aprovado e CLAUDE.md (invariantes 5, 8 e 10).
--
-- Regras deste módulo:
--   - Nenhum @ ou dado individual de eleitor é gravado. Apenas agregados por post e município.
--   - Votação histórica do TSE (2022) serve de régua de densidade eleitoral.
--   - Cruzamento identifica: Fortalezas, Pontos Cegos (Vazios), Mobilização Emergente e Ameaça de Concorrentes.

begin;

-- ---------------------------------------------------------------- Estrutura Geográfica

create table if not exists geo_ufs (
  sigla         text primary key,
  nome          text not null,
  total_eleitores_2022 bigint not null default 0
);

create table if not exists geo_regioes (
  id            text primary key, -- Ex: 'sp_campinas', 'sp_vale_paraiba'
  uf            text not null references geo_ufs (sigla),
  nome          text not null,
  peso_eleitoral_pct numeric(5,2) not null default 0
);

create table if not exists geo_municipios (
  codigo_ibge   int primary key,
  uf            text not null references geo_ufs (sigla),
  regiao_id     text not null references geo_regioes (id),
  nome          text not null,
  populacao     int not null default 0,
  eleitorado_2022 int not null default 0,
  is_capital    boolean not null default false
);

create index if not exists idx_geo_municipios_regiao on geo_municipios (regiao_id);
create index if not exists idx_geo_municipios_uf on geo_municipios (uf);

-- ---------------------------------------------------------------- Dados Históricos TSE

create table if not exists tse_votos_deputados_2022 (
  id             uuid primary key default gen_random_uuid(),
  uf             text not null references geo_ufs (sigla),
  codigo_ibge    int not null references geo_municipios (codigo_ibge),
  votos_eleitos  bigint not null default 0,
  pct_votos_uf   numeric(5,2) not null default 0,
  unique (uf, codigo_ibge)
);

create index if not exists idx_tse_votos_municipio on tse_votos_deputados_2022 (codigo_ibge);

-- ---------------------------------------------------------------- Sinais de Atividade Digital 2026

create type geo_signal_source as enum ('post_caption', 'comment_ner', 'check_in');

create table if not exists post_geo_signals (
  id            uuid primary key default gen_random_uuid(),
  post_id       uuid not null references posts (id) on delete cascade,
  account_id    uuid not null references monitored_accounts (id),
  codigo_ibge   int not null references geo_municipios (codigo_ibge),
  source        geo_signal_source not null,
  confidence    numeric(3,2) not null default 1.0,
  detected_at   timestamptz not null default now(),
  unique (post_id, codigo_ibge, source)
);

create index if not exists idx_post_geo_signals_acc on post_geo_signals (account_id);
create index if not exists idx_post_geo_signals_mun on post_geo_signals (codigo_ibge);

-- ---------------------------------------------------------------- View Analítica de Quadrantes

create or replace view v_regional_quadrants as
with votos_regiao as (
  select 
    m.regiao_id,
    r.uf,
    r.nome as regiao_nome,
    coalesce(sum(t.votos_eleitos), 0) as total_votos_tse,
    coalesce(sum(m.eleitorado_2022), 0) as total_eleitorado
  from geo_regioes r
  left join geo_municipios m on m.regiao_id = r.id
  left join tse_votos_deputados_2022 t on t.codigo_ibge = m.codigo_ibge
  group by r.regiao_id, r.uf, r.nome, r.id
),
total_estado_votos as (
  select uf, nullif(sum(total_votos_tse), 0) as soma_votos_estado
  from votos_regiao
  group by uf
),
sinais_digitais as (
  select 
    m.regiao_id,
    a.role,
    count(s.id) as total_sinais,
    count(distinct s.post_id) as posts_com_sinal
  from post_geo_signals s
  join geo_municipios m on m.codigo_ibge = s.codigo_ibge
  join monitored_accounts a on a.id = s.account_id
  group by m.regiao_id, a.role
),
agregado_sinais as (
  select 
    vr.regiao_id,
    vr.uf,
    vr.regiao_nome,
    vr.total_votos_tse,
    vr.total_eleitorado,
    round((vr.total_votos_tse::numeric / coalesce(tev.soma_votos_estado, 1)) * 100, 2) as pct_votos_estado,
    coalesce(sum(case when sd.role = 'proprio' then sd.total_sinais else 0 end), 0) as sinais_proprio,
    coalesce(sum(case when sd.role <> 'proprio' then sd.total_sinais else 0 end), 0) as sinais_concorrentes
  from votos_regiao vr
  left join total_estado_votos tev on tev.uf = vr.uf
  left join sinais_digitais sd on sd.regiao_id = vr.regiao_id
  group by vr.regiao_id, vr.uf, vr.regiao_nome, vr.total_votos_tse, vr.total_eleitorado, tev.soma_votos_estado
)
select 
  regiao_id,
  uf,
  regiao_nome,
  total_votos_tse,
  total_eleitorado,
  pct_votos_estado,
  sinais_proprio,
  sinais_concorrentes,
  -- Classificação Estratégica dos 4 Quadrantes
  case 
    when pct_votos_estado >= 6.0 and sinais_proprio >= 5 then 'fortaleza'
    when pct_votos_estado >= 6.0 and sinais_proprio < 5 then 'ponto_cego'
    when pct_votos_estado < 6.0 and sinais_proprio >= 5 then 'mobilizacao_emergente'
    else 'monitoramento_neutro'
  end as quadrante,
  -- Indicador de Ameaça do Concorrente (quando concorrentes dominam a região com alto voto e nós estamos zerados ou com menos da metade)
  case 
    when sinais_concorrentes >= 5 and sinais_proprio = 0 then true
    when sinais_concorrentes >= 8 and (sinais_proprio * 2) < sinais_concorrentes then true
    else false
  end as ameaca_concorrente
from agregado_sinais;

-- ---------------------------------------------------------------- Segurança & RLS

alter table geo_ufs enable row level security;
alter table geo_regioes enable row level security;
alter table geo_municipios enable row level security;
alter table tse_votos_deputados_2022 enable row level security;
alter table post_geo_signals enable row level security;

-- Libera leitura para authenticated
create policy geo_ufs_leitura on geo_ufs for select to authenticated using (true);
create policy geo_regioes_leitura on geo_regioes for select to authenticated using (true);
create policy geo_municipios_leitura on geo_municipios for select to authenticated using (true);
create policy tse_votos_leitura on tse_votos_deputados_2022 for select to authenticated using (true);
create policy post_geo_signals_leitura on post_geo_signals for select to authenticated using (true);

commit;
