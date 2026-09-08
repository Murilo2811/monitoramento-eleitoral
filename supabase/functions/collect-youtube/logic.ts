// Lógica pura do coletor de YouTube. Sem rede, sem banco — para poder ser testada
// sozinha (ver logic_test.ts). Tudo que decide alguma coisa mora aqui.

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
 *
 * Com cadência de 3h cada execução agendada cai numa hora distinta.
 */
export function hourBucket(d: Date): string {
  const b = new Date(d);
  b.setUTCMinutes(0, 0, 0);
  return b.toISOString();
}

/** Duração ISO 8601 do YouTube (PT1H2M3S) em segundos. Devolve 0 se não parsear. */
export function parseIsoDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) return 0;
  const [, d, h, mi, s] = m;
  return (+(d ?? 0)) * 86400 + (+(h ?? 0)) * 3600 + (+(mi ?? 0)) * 60 + (+(s ?? 0));
}

/**
 * ponytail: heurística de duração, teto conhecido. A API do YouTube não expõe
 * campo dizendo se o vídeo é Short. Desde 2024 um Short pode ter até 3 minutos,
 * então um vídeo comum de 2 min seria classificado errado se usássemos 180s.
 * Ficamos em 60s, que erra menos: classifica Short longo como 'video' (conservador)
 * em vez de classificar vídeo curto como 'short' — o que inflaria a comparação por
 * formato, exatamente o que o M6 usa. Upgrade: seguir o redirecionamento de
 * youtube.com/shorts/<id> se a distinção passar a importar.
 */
export function classifyFormat(durationSec: number): "short" | "video" {
  return durationSec > 0 && durationSec <= 60 ? "short" : "video";
}

/**
 * Decide o que sumiu, a partir do que veio nesta coleta.
 *
 * A armadilha que esta função existe para evitar: a playlist de uploads devolve
 * só os N vídeos mais recentes. Um canal com 200 vídeos e uma busca de 50 faria
 * os outros 150 parecerem "sumidos" — e o sistema marcaria como removido o acervo
 * inteiro do candidato. Por isso só é candidato a sumiço o post publicado DEPOIS
 * do mais antigo que veio nesta janela.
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
 * Quais vídeos remedir nesta execução.
 *
 * A coleta em camadas do M3 existe para economizar dinheiro, e o YouTube não
 * custa nada: a API oficial dá 10.000 unidades/dia contra nosso consumo de ~200.
 * Então aqui a camada é só o congelamento em 30 dias, que limita o crescimento
 * da tabela. Instagram e TikTok, esses sim, usam as camadas inteiras — lá cada
 * medição é dinheiro.
 */
export function shouldMeasure(publishedAt: Date, now: Date): boolean {
  const days = (now.getTime() - publishedAt.getTime()) / 86_400_000;
  return days <= 30;
}

/** Número do YouTube vem como string, e ausente quando o dono esconde a métrica. */
export function toCount(v: string | undefined | null): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
