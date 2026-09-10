-- Migração 0014: editar, arquivar e reconciliar candidatos.
--
-- O painel sabia criar e pausar candidato. Não sabia corrigir um @ digitado
-- errado, não sabia tirar da tela um rival que caiu, e a sincronização do TSE
-- sobrescrevia qualquer correção humana em silêncio. Esta migração abre os três
-- caminhos sem abrir mão de nenhuma invariante.

begin;

-- ---------------------------------------------------------------- arquivar

-- Arquivar é a invariante 9 aplicada à conta inteira. Post que some congela a
-- série; candidato que sai da disputa também. A alternativa — apagar — faria a
-- semana em que um rival forte é removido melhorar sozinha, que é exatamente a
-- mentira mais cara que este sistema pode contar.
--
-- Por que uma coluna nova e não reaproveitar `active`: são afirmações
-- diferentes. `active = false` é "pausei a coleta, volto depois"; arquivado é
-- "esta candidatura acabou". A vitrine esconde o arquivado; o histórico continua
-- somando até a data aqui registrada.
alter table monitored_accounts
  add column if not exists arquivado_em timestamptz;

comment on column monitored_accounts.arquivado_em is
  'Quando a candidatura saiu do acompanhamento. Series ja coletadas continuam '
  'valendo ate esta data. Nulo = ativa. Nunca apagar conta com medicao (inv. 1 e 9).';

create index if not exists idx_accounts_vigentes on monitored_accounts (id)
  where arquivado_em is null;

-- ---------------------------------------------------------------- origem do dado

-- Retrato do que o TSE entregou na última sincronização. É o que permite
-- distinguir "este partido veio do TSE e o TSE mudou de ideia" de "este partido
-- foi digitado por uma pessoa e o TSE discorda dela". Sem isso, ou o coletor
-- sobrescreve correção humana em silêncio, ou pergunta sobre campo que ninguém
-- tocou — e as duas coisas gastam a confiança do operador.
--
-- É a coluna `source` da invariante 3 aplicada ao cadastro: o dado declara de
-- onde veio. Guardado como jsonb e não como cinco colunas porque a comparação é
-- sempre campo a campo contra o retrato inteiro, nunca por coluna isolada.
alter table monitored_accounts
  add column if not exists tse_snapshot jsonb;

comment on column monitored_accounts.tse_snapshot is
  'Ultimo retrato entregue pelo TSE (partido, numero_urna, nome_urna, sq_candidato). '
  'Campo cujo valor atual difere daqui foi editado por humano: o coletor pergunta '
  'antes de sobrescrever, em vez de apagar a correcao calado.';

-- ---------------------------------------------------------------- apagar, mas só o lixo

-- Delete estreito de propósito. A condição não é decoração: é o que garante que
-- "remover" só apaga cadastro que nunca virou medição — erro de digitação, não
-- história. Qualquer conta com um único ponto coletado é recusada pelo banco,
-- não pela tela. Regra na tela é sugestão; regra aqui é garantia.
--
-- As chaves estrangeiras de posts/account_metrics já recusariam o delete por
-- falta de `on delete cascade`. Esta policy existe para que a recusa venha como
-- "não é permitido" e não como erro de integridade referencial vazando na tela.
drop policy if exists cadastro_apaga_sem_medicao on monitored_accounts;
create policy cadastro_apaga_sem_medicao on monitored_accounts
  for delete to authenticated
  using (
    not exists (select 1 from posts           p where p.account_id = monitored_accounts.id)
    and not exists (select 1 from account_metrics m where m.account_id = monitored_accounts.id)
    and not exists (select 1 from post_geo_signals g where g.account_id = monitored_accounts.id)
  );

-- ---------------------------------------------------------------- alerta de situação

-- Situação de candidatura é fato jurídico, não opinião do operador: o TSE sempre
-- vence e nunca pergunta. Mas a queda de um rival muda o denominador da disputa
-- e é a notícia mais vendável que este painel produz — atualizar calado seria
-- deixar o operador descobrir por acaso.
--
-- Gatilho e não código no coletor porque a situação também chega por outros
-- caminhos (carga manual, correção na tela). Alerta preso ao coletor só dispara
-- quando o coletor roda.
create or replace function alerta_mudanca_de_situacao() returns trigger
language plpgsql as $$
begin
  if new.situacao_candidatura is distinct from old.situacao_candidatura then
    insert into alert_outbox (network, kind, message)
    values (
      new.network,
      'situacao_candidatura',
      coalesce(new.display_name, new.handle)
        || ': situacao mudou de ' || coalesce(old.situacao_candidatura, 'desconhecida')
        || ' para ' || coalesce(new.situacao_candidatura, 'desconhecida') || '.'
    );
  end if;
  return new;
end $$;

drop trigger if exists trg_alerta_situacao on monitored_accounts;
create trigger trg_alerta_situacao
  after update of situacao_candidatura on monitored_accounts
  for each row execute function alerta_mudanca_de_situacao();

-- ---------------------------------------------------------------- peso da conta

-- Quanto histórico existe atrás de cada conta. A tela precisa disto para duas
-- decisões que não pode errar: se "remover" apaga ou arquiva, e o que dizer na
-- confirmação de troca de @ — "esta conta tem 412 medições desde 12/03" é um
-- aviso; "tem certeza?" não é aviso nenhum, é um botão a mais para clicar.
--
-- Uma view e não uma contagem no navegador: contar no cliente exigiria baixar
-- as medições todas para descobrir que existem.
-- security_invoker: a view respeita a RLS de quem consulta, nunca a de quem criou.
create or replace view v_conta_volume with (security_invoker = true) as
select
  a.id as account_id,
  (select count(*) from post_metrics pm
     join posts p on p.id = pm.post_id where p.account_id = a.id)
   + (select count(*) from account_metrics am where am.account_id = a.id) as medicoes,
  least(
    (select min(p.published_at) from posts p where p.account_id = a.id),
    (select min(am.collected_at) from account_metrics am where am.account_id = a.id)
  ) as desde
from monitored_accounts a;

grant select on v_conta_volume to authenticated;

comment on view v_conta_volume is
  'Volume de medicao por conta. A tela usa para decidir entre apagar e arquivar '
  'e para nomear o que esta em jogo antes de trocar um @ (inv. 1 e 9).';

commit;
