// Script para cadastrar as contas de demonstração (São Paulo) no Supabase

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, "..", ".env");

const envContent = fs.readFileSync(envPath, "utf-8");
const env = {};
for (const line of envContent.split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const idx = trimmed.indexOf("=");
  if (idx !== -1) env[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
}

const SUPABASE_URL = env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

const CONTAS = [
  // 1. Nossa conta (Titular da Demonstração)
  { network: "instagram", handle: "tabataamaralsp", display_name: "Tabata Amaral", role: "proprio", uf: "SP", cargo: "Deputado Federal" },
  { network: "tiktok", handle: "tabataamaralsp", display_name: "Tabata Amaral", role: "proprio", uf: "SP", cargo: "Deputado Federal" },
  { network: "youtube", handle: "@TabataAmaralSP", display_name: "Tabata Amaral", role: "proprio", uf: "SP", cargo: "Deputado Federal" },
  { network: "x", handle: "tabataamaralsp", display_name: "Tabata Amaral", role: "proprio", uf: "SP", cargo: "Deputado Federal" },

  // 2. Par — Mesmo porte, mesma disputa
  { network: "instagram", handle: "kimkataguiri", display_name: "Kim Kataguiri", role: "par", uf: "SP", cargo: "Deputado Federal" },
  { network: "tiktok", handle: "kimkataguiri", display_name: "Kim Kataguiri", role: "par", uf: "SP", cargo: "Deputado Federal" },
  { network: "youtube", handle: "@KimKataguiri", display_name: "Kim Kataguiri", role: "par", uf: "SP", cargo: "Deputado Federal" },
  { network: "x", handle: "KimKataguiri", display_name: "Kim Kataguiri", role: "par", uf: "SP", cargo: "Deputado Federal" },

  // 3. Líder — Referência de teto
  { network: "instagram", handle: "guilhermeboulos.oficial", display_name: "Guilherme Boulos", role: "lider", uf: "SP", cargo: "Deputado Federal" },
  { network: "tiktok", handle: "guilhermeboulos", display_name: "Guilherme Boulos", role: "lider", uf: "SP", cargo: "Deputado Federal" },
  { network: "youtube", handle: "@GuilhermeBoulosOficial", display_name: "Guilherme Boulos", role: "lider", uf: "SP", cargo: "Deputado Federal" },
  { network: "x", handle: "GuilhermeBoulos", display_name: "Guilherme Boulos", role: "lider", uf: "SP", cargo: "Deputado Federal" },
];

async function executar() {
  console.log(`Cadastrando ${CONTAS.length} contas de demonstração em monitored_accounts...`);
  const res = await fetch(`${SUPABASE_URL}/rest/v1/monitored_accounts`, {
    method: "POST",
    headers: {
      "apikey": SUPABASE_SERVICE_ROLE_KEY,
      "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      "Prefer": "resolution=ignore-duplicates,return=representation"
    },
    body: JSON.stringify(CONTAS)
  });

  if (!res.ok) {
    throw new Error(`Erro ${res.status}: ${await res.text()}`);
  }

  const data = await res.json();
  console.log(`✓ Sucesso! ${data.length} contas cadastradas/atualizadas no Supabase.`);
}

executar().catch(console.error);
