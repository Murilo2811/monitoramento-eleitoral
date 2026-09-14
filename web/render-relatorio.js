// Renderização do relatório em PDF: estrutura → HTML. Sem DOM, sem banco, sem rede.
//
// Está separada do relatorio.html de propósito. O HTML que vai para o papel é a
// coisa deste projeto com menos chance de ser conferida por alguém: um PDF sai da
// mão do operador e circula no partido sem que ninguém possa checar o número contra
// a tela. Então ele precisa ser testável sozinho — e uma função que devolve string é
// testável, um <script> dentro de um HTML autenticado não é.
//
// Importa os formatadores de logic-tela.js, nunca de shared.js: shared.js carrega o
// cliente do Supabase de uma URL, e isso impediria o Node de rodar o teste.

import { esc, horaSP, num, taxa, estaVelho, renderizarBotaoSaibaMais } from "./logic-tela.js?v=1.2";
import { ausenciasDeclaradas } from "./logic-relatorio.js?v=1.0";

// Ausência tem forma própria: caixa hachurada com o motivo escrito. Nunca um zero,
// nunca uma seção que simplesmente não aparece — o leitor não distingue "não há
// dado" de "esta seção não existe neste relatório" (inv. 2, 7 e 13).
const blocoAusente = (titulo, motivo, chave = null) => `
  <section>
    <h2>${esc(titulo)}${chave ? ` ${renderizarBotaoSaibaMais(chave)}` : ""}</h2>
    <div class="ausente"><strong>Sem dado</strong>${esc(motivo)}</div>
  </section>`;

// Cópia deliberada do mapa que o painel tem: o relatório roda no Node, sem o
// index.html por perto, e é essa independência que permite gerar o PDF em teste
// sem sessão de navegador. Rede desconhecida cai para a própria chave.
const NOMES_DE_REDE = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", x: "X" };

const marcaDeColeta = (iso) => iso
  ? `<span class="${estaVelho(iso) ? "defasado" : ""}">coletado ${esc(horaSP(iso))}${
      estaVelho(iso) ? " — defasado" : ""}</span>`
  : '<span class="defasado">sem horário de coleta</span>';

export function secaoVeredito(bloco, narrativa, periodo) {
  if (!bloco.presente) return blocoAusente("Leitura do período", bloco.motivo, "relatorio_resumo_executivo");
  const { proprio, concorrentes } = bloco.dados;
  return `
    <section>
      <h2>Leitura do período ${renderizarBotaoSaibaMais("relatorio_resumo_executivo")}</h2>
      <p class="veredito">${esc(proprio.handle)} publicou ${
        proprio.posts === null || proprio.posts === undefined
          ? "<em>nenhum post medido</em>" : `${esc(String(proprio.posts))} ${
            Number(proprio.posts) === 1 ? "post" : "posts"}`} em ${periodo.dias}
        ${periodo.dias === 1 ? "dia" : "dias"}, medido contra ${concorrentes}
        ${concorrentes === 1 ? "concorrente" : "concorrentes"}.</p>
      ${narrativa
        ? `<p>${esc(narrativa.texto)}</p>
           <p class="referencia">Texto gerado por ${esc(narrativa.engine)} a partir dos
              números agregados deste relatório. Nenhum comentário de eleitor foi
              enviado ao modelo.</p>`
        : `<div class="ausente"><strong>Leitura automática indisponível</strong>${
             esc(bloco.dados.narrativa_ia ?? "IA não configurada")} — os números abaixo
             continuam válidos.</div>`}
    </section>`;
}

