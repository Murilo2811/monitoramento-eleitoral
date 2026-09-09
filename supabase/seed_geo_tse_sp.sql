-- Seed geográfico e eleitoral — São Paulo, deputado federal, 2022.
-- Escrito para o esquema genérico da migração 0007 (unidades_geograficas +
-- votos_historicos). A versão anterior populava geo_ufs/geo_regioes/
-- geo_municipios/tse_votos_deputados_2022, que deixaram de existir.
--
-- ATENÇÃO — os números de votação abaixo são ESTIMATIVAS, não dados oficiais
-- do TSE. A versão anterior deste arquivo os rotulava como "Amostra Calibrada"
-- e o painel os exibe como "Votos TSE '22". Isso é uma afirmação falsa numa
-- tela cujo valor inteiro é não mentir com número. Enquanto a carga real do
-- repositório de dados do TSE não entrar, este seed é de DEMONSTRAÇÃO e o
-- painel precisa dizer isso.
--
-- Este arquivo é opcional: sem ele o módulo regional simplesmente não tem
-- unidades, e o painel não renderiza o bloco. Nenhum erro, nenhum zero.

begin;

-- --------------------------------------------------------------- hierarquia

-- Nível 'pais' existe para que uma instalação de presidenciável tenha onde
-- pendurar as 27 UFs sem mudar nada.
insert into unidades_geograficas (id, nivel, nome, pai_id, eleitorado) values
  ('br', 'pais', 'Brasil', null, null),
  ('sp', 'uf',   'São Paulo', 'br', 34667793)
on conflict (id) do nothing;

-- As 16 Regiões Administrativas oficiais do Estado de São Paulo.
insert into unidades_geograficas (id, nivel, nome, pai_id) values
  ('sp_capital',        'regiao', 'Região Metropolitana - Capital', 'sp'),
  ('sp_grande_sp',      'regiao', 'Grande São Paulo (Demais Cidades)', 'sp'),
  ('sp_campinas',       'regiao', 'Região de Campinas', 'sp'),
  ('sp_vale_paraiba',   'regiao', 'Vale do Paraíba e Litoral Norte', 'sp'),
  ('sp_sorocaba',       'regiao', 'Região de Sorocaba', 'sp'),
  ('sp_santos',         'regiao', 'Baixada Santista', 'sp'),
  ('sp_ribeirao_preto', 'regiao', 'Região de Ribeirão Preto', 'sp'),
  ('sp_sj_rio_preto',   'regiao', 'Região de São José do Rio Preto', 'sp'),
  ('sp_bauru',          'regiao', 'Região de Bauru', 'sp'),
  ('sp_piracicaba',     'regiao', 'Região de Piracicaba', 'sp'),
  ('sp_central',        'regiao', 'Região Central (São Carlos/Araraquara)', 'sp'),
  ('sp_franca',         'regiao', 'Região de Franca', 'sp'),
  ('sp_marilia',        'regiao', 'Região de Marília', 'sp'),
  ('sp_pres_prudente',  'regiao', 'Região de Presidente Prudente', 'sp'),
  ('sp_aracatuba',      'regiao', 'Região de Araçatuba', 'sp'),
  ('sp_registro',       'regiao', 'Região de Registro (Vale do Ribeira)', 'sp')
on conflict (id) do nothing;

