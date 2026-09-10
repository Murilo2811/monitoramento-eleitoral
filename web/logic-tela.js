// Lógica pura da tela híbrida. Sem imports, sem cliente de banco, sem DOM —
// é o que permite testá-la com `node web/logic-tela.test.mjs`.
//
// O `shared.js` reexporta tudo daqui, então quem consome não precisa saber que
// este arquivo existe.

// Abaixo disto não há "semana anterior" para comparar, e o veredito semanal
// seria uma afirmação sobre um período que ninguém mediu.
export const DIAS_PARA_VEREDITO_SEMANAL = 14;

// Post sob ataque (requisito S7): proporção comentários/curtidas muito acima da
// mediana do conjunto medido. É o sinal mais precoce que este sistema produz —
// aparece em horas, não em semanas — e por isso é ele que sustenta a tela
// enquanto não há série para o veredito semanal.
//
// O piso de comentários não é decoração: 2 comentários em 1 curtida dá
// proporção 2,0 e não significa nada. E abaixo de 4 posts medidos não existe
// mediana com sentido, então a função devolve lista vazia em vez de apontar
// ataque onde só há amostra pequena.
export function calcularSobAtaque(postsLatest, { minComentarios = 10, fator = 3 } = {}) {
  const comRazao = (postsLatest ?? [])
    .filter((p) => p.comments !== null && p.comments !== undefined
                && p.likes !== null && p.likes !== undefined && p.likes > 0)
    .map((p) => ({ ...p, razao: p.comments / p.likes }));

  if (comRazao.length < 4) return [];

  const ordenadas = comRazao.map((p) => p.razao).sort((a, b) => a - b);
  const mediana = ordenadas[Math.floor(ordenadas.length / 2)];
  if (!(mediana > 0)) return [];

  return comRazao
    .filter((p) => p.comments >= minComentarios && p.razao >= mediana * fator)
    .sort((a, b) => b.razao - a.razao);
}

// Qual das duas telas mostrar. Separada para poder ser testada sozinha: é a
// decisão que faz a tela ser híbrida, e ela precisa ser previsível.
export function modoDaTela(diasDeSerie, temRanking) {
  if (!temRanking) return "vazio";
  if (diasDeSerie === null || diasDeSerie === undefined) return "semanal";
  return diasDeSerie < DIAS_PARA_VEREDITO_SEMANAL ? "reta_final" : "semanal";
}

// Piso de exibição de sentimento. Abaixo disto a tela diz "amostra insuficiente"
// e mostra a contagem crua — nunca percentual. Dois comentários negativos em dois
// analisados dariam "100% negativo", que é aritmeticamente correto e factualmente
// uma invenção. É a mesma regra do piso geográfico (§ 2.4 da spec).
export const PISO_SENTIMENTO = 10;

/**
 * Resume uma linha de v_post_sentiment para a tela.
 *
 * Devolve `null` quando não há análise nenhuma — e ausência não é zero, então quem
 * chama tem de renderizar "não analisado", não "0% negativo". Com análise abaixo do
 * piso, devolve `confiavel: false` e sem percentual: a contagem aparece, a
 * porcentagem não.
 */
export function resumirSentimento(linha, { piso = PISO_SENTIMENTO } = {}) {
  const n = Number(linha?.analisados ?? 0);
  if (!linha || !(n > 0)) return null;

  const parte = (v) => Math.round((Number(v ?? 0) / n) * 100);
  const positivos = Number(linha.positivos ?? 0);
  const negativos = Number(linha.negativos ?? 0);
  const ironicos = Number(linha.ironicos ?? 0);

  if (n < piso) {
    return { analisados: n, confiavel: false, positivos, negativos, ironicos };
  }

  return {
    analisados: n,
    confiavel: true,
    positivos,
    negativos,
    ironicos,
    pct_positivo: parte(positivos),
    pct_negativo: parte(negativos),
    pct_ironico: parte(ironicos),
    // Ironia dominante não vira "negativo": o modelo erra ironia em português
    // político, e é justamente por isso que a categoria de dúvida existe.
    dominante: ironicos >= Math.max(positivos, negativos)
      ? "ironico_indeterminado"
      : (negativos > positivos ? "negativo" : "positivo"),
  };
}

// Mínimo de posts com arranque medido para a mediana da conta virar régua. Com dois
// posts, "mediana" é só o ponto entre dois números — e comparar contra ela produz
// "acima da média" sem média nenhuma.
export const MIN_POSTS_PARA_MEDIANA = 4;

/**
 * Compara o arranque de 6h de um post com a mediana da própria conta.
 *
 * Devolve `null` quando não há medição na janela (ausência, não zero) e
 * `referencia: null` quando a conta ainda não tem posts suficientes para uma
 * mediana significar algo. Nunca compara com outra conta: arranque de portes
 * diferentes não é páreo (invariante 12).
 */
