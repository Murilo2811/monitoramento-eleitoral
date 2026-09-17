-- 0023 — A fila de análise passa a conter só texto de eleitor do titular.
--
-- O PROBLEMA
--
-- A coleta de comentários do YouTube varria todos os posts medidos da rede, sem
-- olhar o `role` da conta. Resultado: comentário deixado no vídeo de um
-- adversário entrava na `comment_queue` e chegava até o painel, onde a seção
-- "Top 5 Comentários Mais Relevantes do Candidato" o apresentava como se fosse
-- da base do titular.
--
-- Três danos, em ordem de gravidade:
--
--   1. LGPD. A finalidade declarada deste sistema é análise agregada do
--      engajamento DESTA campanha. Texto escrito por eleitor no canal de outro
--      candidato não serve a essa finalidade, e a invariante 10 só tolera a
--      retenção porque ela é curta E necessária. Sem necessidade, a retenção
--      não tem base.
--   2. Verdade na tela. Uma cobrança feita a um adversário virava "cobrança da
--      base do candidato", com ação tática recomendada em cima. É a família de
--      erro da invariante 9: o número está certo, o sujeito é que é outro.
--   3. Custo. Queima cota da API do YouTube e, quando a chave de LLM entrar,
--      gastaria orçamento (`budget_ledger.cap_usd`) analisando eleitor alheio.
--
-- A porta de entrada já foi fechada em collect-youtube/index.ts, que agora só
-- enfileira posts de conta com role='proprio'. Esta migração limpa o que já
-- entrou — sem ela a tela continuaria errada até a fila vencer sozinha em 7
-- dias.
--
-- POR QUE ESTE DELETE NÃO FERE NENHUMA INVARIANTE
--
-- A `comment_queue` é a única tabela do esquema feita para ser apagada: é o
-- mecanismo da invariante 10, e o expurgo da 0002 já a apaga por vencimento.
-- Aqui o critério é procedência em vez de prazo.
--
-- Nenhuma medição se perde. As linhas correspondentes em `comments` — hash do
-- autor, URL, data, origem — ficam intactas, e `post_metrics` não é tocada. A
-- invariante 1 (medição nunca é sobrescrita) e a 9 (post removido congela a
-- série) seguem valendo: o que sai daqui é texto, não número.

begin;

delete from comment_queue q
using comments c, posts p, monitored_accounts a
where q.comment_id = c.id
  and c.post_id     = p.id
  and p.account_id  = a.id
  and a.role       <> 'proprio';

-- Órfã defensiva: fila cuja cadeia até a conta não fecha. Não dá para afirmar
-- que é do titular, e na dúvida sobre texto de eleitor a resposta é apagar.
delete from comment_queue q
where not exists (
  select 1
  from comments c
  join posts p              on p.id = c.post_id
  join monitored_accounts a on a.id = p.account_id
  where c.id = q.comment_id
);

commit;
