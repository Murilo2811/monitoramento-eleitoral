-- Fase 0 — Fundação. Monitor de Engajamento Eleitoral.
-- Referência: docs/SPEC.md § 5 (modelo de dados) e CLAUDE.md (invariantes 1 a 11).
--
-- Regras que este arquivo IMPÕE no banco, não apenas documenta:
--   inv. 1  post_metrics e account_metrics são append-only  -> REVOKE UPDATE/DELETE
--   inv. 2  falha não vira zero                             -> collection_runs separado
--   inv. 3  toda medição declara origem                     -> source NOT NULL
--   inv. 4  UTC no banco                                    -> timestamptz em tudo
--   inv. 5  @ de comentarista nunca gravado                 -> só author_hash
--   inv. 6  coleta idempotente                              -> UNIQUE (post_id, collected_at)
--   inv. 8  banco fechado sem sessão                        -> RLS + policy authenticated
--   inv. 9  post removido congela a série                   -> posts.removed_at
--   inv. 10 texto de eleitor não persiste                   -> comment_queue com expires_at

begin;

-- ---------------------------------------------------------------- enums

create type network        as enum ('instagram', 'tiktok', 'youtube', 'x', 'facebook');
create type account_role   as enum ('proprio', 'par', 'lider', 'mesmo_eleitor');
create type post_format    as enum ('reel', 'video', 'foto', 'carrossel', 'texto', 'short');
create type run_status     as enum ('sucesso', 'falha', 'parcial');
create type sentiment      as enum ('positivo', 'negativo', 'neutro', 'ironico_indeterminado');

-- ---------------------------------------------------------------- fatos

create table monitored_accounts (
  id            uuid primary key default gen_random_uuid(),
  network       network      not null,
  handle        text         not null,
  external_id   text,        -- id interno da rede. Sobrevive à troca de @ (§ 9, riscos).
  display_name  text,
  role          account_role not null,
  uf            text,
  cargo         text,
  active        boolean      not null default true,
  created_at    timestamptz  not null default now(),
  unique (network, handle)
);

comment on column monitored_accounts.external_id is
  'Id interno da rede social. Guardado porque concorrente que troca de @ nao pode '
  'interromper a serie. O handle e apenas a etiqueta legivel.';

create table collection_runs (
  id              uuid primary key default gen_random_uuid(),
  network         network     not null,
  target          text        not null,
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  status          run_status  not null,
  items_collected int         not null default 0,
  error_message   text,
  cost_usd        numeric(10,6) not null default 0,
  actor_run_id    text,
  -- inv. 2: falha nunca insere metrica. A linha de falha vive aqui, sozinha.
  constraint falha_nao_coleta check (status <> 'falha' or items_collected = 0)
);

create index on collection_runs (network, started_at desc);

create table posts (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid        not null references monitored_accounts (id),
  network       network     not null,
  external_id   text        not null,
  published_at  timestamptz not null,
  format        post_format,
  caption       text,
  url           text,
  hashtags      text[]      not null default '{}',
  first_seen_at timestamptz not null default now(),
  -- inv. 9
  removed_at    timestamptz,
  missing_runs  int         not null default 0,
  unique (network, external_id)
);

create index on posts (account_id, published_at desc);
create index on posts (published_at desc) where removed_at is null;

comment on column posts.removed_at is
  'Preenchido apos DUAS coletas seguidas sem o post (uma so pode ser falha do scraper). '
  'As medicoes ja coletadas PERMANECEM e continuam contando ate esta data. Apagar o post '
  'faria a media da semana melhorar sozinha exatamente quando a campanha apagou algo ruim.';

-- ---------------------------------------------------------------- medições

create table account_metrics (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid        not null references monitored_accounts (id),
  collected_at timestamptz not null,
  followers    bigint,
  following    bigint,
  posts_count  bigint,
  source       text        not null,
  run_id       uuid        references collection_runs (id),
  unique (account_id, collected_at)   -- inv. 6
);

create index on account_metrics (account_id, collected_at desc);

