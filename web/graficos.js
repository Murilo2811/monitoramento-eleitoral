// Gráficos em SVG, escritos à mão.
//
// Sem biblioteca de propósito. Chart.js ou D3 via CDN significaria que uma
// tela cujo argumento inteiro é "não falho em silêncio" passaria a depender de
// um servidor de terceiros que, bloqueado, deixa o gráfico em branco sem
// avisar ninguém. São dois tipos de gráfico; cabem aqui.
//
// Módulo de apresentação pura: monta string de SVG e nada mais. Nenhum acesso
// ao DOM, ao banco ou a `window`.

function escapar(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Taxas de mobilização vivem na casa dos milésimos de por cento. Duas casas
// decimais transformariam 0,0008% e 0,0002% no mesmo "0,00%" — dois números
// que diferem em 4x virariam o mesmo número na tela.
export function fmtTaxa(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return null;
  const pct = Number(v) * 100;
  const casas = pct !== 0 && Math.abs(pct) < 0.01 ? 4 : 2;
  return pct.toFixed(casas).replace(".", ",") + "%";
}

export function fmtInteiro(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return null;
  return Number(v).toLocaleString("pt-BR");
}

/**
 * Barras horizontais com eixo e linhas de referência.
 *
 * itens:       [{ rotulo, subtitulo?, valor, destaque? }]  valor null = sem dado
 * referencias: [{ rotulo, valor }]  linhas tracejadas — é aqui que entram as
 *              contas fora de faixa da invariante 12: presentes na tela,
 *              rotuladas, e fora do ranking.
 */
export function graficoBarras({
  itens = [],
  referencias = [],
  formatar = fmtTaxa,
  largura = 620,
  alturaBarra = 30,
  espaco = 16,
  margemEsq = 176,
  margemDir = 92,
  cor = "#3b82f6",
  corDestaque = "#10b981",
  corReferencia = "#f59e0b",
} = {}) {
  if (!itens.length) return "";

  const valores = [
    ...itens.map((i) => i.valor),
    ...referencias.map((r) => r.valor),
  ].filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)));

  const max = valores.length ? Math.max(...valores) : 0;
  if (!(max > 0)) return "";

  const escala = max * 1.14; // folga para o rótulo do valor não encostar na borda
  const util = largura - margemEsq - margemDir;
  const fundo = itens.length * (alturaBarra + espaco) - espaco;
  const altura = fundo + (referencias.length ? 40 : 20) + 16;
  const x = (v) => margemEsq + (Number(v) / escala) * util;

  const barras = itens.map((item, i) => {
    const y = i * (alturaBarra + espaco);
    const meio = y + alturaBarra / 2;
    const semDado = item.valor === null || item.valor === undefined;
    const w = semDado ? 0 : Math.max(x(item.valor) - margemEsq, 2);
    const preenchimento = item.destaque ? corDestaque : cor;

    return `
      <g>
        <text x="${margemEsq - 14}" y="${item.subtitulo ? meio - 2 : meio + 4}" text-anchor="end"
              font-size="12.5" font-weight="${item.destaque ? 700 : 500}"
              fill="${item.destaque ? "var(--text-primary)" : "var(--text-secondary)"}">${escapar(item.rotulo)}</text>
        ${item.subtitulo
          ? `<text x="${margemEsq - 14}" y="${meio + 12}" text-anchor="end" font-size="10.5"
                   fill="var(--text-muted)">${escapar(item.subtitulo)}</text>`
          : ""}
        ${semDado
          ? `<text x="${margemEsq + 8}" y="${meio + 4}" font-size="11.5" font-style="italic"
                   fill="var(--text-muted)">sem base de seguidores — taxa indisponível</text>`
          : `<rect x="${margemEsq}" y="${y}" width="${w}" height="${alturaBarra}" rx="4"
                   fill="${preenchimento}" fill-opacity="${item.destaque ? 0.95 : 0.65}"></rect>
             <text x="${margemEsq + w + 10}" y="${meio + 4}" font-size="12"
                   font-family="ui-monospace, SFMono-Regular, monospace"
                   font-weight="${item.destaque ? 700 : 500}"
                   fill="${item.destaque ? "var(--text-primary)" : "var(--text-secondary)"}">${escapar(formatar(item.valor))}</text>`}
      </g>`;
  }).join("");

  const linhas = referencias.map((r) => {
    if (r.valor === null || r.valor === undefined) return "";
    const px = x(r.valor);
    return `
      <g>
        <line x1="${px}" y1="-8" x2="${px}" y2="${fundo + 6}" stroke="${corReferencia}"
              stroke-width="1.5" stroke-dasharray="4 4" stroke-opacity="0.9"></line>
        <text x="${px}" y="${fundo + 24}" text-anchor="middle" font-size="10.5"
              fill="${corReferencia}">${escapar(r.rotulo)}</text>
      </g>`;
  }).join("");

  return `
    <svg viewBox="0 0 ${largura} ${altura}" width="100%" role="img"
         font-family="system-ui, -apple-system, sans-serif" style="height:auto; overflow:visible;">
      <g transform="translate(0,14)">
        <line x1="${margemEsq}" y1="-8" x2="${margemEsq}" y2="${fundo + 6}"
              stroke="var(--border-strong)" stroke-width="1"></line>
        ${barras}
        ${linhas}
      </g>
    </svg>`;
}

