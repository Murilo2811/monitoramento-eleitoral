# Briefing para iniciar a spec — Monitor de Engajamento Eleitoral

> Cole o bloco abaixo inteiro no Claude Code, logo após invocar sua skill de spec.
> Ajuste os campos marcados com `<<< >>>` antes de enviar.

---

## Contexto do produto

Quero especificar um sistema de monitoramento de engajamento nas redes sociais de um
candidato a deputado federal no Brasil.

**Situação:** a eleição em primeiro turno é em 4 de outubro de 2026. O horário eleitoral
gratuito já começou. O sistema precisa estar operando em dias, não em semanas.

**Quem usa:** a coordenação de campanha e a equipe de conteúdo. Não são pessoas técnicas.
Vão abrir o painel no celular, entre um compromisso e outro.

**A pergunta que o produto responde:** "o que publicamos está performando, como isso se
compara com os concorrentes da mesma disputa, e onde devemos concentrar esforço nos
próximos dias?"

**Estado atual:** não temos acesso administrativo às contas do candidato. Podemos vir a ter
se a campanha aprovar o projeto. Esta é a restrição mais importante da arquitetura.

## Como quero trabalhar com você

**Eu não sou programador.** Você é o responsável técnico deste projeto, não um executor de
ordens minhas.

Isso significa, concretamente:

- Tome as decisões técnicas você mesmo. Não me devolva listas de opções para eu arbitrar
  entre bibliotecas, padrões ou arquiteturas — eu não tenho base para escolher, e escolher
  mal é pior do que você escolher por mim.
- Ao decidir, escreva a justificativa em linguagem acessível: o que ganhamos, o que
  perdemos e o que aconteceria se fosse do outro jeito. Quero entender o raciocínio, não
  apenas a conclusão.
- Me consulte **apenas** sobre decisões de negócio e de contexto — orçamento, quem são os
  concorrentes, o que a campanha considera sucesso, prazos. Essas eu sei responder.
- Se eu pedir algo tecnicamente ruim, discorde e explique. Concordar comigo por educação
  me prejudica.
- Sinalize explicitamente todo ponto em que estiver assumindo algo por falta de
  informação, para eu poder confirmar ou corrigir.

## Restrições duras

- **Prazo:** MVP navegável com dados reais em 5 dias. Sistema estável em 10 dias.
- **Dados:** apenas coleta pública no início. Nada de credenciais das contas.
- **Evolução:** deve ser possível ligar as APIs oficiais (Meta Graph, YouTube Data,
  TikTok Business) depois **sem reescrever a camada de dados**.
- **Custo de coleta:** teto de <<< USD 50 >>> por mês, com trava no código.
- **Operação:** uma pessoa não técnica mantém isso. Nada que exija plantão ou intervenção
  em terminal no dia a dia.
- **Stack disponível:** Apify para coleta, Supabase para banco, Vercel para deploy.

## Escopo — dentro

| Rede | Dados públicos disponíveis |
|---|---|
| Instagram | curtidas, comentários, views de Reels, seguidores, legenda, hashtags |
| TikTok | views, curtidas, comentários, compartilhamentos, seguidores |
| YouTube | views, likes, comentários, inscritos (API oficial, gratuita) |
| X | curtidas, reposts, respostas, views |
| Facebook | reações e comentários de página (fonte reconhecidamente instável) |

Além disso:

- Benchmark contra <<< 3 a 5 >>> concorrentes da mesma disputa
- Share of voice dentro do conjunto monitorado
- Análise de menções: volume, temas recorrentes e sentimento
- Leitura da Biblioteca de Anúncios da Meta para acompanhar o investimento pago dos
  concorrentes (dado público)
- Medição indireta de WhatsApp via links encurtados com UTM

## Escopo — fora, explicitamente

- Publicação ou agendamento de posts
- Gestão ou criação de anúncios
- Aplicativo mobile nativo
- Multi-tenant ou hierarquia de permissões complexa
- Métricas diretas de WhatsApp, que não existem publicamente
- Qualquer coleta de dados pessoais além do publicamente visível

## Decisões técnicas já tomadas

Trate as decisões abaixo como ponto de partida, não como sugestões. **Se discordar de
alguma, diga e explique o motivo** — mas não as ignore em silêncio.

### 1. Métricas gravadas como série temporal, nunca sobrescritas

Duas tabelas no núcleo. Uma de conteúdo (`posts`), com o que não muda: identificador,
rede, autor, data de publicação, formato, legenda, URL. Outra de medição
(`post_metrics`), com uma linha nova a cada coleta: curtidas, comentários,
compartilhamentos, views e o instante da leitura.

A métrica **nunca** é atualizada no lugar. Cada coleta insere uma linha nova.

Isso resolve três problemas de uma vez: a curva de crescimento de cada post existe de
graça, uma coleta que falhar não corrompe o histórico, e é possível auditar de onde veio
cada número. Se sobrescrevêssemos, perderíamos a evolução — que é justamente o que
interessa numa campanha.

### 2. Coluna de origem em cada medição

Toda linha de métrica registra sua fonte (`apify_instagram`, `meta_api`, e assim por
diante). Quando a campanha liberar as contas oficiais, os dados das APIs entram nas mesmas
tabelas e as consultas passam a preferir a fonte oficial quando ela existe.

