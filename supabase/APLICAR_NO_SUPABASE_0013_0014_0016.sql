-- ==============================================================================
-- CONSOLIDAÇÃO DE MIGRAÇÕES PENDENTES NO SUPABASE: 0013, 0014 e 0016
-- Cole este script inteiro no SQL Editor do seu Supabase e clique em RUN.
-- ==============================================================================

begin;

-- ==============================================================================
-- 1. MIGRAÇÃO 0013: Metadados Oficiais do TSE (DivulgaCandContas)
-- ==============================================================================

-- 1.1 monitored_accounts
alter table monitored_accounts
  add column if not exists numero_urna text,
  add column if not exists partido text,
  add column if not exists situacao_candidatura text not null default 'DEFERIDO',
  add column if not exists sq_candidato text,
  add column if not exists nome_urna text;

comment on column monitored_accounts.numero_urna is
  'Número eleitoral de urna (ex: 13, 22, 44...). Oficial do TSE.';

comment on column monitored_accounts.partido is
  'Sigla do partido ou federação partidária registrada no TSE.';

comment on column monitored_accounts.situacao_candidatura is
  'Situação da candidatura no TSE (ex: DEFERIDO, INDEFERIDO, AGUARDANDO JULGAMENTO, RENÚNCIA). Se não for DEFERIDO, o candidato recebe alerta e é excluído do denominador competitivo.';

comment on column monitored_accounts.sq_candidato is
  'Sequencial único do candidato no sistema DivulgaCand do TSE.';

comment on column monitored_accounts.nome_urna is
  'Nome de urna oficial (NM_URNA_CANDIDATO) registrado no TSE.';

-- 1.2 campanha
alter table campanha
  add column if not exists numero_urna text,
  add column if not exists partido text,
  add column if not exists situacao_candidatura text not null default 'DEFERIDO',
  add column if not exists sq_candidato text,
  add column if not exists nome_urna text;

comment on column campanha.numero_urna is
  'Número oficial de urna do candidato titular da campanha.';

comment on column campanha.partido is
  'Sigla do partido do candidato titular.';

comment on column campanha.situacao_candidatura is
  'Situação jurídica da candidatura da campanha no TSE.';

comment on column campanha.sq_candidato is
  'Sequencial do titular no TSE.';

comment on column campanha.nome_urna is
  'Nome de urna oficial do titular.';


-- ==============================================================================
-- 2. MIGRAÇÃO 0014: Edição, Arquivamento e Reconciliação de Candidatos
-- ==============================================================================

alter table monitored_accounts
  add column if not exists arquivado_em timestamptz;

comment on column monitored_accounts.arquivado_em is
  'Quando a candidatura saiu do acompanhamento. Series ja coletadas continuam '
  'valendo ate esta data. Nulo = ativa. Nunca apagar conta com medicao (inv. 1 e 9).';

create index if not exists idx_accounts_vigentes on monitored_accounts (id)
  where arquivado_em is null;

alter table monitored_accounts
  add column if not exists tse_snapshot jsonb;

comment on column monitored_accounts.tse_snapshot is
  'Ultimo retrato entregue pelo TSE (partido, numero_urna, nome_urna, sq_candidato). '
  'Campo cujo valor atual difere daqui foi editado por humano: o coletor pergunta '
  'antes de sobrescrever, em vez de apagar a correcao calado.';

drop policy if exists cadastro_apaga_sem_medicao on monitored_accounts;
create policy cadastro_apaga_sem_medicao on monitored_accounts
  for delete to authenticated
  using (
    not exists (select 1 from posts           p where p.account_id = monitored_accounts.id)
    and not exists (select 1 from account_metrics m where m.account_id = monitored_accounts.id)
    and not exists (select 1 from post_geo_signals g where g.account_id = monitored_accounts.id)
  );

create or replace function alerta_mudanca_de_situacao() returns trigger
language plpgsql as $$
begin
  if new.situacao_candidatura is distinct from old.situacao_candidatura then
    insert into alert_outbox (network, kind, message)
    values (
      new.network,
      'situacao_candidatura',
      coalesce(new.display_name, new.handle)
        || ': situacao mudou de ' || coalesce(old.situacao_candidatura, 'desconhecida')
        || ' para ' || coalesce(new.situacao_candidatura, 'desconhecida') || '.'
    );
  end if;
  return new;
end $$;

drop trigger if exists trg_alerta_situacao on monitored_accounts;
create trigger trg_alerta_situacao
  after update of situacao_candidatura on monitored_accounts
  for each row execute function alerta_mudanca_de_situacao();

