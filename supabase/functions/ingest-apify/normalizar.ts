// Tradução do que a Apify devolve para o vocabulário do banco. Sem rede, sem
// banco: é o único lugar onde nome de campo de terceiro aparece, e é testável
// sozinho (normalizar_test.ts).
//
// SUPOSIÇÃO DECLARADA: os nomes de campo abaixo são os dos atores públicos
// `apify/instagram-scraper` e `clockworks/tiktok-scraper`. Ator troca nome de
// campo sem avisar, então cada métrica tem uma lista de chaves candidatas e o
// que não for encontrado vira NULL — nunca 0 (inv. 2). Se todas as métricas de
// um post vierem NULL, `postValido` descarta o item: item que não mede nada não
// deve criar linha em post_metrics.

import { toCount } from "../_shared/coleta.ts";

export type Rede = "instagram" | "tiktok";

export interface PostNormalizado {
  externalId: string;
  publishedAt: Date;
  format: "reel" | "video" | "foto" | "carrossel" | "texto" | "short" | null;
  caption: string;
  url: string;
  hashtags: string[];
  likes: number | null;
  comments: number | null;
  shares: number | null;
  views: number | null;
  saves: number | null;
}

export interface ContaNormalizada {
  handle: string; // sem @, minúsculo — é como casa com monitored_accounts
  followers: number | null;
  following: number | null;
  postsCount: number | null;
  posts: PostNormalizado[];
}

