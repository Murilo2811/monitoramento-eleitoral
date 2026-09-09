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
