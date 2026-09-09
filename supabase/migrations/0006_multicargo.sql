-- Fase 0 — Generalização para qualquer cargo, de presidente a vereador.
--
-- Nada aqui é multi-tenant. A invariante 11 continua de pé: um projeto Supabase
-- por campanha. O que muda é que a instalação deixa de PRESUMIR "deputado
-- federal / UF" e passa a DECLARAR o que ela é.
--
-- Regra que guia o arquivo inteiro: cargo é etiqueta, não comportamento.
-- O sistema se calibra por escala observada (seguidores, volume de posts), que
-- ele mesmo mede. Um vereador de capital tem mais volume que um deputado do
-- Acre — cargo não prevê volume; volume prevê volume.
--
-- Invariante nova que este arquivo impõe:
--   inv. 12  comparação só entre contas comparáveis -> v_normalized_ranking.faixa
--            + taxa NULL abaixo do piso de denominador

begin;

-- ---------------------------------------------------------------- campanha

-- Linha única. O `check (id)` com default true é o truque padrão para "esta
-- tabela tem no máximo uma linha": só existe um valor possível de chave.
create table campanha (
  id                       boolean primary key default true check (id),
  candidato                text,
  cargo                    text,        -- texto livre de propósito: não governa nada.
  territorio               text,        -- 'Sorocaba/SP', 'São Paulo', 'Brasil'
  subdivisoes              text[] not null default '{}',
  data_1_turno             date,
  data_2_turno             date,        -- NULL quando o cargo não tem 2o turno
  total_candidatos_disputa int,
  atualizado_em            timestamptz not null default now()
);

comment on table campanha is
  'Configuracao da instalacao. UMA linha. Substitui as constantes que estavam '
  'espalhadas no codigo (data da eleicao, cargo, UF). Clonar o projeto para um '
  'cliente novo passa a ser editar esta linha, nao editar HTML.';

comment on column campanha.cargo is
  'Texto livre. NAO existe enum de cargo de proposito: cargo nao governa '
  'comportamento nenhum, so aparece na tela. Enum obrigaria migracao a cada '
  'cargo novo, para nada.';

comment on column campanha.subdivisoes is
  'Unidades geograficas ABAIXO do territorio, contra as quais o sinal dos '
  'comentarios e agregado. Vereador: bairros. Deputado: cidades/regioes. '
  'Presidente: as 27 UFs. Vazio = indicador geografico desligado.';

comment on column campanha.total_candidatos_disputa is
  'Quantos candidatos existem na disputa inteira. E o DENOMINADOR: "a frente de '
  '3 dos 5 pares" soa como posicao na disputa, e numa camara municipal com 800 '
  'candidatos nao e. NULL = a tela omite a frase, nao inventa numero.';

comment on column campanha.data_2_turno is
  'NULL quando o cargo nao tem 2o turno. O expurgo pos-eleicao deriva da ultima '
  'data preenchida. A quebra de comparacao no 2o turno (o conjunto de '
  'concorrentes muda de 10 para 2 no meio da serie) NAO esta tratada: divida '
  'conhecida, so importa para cliente que chegue la.';

insert into campanha (id) values (true);

-- ---------------------------------------------------------------- município

-- Vereador e prefeito disputam município, não UF. A coluna uf continua: um
-- município sem UF é ambíguo (há mais de vinte "Santa Luzia" no Brasil).
alter table monitored_accounts add column municipio text;

-- ---------------------------------------------------------------- saúde

-- Antes: percorria as CINCO redes do enum, inclusive X e Facebook, que nem
-- estão no MVP. Um cliente que só tem Instagram abria o painel e via quatro
-- redes sem coleta — painel com cara de quebrado no primeiro dia.
--
-- Rede sem conta cadastrada não é "sem dados" (invariante 7), é "não faz parte
-- desta campanha". São coisas diferentes e a tela precisa distingui-las.
drop view v_network_health;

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

comment on view v_network_health is
  'So as redes com ao menos uma conta ativa. Deriva do proprio dado: cadastrou '
  'um TikTok, a rede aparece sozinha. Zero configuracao.';

-- ---------------------------------------------------------------- inv. 12

-- A view antiga ordenava todo mundo junto por taxa. Correto na aritmética e
-- falso no mundo: um vereador com 800 seguidores e 320 curtidas de conhecidos
-- dá taxa 0,40; um deputado com 200 mil seguidores e 4.000 curtidas dá 0,02. O
-- painel diria que o vereador está 20x à frente. Em base minúscula a taxa
-- satura — 50 seguidores com 50 curtidas dá 1,0, o teto teórico, sem significar
-- nada.
--
-- A correção NÃO é na matemática (índice ajustado por porte é o "índice
-- ponderado" que a spec rejeitou, com outro nome, e ninguém não técnico
-- consegue auditar). É na APRESENTAÇÃO: quem entra na mesma barra que quem.
drop view v_normalized_ranking;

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
  -- Ordem de grandeza. Contas com faixas diferentes NUNCA dividem o mesmo
  -- ranking na tela: quem está fora da faixa da conta própria (tipicamente o
  -- 'lider') vira linha de referência rotulada, não páreo.
  floor(log(10, greatest(f.followers, 1)))::int as faixa,
  -- Piso de denominador. Abaixo disto a taxa é ruído, então não existe número:
  -- o painel mostra contagem absoluta e explica por quê. Preferimos a ausência
  -- honesta ao número impressionante (invariantes 7 e 12).
  f.followers >= 1000 as taxa_e_confiavel,
  case when f.followers >= 1000
       then w.likes::numeric / f.followers end                  as taxa_de_vaidade,
  case when f.followers >= 1000 and a.network = 'tiktok'
       then (w.shares + w.saves)::numeric / f.followers end     as taxa_de_mobilizacao,
  -- Instagram e YouTube não expõem compartilhamento público. Aproximamos por
  -- comentário, que é o sinal mais próximo de "custou algo para a pessoa".
  case when f.followers >= 1000 and a.network <> 'tiktok'
       then w.comments::numeric / f.followers end               as taxa_de_mobilizacao_aprox,
  a.network = 'tiktok'                                          as mobilizacao_e_completa
from monitored_accounts a
join latest_followers f on f.account_id = a.id
left join week w on w.account_id = a.id
where a.active;

comment on view v_normalized_ranking is
  'inv. 12: `faixa` (ordem de grandeza de seguidores) separa quem e comparavel '
  'de quem e referencia; `taxa_e_confiavel` = false suprime a taxa em base '
  'pequena. A view entrega o FATO; agrupar e rotular e trabalho da tela.';

-- ---------------------------------------------------------------- inv. 8

-- A v_regional_quadrants (0005) nasceu SEM security_invoker. Sem ele a view
-- roda com as permissoes de quem a criou e contorna o RLS das tabelas de baixo
-- — a mesma falha que a 0001 documentou e a 0004 corrigiu. Fechar a porta da
-- frente e deixar a janela aberta.
do $$
begin
  if to_regclass('public.v_regional_quadrants') is not null then
    alter view v_regional_quadrants set (security_invoker = true);
  end if;
end $$;

alter table campanha enable row level security;

create policy leitura_autenticada on campanha
  for select to authenticated using (true);

-- Escrita liberada pelo mesmo motivo do cadastro (0003): quem opera precisa
-- corrigir a data da eleição ou a lista de bairros sem abrir terminal.
create policy campanha_edita on campanha
  for update to authenticated using (true) with check (true);

commit;