function primeiro(obj: Record<string, unknown>, chaves: string[]): unknown {
  for (const k of chaves) {
    const v = obj?.[k];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return null;
}

/** Handle canônico: sem @, sem espaços, minúsculo. */
export function normalizarHandle(v: unknown): string {
  return String(v ?? "").trim().replace(/^@/, "").toLowerCase();
}

function dataValida(v: unknown): Date | null {
  if (v === null || v === undefined || v === "") return null;
  // TikTok manda createTime em segundos epoch; Instagram manda ISO 8601.
  const d = typeof v === "number" || /^\d+$/.test(String(v))
    ? new Date(Number(v) * 1000)
    : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

function hashtagsDe(item: Record<string, unknown>): string[] {
  const brutas = (item.hashtags ?? []) as unknown[];
  return brutas
    .map((h) => (typeof h === "string" ? h : (h as Record<string, unknown>)?.name))
    .filter((h): h is string => typeof h === "string" && h.length > 0)
    .map((h) => h.replace(/^#/, "").toLowerCase());
}

const FORMATO_INSTAGRAM: Record<string, PostNormalizado["format"]> = {
  Video: "reel",
  video: "reel",
  Image: "foto",
  image: "foto",
  Sidecar: "carrossel",
  carousel: "carrossel",
};

function postInstagram(item: Record<string, unknown>): PostNormalizado | null {
  const externalId = String(primeiro(item, ["shortCode", "shortcode", "id"]) ?? "");
  const publishedAt = dataValida(primeiro(item, ["timestamp", "takenAtTimestamp", "taken_at"]));
  if (!externalId || !publishedAt) return null;

  const tipo = String(primeiro(item, ["type", "productType", "__typename"]) ?? "");
  return {
    externalId,
    publishedAt,
    format: FORMATO_INSTAGRAM[tipo] ?? null,
    caption: String(primeiro(item, ["caption", "text"]) ?? ""),
    url: String(primeiro(item, ["url"]) ?? `https://www.instagram.com/p/${externalId}/`),
    hashtags: hashtagsDe(item),
    likes: toCount(primeiro(item, ["likesCount", "likes"])),
    comments: toCount(primeiro(item, ["commentsCount", "comments"])),
    // Instagram não expõe compartilhamento nem salvamento em dado público.
    // NULL diz "não sabemos"; a taxa de mobilização é aproximada por comentários
    // e a tela avisa que é aproximação.
    shares: null,
    saves: null,
    views: toCount(primeiro(item, ["videoPlayCount", "videoViewCount", "playCount"])),
  };
}

function postTiktok(item: Record<string, unknown>): PostNormalizado | null {
  const externalId = String(primeiro(item, ["id", "webVideoUrl"]) ?? "");
  const publishedAt = dataValida(primeiro(item, ["createTimeISO", "createTime", "created_at"]));
  if (!externalId || !publishedAt) return null;

  return {
    externalId,
    publishedAt,
    format: "video",
    caption: String(primeiro(item, ["text", "description", "caption"]) ?? ""),
    url: String(primeiro(item, ["webVideoUrl", "url"]) ?? `https://www.tiktok.com/video/${externalId}`),
    hashtags: hashtagsDe(item),
    likes: toCount(primeiro(item, ["diggCount", "likesCount", "likes"])),
    comments: toCount(primeiro(item, ["commentCount", "commentsCount"])),
    // A única rede com compartilhamento público. É o que faz a taxa de
    // mobilização ser completa aqui e aproximada nas outras.
    shares: toCount(primeiro(item, ["shareCount", "shares"])),
    saves: toCount(primeiro(item, ["collectCount", "saves"])),
    views: toCount(primeiro(item, ["playCount", "views"])),
  };
}

/** Post cujas métricas são todas ausentes não vira medição: seria zero disfarçado. */
export function postValido(p: PostNormalizado): boolean {
  return [p.likes, p.comments, p.shares, p.views, p.saves].some((v) => v !== null);
}

/**
 * Agrupa os itens do dataset por conta.
 *
 * Os atores devolvem duas formas: um item por perfil, com os posts embutidos em
 * `latestPosts`, ou um item por post com os dados do autor dentro. As duas caem
 * aqui e saem iguais.
 */
export function normalizarDataset(rede: Rede, itens: unknown[]): ContaNormalizada[] {
  const porConta = new Map<string, ContaNormalizada>();

  const conta = (handle: string): ContaNormalizada => {
    let c = porConta.get(handle);
    if (!c) {
      c = { handle, followers: null, following: null, postsCount: null, posts: [] };
      porConta.set(handle, c);
    }
    return c;
  };

  for (const bruto of itens ?? []) {
    const item = (bruto ?? {}) as Record<string, unknown>;
    const autor = (item.authorMeta ?? item.author ?? item.owner ?? {}) as Record<string, unknown>;

    const handle = normalizarHandle(
      primeiro(item, ["username", "ownerUsername", "userName"]) ??
        primeiro(autor, ["name", "userName", "username", "uniqueId"]),
    );
    if (!handle) continue;

    const c = conta(handle);

    const followers = toCount(
      primeiro(item, ["followersCount", "fans", "followers"]) ??
        primeiro(autor, ["fans", "followersCount", "followerCount"]),
    );
    const following = toCount(
      primeiro(item, ["followsCount", "following"]) ??
        primeiro(autor, ["following", "followingCount"]),
    );
    const postsCount = toCount(
      primeiro(item, ["postsCount", "videoCount"]) ?? primeiro(autor, ["video", "videoCount"]),
    );
    if (followers !== null) c.followers = followers;
    if (following !== null) c.following = following;
    if (postsCount !== null) c.postsCount = postsCount;

    const embutidos = (item.latestPosts ?? item.posts ?? null) as unknown[] | null;
    const candidatos = Array.isArray(embutidos) && embutidos.length > 0 ? embutidos : [item];

    for (const cru of candidatos) {
      const p = rede === "instagram"
        ? postInstagram((cru ?? {}) as Record<string, unknown>)
        : postTiktok((cru ?? {}) as Record<string, unknown>);
      if (p && postValido(p) && !c.posts.some((q) => q.externalId === p.externalId)) {
        c.posts.push(p);
      }
    }
  }

  return [...porConta.values()];
}

/**
 * Custo da execução, em dólares, como a Apify o reporta.
 *
 * Sem número confiável, devolve null — e o chamador registra custo 0 e diz no
 * erro que o custo não veio. Chutar custo é pior que não ter: o teto de gasto
 * passaria a ser calculado sobre invenção.
 */
export function custoDoRun(run: Record<string, unknown> | null): number | null {
  const v = run?.usageTotalUsd ?? (run?.usage as Record<string, unknown>)?.USD ?? null;
  const n = toCount(v);
  return n === null || n < 0 ? null : n;
}
