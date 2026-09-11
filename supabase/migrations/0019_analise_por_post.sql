-- Migração 0019: análise tática por post.
--
-- O botão "Análise tática & como agir" lê os comentários do próprio post e pede a
-- análise ao modelo. Até aqui o resultado vivia na memória da função serverless, que
-- o Vercel apaga sozinho: duas pessoas clicando no mesmo post recebiam análises
-- diferentes, e o mesmo post pagava busca de comentário e modelo de novo.
--
-- Inv. 10: esta tabela guarda o RESULTADO da análise (contagens, temas, orientação),
-- nunca texto de eleitor. A instrução do modelo proíbe citar trecho literal.
--
-- Uma linha por análise, nunca atualizada: a mais nova de (post_id, modo) é a que
-- vale, e as anteriores ficam como histórico do que o comitê viu e quando.

begin;

create table if not exists post_analise_ia (
  id                       uuid primary key default gen_random_uuid(),
  post_id                  uuid        not null references posts (id),
  modo                     text        not null check (modo in ('post', 'ataque')),
  analise                  jsonb       not null,
  comentarios_lidos        int         not null check (comentarios_lidos > 0),
  comentarios_coletados_em timestamptz not null,
  modelo                   text        not null,
  gerado_em                timestamptz not null default now()
);

create index if not exists idx_post_analise_ia_recente
  on post_analise_ia (post_id, modo, gerado_em desc);

comment on table post_analise_ia is
  'Resultado da analise tatica por post (botao Analise tatica & como agir). Sem texto '
  'de eleitor (inv. 10). Append-only: a linha mais nova de (post_id, modo) e a vigente.';

-- Inv. 8: leitura só com sessão. Escrita só pela rota do servidor (service_role, que
-- ignora RLS) — nenhuma policy de escrita para anon ou authenticated.
alter table post_analise_ia enable row level security;

drop policy if exists leitura_autenticada on post_analise_ia;
create policy leitura_autenticada on post_analise_ia
  for select to authenticated using (true);

grant select on post_analise_ia to authenticated;

commit;
