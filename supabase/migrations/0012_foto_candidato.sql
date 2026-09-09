-- Foto do candidato na vitrine do painel.
--
-- Guarda a URL da foto de perfil pública de cada conta monitorada, para o
-- painel exibir o retrato do titular em destaque e o dos rivais ao lado.
--
-- ATENÇÃO — LIMITAÇÃO CONHECIDA E ACEITA:
-- As URLs de foto de perfil do Instagram e do TikTok são endereços de CDN com
-- validade. Elas EXPIRAM sozinhas, tipicamente em semanas, e passam a devolver
-- erro. Isto foi decidido com o risco na mesa; a mitigação não é no banco e sim
-- na tela: todo retrato desenha um monograma com as iniciais por baixo, e a
-- imagem se remove em erro de carregamento. Quando a URL morre, o painel volta
-- a mostrar iniciais — nunca o ícone de imagem quebrada.
--
-- A alternativa sem validade é a API oficial do YouTube, que devolve a foto do
-- canal junto dos dados já coletados. Se um dia a foto sumir com frequência
-- incômoda, é para lá que se muda, e só esta coluna e o coletor mudam junto.
--
-- Nada aqui é dado pessoal de eleitor: são perfis públicos de candidatos, os
-- mesmos que o sistema já monitora nominalmente. A invariante 5 (nenhum @ de
-- comentarista) e a invariante 10 (nenhum texto de eleitor) seguem intactas.

alter table monitored_accounts
  add column if not exists avatar_url text;

comment on column monitored_accounts.avatar_url is
  'URL pública da foto de perfil. Instagram/TikTok expiram; a tela cai para monograma de iniciais em erro de carregamento.';
