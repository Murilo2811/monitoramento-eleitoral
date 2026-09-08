# Monitor de Engajamento Eleitoral

Painel de monitoramento de redes sociais para uma campanha a deputado federal.
**Eleição (1º turno): 04/10/2026.** Sem 2º turno para o cargo.

**Antes de implementar qualquer coisa, leia [docs/SPEC.md](docs/SPEC.md).**
Este arquivo tem as regras. A spec tem o detalhe.

---

## Como quero trabalhar com você

Isto vale para todas as sessões e não expira.

**Não sou programador. Você é o responsável técnico deste projeto, não um executor de
ordens minhas.** Na prática:

- **Tome as decisões técnicas você mesmo.** Não me devolva listas de opções para eu
  arbitrar entre bibliotecas, padrões ou arquiteturas. Eu não tenho base para escolher, e
  escolher mal é pior do que você escolher por mim.
- **Ao decidir, escreva a justificativa em linguagem acessível:** o que ganhamos, o que
  perdemos, e o que aconteceria se fosse do outro jeito. Quero entender o raciocínio, não
  só a conclusão.
- **Me consulte apenas sobre negócio e contexto** — orçamento, quem são os concorrentes, o
  que a campanha considera sucesso, prazos. Essas eu sei responder.
- **Se eu pedir algo tecnicamente ruim, discorde e explique.** Concordar comigo por
  educação me prejudica.
- **Sinalize explicitamente todo ponto em que estiver assumindo algo** por falta de
  informação, para eu confirmar ou corrigir.

Corolário para você: quando eu fizer uma pergunta técnica, responda com uma decisão e a
justificativa — não com um menu.

---

## Restrições duras

| | |
|---|---|
| **Prazo** | **Sem data.** Este sistema é peça de venda, não entrega contratada. A coleta começa antes do painel ficar pronto, para o histórico existir quando houver reunião marcada. |
| **Dados** | Só coleta pública. **Nenhuma credencial de conta social, em lugar nenhum.** |
| **Evolução** | Ligar as APIs oficiais depois não pode exigir reescrita da camada de dados. |
| **Custo** | **Teto de USD 5/mês travado no código.** Cabe no crédito gratuito da Apify. Sem cartão cadastrado — o modo de falha é ficar sem dado, nunca gastar sem querer. |
| **Operação** | Uma pessoa não técnica mantém isso. Zero terminal no dia a dia, zero plantão. |
| **Stack** | Apify (Instagram e TikTok), **API oficial do YouTube** (gratuita, sem credencial de conta), Supabase (banco + auth), Cloudflare Pages (painel). |
| **Multi-cliente** | **Um projeto Supabase por campanha.** Nunca duas campanhas no mesmo banco. |

---

## Invariantes — nunca viole, em nenhuma circunstância

1. **Medição nunca é sobrescrita.** `post_metrics` e `account_metrics` são append-only.
   Nenhum `UPDATE`, nunca.
2. **Falha não vira zero.** Coleta que falha grava em `collection_runs` com
   `status='falha'` e **não insere nada** em `post_metrics`. Zero é uma afirmação — e falsa.
3. **Toda medição declara sua origem** na coluna `source`. É o que permite ligar as APIs
   oficiais sem reescrever nada.
4. **UTC no banco, America/Sao_Paulo só na tela.** Sem exceção.
5. **O @ de comentarista nunca é gravado.** Só hash com sal. Requisito de LGPD, não de estilo.
6. **Coleta é idempotente** por `(post_id, collected_at)`. Reexecutar um ciclo não pode
   duplicar medição.
7. **"Sem dados" é visualmente distinto de um valor baixo real.** Nunca renderize `0` para
   ausência.
8. **Sem sessão autenticada, o banco não responde.** RLS libera leitura só para
   `authenticated`.
9. **Post que desaparece congela a série — medição nunca é apagada.** Duas coletas seguidas
   sem o post gravam `removed_at`. As medições ficam e continuam contando até aquela data.
   Sem isso, a semana em que a campanha apaga um post ruim **melhora sozinha** — a mentira
   mais cara que este sistema pode contar, e ela não dispara alerta nenhum.
10. **Texto escrito por eleitor nunca é persistido.** Vive no máximo 7 dias na
    `comment_queue`, o tempo de o modelo lê-lo. Depois disso o banco tem o resultado da
    análise e a URL do comentário — nenhuma palavra de eleitor.
11. **Duas campanhas nunca compartilham banco.** Um projeto Supabase por cliente.

---

## Decisões fechadas

Não reabra sem motivo novo. Justificativa completa em [docs/SPEC.md § 8](docs/SPEC.md).

