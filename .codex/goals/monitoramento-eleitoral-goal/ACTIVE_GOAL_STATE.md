---
status: active
owner_mode: goal
objective: "grave as nove mudanças no docs/SPEC.md e no CLAUDE.md e comece pela Fase 0"
updated_at: 2026-09-11T08:14:13-03:00
adapter_id: monitoramento-eleitoral-goal
---

# Active Goal State

## Objective

grave as nove mudanças no docs/SPEC.md e no CLAUDE.md e comece pela Fase 0

## Authority Sources

- No explicit goal document was provided during bootstrap.

## Operating Contract

- Treat this file as the durable goal state for future agent ticks.
- Treat the authority sources above as the first context to inspect before acting.
- Read current project evidence before choosing the next action.
- Run a bounded progress segment when useful; it does not have to be one tiny step.
- Keep private evidence, credentials, local paths, and raw logs out of public commits.
- End each tick with changed files, validation, residual risk, and the next action.

## Execution Profile

- `cadence=bounded_progress_segment minimum=multi_surface_or_implementation include=coherent_artifact,targeted_validation,state_writeback spend_rule=spend_only_after_artifact_validation_writeback small_streak_threshold=2`
- Repeated small-scale follow-through should expand the next delivery batch or report a blocker before spending quota.

## Non-Goals

- Do not perform irreversible production operations without explicit approval.
- Do not publish private project evidence.
- Do not optimize for activity if no useful artifact or decision can be produced.


## User Todo / Owner Review Reading Queue

- [ ] [P0] Portao do dono: criar conta Apify (token + 2 agendamentos: instagram-scraper e tiktok-scraper, com webhook para ingest-apify e o segredo) e conta Resend (chave + remetente verificado). Sem isso o codigo esta pronto mas nao ha coleta de Instagram/TikTok nem e-mail de alerta.
  <!-- loopx:todo todo_id=todo_6f090f5fd46a status=open task_class=user_gate action_kind=configure_external_account bound_agent=fase0-fundacao updated_at=2026-09-09T10:46:35-03:00 -->
- [ ] [P2] Decisao sua: menções por termo, Biblioteca de Anuncios da Meta e X/Facebook valem o custo? Sao os itens de Fase 2 que dependem de escolher termos, ator pago ou fonte instavel — nao faco sem sua decisao de escopo.
  <!-- loopx:todo todo_id=todo_d61a5d0b1f99 status=open task_class=user_gate action_kind=decision bound_agent=fase0-fundacao updated_at=2026-09-09T11:24:46-03:00 -->
- [ ] [P2] Portao do dono: trocar as chaves de IA Gemini e NVIDIA que ficaram no historico do git (commits 9a2fd0a, cbe1cca, a5fca86, 56fe5a6, ja no GitHub em origin/main). O codigo atual nao as contem mais e o repositorio e privado, entao nao estao expostas ao publico - mas quem tiver acesso ao repo consegue usa-las. Trocar nos paineis do Google e da NVIDIA antes de compartilhar o repositorio.
  <!-- loopx:todo todo_id=todo_eb614820f40e status=open task_class=user_gate action_kind=configure_external_account bound_agent=fase0-fundacao updated_at=2026-09-11T08:12:41-03:00 -->
- [ ] [P0] Portao do dono: autorizar aplicar no Supabase de producao as migracoes ainda nao aplicadas. A 0016 (janela como parametro) e obrigatoria: sem ela a pagina do relatorio em PDF nao tem dados. Conferir tambem 0014 e 0017. O agente nao aplica em producao sem autorizacao explicita, e a conexao MCP atual nao tem permissao de escrita.
  <!-- loopx:todo todo_id=todo_002dfbf955a7 status=open task_class=user_gate action_kind=authorize_production_change bound_agent=fase0-fundacao updated_at=2026-09-11T08:14:12-03:00 -->

## Agent Todo

- [x] [P1] Run `loopx check` against the project registry and record the first project-specific adapter signal or an explicit no-follow-up rationale.
  <!-- loopx:todo todo_id=todo_fa501099a20c status=done task_class=advancement_task action_kind=onboarding_connection_validation claimed_by=antigravity completed_at=2026-09-08T17:25:23-03:00 updated_at=2026-09-08T17:25:23-03:00 -->
- [x] [P0] Implementar novo Frontend executivo 'War Room' (Zero-Build, Design Tokens, Visao Hibrida, Termometro 30s)
  <!-- loopx:todo todo_id=todo_warroom_fe status=done task_class=advancement_task action_kind=write_code claimed_by=antigravity evidence=web%2Fstyle.css%20%2B%20web%2Fshared.js%20%2B%20web%2Findex.html%20%2B%20web%2Fcadastro.html%3B%20validado%20via%20browser%20subagent%20com%20screenshot%20e%2010%2F10%20testes%20passando completed_at=2026-09-08T17:33:00-03:00 updated_at=2026-09-08T17:33:00-03:00 -->
