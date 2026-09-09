-- Fase 2 — agendamento do analisador de comentários e leitura da análise na tela.
--
-- A fila e a tabela de análise já existiam desde a 0001. O que faltava era alguém
-- consumindo a fila, e a tela conseguindo ler o resultado.

begin;

-- A cada 20 minutos. Lote de 25 por execução (analyze-comments/index.ts): com a
-- coleta de comentários rodando a cada 3h, isto esvazia a fila com folga e mantém
-- o custo do modelo previsível. Sem chave de LLM a função responde "não
-- configurado" e não gasta nada.
select cron.schedule(
  'analisar-comentarios',
  '*/20 * * * *',
  $$ select trigger_edge_function('analyze-comments'); $$
);

-- ---------------------------------------------------------------- leitura

-- Sentimento agregado por post, com o total de comentários analisados ao lado.
-- O total existe para a tela poder aplicar o piso do § 2.4: abaixo dele, não se
-- exibe percentual — 2 negativos em 2 analisados não são "100% negativo".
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
  'Sentimento agregado por post. `analisados` e obrigatorio na tela: percentual '
  'sobre amostra minuscula e numero convincente sem lastro.';

-- Comentário original a um clique (critério de aceite do dia 10): a tela precisa
-- da URL, e ela vive em `comments`. Texto não está lá nem podia estar (inv. 10).
do $$
begin
  if not exists (
    select 1 from pg_policies where tablename = 'comments' and policyname = 'leitura_autenticada'
  ) then
    create policy leitura_autenticada on comments for select to authenticated using (true);
  end if;
  if not exists (
    select 1 from pg_policies
    where tablename = 'comment_analysis' and policyname = 'leitura_autenticada'
  ) then
    create policy leitura_autenticada on comment_analysis for select to authenticated using (true);
  end if;
end $$;

-- A fila NÃO recebe política de leitura, de propósito: é a única tabela com texto
-- de eleitor, e nenhum navegador tem motivo para lê-la. Só a service_role, que
-- roda dentro da Edge Function, a alcança.

commit;