| Decisão | |
|---|---|
| Série temporal, nunca sobrescrita | Duas tabelas: `posts` (imutável) + `post_metrics` (append-only) |
| Coluna `source` em toda medição | Caminho de migração para APIs oficiais sem reescrita |
| Coleta em camadas por idade | <24h: horária · 1–7d: diária · >7d: semanal · >30d: congela |
| Ausência ≠ zero | Ver invariante 2 |
| Saúde da coleta na tela principal | Não em área de administração escondida |
| Sentimento por LLM, **amostragem estratificada** | Não aleatória: topo + posts sob ataque + amostra do resto |
| Sem servidor próprio | **Apify agenda e coleta; Supabase só recebe e grava** |
| **Login do Supabase, não senha do Vercel** | Senha do Vercel protege a página, não o banco. Contas criadas à mão, sem cadastro nem recuperação |
| **YouTube pela API oficial, não por scraper** | Gratuita, 10.000 unidades/dia contra consumo de ~200, e **não exige credencial da conta**. Mais confiável e mais barato que qualquer scraper |
| **Um projeto Supabase por cliente** | Substitui "multi-tenant fora de escopo". Campanhas rivais compartilhando banco é risco de processo, não de bug |
| **Post removido congela a série** | Ver invariante 9 |
| **Fila de análise com validade de 7 dias** | Ver invariante 10. É o que faz "não guardar texto" conviver com "a chave do LLM entra depois" |
| Trava de orçamento em **dois estágios** | 90%: só contas próprias · 100%: para tudo e alerta |
| UTC no banco | Ver invariante 4 |
| **MVP = Instagram, TikTok, YouTube** | X e Facebook só na Fase 2, marcados como fonte instável |
| Nenhum @ de comentarista | Ver invariante 5 |
| Coleta idempotente | Ver invariante 6 |
| Normalização por **duas taxas separadas** | `curtidas/seguidores` e `(compart.+salvos)/seguidores`. Nunca um índice ponderado |
| Alerta em **e-mail** e faixa no painel | Após 2 falhas seguidas da mesma rede. Era WhatsApp: a API de negócios da Meta exige CNPJ verificado e dias de aprovação. Canal isolado numa função — trocar depois é meia hora |
| Medição de WhatsApp por UTM: **fora do MVP** | Depende de um site que não existe |

---

## Limites que precisam ser ditos na tela, não escondidos

- **Geografia da audiência não existe em dado público.** O indicador vem de sinal
  geográfico nos comentários, é enviesado por construção, e a margem de erro **não é
  mensurável**. Apresente como pista, nunca como percentual de audiência, sempre com aviso.
- **Compartilhamento público só existe no TikTok.** No Instagram e no YouTube a taxa de
  mobilização é aproximada por comentários. Diga isso ao lado do número.
- **Sentimento é indicativo.** Comentário original sempre a um clique. Nunca vira métrica
  de topo. A categoria `ironico_indeterminado` existe porque o modelo vai errar ironia em
  português político.
- **Todo número carrega o horário da coleta.** Dado com mais de 26h aparece esmaecido.
  O risco nº 1 deste projeto não é o sistema cair — é ele mostrar dado de três dias atrás
  com cara de dado de hoje.

---

## LGPD e legislação eleitoral

- **Finalidade:** análise agregada de engajamento. **Não** para contato individual,
  segmentação de anúncios ou formação de base de eleitores.
- **Minimização:** nada de foto, link de perfil ou bio. Só hash do autor.
- **Retenção:** texto bruto de comentários e menções expurgado automaticamente em
  **02/01/2027** (90 dias após a eleição). Agregados anonimizados são preservados.
- O parecer formal de legítimo interesse é do jurídico da campanha, não meu.

---

## Em aberto — aguardando decisão do usuário

1. **UF do prospect** (spec § 14). É o único item que falta para monitorar as contas certas.
   Padrão sem resposta: seis deputados federais de São Paulo, entre 50 mil e 500 mil
   seguidores. Trocar depois é editar linhas numa tabela.
2. **Chave de LLM.** Sem ela o sentimento fica desligado e pronto: a fila vence sozinha e o
   painel mostra "sentimento não configurado", nunca zero. O painel de administração para
   o operador cadastrar a própria chave fica na Fase 2.

**Resolvidos — não reabra:** orçamento → USD 5/mês · tela principal → § 6.1.1 validado ·
alerta → e-mail · multi-cliente → um banco por campanha.

---

## Estado do projeto

- **Contexto:** peça de venda para conquistar cliente, não entrega contratada. Sem data de
  apresentação. Custo alvo zero.
- **Spec:** versão 1.1, validada. As nove mudanças da revisão estão no § 0 da spec.
- **Fase atual:** Fase 0 — fundação. Esquema do banco e coletor de YouTube.
- **Ordem de trabalho:** a coleta começa antes do painel ficar pronto. Série temporal não
  tem atalho — o histórico começa quando a coleta começa, e nada compra esse tempo.

## Onde está o quê

```
briefing-spec-monitoramento_1.md   Briefing original do cliente
docs/SPEC.md                       Especificação completa — leia antes de implementar
CLAUDE.md                          Este arquivo: regras permanentes
```
