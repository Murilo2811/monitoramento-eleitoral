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
