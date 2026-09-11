-- Migração 0020: nenhum acesso sem sessão (inv. 8) — no repositório como no banco.
--
-- A 0004 fechou tudo para `anon`. Depois, a 0017 e a 0018 reabriram: leitura (e, na
-- 0017, escrita) de account_tactical_guidance, e leitura de unidades_geograficas,
-- votos_historicos e v_regional_quadrants. O banco de produção desta campanha já nega
-- tudo isso ao anon — verificado em 11/09/2026 com a chave anônima: 42501 em leitura,
-- escrita e RPC. Foi fechado direto no banco e nunca voltou para cá.
--
-- Por que importa: cada campanha ganha um projeto Supabase novo (inv. 11), montado a
-- partir DESTES arquivos. Sem esta migração, o banco do próximo cliente nasceria com as
-- diretrizes táticas legíveis por qualquer um que abrisse o código da página.
--
-- Aplicar no banco atual não muda nada: ele já está assim.

begin;

revoke all on account_tactical_guidance from anon;
drop policy if exists leitura_publica_taticas on account_tactical_guidance;
drop policy if exists leitura_autenticada on account_tactical_guidance;
create policy leitura_autenticada on account_tactical_guidance
  for select to authenticated using (true);

do $$
begin
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'unidades_geograficas') then
    revoke all on unidades_geograficas from anon;
    drop policy if exists leitura_publica_unidades on unidades_geograficas;
    drop policy if exists leitura_autenticada on unidades_geograficas;
    create policy leitura_autenticada on unidades_geograficas
      for select to authenticated using (true);
  end if;

  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'votos_historicos') then
    revoke all on votos_historicos from anon;
    drop policy if exists leitura_publica_votos on votos_historicos;
    drop policy if exists leitura_autenticada on votos_historicos;
    create policy leitura_autenticada on votos_historicos
      for select to authenticated using (true);
  end if;

  if exists (select 1 from pg_views where schemaname = 'public' and viewname = 'v_regional_quadrants') then
    revoke all on v_regional_quadrants from anon;
  end if;
end $$;

commit;
