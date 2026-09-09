-- Migração 0013: Metadados Oficiais do TSE (DivulgaCandContas)
--
-- Adiciona suporte canônico aos dados oficiais de registro de candidatura:
-- - partido (sigla oficial)
-- - numero_urna (número do candidato na urna eletrônica)
-- - situacao_candidatura (ex: 'DEFERIDO', 'INDEFERIDO', 'AGUARDANDO JULGAMENTO', 'RENÚNCIA')
-- - sq_candidato (identificador sequencial único do candidato no TSE)
-- - nome_urna (nome de urna registrado oficialmente)

-- 1. monitored_accounts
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

-- 2. campanha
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
