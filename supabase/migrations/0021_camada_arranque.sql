-- Fase 2 — camada de arranque para Instagram e TikTok (§ 13 da spec).
--
-- O problema. A coleta de Instagram e TikTok era uma por dia, feita por dois
-- agendamentos criados à mão dentro da Apify. Dois defeitos nisso:
--
--   1. A lista de contas ficava escrita no agendamento. Cadastrar uma conta nova
--      no painel não a colocava na coleta agendada, e ninguém seria avisado: a
--      conta simplesmente não teria série, e "sem dados" na tela pareceria a
--      conta não ter movimento.
--   2. Uma medição por dia não desenha curva. A migração 0010 criou
--      v_post_arranque para medir as 6 primeiras horas de um post — a única
--      informação deste sistema que chega antes de a semana fechar — e ela vinha
--      vazia para Instagram e TikTok, porque nenhuma medição caía nessa janela.
--
-- A correção: quem dispara passa a ser a Edge Function dispatch-apify, que lê as
-- contas do banco a cada execução, e quem agenda passa a ser o pg_cron — o mesmo
-- que agenda o YouTube desde a 0002. O § 2.5 da spec ("quem agenda é a Apify")
-- continua valendo no que importa: nenhum servidor nosso faz scraping. A função
-- só dispara o ator e devolve em ~1s; quem raspa é a Apify e quem grava é o
-- webhook ingest-apify.
--
-- POR QUE 3 COLETAS POR DIA E NÃO DE HORA EM HORA, como diz a tabela do § 13.
-- Porque o § 13 escreveu a frequência sem a conta do custo, e a conta não fecha.
-- Medido em 15/09/2026 na conta real: cada disparo custa ~USD 0,013–0,032 no
-- Instagram e ~USD 0,024 no TikTok — ~USD 0,04 por ciclo das duas redes. O custo
-- é dominado por tempo de máquina, não por número de posts, então pedir 3 posts
-- em vez de 12 quase não barateia. De hora em hora seriam 720 ciclos/mês, ~USD 29
-- — seis vezes o crédito gratuito de USD 5, que é teto físico e não preferência,
-- porque não há cartão cadastrado.
--
--   1 varredura/dia + 2 arranques/dia ≈ USD 3,20/mês, sobrando ~USD 1,80 para os
--   disparos manuais do botão do painel e para a coleta de comentários.
--
-- Cada horário a mais custa ~USD 1,20/mês. Para acrescentar um, some uma linha em
-- cron.schedule abaixo — e saiba que está comprando frequência com o orçamento
-- que hoje paga os adversários.

begin;

-- ---------------------------------------------------------------- corpo no gatilho

-- A 0002 criava trigger_edge_function(fn) sem corpo. O disparo precisa dizer em
-- que modo roda, então o corpo vira parâmetro. Precisa de drop antes do create:
-- deixar as duas versões conviverem tornaria trigger_edge_function('x') ambíguo,
-- e o agendamento do YouTube quebraria calado na próxima execução.
drop function if exists trigger_edge_function(text);

create or replace function trigger_edge_function(fn text, corpo jsonb default '{}'::jsonb)
returns bigint
language plpgsql
security definer
set search_path = public, vault, extensions
as $$
declare
  url text;
  key text;
begin
  select decrypted_secret into url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into key from vault.decrypted_secrets where name = 'service_role_key';

  if url is null or key is null then
    raise exception 'segredos project_url / service_role_key ausentes no Vault';
  end if;

  return net.http_post(
    url     := url || '/functions/v1/' || fn,
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || key
    ),
    body    := corpo,
    -- Timeout generoso: a chamada leva ~2s, mas API lenta nao pode virar falha
    -- fantasma. Falha de verdade a propria funcao registra em collection_runs.
    timeout_milliseconds := 30000
  );
end;
$$;

comment on function trigger_edge_function is
  'Dispara uma Edge Function pelo pg_cron, com corpo opcional. Le a URL e a chave '
  'do Vault: nenhuma credencial fica no codigo desta migracao nem chega ao navegador.';

-- ---------------------------------------------------------------- agendamentos

-- Horarios em UTC (inv. 4). America/Sao_Paulo e UTC-3 e nao tem mais horario de
-- verao desde 2019, entao a conversao e fixa e nao precisa de tabela de fuso.

-- Varredura do dia: todas as contas do estagio de orcamento, 12 posts cada.
-- 09:00 UTC = 06:00 em Brasilia, o mesmo horario do agendamento antigo da Apify.
select cron.schedule(
  'coleta-social-completa',
  '0 9 * * *',
  $$ select trigger_edge_function('dispatch-apify', '{"modo":"completo"}'::jsonb); $$
);

-- Arranque: so contas proprias que tenham post com menos de 24h, 3 posts cada.
-- Em dia sem publicacao nova a funcao nao dispara nada e nao custa nada.
-- 15:00 e 20:00 UTC = 12:00 e 17:00 em Brasilia. Com a varredura das 06:00, um
-- post publicado de manha e medido 3 vezes no mesmo dia, e duas dessas medicoes
-- caem dentro da janela de 6 horas que a v_post_arranque (0010) precisa para
-- deixar de vir vazia.
select cron.schedule(
  'coleta-social-arranque-meio-dia',
  '0 15 * * *',
  $$ select trigger_edge_function('dispatch-apify', '{"modo":"arranque"}'::jsonb); $$
);

select cron.schedule(
  'coleta-social-arranque-tarde',
  '0 20 * * *',
  $$ select trigger_edge_function('dispatch-apify', '{"modo":"arranque"}'::jsonb); $$
);

commit;

-- ---------------------------------------------------------------- depois de aplicar
--
-- Passo manual, uma vez, na conta da Apify: APAGAR os agendamentos
-- 'monitor-instagram-diario' e 'monitor-tiktok-diario'. Se ficarem ligados, a
-- coleta roda duas vezes por dia — uma pelo pg_cron e outra por eles — e paga
-- duas vezes pela mesma medicao, que o ingest-apify vai descartar por
-- idempotencia (inv. 6). Dinheiro gasto para gravar nada.
--
-- Os webhooks da Apify NAO precisam mudar: eles estao presos ao ator, nao ao
-- agendamento, entao qualquer execucao destes dois atores continua caindo no
-- ingest-apify.
--
-- Efeito colateral aceito: com os agendamentos apagados, a variavel
-- APIFY_SCHEDULE_IDS do ingest-apify deixa de ter o que desligar aos 100% do
-- teto. A trava nao se perde — ela melhora de lugar: o dispatch-apify consulta
-- budget_stage() ANTES de disparar, entao o gasto deixa de acontecer em vez de
-- ser interrompido depois de ja ter saido do credito.
