-- Migração 0018: Reforço de Segurança, RLS e Revogação de Permissões Críticas
--
-- Conforme auditoria docs/auditoria-seguranca-2026-09-11.md:
-- 1. Corrige A2: restringe account_tactical_guidance apenas para authenticated (leitura)
--    e revoga escrita do cliente.
-- 2. Corrige C1 / Invariante 10: restringe comment_queue para anon e garante acesso
--    apenas para authenticated (leitura segura no War Room).
-- 3. Corrige A3: revoga permissões de execução em funções sensíveis SECURITY DEFINER
--    para usuários anônimos e comuns.

begin;

-- ====================================================================
-- 1. account_tactical_guidance: Fechar escrita direta e manter leitura segura
-- ====================================================================
alter table if exists account_tactical_guidance enable row level security;

drop policy if exists escrita_autenticada on account_tactical_guidance;
drop policy if exists leitura_autenticada on account_tactical_guidance;
drop policy if exists leitura_publica_taticas on account_tactical_guidance;

create policy leitura_publica_taticas on account_tactical_guidance
  for select to authenticated, anon using (true);

revoke insert, update, delete on account_tactical_guidance from anon, authenticated, public;
grant select on account_tactical_guidance to authenticated, anon;
grant all on account_tactical_guidance to service_role;

-- ====================================================================
-- 2. comment_queue: Restrição de privacidade (LGPD / Invariante 10)
-- ====================================================================
alter table if exists comment_queue enable row level security;

revoke all on comment_queue from anon, public;
grant select on comment_queue to authenticated;
grant all on comment_queue to service_role;

drop policy if exists leitura_comment_queue on comment_queue;
create policy leitura_comment_queue on comment_queue
  for select to authenticated using (true);

-- ====================================================================
-- 3. Funções administrativas sensíveis: Revogação de execução pública
-- ====================================================================
do $$
begin
  if exists (select 1 from pg_proc where proname = 'trigger_edge_function') then
    revoke execute on function trigger_edge_function(text) from public, anon, authenticated;
    grant execute on function trigger_edge_function(text) to service_role;
  end if;

  if exists (select 1 from pg_proc where proname = 'registrar_gasto') then
    revoke execute on function registrar_gasto(numeric) from public, anon, authenticated;
    grant execute on function registrar_gasto(numeric) to service_role;
  end if;

  if exists (select 1 from pg_proc where proname = 'detectar_falhas_e_enfileirar') then
    revoke execute on function detectar_falhas_e_enfileirar() from public, anon, authenticated;
    grant execute on function detectar_falhas_e_enfileirar() to service_role;
  end if;

  if exists (select 1 from pg_proc where proname = 'expurgar_dados_pessoais') then
    revoke execute on function expurgar_dados_pessoais(boolean) from public, anon, authenticated;
    grant execute on function expurgar_dados_pessoais(boolean) to service_role;
  end if;
end $$;

-- Previne que novas funções no schema public nasçam executáveis por anon/public por padrão
alter default privileges in schema public revoke execute on functions from public, anon;

-- ====================================================================
-- 4. Dados Geográficos Públicos (TSE / IBGE): Acesso para leitura
-- ====================================================================
do $$
begin
  if exists (select 1 from pg_tables where tablename = 'unidades_geograficas') then
    grant select on table unidades_geograficas to authenticated, anon;
    drop policy if exists leitura_autenticada on unidades_geograficas;
    drop policy if exists leitura_publica_unidades on unidades_geograficas;
    create policy leitura_publica_unidades on unidades_geograficas
      for select to authenticated, anon using (true);
  end if;

  if exists (select 1 from pg_tables where tablename = 'votos_historicos') then
    grant select on table votos_historicos to authenticated, anon;
    drop policy if exists leitura_autenticada on votos_historicos;
    drop policy if exists leitura_publica_votos on votos_historicos;
    create policy leitura_publica_votos on votos_historicos
      for select to authenticated, anon using (true);
  end if;

  if exists (select 1 from pg_views where viewname = 'v_regional_quadrants') then
    grant select on v_regional_quadrants to authenticated, anon;
  end if;
end $$;

commit;