- [x] [P0] Validar Painel Modal de Motores de I.A. (Gemini, OpenAI, Anthropic, DeepSeek, Kimi, OpenRouter, NVIDIA) via Browser Subagent
  <!-- loopx:todo todo_id=todo_ai_panel status=done task_class=advancement_task action_kind=validation claimed_by=antigravity evidence=ai_modal_providers_1788901413543.png%20%2B%20ai_semantic_analysis_result_1788901606586.png%3B%207%20motores%20alternando%20modelos%20e%20diagnostico%20eleitoral%20validado completed_at=2026-09-08T18:07:00-03:00 updated_at=2026-09-08T18:07:00-03:00 -->
- [x] [P0] Gravar as 9 mudancas acordadas na entrevista em docs/SPEC.md
  <!-- loopx:todo todo_id=todo_e3cc37feccc0 status=done task_class=advancement_task action_kind=edit_docs claimed_by=fase0-fundacao no_followup=true evidence=docs%2FSPEC.md%20v1.1:%20539-%3E707%20linhas%2C%20secao%200%20com%20as%209%20mudancas completed_at=2026-09-08T11:09:47-03:00 updated_at=2026-09-08T11:09:47-03:00 -->
- [x] [P0] Atualizar CLAUDE.md: invariantes novas, decisoes fechadas, orcamento corrigido
  <!-- loopx:todo todo_id=todo_6ac7bb6b6c7d status=done task_class=advancement_task action_kind=edit_docs claimed_by=fase0-fundacao no_followup=true evidence=CLAUDE.md%20144-%3E162%20linhas:%20invariantes%209-11%20e%20decisoes%20novas completed_at=2026-09-08T11:09:48-03:00 updated_at=2026-09-08T11:09:48-03:00 -->
- [x] [P0] Fase 0: migracao SQL do esquema (tabelas, RLS, views)
  <!-- loopx:todo todo_id=todo_705c4db02c4a status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao no_followup=true evidence=supabase%2Fmigrations%2F0001_fundacao.sql:%2011%20tabelas%2C%203%20views%2C%20RLS%2C%20append-only%20por%20REVOKE completed_at=2026-09-08T11:09:50-03:00 updated_at=2026-09-08T11:09:50-03:00 -->
- [x] [P1] Fase 0: coletor YouTube via API oficial com gravacao idempotente
  <!-- loopx:todo todo_id=todo_84d19723207d status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao no_followup=true evidence=supabase%2Ffunctions%2Fcollect-youtube%2F%7Bindex%2Clogic%2Clogic_test%7D.ts%20%2B%20migrations%2F0002_agendamento.sql%3B%2010%2F10%20testes%20passando%20com%20node%20--test completed_at=2026-09-08T11:21:39-03:00 updated_at=2026-09-08T11:21:39-03:00 -->
- [x] [P1] Fase 0: tela crua com numeros reais + trava de orcamento USD 5
  <!-- loopx:todo todo_id=todo_26a2c289506e status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao no_followup=true evidence=web%2Findex.html:%20saude%2C%20ranking%2C%20posts%3B%20trava%20de%20orcamento%20via%20budget_stage%28%29%20e%20cap_usd%20default%205.00%20na%200001 completed_at=2026-09-08T11:27:35-03:00 updated_at=2026-09-08T11:27:35-03:00 -->
- [x] [P1] Painel de cadastro de contas monitoradas (rede, @, papel, UF) sem terminal
  <!-- loopx:todo todo_id=todo_822550007160 status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao no_followup=true evidence=web%2Fcadastro.html%20%2B%20migrations%2F0003_cadastro.sql%20%28policies%20insert%2Fupdate%2C%20sem%20delete%29 completed_at=2026-09-08T11:27:33-03:00 updated_at=2026-09-08T11:27:33-03:00 -->
- [x] [P0] Aplicar migracoes no Supabase e verificar invariantes
  <!-- loopx:todo todo_id=todo_48c848c97a5d status=done task_class=advancement_task action_kind=deploy claimed_by=fase0-fundacao no_followup=true evidence=0001%2B0003%2B0002%2B0004%20aplicadas%20em%20zzifjkovmgnxfsmrjqbd%3B%2011%20tabelas%2C%203%20views%2C%2012%20policies%2C%202%20cron%20jobs%3B%20inv.1%20provada%20%28update%2Fdelete%20bloqueados%20como%20postgres%29%2C%20inv.8%20provada%20%28REST%20401%20sem%20sessao%29%3B%20zero%20residuo%20de%20teste completed_at=2026-09-08T14:45:35-03:00 updated_at=2026-09-08T14:45:35-03:00 -->