export function compararArranque(arranque, medianaDaConta, { minPosts = MIN_POSTS_PARA_MEDIANA } = {}) {
  const curtidas = arranque?.curtidas_arranque;
  if (!arranque || curtidas === null || curtidas === undefined) return null;

  const horas = Number(arranque.horas_cobertas ?? 0);
  const base = {
    curtidas: Number(curtidas),
    comentarios: arranque.comentarios_arranque ?? null,
    horas,
    medicoes: Number(arranque.medicoes ?? 1),
    // Uma medição a 40 minutos do post não é "arranque de 6 horas". A tela precisa
    // dizer a janela real, ou o rótulo mente sobre o que foi medido.
    janela_parcial: horas < 3,
    referencia: null,
    diferenca_pct: null,
    veredito: null,
  };

  const mediana = Number(medianaDaConta?.mediana_curtidas ?? NaN);
  const posts = Number(medianaDaConta?.posts_com_arranque ?? 0);
  if (!Number.isFinite(mediana) || mediana <= 0 || posts < minPosts) return base;

  const diferenca = Math.round(((base.curtidas - mediana) / mediana) * 100);
  return {
    ...base,
    referencia: mediana,
    diferenca_pct: diferenca,
    // Faixa morta de 20%: variação pequena em amostra pequena é ruído, e apontar
    // "acima" para 6% de diferença treina o operador a ignorar o indicador.
    veredito: diferenca >= 20 ? "acima" : (diferenca <= -20 ? "abaixo" : "no_padrao"),
  };
}

// ---------------------------------------------------------------- invariante 12

// Duas contas só são páreo quando estão na mesma ordem de grandeza de
// seguidores. A view `v_normalized_ranking` já entrega `faixa` =
// floor(log10(seguidores)), mas comparar por igualdade de faixa cria um
// artefato de fronteira: 899.200 (faixa 5) e 1.100.000 (faixa 6) seriam
// "incomparáveis" por 1,22x de diferença, enquanto 127.000 e 990.000 (ambas
// faixa 5) seriam páreo por 7,8x. A fronteira do log10 não é a fronteira do
// fato.
//
// A razão direta entre seguidores não tem esse artefato. 3x é o corte: abaixo
// disso a diferença de taxa ainda é atribuível a desempenho; acima, a taxa
// passa a medir sobretudo o tamanho do denominador.
export const RAZAO_MAXIMA_DE_PORTE = 3;

// Piso da invariante 12: abaixo disto a taxa é ruído de conhecidos, não sinal.
export const PISO_SEGUIDORES = 1000;

export function taxaEhExibivel(conta) {
  if (!conta) return false;
  if (conta.taxa_e_confiavel === false) return false;
  return Number(conta.followers) >= PISO_SEGUIDORES;
}

// Razão de porte entre duas contas, sempre >= 1 (a ordem não importa).
export function razaoDePorte(a, b) {
  const x = Number(a), y = Number(b);
  if (!(x > 0) || !(y > 0)) return Infinity;
  return x > y ? x / y : y / x;
}

// Divide o ranking em grupos por rede e, dentro de cada rede, separa quem é
// páreo da conta própria de quem está fora de faixa.
//
// A rede é o primeiro corte, sempre: comparar entre redes é tão errado quanto
// comparar entre portes, porque a taxa de um vídeo do YouTube e a de um vídeo
// do TikTok medem comportamentos de plataforma diferentes.
//
// Devolve: [{ network, proprio, pareo[], foraDeFaixa[], semAncora }]
//   pareo       — contas comparáveis com a própria (a própria inclusa)
//   foraDeFaixa — contas reais, de outro porte: viram linha de referência
//                 rotulada, nunca posição de ranking
//   semAncora   — true quando não há conta própria na rede. Sem âncora não há
//                 com o que comparar, e o grupo inteiro vira referência.
export function agruparPorComparabilidade(ranking, { razaoMaxima = RAZAO_MAXIMA_DE_PORTE } = {}) {
  const porRede = new Map();
  for (const c of ranking ?? []) {
    if (!porRede.has(c.network)) porRede.set(c.network, []);
    porRede.get(c.network).push(c);
  }

  const grupos = [];
  for (const [network, contas] of porRede) {
    const proprio = contas.find((c) => c.role === "proprio") ?? null;

    if (!proprio) {
      grupos.push({
        network, proprio: null, semAncora: true, pareo: [],
        foraDeFaixa: contas.map((c) => ({ ...c, razao: null, maior: null })),
      });
      continue;
    }

    const pareo = [];
    const foraDeFaixa = [];
    for (const c of contas) {
      const razao = razaoDePorte(c.followers, proprio.followers);
      if (c.account_id === proprio.account_id || razao <= razaoMaxima) {
        pareo.push(c);
      } else {
        foraDeFaixa.push({ ...c, razao, maior: Number(c.followers) > Number(proprio.followers) });
      }
    }

    // Maior taxa primeiro. A conta própria não é promovida artificialmente:
    // se ela está em último no seu próprio páreo, é isso que a tela mostra.
    pareo.sort((a, b) => (b.mobilizacao_pct ?? -1) - (a.mobilizacao_pct ?? -1));
    foraDeFaixa.sort((a, b) => Number(b.followers) - Number(a.followers));

    grupos.push({ network, proprio, semAncora: false, pareo, foraDeFaixa });
  }

  // Rede com mais páreo primeiro: é onde a comparação tem mais o que dizer.
  grupos.sort((a, b) => b.pareo.length - a.pareo.length);
  return grupos;
}

