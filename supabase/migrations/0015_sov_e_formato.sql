-- Fase 2 — Share of Voice e rendimento por formato.
--
-- Dois KPIs que não coletam nada novo: saem das tabelas que já existem. O que eles
-- acrescentam é comparação — e comparação é onde este sistema mente com mais
-- facilidade. Por isso as duas views gastam mais linhas se RECUSANDO a comparar do
-- que comparando.
--
-- Por que particionar por rede antes de qualquer outra coisa:
--   Views do YouTube e curtidas do Instagram não somam. Share of voice agregado
--   entre redes mede em qual rede a campanha posta mais, não quem domina a
--   conversa. E `format` neste banco é DERIVADO da rede, não medido: o YouTube
--   grava 'short'/'video' por duração (collect-youtube/logic.ts), o Instagram grava
--   'reel'/'foto'/'carrossel' pelo tipo, e o TikTok grava 'video' em tudo
--   (ingest-apify/normalizar.ts). Somar format = 'video' entre redes juntaria um
--   TikTok de 45 segundos com um vídeo de 20 minutos sob um rótulo só, e comparar
--   'reel' com 'short' seria comparar Instagram com YouTube com outro nome.
--
-- Unidade de interação: curtidas + comentários. É o que as três redes expõem.
-- Views ficam de fora (um view não é um ato, e o Instagram só às vezes o entrega);
-- compartilhamento e salvamento ficam de fora (§ 5.3: públicos só no TikTok).
-- Misturar o que só uma rede tem faria essa rede parecer maior por ter mais colunas
-- preenchidas — viés a favor de quem mede melhor, não de quem vai melhor.

begin;

drop view if exists v_share_of_voice cascade;
drop view if exists v_rendimento_por_formato cascade;