create or replace view v_conta_volume with (security_invoker = true) as
select
  a.id as account_id,
  (select count(*) from post_metrics pm
     join posts p on p.id = pm.post_id where p.account_id = a.id)
   + (select count(*) from account_metrics am where am.account_id = a.id) as medicoes,
  least(
    (select min(p.published_at) from posts p where p.account_id = a.id),
    (select min(am.collected_at) from account_metrics am where am.account_id = a.id)
  ) as desde
from monitored_accounts a;

grant select on v_conta_volume to authenticated;

comment on view v_conta_volume is
  'Volume de medicao por conta. A tela usa para decidir entre apagar e arquivar '
  'e para nomear o que esta em jogo antes de trocar um @ (inv. 1 e 9).';


-- ==============================================================================
-- 3. MIGRAÇÃO 0016: Funções de Período Parametrizado para Relatórios e Views
-- ==============================================================================

-- 3.1 f_post_latest
create or replace function f_post_latest(ate timestamptz)
returns table (
  post_id      uuid,
  account_id   uuid,
  network      network,
  published_at timestamptz,
  format       post_format,
  url          text,
  removed_at   timestamptz,
  collected_at timestamptz,
  likes        bigint,
  comments     bigint,
  shares       bigint,
  views        bigint,
  saves        bigint,
  source       text,
  is_stale     boolean
)
language sql
stable
as $$
  select
    p.id,
    p.account_id,
    p.network,
    p.published_at,
    p.format,
    p.url,
    p.removed_at,
    m.collected_at,
    m.likes, m.comments, m.shares, m.views, m.saves,
    m.source,
    (ate - m.collected_at) > interval '26 hours'
  from posts p
  join lateral (
    select pm.*
    from post_metrics pm
    where pm.post_id = p.id
      and pm.collected_at <= ate
    order by pm.collected_at desc
    limit 1
  ) m on true;
$$;

comment on function f_post_latest(timestamptz) is
  'Medicao vigente de cada post no instante `ate` — nao a de hoje.';

-- 3.2 f_normalized_ranking
create or replace function f_normalized_ranking(inicio timestamptz, fim timestamptz)
returns table (
  account_id                uuid,
  handle                    text,
  network                   network,
  role                      account_role,
  followers                 bigint,
  posts                     bigint,
  faixa                     int,
  taxa_e_confiavel          boolean,
  taxa_de_vaidade           numeric,
  taxa_de_mobilizacao       numeric,
  taxa_de_mobilizacao_aprox numeric,
  mobilizacao_e_completa    boolean
)
language sql
stable
as $$
  with seguidores_do_periodo as (
    select distinct on (am.account_id)
      am.account_id, am.followers, am.collected_at
    from account_metrics am
    where am.collected_at <= fim
    order by am.account_id, am.collected_at desc
  ),
  janela as (
    select
      p.account_id,
      sum(l.likes)               as likes,
      sum(coalesce(l.shares, 0)) as shares,
      sum(coalesce(l.saves, 0))  as saves,
      sum(l.comments)            as comments,
      count(*)                   as posts
    from f_post_latest(fim) l
    join posts p on p.id = l.post_id
    where p.published_at > inicio
      and p.published_at <= fim
    group by p.account_id
  )
  select
    a.id,
    a.handle,
    a.network,
    a.role,
    f.followers,
    w.posts,
    floor(log(10, greatest(f.followers, 1)))::int,
    f.followers >= 1000,
    case when f.followers >= 1000
         then w.likes::numeric / f.followers end,
    case when f.followers >= 1000 and a.network = 'tiktok'
         then (w.shares + w.saves)::numeric / f.followers end,
    case when f.followers >= 1000 and a.network <> 'tiktok'
         then w.comments::numeric / f.followers end,
    a.network = 'tiktok'
  from monitored_accounts a
  join seguidores_do_periodo f on f.account_id = a.id
  left join janela w on w.account_id = a.id
  where a.active;
$$;