create table post_metrics (
  id           uuid primary key default gen_random_uuid(),
  post_id      uuid        not null references posts (id),
  collected_at timestamptz not null,
  likes        bigint,
  comments     bigint,
  shares       bigint,     -- publico so no TikTok. Ver § 5.3.
  views        bigint,
  saves        bigint,
  source       text        not null,
  run_id       uuid        references collection_runs (id),
  unique (post_id, collected_at)      -- inv. 6
);

create index on post_metrics (post_id, collected_at desc);

-- ---------------------------------------------------------------- comentários

-- inv. 5 e 10: sem @ do autor, sem texto. So hash, URL e o resultado da analise.
create table comments (
  id           uuid primary key default gen_random_uuid(),
  post_id      uuid        not null references posts (id),
  external_id  text        not null,
  url          text,
  published_at timestamptz,
  author_hash  text        not null,
  collected_at timestamptz not null default now(),
  source       text        not null,
  unique (post_id, external_id)
);

-- inv. 10: unica tabela com texto de eleitor, e ela se apaga sozinha.
create table comment_queue (
  id          uuid primary key default gen_random_uuid(),
  comment_id  uuid        not null references comments (id) on delete cascade,
  text        text        not null,
  enqueued_at timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  unique (comment_id)
);

create index on comment_queue (expires_at);

comment on table comment_queue is
  'Fila de analise com validade. O analisador consome a linha, grava comment_analysis e '
  'APAGA esta linha. O que nao for analisado em 7 dias e apagado sem analise. Sem chave de '
  'LLM configurada a fila simplesmente vence e esvazia sozinha.';

create table comment_analysis (
  id             uuid primary key default gen_random_uuid(),
  comment_id     uuid        not null references comments (id) on delete cascade,
  sentiment      sentiment   not null,
  confidence     numeric(3,2),
  themes         text[]      not null default '{}',
  geo_signal     text,
  model          text        not null,
  rubric_version text        not null,
  analyzed_at    timestamptz not null default now(),
  unique (comment_id, rubric_version)
);

create table mentions (
  id           uuid primary key default gen_random_uuid(),
  network      network     not null,
  external_id  text        not null,
  url          text,
  published_at timestamptz,
  author_hash  text        not null,
  matched_term text        not null,
  collected_at timestamptz not null default now(),
  source       text        not null,
  unique (network, external_id, matched_term)
);

create table ad_library_snapshots (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid        not null references monitored_accounts (id),
  collected_at     timestamptz not null,
  active_ads_count int,
  raw              jsonb,
  source           text        not null,
  unique (account_id, collected_at)
);

-- ---------------------------------------------------------------- orçamento

create table budget_ledger (
  month      date        primary key,   -- sempre o dia 1 do mes, em UTC
  spent_usd  numeric(10,6) not null default 0,
  cap_usd    numeric(10,6) not null default 5.00,
  updated_at timestamptz not null default now()
);

-- Trava em dois estagios (M12). O YouTube nunca consulta isto: e gratuito e nao
-- consome credito, entao mesmo no pior caso o painel nao fica cego.
create or replace function budget_stage(at timestamptz default now())
returns text
language sql
stable
as $$
  select case
    when b.spent_usd >= b.cap_usd            then 'parado'
    when b.spent_usd >= b.cap_usd * 0.90     then 'proprio_apenas'
    else 'ok'
  end
  from budget_ledger b
  where b.month = date_trunc('month', at at time zone 'UTC')::date;
$$;

comment on function budget_stage is
  'ok = coleta tudo. proprio_apenas = 90% do teto, so contas proprias. parado = 100%, '
  'Instagram e TikTok param e alerta dispara. Se nao houver linha do mes, retorna NULL e '
  'o chamador deve tratar como ok apos criar a linha.';

-- ---------------------------------------------------------------- leituras derivadas

-- security_invoker = true em TODAS as views. Sem isso a view roda com as permissoes
-- de quem a criou e contorna o RLS das tabelas de baixo: quem nao esta logado leria
-- o painel inteiro por elas. Fecha a porta da frente e deixa a janela aberta.