- [x] [P0] Fase 2: ligar analise de sentimento ao provedor de IA real (chamada HTTP + rubrica) e remover a classificacao simulada por palavra-chave que se apresenta como modelo (inv. 13)
  <!-- loopx:todo todo_id=todo_519307d745a1 status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao completion_continuation=active_goal note=proxy%20local%20passou%20a%20aceitar%20POST%3B%20tela%20usa%20o%20enum%20sentiment%20do%20banco evidence=commit%200cc3080:%20web%2Fai-service.js%20chama%20o%20provedor%20configurado%20pela%20rubrica%20escrita%3B%20nenhum%20fallback%20por%20palavra-chave%20%28inv.%2013%29 completed_at=2026-09-09T10:33:58-03:00 updated_at=2026-09-09T10:33:58-03:00 completion_turn_key=local_completion_5fba9f36d3a3fc076828f6ea0d6cc7ad -->
- [x] [P0] Fase 1: coletor de Instagram via Apify (Edge Function) com registro de gasto em budget_ledger e trava de dois estagios 90/100 pct
  <!-- loopx:todo todo_id=todo_02ff6bdd933e status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao completion_continuation=active_goal evidence=commit%20665987e:%20supabase%2Ffunctions%2Fingest-apify%20%2B%20_shared%2Fcoleta.ts%20%2B%20migracao%200008%20%2B%20send-alerts completed_at=2026-09-09T10:46:32-03:00 updated_at=2026-09-09T10:46:32-03:00 completion_turn_key=local_completion_1efa10b0e6ae68e264394447c32d1542 -->
- [x] [P1] Fase 1: coletor de TikTok via Apify reaproveitando o modulo comum de coleta, remocao e idempotencia
  <!-- loopx:todo todo_id=todo_d40a749ad906 status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao completion_continuation=active_goal evidence=commit%20665987e:%20supabase%2Ffunctions%2Fingest-apify%20%2B%20_shared%2Fcoleta.ts%20%2B%20migracao%200008%20%2B%20send-alerts completed_at=2026-09-09T10:46:33-03:00 updated_at=2026-09-09T10:46:33-03:00 completion_turn_key=local_completion_9c75d9107978382ff58d414327c2cadd -->
- [x] [P1] Fase 1: alerta por e-mail apos 2 falhas seguidas da mesma rede, em funcao isolada e trocavel
  <!-- loopx:todo todo_id=todo_1c6e46e37c24 status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao completion_continuation=active_goal evidence=commit%20665987e:%20supabase%2Ffunctions%2Fingest-apify%20%2B%20_shared%2Fcoleta.ts%20%2B%20migracao%200008%20%2B%20send-alerts completed_at=2026-09-09T10:46:34-03:00 updated_at=2026-09-09T10:46:34-03:00 completion_turn_key=local_completion_7fff57b2fc39d49bea4a993438c6a018 -->
- [x] [P2] Fase 2: pipeline de comentarios (comment_queue por 7 dias) alimentando comment_analysis e post_geo_signals, para o modulo regional deixar de ter sinal zero
  <!-- loopx:todo todo_id=todo_825066880e65 status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao successor_todo_ids=todo_f0645ae515da completion_continuation=successor evidence=commit%202be5c0c:%20_shared%2Famostragem.ts%20%2B%20analyze-comments%20%2B%20migracao%200009%3B%20post_geo_signals%20passa%20a%20ser%20alimentada completed_at=2026-09-09T10:55:21-03:00 updated_at=2026-09-09T10:55:21-03:00 completion_turn_key=local_completion_d93cb14c4ec089e7854350882b3cace5 -->
- [x] [P1] Tela: exibir sentimento e sinal geografico usando v_post_sentiment, com o total de analisados ao lado e comentario original a um clique; nunca percentual sobre amostra minuscula
  <!-- loopx:todo todo_id=todo_f0645ae515da status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao unblocks_todo_id=todo_825066880e65 completion_continuation=active_goal evidence=commit%20ac8ef3e:%20resumirSentimento%28%29%20%2B%20faixa%20no%20card%20%2B%20v_post_sentiment%3B%20piso%20de%2010%20e%20ausencia%20distinta%20de%20zero completed_at=2026-09-09T11:24:15-03:00 updated_at=2026-09-09T11:24:15-03:00 completion_turn_key=local_completion_bfe67744d1cecbeed662a9840ec55442 -->
