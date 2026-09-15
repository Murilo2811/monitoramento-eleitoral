// Lógica de coleta comum a todas as redes. Sem rede, sem banco: é o que garante
// que Instagram, TikTok e YouTube tratem idempotência, camadas e remoção do
// mesmo jeito. Regra dividida em três cópias é regra que vai divergir.

export interface DbPost {
  id: string;
  external_id: string;
  published_at: string; // ISO 8601 UTC
  missing_runs: number;
}

export interface RemovalPlan {
  reset: string[];                                     // reapareceram: zera missing_runs
  incremented: { id: string; missing_runs: number }[]; // sumiram pela 1a vez
  removed: string[];                                   // sumiram 2x seguidas: removed_at
}

/**
 * Instante de coleta, truncado para a hora cheia em UTC.
 *
 * É o que torna a coleta idempotente (invariante 6): post_metrics tem
 * UNIQUE (post_id, collected_at), então reexecutar o mesmo ciclo dentro da mesma
 * hora colide e é ignorado, em vez de duplicar medição e envenenar a curva.
 */
export function hourBucket(d: Date): string {
  const b = new Date(d);
  b.setUTCMinutes(0, 0, 0);
  return b.toISOString();
}

/**
 * Número que pode vir como texto, e ausente quando a rede esconde a métrica.
 *
 * Negativo é ausência, não valor. O Instagram devolve likesCount: -1 quando o
 * dono esconde a contagem de curtidas — medido em 15/09/2026, ~40% dos posts de
 * um perfil real. Gravar esse -1 seria a invariante 2 pelo avesso: ausência
 * virando número, e um número que nenhum alerta pega, porque -1 é aritmética
 * válida. Ele envenenaria a mediana e faria a taxa por seguidor dar negativa.
 */
export function toCount(v: unknown): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/**
 * Decide o que sumiu, a partir do que veio nesta coleta.
 *
 * A armadilha que esta função existe para evitar: o coletor devolve só os N posts
 * mais recentes. Uma conta com 200 posts e uma busca de 50 faria os outros 150
 * parecerem "sumidos" — e o sistema marcaria como removido o acervo inteiro do
 * candidato. Por isso só é candidato a sumiço o post publicado DEPOIS do mais
 * antigo que veio nesta janela.
 *
 * Duas coletas seguidas sem o post antes de declarar remoção: uma só pode ser
 * falha do coletor, e declarar remoção por engano tira o post das telas atuais.
 */
export function detectRemovals(
  dbPosts: DbPost[],
  fetchedIds: Set<string>,
  oldestFetchedAt: Date | null,
): RemovalPlan {
  const plan: RemovalPlan = { reset: [], incremented: [], removed: [] };

  for (const p of dbPosts) {
    if (fetchedIds.has(p.external_id)) {
      if (p.missing_runs > 0) plan.reset.push(p.id);
      continue;
    }
    // Fora da janela observada: ausência aqui não é evidência de nada.
    if (!oldestFetchedAt || new Date(p.published_at) < oldestFetchedAt) continue;

    const n = p.missing_runs + 1;
    if (n >= 2) plan.removed.push(p.id);
    else plan.incremented.push({ id: p.id, missing_runs: n });
  }
  return plan;
}

/**
 * Camada de idade do post (M3 / § 13 da spec). Em Instagram e TikTok cada medição
 * é dinheiro, então a camada não é economia decorativa: é o que faz o teto de
 * USD 5 caber num mês inteiro de coleta.
 */
export type Camada = "horaria" | "diaria" | "semanal" | "congelado";

export function camadaDoPost(publishedAt: Date, now: Date): Camada {
  const dias = (now.getTime() - publishedAt.getTime()) / 86_400_000;
  if (dias > 30) return "congelado";
  if (dias > 7) return "semanal";
  if (dias > 1) return "diaria";
  return "horaria";
}

const INTERVALO_MINIMO_MS: Record<Camada, number> = {
  horaria: 3_600_000,
  diaria: 86_400_000,
  semanal: 7 * 86_400_000,
  congelado: Infinity,
};

/**
 * Vale gravar medição deste post agora?
 *
 * Sem última medição, sim: primeira vez que vemos o post. Com ela, só depois de
 * o intervalo da camada ter passado. Post congelado nunca — e congelado é o único
 * caso em que "não medir" é decisão, não falha: a série dele já está fechada.
 */
export function deveRemedir(
  publishedAt: Date,
  ultimaMedicao: Date | null,
  now: Date,
): boolean {
  const camada = camadaDoPost(publishedAt, now);
  if (camada === "congelado") return false;
  if (!ultimaMedicao) return true;
  return now.getTime() - ultimaMedicao.getTime() >= INTERVALO_MINIMO_MS[camada];
}
