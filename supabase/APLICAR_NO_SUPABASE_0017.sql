-- ==============================================================================
-- MIGRAÇÃO 0017: DIRETRIZES TÁTICAS DE CONTA & SÍNTESE QUALITATIVA
-- Aplicar no SQL Editor do Supabase (zzifjkovmgnxfsmrjqbd)
-- ==============================================================================

begin;

create table if not exists account_tactical_guidance (
  id                  uuid primary key default gen_random_uuid(),
  account_id          uuid not null references monitored_accounts (id) on delete cascade,
  network             network not null,
  role                account_role not null,
  termometro          jsonb not null default '{}'::jsonb,
  temas               jsonb not null default '[]'::jsonb,
  diretriz_conteudo   text,
  diretriz_adversario text,
  model_used          text,
  updated_at          timestamptz not null default now(),
  unique (account_id)
);

comment on table account_tactical_guidance is
  'Síntese estratégica e diretrizes táticas de conteúdo por conta monitorada. '
  'Sem texto de eleitor (inv. 10): apenas dados analíticos agregados para a aba O que fazer.';

alter table account_tactical_guidance enable row level security;

drop policy if exists leitura_autenticada on account_tactical_guidance;
create policy leitura_autenticada on account_tactical_guidance
  for select to anon, authenticated using (true);

drop policy if exists escrita_autenticada on account_tactical_guidance;
create policy escrita_autenticada on account_tactical_guidance
  for all to anon, authenticated using (true) with check (true);

grant select, insert, update on account_tactical_guidance to anon, authenticated;

commit;

-- Verificação
select count(*) as total_guidance from account_tactical_guidance;
