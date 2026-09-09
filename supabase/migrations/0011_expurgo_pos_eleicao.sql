-- Fase 4 — expurgo pós-eleição.
--
-- Retenção prometida no CLAUDE.md: dado pessoal expurgado 90 dias depois da
-- eleição (02/01/2027 na instalação de demonstração), agregados anonimizados
-- preservados. Isto aqui é o que transforma essa frase em comportamento.
--
-- A data NÃO está fixa no código: vem de `campanha.data_1_turno`. Instalação de
-- vereador em outro ano teria a data errada se ela morasse aqui, e retenção com
-- data errada é a pior espécie de promessa cumprida.
--
-- O que sai:
--   comment_queue  — apagada inteira (é a única tabela com texto de eleitor)
--   comments       — author_hash vira constante, url vira NULL
--   mentions       — idem
--
-- O que fica, de propósito: comment_analysis, post_metrics, account_metrics e a
-- contagem de comentários por post. São agregados sem pessoa dentro, e são o
-- histórico que a campanha pagou para ter. Apagar medição violaria a invariante 1.

begin;

create or replace function expurgar_dados_pessoais(forcar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  corte       date;
  fila        int := 0;
  comentarios int := 0;
  mencoes     int := 0;
begin
  select data_1_turno + 90 into corte from campanha limit 1;

  if corte is null then
    -- Sem data de eleição declarada não existe marco de retenção. Não inventamos
    -- um: devolvemos o motivo e não tocamos em nada.
    return jsonb_build_object(
      'executado', false,
      'motivo', 'campanha.data_1_turno nao declarada'
    );
  end if;

  if not forcar and now() < corte::timestamptz then
    return jsonb_build_object(
      'executado', false,
      'motivo', 'antes do marco de retencao',
      'expurgo_em', corte
    );
  end if;

  -- inv. 10 levada ao fim: nenhuma linha de texto sobra, nem a que ainda não venceu.
  delete from comment_queue;
  get diagnostics fila = row_count;

  -- Anonimização em vez de exclusão: apagar a linha apagaria em cascata a análise
  -- (comment_analysis referencia comment_id), e com ela o histórico agregado, que
  -- não tem pessoa nenhuma dentro.
  update comments
     set author_hash = 'expurgado',
         url         = null
   where author_hash <> 'expurgado';
  get diagnostics comentarios = row_count;

  update mentions
     set author_hash = 'expurgado',
         url         = null
   where author_hash <> 'expurgado';
  get diagnostics mencoes = row_count;

  return jsonb_build_object(
    'executado', true,
    'corte', corte,
    'fila_apagada', fila,
    'comentarios_anonimizados', comentarios,
    'mencoes_anonimizadas', mencoes
  );
end;
$$;

comment on function expurgar_dados_pessoais is
  'Expurgo de dado pessoal 90 dias apos campanha.data_1_turno. Apaga a fila de '
  'texto e anonimiza autor e URL de comentarios e mencoes; medicao e analise '
  'agregada permanecem. Roda diariamente e nao faz nada antes do marco.';

-- Diário, de madrugada. Roda todo dia e não faz nada até o marco chegar: agendar
-- para uma data única exigiria alguém lembrar de criar o agendamento em 2027, e
-- "alguém lembra" não é mecanismo.
select cron.schedule(
  'expurgo-pos-eleicao',
  '40 3 * * *',
  $$ select expurgar_dados_pessoais(); $$
);

commit;
