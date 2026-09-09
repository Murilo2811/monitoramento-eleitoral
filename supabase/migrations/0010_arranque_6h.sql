-- Fase 2 — arranque das primeiras 6 horas.
--
-- Para que serve: post que vai bem começa a ir bem nas primeiras horas. Saber isso
-- no mesmo dia é o único sinal deste sistema que chega antes de a semana fechar, e
-- é o que permite repetir um acerto enquanto ele ainda está acontecendo.
--
-- Não é gráfico: é um número com o que comparar. A curva desenhada precisaria de
-- medição de hora em hora nas 6 primeiras horas, e o YouTube — a única rede ligada
-- hoje — coleta a cada 3 horas. Desenhar curva com 2 pontos e chamar de curva seria
-- dado convincente com lastro pequeno. Quando a Apify entrar (Instagram e TikTok
-- medem de hora em hora na camada mais nova), a coluna `medicoes` já diz se dá para
-- desenhar.

begin;

drop view if exists v_conta_arranque_mediano cascade;
drop view if exists v_post_arranque cascade;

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
  -- Só medição feita DENTRO das 6 primeiras horas. Medição posterior mede outra
  -- coisa: o total acumulado, que já é o que a galeria mostra.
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
  -- Horas de fato cobertas: com 1 medição a 40 minutos do post, "arranque de 6h"
  -- seria nome errado para o número. A tela mostra o que foi medido, não o rótulo.
  round((extract(epoch from (u.collected_at - u.published_at)) / 3600.0)::numeric, 1)
    as horas_cobertas,
  u.likes    as curtidas_arranque,
  u.comments as comentarios_arranque,
  u.views    as views_arranque
from ultima u
join contagem c on c.post_id = u.post_id;

comment on view v_post_arranque is
  'Ultima medicao feita dentro das 6 primeiras horas de cada post, com quantas '
  'medicoes existem nessa janela e quantas horas ela de fato cobre. Sem medicao na '
  'janela o post nao aparece aqui — e ausencia, nao zero.';

-- Mediana do arranque por conta: o número sozinho não diz nada. "450 curtidas em
-- 6h" é ótimo para quem faz 300 e ruim para quem faz 900, e a comparação tem de ser
-- com a própria conta — comparar arranque entre contas de portes diferentes é a
-- invariante 12 sendo violada por outro caminho.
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
  'Mediana do arranque da propria conta, base de comparacao do numero de 6h. '
  'Comparar arranque entre contas de portes diferentes viola a invariante 12.';

commit;