-- 3.3 f_share_of_voice
create or replace function f_share_of_voice(inicio timestamptz, fim timestamptz)
returns table (
  account_id               uuid,
  handle                   text,
  network                  network,
  role                     account_role,
  followers                bigint,
  faixa                    int,
  posts                    bigint,
  posts_medidos            bigint,
  interacoes               numeric,
  interacoes_da_faixa      numeric,
  contas_na_faixa          bigint,
  contas_fora_do_calculo   bigint,
  motivo_sem_share         text,
  share_of_voice           numeric,
  total_candidatos_disputa int
)
language sql
stable
as $$
  with seguidores as (
    select distinct on (am.account_id) am.account_id, am.followers
    from account_metrics am
    where am.followers is not null
      and am.collected_at <= fim
    order by am.account_id, am.collected_at desc
  ),
  janela as (
    select
      p.account_id,
      count(*)                                            as posts,
      count(l.post_id) filter (where l.likes is not null) as posts_medidos,
      sum(l.likes + coalesce(l.comments, 0))
        filter (where l.likes is not null)                as interacoes
    from posts p
    left join f_post_latest(fim) l on l.post_id = p.id
    where p.published_at > inicio
      and p.published_at <= fim
    group by p.account_id
  ),
  base as (
    select
      a.id     as account_id,
      a.handle,
      a.network,
      a.role,
      s.followers,
      case when s.followers is not null
           then floor(log(10, greatest(s.followers, 1)))::int end as faixa,
      coalesce(j.posts, 0)         as posts,
      coalesce(j.posts_medidos, 0) as posts_medidos,
      j.interacoes,
      case
        when s.followers is null              then 'sem medicao de seguidores'
        when coalesce(j.posts_medidos, 0) = 0 then 'sem medicao de post na janela'
      end as motivo_exclusao
    from monitored_accounts a
    left join seguidores s on s.account_id = a.id
    left join janela     j on j.account_id = a.id
    where a.active
  ),
  agregado as (
    select
      b.*,
      sum(b.interacoes) filter (where b.motivo_exclusao is null)
        over faixa_da_rede                                 as interacoes_da_faixa,
      count(*)          filter (where b.motivo_exclusao is null)
        over faixa_da_rede                                 as contas_na_faixa,
      count(*)          filter (where b.motivo_exclusao is not null)
        over (partition by b.network)                      as contas_fora_do_calculo
    from base b
    window faixa_da_rede as (partition by b.network, b.faixa)
  )
  select
    g.account_id,
    g.handle,
    g.network,
    g.role,
    g.followers,
    g.faixa,
    g.posts,
    g.posts_medidos,
    g.interacoes,
    g.interacoes_da_faixa,
    g.contas_na_faixa,
    g.contas_fora_do_calculo,
    case
      when g.motivo_exclusao is not null then g.motivo_exclusao
      when g.contas_na_faixa < 2         then 'sozinho na faixa comparavel'
    end,
    case
      when g.motivo_exclusao is null and g.contas_na_faixa >= 2
      then g.interacoes::numeric / nullif(g.interacoes_da_faixa, 0)
    end,
    c.total_candidatos_disputa
  from agregado g
  cross join campanha c;
$$;

-- 3.4 f_rendimento_por_formato
create or replace function f_rendimento_por_formato(inicio timestamptz, fim timestamptz)
returns table (
  account_id         uuid,
  network            network,
  format             post_format,
  n                  bigint,
  mediana_interacoes double precision,
  melhor_post        bigint,
  formatos_na_rede   bigint,
  posts_na_rede      numeric
)
language sql
stable
as $$
  with medido as (
    select
      p.account_id,
      p.network,
      p.format,
      l.likes + coalesce(l.comments, 0) as interacoes
    from posts p
    join f_post_latest(fim) l on l.post_id = p.id
    where l.likes is not null
      and p.published_at > inicio
      and p.published_at <= fim
  ),
  por_formato as (
    select
      m.account_id,
      m.network,
      m.format,
      count(*)                                                  as n,
      percentile_cont(0.5) within group (order by m.interacoes)  as mediana_interacoes,
      max(m.interacoes)                                          as melhor_post
    from medido m
    group by m.account_id, m.network, m.format
  )
  select
    f.account_id,
    f.network,
    f.format,
    f.n,
    f.mediana_interacoes,
    f.melhor_post,
    count(*) filter (where f.format is not null)
      over (partition by f.account_id, f.network),
    sum(f.n)
      over (partition by f.account_id, f.network)
  from por_formato f;
$$;

-- 3.5 views como invólucro das funções
create or replace view v_post_latest with (security_invoker = true) as
  select * from f_post_latest(now());

create or replace view v_normalized_ranking with (security_invoker = true) as
  select * from f_normalized_ranking(now() - interval '7 days', now());

create or replace view v_share_of_voice with (security_invoker = true) as
  select * from f_share_of_voice(now() - interval '7 days', now());

create or replace view v_rendimento_por_formato with (security_invoker = true) as
  select * from f_rendimento_por_formato(now() - interval '90 days', now());

-- 3.6 Permissões para usuários autenticados
grant execute on function f_post_latest(timestamptz)                         to authenticated;
grant execute on function f_normalized_ranking(timestamptz, timestamptz)     to authenticated;
grant execute on function f_share_of_voice(timestamptz, timestamptz)         to authenticated;
grant execute on function f_rendimento_por_formato(timestamptz, timestamptz) to authenticated;

commit;