export function secaoRanking(bloco) {
  if (!bloco.presente) return blocoAusente("Como estamos contra o páreo", bloco.motivo, "relatorio_posicao_disputa");
  const { grupos, referencias, denominador } = bloco.dados;

  const tabela = (g) => `
    <h3>${esc(g.network)}</h3>
    <table>
      <thead><tr>
        <th>Conta</th><th class="num">Seguidores</th><th class="num">Posts</th>
        <th class="num">Mobilização</th><th class="num">Vaidade</th>
      </tr></thead>
      <tbody>${g.pareo.map((c) => `
        <tr class="${c.role === "proprio" ? "proprio" : ""}">
          <td>${esc(c.handle)}${c.role === "proprio" ? " (nossa campanha)" : ""}</td>
          <td class="num">${num(c.followers)}</td>
          <td class="num">${num(c.posts)}</td>
          <td class="num">${taxa(c.mobilizacao_pct)}${
            c.mobilizacao_e_completa === false ? "*" : ""}</td>
          <td class="num">${taxa(c.vaidade_pct)}</td>
        </tr>`).join("")}
      </tbody>
    </table>`;

  return `
    <section>
      <h2>Como estamos contra o páreo ${renderizarBotaoSaibaMais("relatorio_posicao_disputa")}</h2>
      ${grupos.map(tabela).join("")}
      ${denominador ? `<p class="denominador">Comparação entre as contas monitoradas —
        ${esc(denominador)}. Estar à frente do páreo monitorado não é estar à frente
        da disputa.</p>` : ""}
      <p class="referencia">* mobilização aproximada por comentários: Instagram e
         YouTube não expõem compartilhamento público.</p>
      ${referencias.length ? `
        <p class="referencia">Fora da faixa comparável, exibidas só como referência:
        ${referencias.map((c) => `${esc(c.handle)} (${num(c.followers)} seguidores)`).join(", ")}.
        Contas de ordens de grandeza diferentes não dividem ranking — a comparação
        seria aritmeticamente correta e factualmente falsa.</p>` : ""}
    </section>`;
}

export function secaoConteudos(bloco) {
  if (!bloco.presente) return blocoAusente("O que rendeu e o que não rendeu", bloco.motivo, "relatorio_conteudos");
  const { melhores, piores, medianas, total } = bloco.dados;

  // Só o número do post entra. Legenda é texto escrito por terceiro e não acrescenta
  // nada que a métrica já não diga — e num documento que circula, cada campo de texto
  // a mais é uma chance a mais de vazar o que não devia (inv. 5 e 10).
  //
  // Alta/queda é contra a régua da PRÓPRIA rede, não contra um número único: com
  // duas redes na tabela, uma régua só pintaria de queda quase todo post da rede
  // menor e de alta quase todo post da maior. Num documento impresso, que não tem
  // como ser corrigido depois, essa cor vira uma acusação errada.
  const linha = (p) => `
    <tr>
      <td>${esc(p.format ?? "sem formato")}</td>
      <td>${esc(horaSP(p.published_at) ?? "sem data")}</td>
      <td class="num">${num(p.likes)}</td>
      <td class="num">${num(p.comments)}</td>
      <td class="num ${p.multiplo === null || p.multiplo === undefined
        ? "" : (p.multiplo >= 1 ? "alta" : "queda")}">${num(p.engajamento)}</td>
      <td class="referencia">${marcaDeColeta(p.collected_at)}</td>
    </tr>`;
  const cabecalho = `<thead><tr><th>Formato</th><th>Publicado</th><th class="num">Curtidas</th>
    <th class="num">Comentários</th><th class="num">Engajamento</th><th>Coleta</th></tr></thead>`;

  const reguas = (medianas ?? [])
    .map(([rede, m]) => `${esc(NOMES_DE_REDE[rede] || rede)} ${num(m)}`)
    .join(" · ");

  return `
    <section>
      <h2>O que rendeu e o que não rendeu ${renderizarBotaoSaibaMais("relatorio_conteudos")}</h2>
      <p class="referencia">Mediana por rede no período — ${reguas} interações,
         sobre ${total} ${total === 1 ? "post medido" : "posts medidos"}. É a régua, e ela é
         por rede porque curtida de uma rede não vale curtida de outra: sem isso, um número
         grande parece bom mesmo numa conta que faz mais de rotina, e o melhor post de uma
         rede pequena parece fracasso.</p>
      <h3>Melhores</h3>
      <table>${cabecalho}<tbody>${melhores.map(linha).join("")}</tbody></table>
      <h3>Piores</h3>
      <table>${cabecalho}<tbody>${piores.map(linha).join("")}</tbody></table>
    </section>`;
}