- [x] [P1] Fase 2: curva das primeiras 6 horas (view sobre post_metrics + bloco na tela) — nao depende de credencial nenhuma
  <!-- loopx:todo todo_id=todo_d81a629a2324 status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao completion_continuation=active_goal evidence=commit%2090a5bdd:%20migracao%200010%20%28v_post_arranque%20%2B%20mediana%20da%20conta%29%20e%20selo%20no%20card%20via%20compararArranque%28%29 completed_at=2026-09-09T11:55:48-03:00 updated_at=2026-09-09T11:55:48-03:00 completion_turn_key=local_completion_5b8f6182cda643abb50b94ed05c2943c -->
- [x] [P2] Fase 4: expurgo pos-eleicao agendado (comentarios e mencoes em 02/01/2027, agregados preservados)
  <!-- loopx:todo todo_id=todo_2026fa87118d status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao completion_continuation=active_goal evidence=commit%2090a5bdd:%20migracao%200011%2C%20expurgar_dados_pessoais%28%29%20com%20data%20vinda%20de%20campanha.data_1_turno%20e%20cron%20diario completed_at=2026-09-09T11:56:01-03:00 updated_at=2026-09-09T11:56:01-03:00 completion_turn_key=local_completion_d0b0896390e4a0098045c9c83c9b9429 -->
- [x] [P0] TSE bloqueia este ambiente: tse.jus.br devolve 403 em todo o dominio (CKAN, DivulgaCand, CDN) enquanto github/gov.br dao 200. Descobrir de onde a coleta consegue sair antes de escrever coletor -- maquina local do dono provavelmente sim, Edge Function do Supabase provavelmente nao (IP de datacenter).
  <!-- loopx:todo todo_id=todo_8b7a63f7aa5b status=done task_class=advancement_task action_kind=investigation claimed_by=fase0-fundacao completion_continuation=active_goal evidence=Resolvido%20em%202026-09-11%20da%20maquina%20do%20dono:%20o%20bloqueio%20do%20TSE%20e%20por%20assinatura%20de%20cliente%2C%20nao%20por%20IP.%20curl%20e%20Chromium%20headless%20levam%20403%20%28Akamai%20Access%20Denied%29%20em%20divulgacandcontas%2C%20dadosabertos%2C%20cdn%20e%20www%3B%20Node%20fetch%20%28runtime%20do%20coletor%29%20recebe%20200%20nos%20mesmos%20enderecos.%20A%20consulta%20exata%20do%20scripts%2Fcoletar-tse.mjs%20%28http%20-%3E%20301%20-%3E%20https%2C%20listar%2F2026%2FSP%2F20322002026%2F6%29%20devolveu%20200%20com%201130%20candidatos.%20Coleta%20TSE%20sai%20desta%20maquina%20via%20Node.%20Edge%20Function%20do%20Supabase%20e%20funcao%20Vercel%20%28IP%20de%20datacenter%29%20seguem%20nao%20testados.%20Nada%20foi%20gravado%20no%20banco. completed_at=2026-09-11T08:12:40-03:00 updated_at=2026-09-11T08:12:40-03:00 completion_turn_key=local_completion_514c9c56105368f810024f77d0e13573 -->
- [ ] [P0] Definir escopo da carga TSE: so o cargo e a UF da campanha (deputado federal / SP), nunca o consulta_cand_2026 BRASIL inteiro. Supabase free tem 500MB e a invariante 11 da um banco por campanha -- carregar o pais inteiro em cada cliente estoura o plano gratuito, que e o piso de preco do contrato.
  <!-- loopx:todo todo_id=todo_7ca4fa2ccbb2 status=open task_class=advancement_task action_kind=decision claimed_by=fase0-fundacao updated_at=2026-09-09T17:25:49-03:00 -->
- [ ] [P1] Trocar a foto do candidato de Instagram/TikTok para a foto oficial do TSE (DivulgaCand foto_url), baixada e guardada no Supabase Storage. Resolve de vez a expiracao de URL de CDN que hoje e mitigada so por monograma. Migracao 0012 e a vitrine ja aceitam qualquer URL.
  <!-- loopx:todo todo_id=todo_4792604efa54 status=open task_class=advancement_task action_kind=implementation claimed_by=fase0-fundacao updated_at=2026-09-09T17:25:50-03:00 -->
- [ ] [P1] Preencher campanha.total_candidatos_disputa contando SQ_CANDIDATO do TSE por cargo+UF com situacao deferida. Hoje esta NULL e a tela diz 'entre os 6 perfis monitorados' sem o denominador da disputa.
  <!-- loopx:todo todo_id=todo_760f981a15cd status=open task_class=advancement_task action_kind=implementation claimed_by=fase0-fundacao updated_at=2026-09-09T17:25:51-03:00 -->
- [ ] [P1] Substituir supabase/seed_geo_tse_sp.sql (estimativas de demonstracao) por votacao real do TSE. A tela ja rotula os numeros atuais como estimativa; enquanto nao trocar, nenhum numero regional embasa decisao.
  <!-- loopx:todo todo_id=todo_a2c5bab2233b status=open task_class=advancement_task action_kind=implementation claimed_by=fase0-fundacao updated_at=2026-09-09T17:25:53-03:00 -->
