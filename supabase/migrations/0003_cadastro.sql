-- Fase 0 — Permissão de escrita para o painel de cadastro.
--
-- A 0001 liberou apenas leitura para quem está logado. O painel de cadastro
-- precisa escrever, e só numa tabela: monitored_accounts. Nenhuma outra ganha
-- escrita pelo navegador — medição continua entrando apenas pelo coletor, que
-- roda com service_role.

begin;

create policy cadastro_insere on monitored_accounts
  for insert to authenticated
  with check (true);

create policy cadastro_edita on monitored_accounts
  for update to authenticated
  using (true)
  with check (true);

-- Nao existe policy de DELETE, de proposito.
--
-- Apagar uma conta monitorada apagaria o unico caminho ate a serie historica
-- dela: os posts referenciam monitored_accounts por chave estrangeira, e as
-- medicoes referenciam os posts. Na pratica o banco recusaria o DELETE — mas
-- "recusado por erro de chave estrangeira" e uma mensagem que nao explica nada
-- para quem opera.
--
-- Parar de monitorar e active = false. A conta some das coletas e das telas, e
-- a serie que ja foi medida continua existindo. E a mesma logica do removed_at
-- dos posts (invariante 9): a gente para de olhar, nunca apaga o que ja viu.
comment on table monitored_accounts is
  'Contas monitoradas. Para parar de monitorar use active = false; nao existe '
  'DELETE por policy, porque apagar a conta romperia a serie historica dela.';

commit;