/**
 * Colunas verticais para os melhores posts, com a mediana como régua.
 *
 * A mediana não é enfeite: sem ela, um post de 12 mil curtidas parece ótimo
 * mesmo numa conta que faz 15 mil de rotina. É a régua que transforma "número
 * grande" em "acima ou abaixo do normal desta conta".
 */
export function graficoColunas({
  itens = [],
  mediana = null,
  formatar = fmtInteiro,
  largura = 620,
  alturaPlot = 190,
  margemEsq = 16,
  margemDir = 16,
  cor = "#3b82f6",
  corDestaque = "#10b981",
  corMediana = "#f59e0b",
} = {}) {
  if (!itens.length) return "";

  const max = Math.max(...itens.map((i) => Number(i.valor) || 0), Number(mediana) || 0);
  if (!(max > 0)) return "";

  const escala = max * 1.18; // espaço para o número acima da coluna
  const util = largura - margemEsq - margemDir;
  const passo = util / itens.length;
  const larguraCol = Math.min(passo * 0.62, 64);
  const alturaRotulo = 42;
  const altura = alturaPlot + alturaRotulo + 12;
  const y = (v) => alturaPlot - (Number(v) / escala) * alturaPlot;

  const colunas = itens.map((item, i) => {
    const cx = margemEsq + passo * i + passo / 2;
    const topo = y(item.valor);
    const h = Math.max(alturaPlot - topo, 2);
    return `
      <g>
        <rect x="${cx - larguraCol / 2}" y="${topo}" width="${larguraCol}" height="${h}" rx="4"
              fill="${item.destaque ? corDestaque : cor}"
              fill-opacity="${item.destaque ? 0.95 : 0.65}"></rect>
        <text x="${cx}" y="${topo - 7}" text-anchor="middle" font-size="11.5"
              font-family="ui-monospace, SFMono-Regular, monospace" font-weight="600"
              fill="var(--text-primary)">${escapar(formatar(item.valor))}</text>
        <text x="${cx}" y="${alturaPlot + 17}" text-anchor="middle" font-size="10.5"
              fill="var(--text-secondary)">${escapar(item.rotulo)}</text>
        ${item.subtitulo
          ? `<text x="${cx}" y="${alturaPlot + 31}" text-anchor="middle" font-size="9.5"
                   fill="var(--text-muted)">${escapar(item.subtitulo)}</text>`
          : ""}
      </g>`;
  }).join("");

  const reguaMediana = mediana === null || mediana === undefined ? "" : `
    <g>
      <line x1="${margemEsq}" y1="${y(mediana)}" x2="${largura - margemDir}" y2="${y(mediana)}"
            stroke="${corMediana}" stroke-width="1.5" stroke-dasharray="5 4"
            stroke-opacity="0.9"></line>
      <text x="${largura - margemDir}" y="${y(mediana) - 6}" text-anchor="end" font-size="10.5"
            fill="${corMediana}">mediana · ${escapar(formatar(mediana))}</text>
    </g>`;

  return `
    <svg viewBox="0 0 ${largura} ${altura}" width="100%" role="img"
         font-family="system-ui, -apple-system, sans-serif" style="height:auto; overflow:visible;">
      <line x1="${margemEsq}" y1="${alturaPlot}" x2="${largura - margemDir}" y2="${alturaPlot}"
            stroke="var(--border-strong)" stroke-width="1"></line>
      ${colunas}
      ${reguaMediana}
    </svg>`;
}

/**
 * Rampa de calor para o mapa: do frio (pouco peso) ao quente (muito peso).
 *
 * `valor` e `max` no mesmo domínio; devolve uma cor. Fora do domínio — sem
 * dado — devolve null, e quem chama decide como pintar a ausência. Devolver
 * uma cor fria para "sem dado" faria ausência parecer valor baixo, que é
 * exatamente o que a invariante 7 proíbe.
 */
export function corDeCalor(valor, max, { opacidadeMin = 0.12, opacidadeMax = 0.92 } = {}) {
  if (valor === null || valor === undefined || !(Number(max) > 0)) return null;
  const v = Number(valor);
  if (!Number.isFinite(v) || v < 0) return null;
  // Raiz quadrada porque a distribuição é muito concentrada: São Paulo capital
  // sozinha tem mais peso que as dez menores regiões somadas, e numa escala
  // linear todas elas ficariam visualmente idênticas ao fundo.
  const t = Math.sqrt(Math.min(v / Number(max), 1));
  const opacidade = opacidadeMin + t * (opacidadeMax - opacidadeMin);
  return `rgba(59, 130, 246, ${opacidade.toFixed(3)})`;
}