- [ ] [P2] Nao persistir nr_cpf do modelo proposto no guia. Minimizacao de LGPD: a plataforma nao precisa de CPF para nada que faz, e guardar dado pessoal sem finalidade e passivo, nao recurso.
  <!-- loopx:todo todo_id=todo_8618310d3917 status=open task_class=advancement_task action_kind=decision claimed_by=fase0-fundacao updated_at=2026-09-09T17:25:54-03:00 -->
- [x] [P0] Migracao 0014: arquivado_em + tse_snapshot em monitored_accounts
  <!-- loopx:todo todo_id=todo_2f002fedf0cd status=done task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao completion_continuation=active_goal evidence=Feito%20no%20codigo:%20supabase%2Fmigrations%2F0014_edicao_de_candidatos.sql%20linhas%2022%20%28arquivado_em%20timestamptz%29%20e%2043%20%28tse_snapshot%20jsonb%29%3B%20aplica%20no%20teste%20de%20migracoes%20pglite%20%280016%20test%2C%20npm%20test%20verde%29.%20Aplicacao%20em%20producao:%20ver%20portao%20do%20dono%20de%20migracoes. completed_at=2026-09-11T08:14:06-03:00 updated_at=2026-09-11T08:14:06-03:00 completion_turn_key=local_completion_d422aba1d387ab78036c3b68637a6152 -->
- [x] [P0] Casar TSE por sq_candidato em vez de nome no coletar-tse.mjs
  <!-- loopx:todo todo_id=todo_438164ceab68 status=done task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao completion_continuation=active_goal evidence=Feito%20no%20codigo:%20scripts%2Fcoletar-tse.mjs%20189-199%20casa%20a%20pessoa%20por%20sq_candidato%20conhecido%20antes%20de%20qualquer%20comparacao%20por%20nome. completed_at=2026-09-11T08:14:07-03:00 updated_at=2026-09-11T08:14:07-03:00 completion_turn_key=local_completion_ae681d7c1f62e289a168d395a3cc4204 -->
- [x] [P0] Situacao de candidatura: sobrescreve sempre + alerta na alert_outbox
  <!-- loopx:todo todo_id=todo_2c109443c1ab status=done task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao completion_continuation=active_goal evidence=Feito%20no%20codigo:%20gatilho%20alerta_mudanca_de_situacao%20em%200014%20%28linhas%2079-86%29%20grava%20em%20alert_outbox%20quando%20situacao_candidatura%20muda%3B%20coletar-tse.mjs%20grava%20a%20situacao%20do%20TSE%20sempre%20%28linhas%20283-301%29. completed_at=2026-09-11T08:14:08-03:00 updated_at=2026-09-11T08:14:08-03:00 completion_turn_key=local_completion_eb89ec90e44373b9080de57b907d0808 -->
- [ ] [P1] Edicao inline de contas na cadastro.html (@, nome, papel, UF) com guarda no handle
  <!-- loopx:todo todo_id=todo_ece50eb6ba6c status=open task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao updated_at=2026-09-09T22:58:13-03:00 -->
- [ ] [P1] Remover: apaga sem coleta, arquiva com coleta
  <!-- loopx:todo todo_id=todo_5e35ab68a89e status=open task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao updated_at=2026-09-09T22:58:14-03:00 -->
- [ ] [P1] Quadro de divergencias do TSE no clique de sincronizar
  <!-- loopx:todo todo_id=todo_9c1ce39cc5d0 status=open task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao updated_at=2026-09-09T22:58:14-03:00 -->
- [ ] [P2] Contas & Alvos abre cadastro.html e remove a gaveta duplicada
  <!-- loopx:todo todo_id=todo_12d331b19668 status=open task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao updated_at=2026-09-09T22:58:15-03:00 -->
- [x] [P0] FEITO: 0014 + reconciliacao + edicao/arquivamento; falta aplicar a migracao no Supabase
  <!-- loopx:todo todo_id=todo_d25fa61566d5 status=done task_class=advancement_task action_kind=validation claimed_by=fase0-fundacao completion_continuation=active_goal evidence=Codigo%20pronto%20e%20testado%20%280014%20%2B%20reconciliacao%20%2B%20edicao%2Farquivamento%29.%20A%20parte%20restante%20-%20aplicar%20em%20producao%20-%20virou%20o%20portao%20do%20dono%20de%20migracoes%2C%20que%20cobre%20tambem%20a%200016%20do%20relatorio. completed_at=2026-09-11T08:14:13-03:00 updated_at=2026-09-11T08:14:13-03:00 completion_turn_key=local_completion_6b8a8a160ef5523b912854b226b3f1d1 -->
