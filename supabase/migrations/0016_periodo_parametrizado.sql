-- Fase 2 — Janela de tempo vira parâmetro.
--
-- Motivo: o relatório em PDF (docs/plan/relatorio-pdf.md) deixa o usuário escolher o
-- período. Hoje a janela está GRAVADA dentro das views — 7 dias na
-- v_normalized_ranking e na v_share_of_voice, 90 na v_rendimento_por_formato — e não
-- existe como escolher período sem mexer nisto.
--
-- O erro caro que esta migração evita, e que não é óbvio:
--
--   v_post_latest devolve a ÚLTIMA medição de cada post. Um relatório de agosto
--   gerado em setembro, filtrando só por data de publicação, mostraria os posts de
--   agosto com os números de setembro — o post continuou acumulando curtida por
--   trinta dias e agosto apareceria melhor do que foi. Ninguém notaria: o número
--   está certo, só não é daquela data. É a invariante 9 pelo avesso — a série
--   melhora sozinha porque a consulta leu o presente no lugar do passado.
--
--   Num banco append-only, período significa "a medição como ela estava no fim do
--   período", nunca "a medição de hoje de um post antigo". Daí f_post_latest(ate).
--
-- Por que função e não filtro no JavaScript: aquelas views gastam mais linhas se
-- RECUSANDO a comparar do que comparando — faixa de porte, motivo_sem_share,
-- contas_fora_do_calculo. Reimplementar isso na tela criaria uma segunda definição
-- de "quando não dá para comparar", e as duas divergiriam no primeiro caso de borda.
-- A invariante 12 mora em um lugar só.
--
-- Por que `create or replace view` e nenhum `drop`:
--   1. Não derruba as views que dependem da v_post_latest (v_post_arranque,
--      v_conta_volume e as duas da 0015).
--   2. `create or replace view` EXIGE colunas idênticas, na mesma ordem e do mesmo
--      tipo. É o próprio Postgres provando que o painel não quebrou — de graça, e
--      mais confiável do que eu conferindo à mão.
--
-- SEGURANÇA (invariante 8): função em Postgres é SECURITY INVOKER por padrão, que é o
-- equivalente do `security_invoker = true` das views. Nenhuma função aqui é SECURITY
-- DEFINER, e nenhuma deve virar: seria a mesma porta que a 0001 fechou e a 0004
-- reforçou — a view roda com a permissão de quem a criou e contorna o RLS de baixo.

begin;

-- ------------------------------------------------------------- f_post_latest
--
-- Medição vigente de cada post em `ate`. Com ate = now() é exatamente a
-- v_post_latest de antes.
--
-- `removed_at` continua passando adiante sem filtro: post removido depois do fim do
-- período tem de aparecer no relatório daquele período, com as medições que tinha
-- (invariantes 1 e 9). Filtrar removidos aqui apagaria justamente a semana em que a
-- campanha tirou um post do ar.
--
-- is_stale é medido contra `ate`, não contra now(): num relatório de período passado
-- a pergunta é se o dado estava velho NAQUELE momento. Com ate = now(), idêntico.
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
  'Medicao vigente de cada post no instante `ate` — nao a de hoje. E o que faz '
  'relatorio de periodo passado reproduzir o numero da epoca em vez do numero '
  'acumulado ate agora (inv. 1 e 9). Post com removed_at posterior a `ate` continua '
  'aparecendo, com as medicoes que tinha.';

-- -------------------------------------------------------- f_normalized_ranking
--
-- Mesma lógica da v_normalized_ranking (0006), com a janela como parâmetro.
--
-- Duas coisas passam a respeitar o período, e as duas importam:
--   - os seguidores são os vigentes em `fim`, não os de hoje. Taxa é curtidas sobre
--     seguidores: usar o seguidor de hoje num numerador de agosto encolhe a taxa de
--     agosto na proporção em que a conta cresceu desde então.
--   - a janela tem teto (`<= fim`), que a view original não precisava ter porque o
--     teto dela era sempre agora.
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

comment on function f_normalized_ranking(timestamptz, timestamptz) is
  'v_normalized_ranking com janela parametrizada. Seguidores tambem sao os vigentes '
  'em `fim`: taxa e curtida sobre seguidor, e usar o seguidor de hoje num numerador '
  'antigo encolhe a taxa antiga na proporcao em que a conta cresceu desde entao.';

-- ------------------------------------------------------------ f_share_of_voice
--
-- Mesma lógica da 0015, com a janela como parâmetro. Todas as recusas de comparar
-- continuam idênticas: sem medição de seguidor, sem post medido na janela, ou
-- sozinho na faixa comparável.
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
    -- LEFT JOIN de propósito: f_post_latest só devolve post COM medição, e contar
    -- posts por ela esconderia exatamente o post que não foi medido.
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

comment on function f_share_of_voice(timestamptz, timestamptz) is
  'v_share_of_voice com janela parametrizada. As tres recusas de comparar continuam '
  'iguais: sem seguidor medido, sem post medido na janela, ou sozinho na faixa. Rede '
  'sem coleta NUNCA sai como fatia pequena (inv. 2, 7 e 12).';

-- --------------------------------------------------- f_rendimento_por_formato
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

comment on function f_rendimento_por_formato(timestamptz, timestamptz) is
  'v_rendimento_por_formato com janela parametrizada. Continua agrupando por rede '
  'porque `format` e derivado da rede, nao medido: reel x short e Instagram x '
  'YouTube, e `video` e um TikTok de 45s no TikTok e um video longo no YouTube.';

-- ------------------------------------------------------- views como invólucro
--
-- Cada uma passa a ser uma chamada da função com a janela de antes. `create or
-- replace view` recusa se qualquer coluna mudar de nome, ordem ou tipo — é o teste
-- de regressão do painel, cobrado pelo próprio banco.

create or replace view v_post_latest with (security_invoker = true) as
  select * from f_post_latest(now());

create or replace view v_normalized_ranking with (security_invoker = true) as
  select * from f_normalized_ranking(now() - interval '7 days', now());

create or replace view v_share_of_voice with (security_invoker = true) as
  select * from f_share_of_voice(now() - interval '7 days', now());

create or replace view v_rendimento_por_formato with (security_invoker = true) as
  select * from f_rendimento_por_formato(now() - interval '90 days', now());

-- O painel lê pelas views; o relatório chama as funções com as datas do usuário.
-- Sem execute, `authenticated` recebe "permission denied for function" e o
-- relatório mostraria ausência de dado — falha silenciosa exatamente do tipo que a
-- invariante 13 proíbe.
grant execute on function f_post_latest(timestamptz)                         to authenticated;
grant execute on function f_normalized_ranking(timestamptz, timestamptz)     to authenticated;
grant execute on function f_share_of_voice(timestamptz, timestamptz)         to authenticated;
grant execute on function f_rendimento_por_formato(timestamptz, timestamptz) to authenticated;

commit;
