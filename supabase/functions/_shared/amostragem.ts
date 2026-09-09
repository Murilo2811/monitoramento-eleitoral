// Amostragem estratificada de comentários e hash de autor — Fase 2.
//
// Por que estratificada e não aleatória (§ 2.3 da spec): amostra aleatória gasta
// chamada de modelo em post que ninguém viu e perde exatamente o post que está
// sendo atacado. As três faixas abaixo são o que a campanha precisa saber: o que
// deu certo, o que está pegando fogo, e um retrato do resto para o número não
// virar só uma seleção do que já chamava atenção.

export interface PostMedido {
  post_id: string;
  likes: number | null;
  comments: number | null;
}

export interface Estrato {
  post_id: string;
  faixa: "topo" | "sob_ataque" | "amostra";
}

/**
 * Escolhe os posts cujos comentários valem análise.
 *
 * Ordem importa: topo primeiro, ataque depois, resto por último — e um post nunca
 * aparece em duas faixas. Determinística (sem sorteio) de propósito: reexecutar o
 * ciclo tem de escolher os mesmos posts, ou a fila enche de comentário repetido e
 * a comparação entre dias vira comparação entre amostras diferentes.
 */
export function estratificarPosts(
  posts: PostMedido[],
  { topo = 5, ataque = 5, amostra = 5 } = {},
): Estrato[] {
  const medidos = (posts ?? []).filter((p) => p.post_id);
  const escolhidos = new Map<string, Estrato["faixa"]>();

  const engajamento = (p: PostMedido) => (p.likes ?? 0) + (p.comments ?? 0);

  for (
    const p of [...medidos].sort((a, b) => engajamento(b) - engajamento(a)).slice(0, topo)
  ) escolhidos.set(p.post_id, "topo");

  // Proporção comentários/curtidas alta é o sinal mais precoce de ataque — o mesmo
  // critério da tela (web/logic-tela.js), com piso para 2 comentários em 1 curtida
  // não virar "ataque".
  const razao = medidos
    .filter((p) => (p.comments ?? 0) >= 10 && (p.likes ?? 0) > 0)
    .sort((a, b) => (b.comments! / b.likes!) - (a.comments! / a.likes!));
  for (const p of razao) {
    if (escolhidos.size >= topo + ataque) break;
    if (!escolhidos.has(p.post_id)) escolhidos.set(p.post_id, "sob_ataque");
  }

  // Resto: passo fixo pela lista, para pegar posts espalhados em vez dos vizinhos
  // do topo. Sem Math.random: idempotência vale mais que variedade aqui.
  const resto = medidos.filter((p) => !escolhidos.has(p.post_id));
  if (resto.length > 0 && amostra > 0) {
    const passo = Math.max(1, Math.floor(resto.length / amostra));
    for (let i = 0; i < resto.length && escolhidos.size < topo + ataque + amostra; i += passo) {
      escolhidos.set(resto[i].post_id, "amostra");
    }
  }

  return [...escolhidos].map(([post_id, faixa]) => ({ post_id, faixa }));
}

/**
 * Hash do @ do autor, com sal (inv. 5).
 *
 * O @ nunca é gravado nem devolvido. O hash serve para contar "quantas pessoas
 * distintas" e nada mais; com o sal, quem tiver o banco não consegue testar uma
 * lista de @ conhecidos contra ele. Sal ausente é erro, não string vazia — hash
 * sem sal é reversível por dicionário, e aí voltaria a ser dado pessoal.
 */
export async function hashAutor(handle: string, sal: string): Promise<string> {
  if (!sal || sal.length < 16) {
    throw new Error("COMMENT_HASH_SALT ausente ou curto (mínimo 16 caracteres)");
  }
  const dados = new TextEncoder().encode(`${sal}:${String(handle).trim().toLowerCase()}`);
  const digest = await crypto.subtle.digest("SHA-256", dados);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Nome de lugar comparável: sem acento, sem caixa, sem pontuação de sobra. */
export function normalizarNomeLugar(v: unknown): string {
  return String(v ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
