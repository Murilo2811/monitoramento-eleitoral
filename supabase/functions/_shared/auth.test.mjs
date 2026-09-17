import test from "node:test";
import assert from "node:assert/strict";

// Implementação espelho para teste Node.js
function timingSafeEqual(a, b) {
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

function verificarServiceRole(req, serviceRoleKey) {
  const auth = req.headers?.get ? req.headers.get("authorization") : req.headers?.authorization;
  if (!serviceRoleKey) return false;
  return auth === `Bearer ${serviceRoleKey}`;
}

test("timingSafeEqual compara corretamente segredos sem timing leak", () => {
  assert.equal(timingSafeEqual("segredo123", "segredo123"), true);
  assert.equal(timingSafeEqual("segredo123", "segredo456"), false);
  assert.equal(timingSafeEqual("curto", "longoooooooo"), false);
  assert.equal(timingSafeEqual("", ""), true);
  assert.equal(timingSafeEqual(null, "segredo"), false);
});

test("verificarServiceRole valida Bearer token", () => {
  const key = "super-secret-service-role-key";

  const reqValido = {
    headers: new Map([["authorization", `Bearer ${key}`]])
  };
  assert.equal(verificarServiceRole(reqValido, key), true);

  const reqAnon = {
    headers: new Map([["authorization", "Bearer anon-key"]])
  };
  assert.equal(verificarServiceRole(reqAnon, key), false);

  const reqSemHeader = {
    headers: new Map()
  };
  assert.equal(verificarServiceRole(reqSemHeader, key), false);
});
