-- Fase 0 — Endurecimento. Corrige duas falhas encontradas na verificação da 0001.
--
-- FALHA 1: o `revoke update, delete` da 0001 NÃO torna a medição append-only.
--   No Postgres o dono da tabela ignora revoke — ownership implica todos os
--   privilégios. Qualquer pessoa no SQL Editor roda como `postgres` e reescreve
--   medição à vontade. Contra quem usa a aplicação o revoke funciona; contra o
--   dono, é só convenção. E a invariante 1 é a mais importante do projeto.
--
-- FALHA 2: o papel `anon` tinha permissão de leitura em 14 objetos. O RLS
--   bloqueava as linhas, então não vazava nada — mas a invariante 8 diz que sem
--   sessão o banco não responde, e ele respondia lista vazia. Uma camada de
--   defesa a menos: bastaria alguém criar uma política permissiva por engano.

begin;

-- ------------------------------------------------- invariante 1, de verdade

create or replace function impede_reescrita_de_medicao()
returns trigger
language plpgsql
as $$
begin
  raise exception
    'Medicao e append-only (invariante 1). % em % foi recusado.',
    tg_op, tg_table_name
    using hint =
      'Medicao nunca e corrigida: colete de novo. Se houver motivo real para '
      'alterar historico, o trigger precisa ser removido explicitamente — e '
      'isso deve ser uma decisao consciente, registrada, nunca um efeito colateral.';
end;
$$;

create trigger post_metrics_append_only
  before update or delete on post_metrics
  for each row execute function impede_reescrita_de_medicao();

create trigger account_metrics_append_only
  before update or delete on account_metrics
  for each row execute function impede_reescrita_de_medicao();

-- O trigger vale para TODO MUNDO, inclusive o dono e o service_role. E de
-- proposito: o coletor nao tem motivo nenhum para reescrever medicao, e se um
-- bug meu tentar, o banco recusa em vez de corromper a curva em silencio.

-- ------------------------------------------------- invariante 8, de verdade

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;

-- Tabela criada no futuro nao pode nascer legivel para anon.
alter default privileges in schema public revoke all on tables from anon;

-- O `authenticated` mantem a leitura: e por ele que o painel funciona, e o RLS
-- continua sendo quem decide quais linhas ele ve. O `anon` agora recebe
-- "permission denied" em vez de lista vazia — que e a diferenca entre "voce nao
-- pode perguntar" e "nao ha nada aqui".

commit;