- [x] [P0] Agrupar posts por rede em renderizarGaleriaConteudos com faixa por rede
  <!-- loopx:todo todo_id=todo_70aa89f35a86 status=done task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao completion_continuation=active_goal evidence=Feito:%20web%2Findex.html%20renderizarFaixasPorRede%2FrenderizarFaixaDeRede%20%28linha%201108%29%2C%20agrupamento%20em%20logic-tela.js%20organizarPorRede%20com%20teste. completed_at=2026-09-11T08:14:09-03:00 updated_at=2026-09-11T08:14:09-03:00 completion_turn_key=local_completion_7c2aa0932c1bbce96e87a63585228518 -->
- [x] [P0] Destaque por rede com selo que diz o criterio (comentarios/curtidas/sob ataque)
  <!-- loopx:todo todo_id=todo_bf1eb1542293 status=done task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao completion_continuation=active_goal evidence=Feito:%20web%2Findex.html%20renderizarDestaqueDaRede%20%28linha%201134%29%20com%20destaque-selo%20que%20diz%20o%20criterio%20%28comentarios%2Fcurtidas%2Fsob%20ataque%29. completed_at=2026-09-11T08:14:10-03:00 updated_at=2026-09-11T08:14:10-03:00 completion_turn_key=local_completion_df18716afd08614eb2a6581ae1ffb92b -->
- [ ] [P1] Sob ataque calculado por rede, nao no conjunto todo
  <!-- loopx:todo todo_id=todo_84bb2d7b4ef2 status=open task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao updated_at=2026-09-10T08:50:29-03:00 -->
- [ ] [P1] Faixa de rede sem post medido: motivo escrito, nunca zero
  <!-- loopx:todo todo_id=todo_685914c4a51c status=open task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao updated_at=2026-09-10T08:50:30-03:00 -->
- [ ] [P2] CSS das faixas e do card de destaque
  <!-- loopx:todo todo_id=todo_7b3f5d4d31d4 status=open task_class=advancement_task action_kind=code_change claimed_by=fase0-fundacao updated_at=2026-09-10T08:50:31-03:00 -->
- [x] [P0] FEITO: faixas por rede no painel (organizarPorRede + render + CSS), suite verde
  <!-- loopx:todo todo_id=todo_4037ba4cc6cb status=done task_class=advancement_task action_kind=validation claimed_by=fase0-fundacao completion_continuation=active_goal evidence=Nota%20de%20entrega%20ja%20verificada:%20faixas%20por%20rede%20no%20painel%2C%20organizarPorRede%20com%20teste%2C%20npm%20test%20verde%20em%202026-09-11. completed_at=2026-09-11T08:14:11-03:00 updated_at=2026-09-11T08:14:11-03:00 completion_turn_key=local_completion_33b5d5a316e18711b2ad0594b368c769 -->
- [x] [P0] Migracao 0015: view v_share_of_voice particionada por (network, faixa) e view v_rendimento_por_formato por (network, format) com mediana e n. Rede sem coleta sai rotulada, nunca como fatia baixa (inv. 2 e 7); formato NULL vira categoria propria.
  <!-- loopx:todo todo_id=todo_785b07899544 status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao completion_continuation=active_goal target_key=supabase%2Fmigrations%2F0015_sov_e_formato.sql evidence=supabase%2Fmigrations%2F0015_sov_e_formato.sql%20%282%20views%29%20%2B%200015_sov_e_formato.test.mjs%20%28PGlite%2C%2010%20migracoes%20reais%2C%209%20grupos%20de%20assercao%29%20%2B%20package.json%20test completed_at=2026-09-10T10:26:17-03:00 updated_at=2026-09-10T10:26:17-03:00 completion_turn_key=local_completion_5ad56778c6795b88209ab800fd4ab3ab -->
- [x] [P1] Ligar as duas views novas na tela: bloco de Share of Voice com denominador da disputa (campanha.total_candidatos_disputa) e bloco de rendimento por formato que nao renderiza onde a rede tem um formato so (TikTok).
  <!-- loopx:todo todo_id=todo_012a1b023330 status=done task_class=advancement_task action_kind=write_code claimed_by=fase0-fundacao completion_continuation=active_goal target_key=web%2Flogic-tela.js evidence=logic-tela.js%20%28montarShareOfVoice%2C%20fraseDoDenominador%2C%20montarRendimentoPorFormato%29%20%2B%20logic-tela.test.mjs%20%2B%20shared.js%20%28carregadores%20e%20reexport%29%20%2B%20index.html%20%282%20secoes%20e%202%20render%29 completed_at=2026-09-10T10:31:57-03:00 updated_at=2026-09-10T10:31:57-03:00 completion_turn_key=local_completion_e276ca6bff039a14ec6953cf711fb286 -->
