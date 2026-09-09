// Lógica pura do coletor de YouTube. Sem rede, sem banco — para poder ser testada
// sozinha (ver logic_test.ts). Tudo que decide alguma coisa mora aqui.
//
// O que vale para todas as redes (idempotência, camadas, remoção) mora em
// ../_shared/coleta.ts e é reexportado aqui, para quem consome não mudar.

export {
  camadaDoPost,
  detectRemovals,
  deveRemedir,
  hourBucket,
  toCount,
  type Camada,
  type DbPost,
  type RemovalPlan,
} from "../_shared/coleta.ts";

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