// ---------------------------------------------------------------- desempenho de conteúdo

// Ordena posts por engajamento e devolve os melhores, mais a mediana.
//
// A mediana é o que impede a leitura ingênua do topo: sem ela, um post de 12
// mil curtidas parece excelente mesmo numa conta que faz 15 mil de rotina.
// É a mesma ideia do `compararArranque` acima — número sozinho não informa,
// número contra a régua da própria conta informa.
export function resumirDesempenhoDePosts(posts, { topo = 6 } = {}) {
  const validos = (posts ?? [])
    .filter((p) => p.likes !== null && p.likes !== undefined)
    .map((p) => ({ ...p, engajamento: Number(p.likes) + Number(p.comments ?? 0) }));

  if (validos.length === 0) return { melhores: [], mediana: null, total: 0 };

  const ordenados = [...validos].sort((a, b) => b.engajamento - a.engajamento);
  const escala = validos.map((p) => p.engajamento).sort((a, b) => a - b);
  const mediana = escala.length % 2
    ? escala[(escala.length - 1) / 2]
    : (escala[escala.length / 2 - 1] + escala[escala.length / 2]) / 2;

  return { melhores: ordenados.slice(0, topo), mediana, total: validos.length };
}

// ---------------------------------------------------------------- conteúdos por rede
//
// A galeria mostrava todos os posts numa grade só, ordenados por número cru. Isso
// colocava lado a lado uma curtida de TikTok e uma de YouTube como se fossem a
// mesma moeda — a mesma aritmética correta e factualmente falsa que a invariante
// 12 proíbe entre contas de portes diferentes. Agrupar por rede não é organização
// visual: é a condição para o número comparado significar alguma coisa.
export const CRITERIOS_DESTAQUE = ["comentarios", "curtidas", "ataque"];

// Por que o "sob ataque" é calculado DENTRO de cada rede e não no conjunto todo:
// a heurística compara cada post com a mediana dos outros. Misturar redes na
// mesma mediana faz a rede de maior volume definir o normal de todas, e some com
// o post que está apanhando na rede pequena — exatamente o post que a campanha
// precisa ver primeiro.
export function organizarPorRede(posts, { criterio = "comentarios" } = {}) {
  const porRede = new Map();
  for (const p of posts ?? []) {
    const rede = p.network || "desconhecida";
    if (!porRede.has(rede)) porRede.set(rede, []);
    porRede.get(rede).push(p);
  }

  const bandas = [];
  for (const [rede, itens] of porRede.entries()) {
    const sobAtaque = calcularSobAtaque(itens);
    const idsSobAtaque = new Set(sobAtaque.map((p) => p.post_id));

    let destaque = null;
    let motivo = null;

    if (criterio === "ataque") {
      // Sem post sob ataque a faixa não inventa um destaque. "Nada apanhando
      // nesta rede" é uma resposta; promover o menos ruim seria uma invenção.
      destaque = sobAtaque[0] ?? null;
      motivo = destaque ? "ataque" : null;
    } else {
      const campo = criterio === "curtidas" ? "likes" : "comments";
      // Métrica ausente nunca ganha: null não é o maior nem o menor, é desconhecido.
      const comValor = itens.filter((p) => typeof p[campo] === "number");
      destaque = comValor.length
        ? comValor.reduce((a, b) => (b[campo] > a[campo] ? b : a))
        : null;
      motivo = destaque ? criterio : null;
    }

    bandas.push({
      rede,
      total: itens.length,
      destaque,
      motivo,
      idsSobAtaque,
      outros: itens.filter((p) => p !== destaque),
    });
  }

  // Rede com mais posts medidos primeiro. Ordem alfabética esconderia a rede que
  // concentra a atividade atrás de uma que mal publica.
  return bandas.sort((a, b) => b.total - a.total);
}