-- ------------------------------------------------------------------ share of voice
--
-- Fatia de interação de cada conta DENTRO da própria rede e da própria faixa de
-- porte (invariante 12). A faixa é a mesma da v_normalized_ranking — ordem de
-- grandeza de seguidores — para as duas telas nunca discordarem sobre quem é páreo
-- de quem.
--
-- Os três jeitos de esta view mentir, e como cada um está fechado:
--
--   1. Rede sem coleta virando fatia pequena. Se ninguém da faixa tem medição, o
--      denominador é NULL e share_of_voice sai NULL — ausência, não 2%
--      (invariantes 2 e 7). A tela tem motivo_sem_share para escrever o porquê.
--
--   2. Conta sem seguidores medidos sumindo do denominador. A v_normalized_ranking
--      usa INNER JOIN em seguidores: concorrente sem medição de seguidor
--      desaparece, e a fatia de todo mundo cresce sozinha. É a invariante 9 por
--      outra porta — o número melhora porque um dado sumiu. Aqui o JOIN é LEFT: a
--      conta aparece, fica fora do cálculo com motivo declarado, e
--      contas_fora_do_calculo obriga a tela a dizer quantas são.
--
--   3. "100% da conversa" quando não há com quem conversar. Faixa com uma conta só
--      não é disputa. share_of_voice sai NULL e o motivo é explícito.
create view v_share_of_voice with (security_invoker = true) as
with seguidores as (
  select distinct on (account_id) account_id, followers
  from account_metrics
  where followers is not null
  order by account_id, collected_at desc
),
janela as (
  -- LEFT JOIN de propósito: v_post_latest só devolve post COM medição, e contar
  -- posts por ela esconderia exatamente o post que não foi medido.
  select
    p.account_id,
    count(*)                                            as posts,
    count(l.post_id) filter (where l.likes is not null) as posts_medidos,
    -- likes é o sinal-base: sem ele o post não foi medido. comments em NULL vira 0
    -- e SUBESTIMA a conta. Erro de medição parcial tem de errar contra quem estamos
    -- medindo, nunca a favor.
    sum(l.likes + coalesce(l.comments, 0))
      filter (where l.likes is not null)                as interacoes
  from posts p
  left join v_post_latest l on l.post_id = p.id
  where p.published_at > now() - interval '7 days'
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
  end as motivo_sem_share,
  case
    when g.motivo_exclusao is null and g.contas_na_faixa >= 2
    then g.interacoes::numeric / nullif(g.interacoes_da_faixa, 0)
  end as share_of_voice,
  -- Denominador da disputa inteira. "34% da conversa" entre 6 monitorados numa
  -- câmara de 800 candidatos precisa dizer 800, ou a frase mente por omissão.
  -- NULL = a tela omite a frase, não inventa número (comment on 0006).
  c.total_candidatos_disputa
from agregado g
cross join campanha c;

comment on view v_share_of_voice is
  'Fatia de interacao (curtidas + comentarios, 7 dias) dentro da mesma rede e da '
  'mesma faixa de porte. share_of_voice NULL sempre que a comparacao nao existe: '
  'sem medicao, sem seguidor medido, ou sozinho na faixa. motivo_sem_share diz '
  'qual dos tres. Rede sem coleta NUNCA sai como fatia pequena (inv. 2, 7 e 12).';

comment on column v_share_of_voice.contas_fora_do_calculo is
  'Quantas contas ATIVAS da rede ficaram fora do denominador. Conta que some do '
  'denominador infla a fatia de todo mundo — a mentira da invariante 9 aplicada ao '
  'ranking. A tela e obrigada a mostrar este numero junto da fatia.';

-- --------------------------------------------------------- rendimento por formato
--
-- Mediana de interação por post, por conta, por rede, por formato.
--
-- Por conta: comparar formato entre contas de portes diferentes é a invariante 12
-- por outro caminho. Por rede: ver o cabeçalho — 'video' significa coisas opostas
-- no TikTok e no YouTube.
--
-- Mediana, não média: uma campanha publica 4 ou 5 posts de um formato por semana e
-- um viral leva a média sozinho. A mediana responde "o que este formato costuma
-- render", que é a pergunta que a equipe de conteúdo consegue agir.
--
-- Janela de 90 dias porque 7 dias não dão amostra para mediana nenhuma. Post com
-- mais de 30 dias tem coleta congelada (coleta em camadas), então a última medição
-- dele é o valor final — exatamente o que se quer para "quanto rendeu".
--
-- formatos_na_rede conta só formato conhecido, e é o que faz o bloco não renderizar
-- onde não há comparação. O TikTok cai fora sozinho por ter um formato único; não
-- há `if network = 'tiktok'` em lugar nenhum, e não deve haver — se amanhã o
-- coletor do TikTok distinguir foto de vídeo, o bloco passa a renderizar sem
-- ninguém tocar em nada.
create view v_rendimento_por_formato with (security_invoker = true) as
with medido as (
  select
    p.account_id,
    p.network,
    p.format,
    l.likes + coalesce(l.comments, 0) as interacoes
  from posts p
  join v_post_latest l on l.post_id = p.id
  where l.likes is not null
    and p.published_at > now() - interval '90 days'
),
por_formato as (
  select
    account_id,
    network,
    -- format NULL sobrevive como grupo próprio: o `group by` não junta NULL com
    -- 'video'. Post sem formato identificado é uma linha visível, nunca um post
    -- somado a um formato que ele talvez não tenha.
    format,
    count(*)                                                as n,
    percentile_cont(0.5) within group (order by interacoes)  as mediana_interacoes,
    max(interacoes)                                          as melhor_post
  from medido
  group by account_id, network, format
)
select
  f.account_id,
  f.network,
  f.format,
  f.n,
  f.mediana_interacoes,
  f.melhor_post,
  count(*) filter (where f.format is not null)
    over (partition by f.account_id, f.network) as formatos_na_rede,
  sum(f.n)
    over (partition by f.account_id, f.network) as posts_na_rede
from por_formato f;

comment on view v_rendimento_por_formato is
  'Mediana de interacao por post, por conta, por rede e por formato, 90 dias. '
  'Agrupa por rede porque `format` e derivado da rede, nao medido: reel x short e '
  'Instagram x YouTube, e `video` e um TikTok de 45s no TikTok e um video longo no '
  'YouTube. formatos_na_rede < 2 significa que nao ha comparacao e o bloco nao '
  'renderiza — e como o TikTok, de formato unico, cai fora sem regra escrita.';

comment on column v_rendimento_por_formato.n is
  'Tamanho da amostra da mediana. Vai na tela SEMPRE junto do numero: mediana de '
  '3 posts e uma opiniao, nao uma medida (inv. 7).';

grant select on v_share_of_voice         to authenticated;
grant select on v_rendimento_por_formato to authenticated;

commit;