export function secaoFatia(bloco) {
  if (!bloco.presente) return blocoAusente("Fatia da conversa", bloco.motivo, "relatorio_fatia");
  return `
    <section>
      <h2>Fatia da conversa ${renderizarBotaoSaibaMais("relatorio_fatia")}</h2>
      ${bloco.dados.blocos.map((b) => `
        <h3>${esc(b.rede)}</h3>
        <table>
          <thead><tr><th>Conta</th><th class="num">Fatia</th>
            <th class="num">Posts medidos</th></tr></thead>
          <tbody>${b.linhas.map((l) => `
            <tr class="${l.role === "proprio" ? "proprio" : ""}">
              <td>${esc(l.handle)}</td>
              <td class="num">${l.share_of_voice === null || l.share_of_voice === undefined
                ? `<span class="referencia">${esc(l.motivo_sem_share ?? "sem fatia")}</span>`
                : `${(Number(l.share_of_voice) * 100).toFixed(1)}%`}</td>
              <td class="num">${num(l.posts_medidos)}</td>
            </tr>`).join("")}
          </tbody>
        </table>
        ${Number(b.contas_fora_do_calculo) > 0 ? `<p class="referencia">
          ${b.contas_fora_do_calculo} ${Number(b.contas_fora_do_calculo) === 1
            ? "conta ativa ficou" : "contas ativas ficaram"} fora do denominador.
          Conta que some do denominador infla a fatia de todo mundo.</p>` : ""}`).join("")}
      ${bloco.dados.denominadores.map((d) => `<p class="denominador">${esc(d)}</p>`).join("")}
    </section>`;
}

export function secaoFormato(bloco) {
  if (!bloco.presente) return blocoAusente("Rendimento por formato", bloco.motivo, "relatorio_formato");
  return `
    <section>
      <h2>Rendimento por formato ${renderizarBotaoSaibaMais("relatorio_formato")}</h2>
      ${bloco.dados.blocos.map((b) => `
        <h3>${esc(b.rede)}</h3>
        <table>
          <thead><tr><th>Formato</th><th class="num">Mediana</th>
            <th class="num">Amostra</th></tr></thead>
          <tbody>${b.formatos.map((f) => `
            <tr>
              <td>${esc(f.format)}</td>
              <td class="num">${num(Math.round(Number(f.mediana_interacoes)))}</td>
              <td class="num">${num(f.n)}${Number(f.n) < 4
                ? ' <span class="referencia">(amostra pequena)</span>' : ""}</td>
            </tr>`).join("")}
          </tbody>
        </table>`).join("")}
    </section>`;
}

export function secaoSentimento(bloco) {
  if (!bloco.presente) return blocoAusente("Sentimento dos comentários", bloco.motivo, "relatorio_clima_opiniao");
  const s = bloco.dados;
  return `
    <section>
      <h2>Sentimento dos comentários ${renderizarBotaoSaibaMais("relatorio_clima_opiniao")}</h2>
      <table>
        <thead><tr><th>Categoria</th><th class="num">Comentários</th>
          <th class="num">Proporção</th></tr></thead>
        <tbody>
          <tr><td>Positivo</td><td class="num">${num(s.positivos)}</td>
              <td class="num">${s.pct_positivo}%</td></tr>
          <tr><td>Negativo</td><td class="num">${num(s.negativos)}</td>
              <td class="num">${s.pct_negativo}%</td></tr>
          <tr><td>Irônico / indeterminado</td><td class="num">${num(s.ironicos)}</td>
              <td class="num">${s.pct_ironico}%</td></tr>
        </tbody>
      </table>
      <p class="referencia">Sobre ${num(s.analisados)} comentários analisados no período.
         A categoria "irônico/indeterminado" existe porque o modelo erra ironia em
         português político — ela não é ruído, é a medida da própria dúvida.
         Nenhum texto de comentário é reproduzido neste documento.</p>
    </section>`;
}

