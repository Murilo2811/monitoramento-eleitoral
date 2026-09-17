-- Migração 0022: Lista de Operadores e Blindagem de Escrita via RLS (Achado N1 da Auditoria)
--
-- Conforme auditoria docs/auditoria-seguranca-2026-09-17.md (Achado N1 e Seção 3):
-- 1. Cria a tabela `operadores` e a função `eh_operador()` (SECURITY DEFINER).
-- 2. Restringe INSERT, UPDATE e DELETE em `monitored_accounts` para apenas operadores (eh_operador()).
-- 3. Restringe UPDATE em `campanha` para apenas operadores (eh_operador()).
-- 4. Restringe SELECT em `comment_queue` para apenas operadores (LGPD / Invariante 10:
--    prospects com conta de demonstração não leem texto pessoal de eleitor).

begin;

-- Garante existência da função auth.jwt() para ambientes de teste e replicação
create schema if not exists auth;

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;

-- ---------------------------------------------------------------- Tabela de Operadores
create table if not exists operadores (
  email text primary key,
  created_at timestamptz not null default now()
);

alter table operadores enable row level security;
revoke all on operadores from anon, public;
grant select on operadores to authenticated;
grant all on operadores to service_role;

-- Garante que authenticated tem privilégio na tabela para o RLS poder avaliar a política
grant select, insert, update, delete on monitored_accounts to authenticated;
grant select, update on campanha to authenticated;
grant select on comment_queue to authenticated;

drop policy if exists leitura_operadores on operadores;
create policy leitura_operadores on operadores
  for select to authenticated
  using (true);

-- Seed de operadores iniciais conhecidos da campanha
insert into operadores (email)
values ('mufernandes2811@gmail.com')
on conflict (email) do nothing;

comment on table operadores is
  'Lista de e-mails com permissão de operador da campanha. Utilizada pelo RLS do banco para blindar escritas.';

-- ---------------------------------------------------------------- Função eh_operador
create or replace function eh_operador()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from operadores
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

comment on function eh_operador is
  'Verifica se o usuário autenticado na sessão atual (JWT) pertence à lista de operadores da campanha.';

-- ---------------------------------------------------------------- Blindagem monitored_accounts
drop policy if exists cadastro_insere on monitored_accounts;
create policy cadastro_insere on monitored_accounts
  for insert to authenticated
  with check (eh_operador());

drop policy if exists cadastro_edita on monitored_accounts;
create policy cadastro_edita on monitored_accounts
  for update to authenticated
  using (eh_operador())
  with check (eh_operador());

drop policy if exists cadastro_apaga_sem_medicao on monitored_accounts;
create policy cadastro_apaga_sem_medicao on monitored_accounts
  for delete to authenticated
  using (
    eh_operador()
    and not exists (select 1 from posts           p where p.account_id = monitored_accounts.id)
    and not exists (select 1 from account_metrics m where m.account_id = monitored_accounts.id)
    and not exists (select 1 from post_geo_signals g where g.account_id = monitored_accounts.id)
  );

-- ---------------------------------------------------------------- Blindagem campanha
drop policy if exists campanha_edita on campanha;
create policy campanha_edita on campanha
  for update to authenticated
  using (eh_operador())
  with check (eh_operador());

-- ---------------------------------------------------------------- Blindagem comment_queue (LGPD / Inv. 10)
drop policy if exists leitura_comment_queue on comment_queue;
create policy leitura_comment_queue on comment_queue
  for select to authenticated
  using (eh_operador());

commit;
