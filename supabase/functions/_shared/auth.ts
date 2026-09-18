/**
 * Autenticação e segurança para Edge Functions do Supabase.
 */

// Declaração de tipo para o runtime Deno das Edge Functions do Supabase
declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
};

/**
 * Validação de autorização para Edge Functions chamadas internamente pelo pg_cron
 * ou por serviços autorizados com a service_role_key.
 */
export function verificarServiceRole(req: Request): boolean {
  const auth = req.headers.get("authorization") ?? "";
  const key = typeof Deno !== "undefined" ? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") : undefined;
  if (!key) return false;
  return auth === `Bearer ${key}`;
}

/**
 * Comparação de strings em tempo constante (timing-safe) para evitar timing attacks
 * na validação de segredos ou tokens (ex: x-ingest-secret da Apify).
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  if (bufA.byteLength !== bufB.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < bufA.byteLength; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}