export function secaoSaude(bloco) {
  if (!bloco.presente) return blocoAusente("Saúde da coleta", bloco.motivo, "relatorio_saude");
  const { redes, todas_saudaveis } = bloco.dados;
  return `
    <section>
      <h2>Saúde da coleta ${renderizarBotaoSaibaMais("relatorio_saude")}</h2>
      ${todas_saudaveis ? "" : `<div class="aviso">Pelo menos uma rede parou de coletar.
        Os números deste relatório param onde a coleta parou.</div>`}
      <table>
        <thead><tr><th>Rede</th><th>Última coleta bem-sucedida</th>
          <th class="num">Falhas seguidas</th></tr></thead>
        <tbody>${redes.map((r) => `
          <tr>
            <td>${esc(r.network)}</td>
            <td>${r.last_success_at
              ? `${esc(horaSP(r.last_success_at))}${estaVelho(r.last_success_at)
                  ? ' <span class="defasado">(defasada)</span>' : ""}`
              : '<span class="defasado">nunca coletou com sucesso</span>'}</td>
            <td class="num ${Number(r.consecutive_failures) > 0 ? "queda" : ""}">${
              num(r.consecutive_failures)}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </section>`;
}

/**
 * Documento inteiro, na ordem do papel.
 *
 * `agora` é injetável para o teste poder fixar o horário de geração. Sem isso o
 * relatório mudaria a cada execução e a asserção viraria uma expressão regular frouxa.
 */
export function renderizarRelatorio(rel, { narrativa = null, falhas = [], agora = null } = {}) {
  const c = rel.campanha ?? {};
  const dia = (iso) => (horaSP(iso) ?? "").split(" ")[0] || "sem data";
  const ausencias = ausenciasDeclaradas(rel);
  const geradoEm = horaSP(agora ?? new Date().toISOString());

  return `
    <header class="capa">
      <h1>Relatório de Desempenho Digital</h1>
      <p class="sub">${esc(c.candidato ?? "Campanha")}${c.cargo ? ` — ${esc(c.cargo)}` : ""}${
        c.territorio ? ` · ${esc(c.territorio)}` : ""}</p>
      <dl>
        <dt>Período</dt><dd>${esc(dia(rel.periodo.inicio))} a ${esc(dia(rel.periodo.fim))}
          (${rel.periodo.dias} ${rel.periodo.dias === 1 ? "dia" : "dias"})</dd>
        <dt>Gerado em</dt><dd>${esc(geradoEm)} (horário de Brasília)</dd>
        ${ausencias.length ? `<dt>Sem dado</dt><dd>${ausencias.length}
          ${ausencias.length === 1 ? "seção" : "seções"} sem base suficiente — cada uma
          diz o motivo no lugar do número</dd>` : ""}
      </dl>
    </header>

    ${rel.serie.periodo_excede_serie ? `<div class="aviso">${esc(rel.serie.aviso)}</div>` : ""}
    ${falhas.length ? `<div class="aviso">Consultas que falharam nesta geração:
       ${esc(falhas.join("; "))}. As seções correspondentes aparecem como sem dado,
       não como zero.</div>` : ""}

    ${secaoVeredito(rel.blocos.veredito, narrativa, rel.periodo)}
    ${secaoRanking(rel.blocos.ranking)}
    ${secaoConteudos(rel.blocos.conteudos)}
    ${secaoFatia(rel.blocos.fatia)}
    ${secaoFormato(rel.blocos.formato)}
    ${secaoSentimento(rel.blocos.sentimento)}
    ${secaoSaude(rel.blocos.saude)}

    <footer class="ressalvas">
      <h3>Como ler estes números</h3>
      <ul>${rel.ressalvas.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
    </footer>`;
}
