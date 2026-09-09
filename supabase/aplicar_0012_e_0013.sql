-- ==============================================================================
-- CONSOLIDAÇÃO: MIGRAÇÕES 0012 E 0013
-- Monitor de Engajamento Eleitoral · Dados Oficiais TSE (DivulgaCandContas)
--
-- Conteúdo:
--   0012_foto_candidato.sql      (avatar_url em monitored_accounts)
--   0013_tse_campos_oficiais.sql (partido, numero_urna, situacao_candidatura, sq_candidato, nome_urna)
--
-- Instruções:
--   1. Abra o Supabase Dashboard -> SQL Editor
--   2. Cole este script e clique em RUN
-- ==============================================================================

begin;

-- 1. Foto do candidato (0012)
alter table monitored_accounts
  add column if not exists avatar_url text;

comment on column monitored_accounts.avatar_url is
  'URL pública ou local da foto do candidato (foto oficial de urna do TSE ou avatar de rede).';

-- 2. Campos Oficiais de Candidatura no TSE (0013)
alter table monitored_accounts
  add column if not exists numero_urna text,
  add column if not exists partido text,
  add column if not exists situacao_candidatura text not null default 'DEFERIDO',
  add column if not exists sq_candidato text,
  add column if not exists nome_urna text;

comment on column monitored_accounts.numero_urna is
  'Número eleitoral de urna (ex: 13, 22, 44...). Oficial do TSE.';

comment on column monitored_accounts.partido is
  'Sigla do partido ou federação partidária registrada no TSE.';

comment on column monitored_accounts.situacao_candidatura is
  'Situação da candidatura no TSE (ex: DEFERIDO, INDEFERIDO, AGUARDANDO JULGAMENTO, RENÚNCIA). Se não for DEFERIDO, o candidato recebe alerta e é excluído do denominador competitivo.';

comment on column monitored_accounts.sq_candidato is
  'Sequencial único do candidato no sistema DivulgaCand do TSE.';

comment on column monitored_accounts.nome_urna is
  'Nome de urna oficial (NM_URNA_CANDIDATO) registrado no TSE.';

-- 3. Campos Oficiais na tabela campanha
alter table campanha
  add column if not exists numero_urna text,
  add column if not exists partido text,
  add column if not exists situacao_candidatura text not null default 'DEFERIDO',
  add column if not exists sq_candidato text,
  add column if not exists nome_urna text;

comment on column campanha.numero_urna is
  'Número oficial de urna do candidato titular da campanha.';

comment on column campanha.partido is
  'Sigla do partido do candidato titular.';

comment on column campanha.situacao_candidatura is
  'Situação jurídica da candidatura da campanha no TSE.';

comment on column campanha.sq_candidato is
  'Sequencial do titular no TSE.';

comment on column campanha.nome_urna is
  'Nome de urna oficial do titular.';

commit;