-- Ultima medicao de cada post, com marcacao de dado velho.
-- is_stale: risco n. 1 do projeto e mostrar dado de tres dias atras com cara de hoje.
create view v_post_latest with (security_invoker = true) as
select
  p.id                as post_id,
  p.account_id,
  p.network,
  p.published_at,
  p.format,
  p.url,
  p.removed_at,
  m.collected_at,
  m.likes, m.comments, m.shares, m.views, m.saves,
  m.source,
  (now() - m.collected_at) > interval '26 hours' as is_stale
from posts p
join lateral (
  select * from post_metrics pm
  where pm.post_id = p.id
  order by pm.collected_at desc
  limit 1
) m on true;

-- Saude da coleta: vai na tela principal, nao numa area escondida (M8).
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
from (select unnest(enum_range(null::network)) as network) n
left join collection_runs r on r.network = n.network
group by n.network;

-- Comparacao entre contas por TAXA, nunca por numero absoluto.
-- Duas taxas separadas, jamais um indice ponderado: indice esconde qual dos dois se moveu.
create view v_normalized_ranking with (security_invoker = true) as
with latest_followers as (
  select distinct on (account_id) account_id, followers, collected_at
  from account_metrics
  order by account_id, collected_at desc
),
week as (
  select
    p.account_id,
    sum(l.likes)                       as likes,
    sum(coalesce(l.shares, 0))         as shares,
    sum(coalesce(l.saves, 0))          as saves,
    sum(l.comments)                    as comments,
    count(*)                           as posts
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
  case when f.followers > 0
       then w.likes::numeric / f.followers end                     as taxa_de_vaidade,
  case when f.followers > 0 and a.network = 'tiktok'
       then (w.shares + w.saves)::numeric / f.followers end        as taxa_de_mobilizacao,
  -- Instagram e YouTube nao expoem compartilhamento publico. Aproximamos por comentario,
  -- que e o sinal mais proximo de "custou algo para a pessoa". O painel diz isso na tela.
  case when f.followers > 0 and a.network <> 'tiktok'
       then w.comments::numeric / f.followers end                  as taxa_de_mobilizacao_aprox,
  a.network = 'tiktok'                                             as mobilizacao_e_completa
from monitored_accounts a
join latest_followers f on f.account_id = a.id
left join week w on w.account_id = a.id
where a.active;

-- ---------------------------------------------------------------- inv. 1: append-only

-- CORRECAO (ver 0004): isto sozinho NAO basta. O revoke fecha a porta para anon,
-- authenticated e service_role, mas o DONO da tabela ignora revoke — ownership
-- implica todos os privilegios, e quem usa o SQL Editor roda como postgres.
-- Quem realmente impoe a invariante 1 e o trigger criado na 0004.
revoke update, delete on post_metrics    from anon, authenticated, service_role;
revoke update, delete on account_metrics from anon, authenticated, service_role;

-- ---------------------------------------------------------------- inv. 8: RLS

alter table monitored_accounts   enable row level security;
alter table collection_runs      enable row level security;
alter table posts                enable row level security;
alter table account_metrics      enable row level security;
alter table post_metrics         enable row level security;
alter table comments             enable row level security;
alter table comment_queue        enable row level security;
alter table comment_analysis     enable row level security;
alter table mentions             enable row level security;
alter table ad_library_snapshots enable row level security;
alter table budget_ledger        enable row level security;

do $$
declare t text;
begin
  foreach t in array array[
    'monitored_accounts','collection_runs','posts','account_metrics','post_metrics',
    'comments','comment_analysis','mentions','ad_library_snapshots','budget_ledger'
  ] loop
    execute format(
      'create policy leitura_autenticada on %I for select to authenticated using (true)', t);
  end loop;
end $$;

-- comment_queue fica de fora de proposito: e a unica tabela com texto de eleitor.
-- Nenhuma politica = ninguem le pelo painel. So o service_role, que ignora RLS,
-- e o analisador roda com ele.

commit;