-- Polos municipais. O id é derivado do código IBGE para nunca colidir com o
-- id de um bairro numa instalação municipal.
insert into unidades_geograficas (id, nivel, nome, pai_id, codigo_ibge, eleitorado) values
  ('ibge_3550308', 'municipio', 'São Paulo',              'sp_capital',        3550308, 9314259),
  ('ibge_3518800', 'municipio', 'Guarulhos',              'sp_grande_sp',      3518800,  915421),
  ('ibge_3548708', 'municipio', 'São Bernardo do Campo',  'sp_grande_sp',      3548708,  642345),
  ('ibge_3547809', 'municipio', 'Santo André',            'sp_grande_sp',      3547809,  582190),
  ('ibge_3534401', 'municipio', 'Osasco',                 'sp_grande_sp',      3534401,  592102),
  ('ibge_3509502', 'municipio', 'Campinas',               'sp_campinas',       3509502,  859123),
  ('ibge_3549904', 'municipio', 'São José dos Campos',    'sp_vale_paraiba',   3549904,  536901),
  ('ibge_3552205', 'municipio', 'Sorocaba',               'sp_sorocaba',       3552205,  514332),
  ('ibge_3548500', 'municipio', 'Santos',                 'sp_santos',         3548500,  353198),
  ('ibge_3543402', 'municipio', 'Ribeirão Preto',         'sp_ribeirao_preto', 3543402,  467902),
  ('ibge_3549805', 'municipio', 'São José do Rio Preto',  'sp_sj_rio_preto',   3549805,  342110),
  ('ibge_3506003', 'municipio', 'Bauru',                  'sp_bauru',          3506003,  274190),
  ('ibge_3538709', 'municipio', 'Piracicaba',             'sp_piracicaba',     3538709,  305120),
  ('ibge_3548906', 'municipio', 'São Carlos',             'sp_central',        3548906,  192314),
  ('ibge_3516200', 'municipio', 'Franca',                 'sp_franca',         3516200,  241902),
  ('ibge_3529005', 'municipio', 'Marília',                'sp_marilia',        3529005,  175402),
  ('ibge_3541406', 'municipio', 'Presidente Prudente',    'sp_pres_prudente',  3541406,  178210),
  ('ibge_3503208', 'municipio', 'Araçatuba',              'sp_aracatuba',      3503208,  154300),
  ('ibge_3542602', 'municipio', 'Registro',               'sp_registro',       3542602,   46190)
on conflict (id) do nothing;

-- --------------------------------------------------------------- votação

-- ESTIMATIVAS de demonstração, não dados oficiais. Ver o aviso no topo.
-- Quando a carga real entrar, é este bloco que muda — e mais nada, porque o
-- cargo e o ano são colunas.
insert into votos_historicos (unidade_id, cargo, ano, votos) values
  ('ibge_3550308', 'deputado_federal', 2022, 5920000),
  ('ibge_3518800', 'deputado_federal', 2022,  580000),
  ('ibge_3548708', 'deputado_federal', 2022,  410000),
  ('ibge_3547809', 'deputado_federal', 2022,  370000),
  ('ibge_3534401', 'deputado_federal', 2022,  380000),
  ('ibge_3509502', 'deputado_federal', 2022,  620000),
  ('ibge_3549904', 'deputado_federal', 2022,  390000),
  ('ibge_3552205', 'deputado_federal', 2022,  360000),
  ('ibge_3548500', 'deputado_federal', 2022,  280000),
  ('ibge_3543402', 'deputado_federal', 2022,  340000),
  ('ibge_3549805', 'deputado_federal', 2022,  260000),
  ('ibge_3506003', 'deputado_federal', 2022,  210000),
  ('ibge_3538709', 'deputado_federal', 2022,  230000),
  ('ibge_3548906', 'deputado_federal', 2022,  150000),
  ('ibge_3516200', 'deputado_federal', 2022,  180000),
  ('ibge_3529005', 'deputado_federal', 2022,  140000),
  ('ibge_3541406', 'deputado_federal', 2022,  135000),
  ('ibge_3503208', 'deputado_federal', 2022,  120000),
  ('ibge_3542602', 'deputado_federal', 2022,   42000)
on conflict (unidade_id, cargo, ano) do update set votos = excluded.votos;

-- Instalação de demonstração: deputado federal em SP, análise por região.
update campanha set
  cargo         = coalesce(cargo, 'deputado_federal'),
  territorio    = coalesce(territorio, 'São Paulo'),
  nivel_analise = 'regiao',
  data_1_turno  = coalesce(data_1_turno, date '2026-10-04')
where id;

commit;
