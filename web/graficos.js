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
  cor = "#3b82f6",
  corDestaque = "#10b981",
  corReferencia = "#f59e0b",
  // Aceitos e ignorados: eram geometria do SVG antigo. Ficam na assinatura para
  // não quebrar chamada existente que ainda os passe.
  largura, alturaBarra, espaco, margemEsq, margemDir,
} = {}) {
  if (!itens.length) return "";

  const valores = [
    ...itens.map((i) => i.valor),
    ...referencias.map((r) => r.valor),
  ].filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)));

  const max = valores.length ? Math.max(...valores) : 0;
  if (!(max > 0)) return "";

  // Barra mínima visível: 0,8% do trilho. Uma fatia de 0,1% que renderiza com
  // largura zero vira ausência aos olhos de quem lê — e ausência e valor baixo
  // real são coisas diferentes (inv. 7).
  const pct = (v) => Math.max((Number(v) / max) * 100, 0.8);

  const linhas = itens.map((item) => {
    const semDado = item.valor === null || item.valor === undefined;
    const preenchimento = item.destaque ? corDestaque : cor;

    return `
      <div class="gb-linha${item.destaque ? " destaque" : ""}">
        <div class="gb-rotulo">
          <span class="gb-nome">${escapar(item.rotulo)}</span>
          ${item.subtitulo ? `<span class="gb-sub">${escapar(item.subtitulo)}</span>` : ""}
        </div>
        ${semDado
          ? `<div class="gb-trilho"><span class="gb-sem-dado">sem base de seguidores — taxa indisponível</span></div>
             <div class="gb-valor gb-sem-dado">—</div>`
          : `<div class="gb-trilho">
               <div class="gb-barra" style="width:${pct(item.valor).toFixed(2)}%; background:${preenchimento}; opacity:${item.destaque ? 0.95 : 0.62};"></div>
             </div>
             <div class="gb-valor">${escapar(formatar(item.valor))}</div>`}
      </div>`;
  }).join("");

  // A legenda da referência é centrada na marca por padrão. Perto das bordas isso
  // a joga para fora do gráfico — e o rótulo carrega justamente a informação que
  // impede a leitura errada ("40× maior", a inv. 12 escrita). Então a âncora
  // acompanha a posição: colada à esquerda no começo, à direita no fim.
  const marcas = referencias
    .filter((r) => r.valor !== null && r.valor !== undefined)
    .map((r) => {
      const p = pct(r.valor);
      const ancora = p > 62 ? " fim" : (p < 14 ? " inicio" : "");
      return `
      <div class="gb-ref${ancora}" style="left:${p.toFixed(2)}%; border-color:${corReferencia};">
        <span class="gb-ref-rotulo" style="color:${corReferencia};">${escapar(r.rotulo)}</span>
      </div>`;
    }).join("");

  return `
    <div class="grafico-barras">
      ${linhas}
      ${marcas ? `<div class="gb-refs">${marcas}</div>` : ""}
    </div>`;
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
  rotuloRegua = "mediana",
  formatar = fmtInteiro,
  largura = 620,
  alturaPlot = 190,
  margemEsq = 16,
  margemDir = null,
  cor = "#3b82f6",
  corDestaque = "#10b981",
  corMediana = "#f59e0b",
} = {}) {
  if (!itens.length) return "";

  const max = Math.max(...itens.map((i) => Number(i.valor) || 0), Number(mediana) || 0);
  if (!(max > 0)) return "";

  const temRegua = mediana !== null && mediana !== undefined;

  // O rótulo da régua ganha calha própria fora da área das colunas.
  //
  // Antes ele era ancorado à direita DENTRO do plot, na altura da linha — e
  // colidia com a última coluna sempre que ela ficava perto da mediana. Isso não
  // é caso raro: por definição, metade dos posts fica perto da mediana. Qualquer
  // conserto que dependa de "afastar quando estiver perto" volta a errar na
  // próxima coleta; reservar espaço é o único que não depende do dado.
  const margemDirEfetiva = margemDir ?? (temRegua ? 92 : 16);

  const escala = max * 1.18; // espaço para o número acima da coluna
  const util = largura - margemEsq - margemDirEfetiva;
  const passo = util / itens.length;
  const larguraCol = Math.min(passo * 0.62, 64);
  const temNota = itens.some((i) => i.nota);
  const alturaRotulo = temNota ? 56 : 42;
  const altura = alturaPlot + alturaRotulo + 12;
  const y = (v) => alturaPlot - (Number(v) / escala) * alturaPlot;
  const xFimDoPlot = largura - margemDirEfetiva;

  const colunas = itens.map((item, i) => {
    const cx = margemEsq + passo * i + passo / 2;
    const topo = y(item.valor);
    const h = Math.max(alturaPlot - topo, 2);
    // Cor declarada pelo item ganha do esquema de destaque: quando a cor carrega
    // significado próprio (a rede do post), pintar por destaque apagaria esse
    // significado justamente na coluna mais importante.
    const preenchimento = item.cor || (item.destaque ? corDestaque : cor);
    const opacidade = item.cor ? 0.92 : (item.destaque ? 0.95 : 0.65);
    return `
      <g>
        <rect x="${cx - larguraCol / 2}" y="${topo}" width="${larguraCol}" height="${h}" rx="4"
              fill="${preenchimento}" fill-opacity="${opacidade}"></rect>
        <text x="${cx}" y="${topo - 7}" text-anchor="middle" font-size="11.5"
              font-family="ui-monospace, SFMono-Regular, monospace" font-weight="600"
              fill="var(--text-primary)">${escapar(formatar(item.valor))}</text>
        <text x="${cx}" y="${alturaPlot + 17}" text-anchor="middle" font-size="10.5"
              fill="var(--text-secondary)">${escapar(item.rotulo)}</text>
        ${item.subtitulo
          ? `<text x="${cx}" y="${alturaPlot + 31}" text-anchor="middle" font-size="9.5"
                   fill="var(--text-muted)">${escapar(item.subtitulo)}</text>`
          : ""}
        ${item.nota
          ? `<text x="${cx}" y="${alturaPlot + (item.subtitulo ? 45 : 31)}" text-anchor="middle"
                   font-size="9.5" font-family="ui-monospace, SFMono-Regular, monospace"
                   fill="var(--text-muted)">${escapar(item.nota)}</text>`
          : ""}
      </g>`;
  }).join("");

  const reguaMediana = !temRegua ? "" : `
    <g>
      <line x1="${margemEsq}" y1="${y(mediana)}" x2="${xFimDoPlot}" y2="${y(mediana)}"
            stroke="${corMediana}" stroke-width="1.5" stroke-dasharray="5 4"
            stroke-opacity="0.9"></line>
      <text x="${xFimDoPlot + 8}" y="${y(mediana) - 2}" font-size="9.5"
            fill="${corMediana}">${escapar(rotuloRegua)}</text>
      <text x="${xFimDoPlot + 8}" y="${y(mediana) + 10}" font-size="10.5"
            font-family="ui-monospace, SFMono-Regular, monospace" font-weight="600"
            fill="${corMediana}">${escapar(formatar(mediana))}</text>
    </g>`;

  return `
    <svg viewBox="0 0 ${largura} ${altura}" width="100%" role="img"
         font-family="system-ui, -apple-system, sans-serif" style="height:auto; overflow:visible;">
      <line x1="${margemEsq}" y1="${alturaPlot}" x2="${xFimDoPlot}" y2="${alturaPlot}"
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
