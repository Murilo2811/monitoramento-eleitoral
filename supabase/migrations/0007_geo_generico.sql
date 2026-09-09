-- Fase 2 — Generalização do módulo regional para qualquer cargo.
--
-- A 0005 resolveu a pergunta certa ("onde eu tenho voto e não tenho presença")
-- com uma estrutura que só serve para deputado num estado:
--   - `tse_votos_deputados_2022`  — o cargo estava no NOME DA TABELA
--   - `pct_votos_estado`          — o denominador era sempre a UF
--   - `geo_regioes` sob `geo_ufs` — hierarquia fixa de dois níveis
--   - limiares `>= 6.0` e `>= 5`  — números calibrados a olho para SP
--
-- Para vereador o denominador é o município e as unidades são bairros; para
-- presidente o denominador é o país e as unidades são UFs. Nenhum dos quatro
-- itens acima sobrevive.
--
-- O que muda:
--   1. Uma hierarquia geográfica única e auto-referente, de país a bairro.
--   2. Votação histórica com cargo e ano como DADO, não como nome de tabela.
--   3. Limiares viram percentis calculados sobre a própria distribuição.
--
-- Sobre (3), que é a mudança que mais importa: `pct_votos_estado >= 6.0` é um
-- limiar que só funciona com ~16 unidades. Com 5 unidades, quase tudo passa;
-- com 645 municípios, quase nada passa — e o painel diria "nenhuma fortaleza"
-- sem que nada estivesse errado. Comparar cada unidade com a MEDIANA das
-- unidades do próprio território se calibra sozinho em qualquer recorte.

begin;

-- ---------------------------------------------------------------- hierarquia

create table unidades_geograficas (
  id          text primary key,   -- 'br', 'sp', 'sp_campinas', 'ibge_3550308'
  nivel       text not null check (nivel in ('pais','uf','regiao','municipio','bairro')),
  nome        text not null,
  pai_id      text references unidades_geograficas (id),
  codigo_ibge int  unique,
  eleitorado  int
);

create index on unidades_geograficas (pai_id);
create index on unidades_geograficas (nivel);

comment on table unidades_geograficas is
  'Hierarquia geografica unica, auto-referente, de pais a bairro. Substitui '
  'geo_ufs + geo_regioes + geo_municipios, que fixavam dois niveis e presumiam '
  'que a disputa era estadual. Presidente usa nivel uf; deputado usa regiao; '
  'vereador usa bairro. Mesma tabela.';

create table votos_historicos (
  id          uuid primary key default gen_random_uuid(),
  unidade_id  text   not null references unidades_geograficas (id),
  cargo       text   not null,   -- 'deputado_federal', 'vereador', 'presidente'
  ano         int    not null,
  votos       bigint not null default 0,
  unique (unidade_id, cargo, ano)
);

create index on votos_historicos (cargo, ano);

comment on table votos_historicos is
  'Votacao historica como regua de densidade eleitoral. O cargo e o ano sao '
  'DADO, nao nome de tabela: tse_votos_deputados_2022 exigia uma tabela nova a '
  'cada cargo e a cada eleicao.';

-- ---------------------------------------------------------------- migração

-- Migra o que a 0005 tiver criado, se ela já foi aplicada. O bloco inteiro é
-- condicional: numa instalação nova (cliente novo, banco limpo) a 0005 e a 0007
-- rodam em sequência e não há nada para migrar.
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

-- ---------------------------------------------------------------- sinais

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

-- ---------------------------------------------------------------- nível de análise

-- Qual nível da hierarquia vira uma linha no painel. É o único parâmetro do
-- módulo, e ele é da campanha, não do código.
alter table campanha add column nivel_analise text not null default 'regiao'
  check (nivel_analise in ('uf','regiao','municipio','bairro'));

comment on column campanha.nivel_analise is
  'Nivel da hierarquia que vira uma linha do painel regional. Presidente: uf. '
  'Deputado: regiao. Prefeito/vereador: bairro. Sinais capturados em nivel mais '
  'fino sobem ate aqui pela hierarquia.';

-- ---------------------------------------------------------------- view

drop view if exists v_regional_quadrants;

create view v_regional_quadrants with (security_invoker = true) as
-- Sobe cada unidade até o ancestral no nível de análise. Um sinal capturado num
-- bairro conta para a região quando a análise é regional; um capturado numa
-- cidade conta para a UF quando a análise é estadual.
with recursive nivel as (
  select nivel_analise from campanha limit 1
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
    -- nullif, nao coalesce(...,1): sem votacao historica o percentual e
    -- DESCONHECIDO. Dividir por 1 produziria um numero inventado, que e
    -- exatamente o que a invariante 2 proibe.
    round(coalesce(v.votos, 0)::numeric
          / nullif(sum(coalesce(v.votos, 0)) over (), 0) * 100, 2) as pct_votos_territorio
  from unidades u
  left join votos  v on v.unidade_id = u.id
  left join sinais s on s.unidade_id = u.id
),
corte as (
  -- Os limiares fixos da 0005 (6.0% e 5 sinais) viram medianas da propria
  -- distribuicao. Isso se calibra sozinho com 5 bairros ou 645 municipios.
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
  -- `sinais_proprio > 0` no criterio de presenca nao e detalhe: quando quase
  -- ninguem tem sinal, a mediana e 0 e "acima da mediana" viraria verdadeiro
  -- para o territorio inteiro — o painel declararia fortaleza em todo lugar
  -- justamente quando nao ha presenca em lugar nenhum.
  (b.sinais_concorrentes >= 5 and b.sinais_proprio = 0)
    or (b.sinais_concorrentes >= 8 and b.sinais_proprio * 2 < b.sinais_concorrentes)
    as ameaca_concorrente
from base b
cross join corte c;

comment on view v_regional_quadrants is
  'Quadrantes calculados no nivel declarado em campanha.nivel_analise, com '
  'limiares por mediana da propria distribuicao. Serve presidente (uf), '
  'deputado (regiao) e vereador (bairro) sem nenhuma mudanca de codigo.';

-- ---------------------------------------------------------------- limpeza

drop table if exists tse_votos_deputados_2022;
drop table if exists geo_municipios;
drop table if exists geo_regioes;
drop table if exists geo_ufs;

-- ---------------------------------------------------------------- inv. 8

alter table unidades_geograficas enable row level security;
alter table votos_historicos     enable row level security;

create policy leitura_autenticada on unidades_geograficas
  for select to authenticated using (true);
create policy leitura_autenticada on votos_historicos
  for select to authenticated using (true);

commit;