- [x] [P0] FEITO: relatorio em PDF para o partido (7 steps de docs/plan/relatorio-pdf.md). Migracao 0016 (janela parametrizada + f_post_latest(ate)), logic-relatorio.js, render-relatorio.js, relatorio.html/css, narrativa de IA com lista de permissao, teste e2e que gera PDF real. npm test verde.
  <!-- loopx:todo todo_id=todo_af144fa4a228 status=done task_class=advancement_task action_kind=implement claimed_by=fase0-fundacao completion_continuation=active_goal target_key=web%2Frelatorio.html evidence=Sete%20steps%20entregues%20e%20npm%20test%20verde%20%2835%20assercoes%29.%20ATENCAO:%20outra%20sessao%20commitou%20por%20cima%20%2848ab964%2C%2056fe5a6%29%20e%20apagou%20minhas%20edicoes%20em%20arquivos%20rastreados%20uma%20vez%3B%20foram%20reaplicadas.%20Arquivos%20novos%20ainda%20nao%20commitados. completed_at=2026-09-10T17:04:41-03:00 updated_at=2026-09-10T17:04:41-03:00 completion_turn_key=local_completion_31f70e7d4ab2849913a7dbb797c47b2d -->
- [x] [P0] Auditar contraste fonte/fundo em toda a plataforma nos modos claro e escuro: medir razao WCAG de cada token de texto contra cada superficie e corrigir os pares em que o texto some
  <!-- loopx:todo todo_id=todo_b9c410bf1aa0 status=done task_class=advancement_task action_kind=investigation claimed_by=fase0-fundacao completion_continuation=active_goal target_key=web%2Fstyle.css evidence=Medida%20razao%20WCAG%20de%20cada%20token%20de%20texto%20x%20cada%20superficie%20nos%202%20temas%20%2B%20todas%20as%20cores%20cravadas%20no%20index.html.%20Achado:%2026%20color:%23hex%20dark-first%20sem%20contraparte%20no%20tema%20claro%3B%204%20delas%20%28%23fff%20em%20nome%20de%20conta%20e%20mensagens%20de%20estado%29%20davam%201.00:1%20no%20claro%20-%20branco%20sobre%20branco%2C%20invisivel.%20Corrigido:%2026%20hex%20trocados%20por%20tokens%20que%20ja%20sabiam%20o%20tema%2C%20novo%20par%20--accent-violeta%2C%20e%204%20tokens%20escurecidos%2Fclareados%20por%20tema.%20Depois:%20zero%20cor%20cravada%2C%20zero%20texto%20invisivel%2C%20pior%20caso%203.92:1%20em%20superficie%20de%20hover.%20npm%20test%20verde. completed_at=2026-09-10T22:00:15-03:00 updated_at=2026-09-10T22:00:15-03:00 completion_turn_key=local_completion_d6170216b70798f2170de51c9ef7303e -->
- [x] [P0] Sob ataque: separar nossa campanha e adversarios, com regua da propria conta na mesma rede (min 4 posts; conta sem regua fica fora e a tela diz quantas). Fator 3x e piso de 10 comentarios mantidos.
  <!-- loopx:todo todo_id=todo_28272f30431b status=done task_class=advancement_task action_kind=implement claimed_by=fase0-fundacao completion_continuation=active_goal target_key=web%2Flogic-tela.js evidence=web%2Flogic-tela.js:%20calcularSobAtaquePorConta%20%28regua%20da%20propria%20conta%20na%20mesma%20rede%2C%20min%204%20posts%2C%20perfis%20sem%20regua%20contados%29%20%2B%20idadeDoPost.%20logic-tela.test.mjs%20prova:%20audiencia%20falante%20nao%20vira%20ataque%2C%20nosso%20separado%20de%20adversario%2C%20outra%20rede%20%3D%20outra%20regua%2C%20nulo%20nao%20completa%20regua.%20Fator%203x%20e%20piso%2010%20mantidos. completed_at=2026-09-11T08:01:06-03:00 updated_at=2026-09-11T08:01:06-03:00 completion_turn_key=local_completion_9b5a6b03b781fef51887541b1b138c46 -->