Sem isso, ganhar acesso às contas viraria uma reescrita — no meio da campanha, que é o
pior momento possível.

### 3. Coleta em camadas por idade do post

Não colete tudo com a mesma frequência. Post publicado há menos de 24 horas: a cada hora.
Entre 1 e 7 dias: uma vez por dia. Acima de 7 dias: uma vez por semana, depois congela.

O engajamento das primeiras horas é o que prevê o alcance final, então é ali que a
resolução precisa ser alta. Coletar um post de três semanas de hora em hora só queima
orçamento. Essa regra sozinha reduz o custo em cerca de 90% sem perder nada relevante.

### 4. Ausência de dado é diferente de zero

Quando uma coleta falhar, grave a falha. Nunca grave zero.

Zero significa "ninguém interagiu" e é uma afirmação falsa que vai parar na frente da
coordenação da campanha. O painel deve mostrar "sem dados" com aparência visualmente
distinta de um valor real baixo.

### 5. Saúde da coleta visível no próprio painel

Todo ciclo de coleta registra: rede, horário, quantidade de itens e resultado. O painel
mostra esse status na tela principal, não numa área escondida de administração.

Scrapers de rede social quebram — não é hipótese, é certeza, e vai acontecer durante a
campanha. O risco real deste projeto não é o sistema cair; é ele continuar mostrando
dados de três dias atrás com aparência de dados de hoje. Se duas coletas seguidas de uma
rede falharem, dispare um alerta.

### 6. Análise de sentimento por LLM, com amostragem e temas

Modelos genéricos de sentimento têm desempenho ruim em português político, porque ironia e
sarcasmo dominam o comentário eleitoral. Use classificação por LLM com uma rubrica escrita,
processando comentários em lote.

Duas ressalvas que precisam estar na spec: classifique **temas** além de polaridade, porque
"sobre o que estão falando" é mais acionável para a campanha do que uma nota de humor; e
apresente o sentimento como indicativo, com os comentários originais sempre a um clique de
distância. Número de sentimento apresentado como verdade absoluta é armadilha.

Para conter custo, amostre em vez de classificar cada comentário.

### 7. Sem servidor próprio para manter

Coleta agendada por funções do Supabase, frontend no Vercel lendo o banco diretamente com
chave de leitura e políticas de acesso por linha. Nada de um serviço backend separado.

Quem opera isso não é técnico. Cada peça de infraestrutura adicional é mais uma coisa que
pode cair às duas da manhã de um domingo de eleição.

### 8. Proteção por senha no deploy, sem sistema de login

São poucas pessoas, por poucas semanas. Use a proteção nativa do Vercel. Construir cadastro,
sessão e recuperação de senha consumiria dias que não temos, para resolver um problema que
uma senha compartilhada resolve.

### 9. Trava de orçamento no código

Um contador de gasto mensal que interrompe a coleta ao atingir o teto. Conta de scraping
sem limite pode sair muito cara por um erro de configuração, e quem opera não vai perceber
a tempo.

### 10. Horário sempre em UTC no banco, São Paulo na tela

Parece detalhe e não é: a regra das primeiras seis horas depende de aritmética de fuso
correta, e é exatamente esse tipo de coisa que passa despercebida até produzir número errado.

## Requisitos que definem a qualidade do produto

1. **Separar engajamento de vaidade de engajamento de mobilização.** Compartilhamento vale
   mais que curtida, porque indica disposição de colocar a própria reputação em jogo.
2. **Geografia importa mais que volume.** Deputado federal é eleito por voto estadual.
   Alcance fora do estado é ruído. Especifique como sinalizar isso e seja honesto sobre a
   margem de erro da aproximação com dados públicos.
3. **Comparação normalizada.** Concorrentes de tamanhos diferentes não se comparam por
   número absoluto.
4. **Conformidade.** O sistema coleta manifestações públicas de eleitores. Registre os
   requisitos de LGPD aplicáveis — minimização, finalidade, retenção — e as restrições da
   legislação eleitoral quanto ao uso de dados em campanha.

## Critérios de aceite do MVP

- Um usuário não técnico abre uma URL e entende em 30 segundos se a semana foi boa ou ruim
- Os dados do dia anterior estão sempre disponíveis até as 8h
- Dá para responder "qual foi nosso melhor conteúdo dos últimos 15 dias e por quê"
- Dá para responder "estamos crescendo mais ou menos que o concorrente X"
- Falha de coleta em uma rede não derruba o painel das outras
- A tela principal mostra quando foi a última coleta bem-sucedida de cada rede

## Perguntas que quero que você me faça

Antes de escrever a spec, me pergunte o que falta — mas apenas sobre negócio e contexto,
não sobre escolhas técnicas. Prefiro responder cinco perguntas agora a corrigir a spec
depois.

## O que quero desta etapa

Apenas a especificação. Nenhum código, nenhum scaffold.

A spec deve conter: problema e usuários, escopo dentro e fora, modelo de dados, requisitos
funcionais priorizados como must/should/could, requisitos não funcionais, riscos com
mitigação, decisões técnicas com justificativa, e um plano de fases que separe o que
funciona só com dados públicos do que passa a funcionar quando a campanha liberar as contas.