- [x] [P0] Sob ataque sempre visivel (nos dois modos), dois blocos, linha detalhada: conta, formato, titulo, Nx o normal, sentimento com originais, publicado ha X dias, coleta, botao. Sem limite de idade (decisao do dono). Max 5 por bloco.
  <!-- loopx:todo todo_id=todo_8bbbeb5e409c status=done task_class=advancement_task action_kind=implement claimed_by=fase0-fundacao completion_continuation=active_goal target_key=web%2Findex.html evidence=web%2Findex.html:%20secao%20sempre%20visivel%20nos%20dois%20modos%3B%20blocos%20Nossa%20campanha%20%28primeiro%29%20e%20Adversarios%3B%20linha%20com%20conta%2C%20formato%2C%20titulo%2C%20Nx%20o%20normal%2C%20sentimento%20com%20originais%2C%20publicado%20ha%20X%20%28destaque%20apos%2072h%29%2C%20coleta%2C%20botao.%20Sem%20limite%20de%20idade%20por%20decisao%20do%20dono.%20Gaveta%20de%20IA%20achada%20dentro%20do%20card%20%28antes%20id%20repetido%20entre%20secao%20e%20galeria%29.%20Saiba%20mais%20atualizado.%20Render%20verificado%20no%20Node%20com%20dados%20sinteticos%3B%20npm%20test%20verde. completed_at=2026-09-11T08:01:07-03:00 updated_at=2026-09-11T08:01:07-03:00 completion_turn_key=local_completion_0dcbc6e6feba3b7799e5e19c7413094c -->
- [x] [P1] API de analise por post: descobrir o papel da conta (hoje post adversario recebe analise de titular); modo ataque para adversario sob ataque = O que esse ataque revela, propositivo, nunca amplificar a acusacao; sem comentario inventado nem de outro post no caminho por post (inv. 13).
  <!-- loopx:todo todo_id=todo_510bd15b8318 status=done task_class=advancement_task action_kind=implement claimed_by=fase0-fundacao completion_continuation=active_goal target_key=api%2Fanalisar-comentarios-ia.js evidence=api%2Fanalisar-comentarios-ia.js:%20botao%20de%20post%20consulta%20o%20papel%20da%20conta%20%28antes%20adversario%20recebia%20instrucao%20de%20titular%29%3B%20modo%20ataque%20%3D%20montarPromptAtaqueAdversario%2C%20propositivo%2C%20proibe%20amplificar%20acusacao%20e%20agir%20no%20post%20do%20rival%2C%20cache%20ataque:%3Cid%3E%3B%20caminho%20por%20post%20nao%20analisa%20sem%20comentario%20real%20%28422%29%20e%20falha%20do%20modelo%20vira%20ausencia%20%28502%29%2C%20sem%20contingencia.%20Teste%20com%20fetch%20simulado:%208%20casos%20passam. completed_at=2026-09-11T08:01:08-03:00 updated_at=2026-09-11T08:01:08-03:00 completion_turn_key=local_completion_c88b9cd949401f4069afa3d3889e15b2 -->
- [ ] [P2] DEPOIS, nao agora: alerta por e-mail quando post NOSSO entrar em ataque. Depende da conta Resend (portao do dono). Adversario nunca dispara e-mail.
  <!-- loopx:todo todo_id=todo_fb5869c394cb status=open task_class=advancement_task action_kind=implement claimed_by=fase0-fundacao target_key=supabase%2Ffunctions%2Fsend-alerts updated_at=2026-09-11T07:43:22-03:00 -->
- [ ] [P1] Passivo inv. 13 + seguranca na API de analise: caminhos por conta e por rede ainda (a) inventam comentarios quando a fila esta vazia, (b) usam comentarios de outros posts, (c) devolvem gerarDiagnosticoContingencia com percentuais fixos como ok:true. Alem disso ha chaves de API escritas no codigo (Gemini e NVIDIA em api/analisar-comentarios-ia.js, NVIDIA em web/ai-service.js) - rotacionar e mover para variavel de ambiente.
  <!-- loopx:todo todo_id=todo_cde87aa35006 status=open task_class=advancement_task action_kind=implement claimed_by=fase0-fundacao target_key=api%2Fanalisar-comentarios-ia.js updated_at=2026-09-11T08:01:09-03:00 -->

## Next Action

- [P0] Cadastrar os primeiros canais de YouTube alvos na interface (/cadastro.html) e disparar a primeira rodada de coleta real (executar-coleta-youtube.mjs).

## Recent User Feedback

- Usuário solicitou inclusão do motor Kimi (Moonshot AI) junto com os demais (Gemini, OpenAI, Anthropic, DeepSeek, OpenRouter, NVIDIA) no modal de chaves.
- Verificação visual e interativa realizada com sucesso via subagente de browser.

## Progress Ledger

- Implementado novo frontend War Room com design tokens escuros, tipografia tabular JetBrains Mono e Plus Jakarta Sans, termômetro executivo e drawer lateral de alvos.
- Implementado e verificado via subagente de browser o Painel Modal de Motores de I.A. suportando 7 engines: Gemini, OpenAI, Anthropic, DeepSeek, Kimi (Moonshot), OpenRouter e NVIDIA.
- Validado o teste de conexão e o fluxo de classificação semântica no Laboratório de Diagnóstico Eleitoral.


