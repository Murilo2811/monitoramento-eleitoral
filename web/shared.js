// Peças comuns do Frontend War Room: cliente do banco, login, SVGs oficiais e formatadores de invariantes.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import {
  AI_PROVIDERS,
  carregarConfigIA,
  salvarConfigIA,
  testarConexaoIA,
  analisarAmostraPolitica
} from "./ai-service.js";

export { AI_PROVIDERS, carregarConfigIA, salvarConfigIA, testarConexaoIA, analisarAmostraPolitica };

export const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const FUSO = "America/Sao_Paulo";
const HORAS_ATE_ENVELHECER = 26; // § 7: dado com mais de 26h aparece esmaecido

// Todo texto que vem do banco passa por aqui antes de virar HTML. Legenda de
// vídeo é escrita por terceiro; sem escapar, um título com <script> executaria
// dentro do painel da campanha.
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

// Invariante 4: UTC no banco, America/Sao_Paulo só na tela.
export function horaSP(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: FUSO, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

export function horasAtras(iso) {
  if (!iso) return Infinity;
  return (Date.now() - new Date(iso).getTime()) / 3_600_000;
}

export function estaVelho(iso) {
  return horasAtras(iso) > HORAS_ATE_ENVELHECER;
}

// Invariante 7 / M11: ausência de dado NUNCA é renderizada como zero.
export function num(v, { sufixo = "" } = {}) {
  if (v === null || v === undefined) {
    return '<span class="sem-dados" title="Sem dado coletado — diferente de zero">sem dados</span>';
  }
  return esc(Number(v).toLocaleString("pt-BR")) + esc(sufixo);
}

export function taxa(v) {
  if (v === null || v === undefined) {
    return '<span class="sem-dados" title="Sem dado coletado — diferente de zero">sem dados</span>';
  }
  return (Number(v) * 100).toFixed(2).replace(".", ",") + "%";
}

// SVGs Oficiais das Plataformas e Ícones Lucide (Sem Emojis)
export const ICONS = {
  youtube: `<svg width="18" height="18" viewBox="0 0 24 24" fill="#ef4444"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>`,
  instagram: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ec4899" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg>`,
  tiktok: `<svg width="18" height="18" viewBox="0 0 24 24" fill="#06b6d4"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.24 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>`,
  check: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
  alert: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`,
  flame: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path></svg>`,
  users: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>`,
  barChart: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="20" x2="12" y2="10"></line><line x1="18" y1="20" x2="18" y2="4"></line><line x1="6" y1="20" x2="6" y2="16"></line></svg>`,
  arrowUpRight: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg>`,
  settings: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>`,
  close: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`,
  key: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"></circle><path d="m21 2-9.6 9.6"></path><path d="m15.5 7.5 3 3L22 7l-3-3"></path></svg>`,
  shield: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>`,
  cpu: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"></rect><rect x="9" y="9" width="6" height="6"></rect><line x1="9" y1="1" x2="9" y2="4"></line><line x1="15" y1="1" x2="15" y2="4"></line><line x1="9" y1="20" x2="9" y2="23"></line><line x1="15" y1="20" x2="15" y2="23"></line><line x1="20" y1="9" x2="23" y2="9"></line><line x1="20" y1="14" x2="23" y2="14"></line><line x1="1" y1="9" x2="4" y2="9"></line><line x1="1" y1="14" x2="4" y2="14"></line></svg>`,
  refresh: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"></path><path d="M21 3v5h-5"></path><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"></path><path d="M8 16H3v5"></path></svg>`,
};

export function networkIcon(net) {
  return ICONS[net] || ICONS.barChart;
}

// ---------------------------------------------------------------- síntese executiva
// Retorna a síntese dos 30 segundos: veredito claro em linguagem de campanha
export function calcularTermometroExecutivo(ranking) {
  if (!ranking || ranking.length === 0) {
    return {
      status: "aguardando",
      headline: "Aguardando cadastro e coleta inicial de dados",
      narrativa: "Cadastre as contas monitoradas no menu superior para que a inteligência do painel comece a calcular as curvas comparativas.",
      mediaMob: null,
      mediaVaid: null,
      proprio: null,
    };
  }

  const proprio = ranking.find((r) => r.role === "proprio");
  const concorrentes = ranking.filter((r) => r.role !== "proprio");

  if (!proprio) {
    return {
      status: "sem_proprio",
      headline: "Nenhuma conta marcada como 'Nossa Campanha'",
      narrativa: "Para calcular a vantagem competitiva, ao menos uma das contas precisa estar cadastrada com o papel de 'Nossa conta'.",
      mediaMob: null,
      mediaVaid: null,
      proprio: null,
    };
  }

  if (concorrentes.length === 0) {
    return {
      status: "isolado",
      headline: `Monitorando ${esc(proprio.display_name || proprio.handle)}`,
      narrativa: "Cadastre de 3 a 5 concorrentes para habilitar o cálculo de distância competitiva e o termômetro de liderança.",
      mediaMob: proprio.mobilizacao_pct,
      mediaVaid: proprio.vaidade_pct,
      proprio,
    };
  }

  const mobValidos = concorrentes.map((c) => c.mobilizacao_pct).filter((v) => v !== null && v !== undefined);
  const mediaMob = mobValidos.length ? mobValidos.reduce((a, b) => a + b, 0) / mobValidos.length : 0;

  const mobProprio = proprio.mobilizacao_pct ?? 0;
  const dif = mediaMob > 0 ? ((mobProprio - mediaMob) / mediaMob) * 100 : 0;

  if (dif >= 15) {
    return {
      status: "excelente",
      headline: `Semana Forte: Ritmo de mobilização +${dif.toFixed(0)}% acima dos concorrentes`,
      narrativa: `A campanha própria está convertendo significativamente mais comentários e compartilhamentos relativos ao seu tamanho de base do que os rivais monitorados.`,
      mediaMob,
      proprio,
      dif,
    };
  } else if (dif >= -10) {
    return {
      status: "neutro",
      headline: "Disputa Emparelhada: Engajamento alinhado à média do pelotão",
      narrativa: "O volume de reações e conversas está estável em relação aos concorrentes. Foco em ampliar formatos de alta retenção (Shorts/Reels) para abrir vantagem.",
      mediaMob,
      proprio,
      dif,
    };
  } else {
    return {
      status: "atencao",
      headline: `Atenção: Ritmo de mobilização ${Math.abs(dif).toFixed(0)}% abaixo dos concorrentes`,
      narrativa: "Os rivais estão gerando proporcionalmente mais comentários e mobilização por seguidor nos últimos 7 dias. Vale revisar os temas abordados.",
      mediaMob,
      proprio,
      dif,
    };
  }
}

// ---------------------------------------------------------------- login
export async function exigirLogin(aoEntrar) {
  const { data: { session } } = await db.auth.getSession();
  if (session) return montarShell(session, aoEntrar);

  document.getElementById("app").innerHTML = `
    <div class="login-screen-wrap">
      <form id="login" class="login-box">
        <div class="login-brand">
          <div class="brand-icon" style="width:44px; height:44px;">
            ${ICONS.flame}
          </div>
          <h2 style="font-size:1.2rem; font-weight:800; color:#fff; margin-top:0.25rem;">Monitor de Engajamento</h2>
          <p style="font-size:0.8rem; color:var(--text-muted);">Sala de Situação & Inteligência Eleitoral 2026</p>
        </div>
        <div class="form-row">
          <label>E-mail Corporativo</label>
          <input class="form-input" type="email" name="email" required autocomplete="username" placeholder="coord@campanha.com.br">
        </div>
        <div class="form-row">
          <label>Senha de Acesso</label>
          <input class="form-input" type="password" name="senha" required autocomplete="current-password" placeholder="••••••••">
        </div>
        <button type="submit" class="btn-primary" style="justify-content:center; padding:0.65rem; font-size:0.88rem; margin-top:0.5rem;">
          Acessar Sala de Situação
        </button>
        <p id="erro-login" style="color:var(--status-danger); font-size:0.78rem; text-align:center; min-height:1.2em;" role="alert"></p>
      </form>
    </div>`;

  document.getElementById("login").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const btn = ev.target.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "Autenticando…";

    const { data, error } = await db.auth.signInWithPassword({
      email: f.get("email"), password: f.get("senha"),
    });

    if (error) {
      btn.disabled = false;
      btn.textContent = "Acessar Sala de Situação";
      document.getElementById("erro-login").textContent =
        "Acesso recusado. Credenciais inválidas ou conta não autorizada.";
      return;
    }
    montarShell(data.session, aoEntrar);
  });
}

function montarShell(session, aoEntrar) {
  document.getElementById("app").innerHTML = `
    <header class="exec-header">
      <div class="exec-header-content">
        <div class="brand-block">
          <div class="brand-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
            </svg>
          </div>
          <div class="brand-text">
            <h1>MONITOR ELEITORAL <span class="brand-badge">WAR ROOM 2026</span></h1>
            <span class="brand-sub">Eleição 04/10/2026 · Deputado Federal</span>
          </div>
        </div>

        <div class="header-actions">
          <div class="sync-status">
            <span class="pulse-dot"></span>
            <span>Coleta Ativa</span>
          </div>

          <div id="ai-active-indicator" class="ai-active-pill" title="Clique para trocar o motor de IA">
            <span style="color:#818cf8; display:flex;">${ICONS.cpu}</span>
            <span id="ai-active-label">Gemini 2.5 Flash</span>
          </div>

          <button id="btn-abrir-ai-modal" class="btn-ghost" title="Configurar Motores de Inteligência Artificial">
            ${ICONS.key} Motores de I.A.
          </button>

          <button id="btn-abrir-drawer" class="btn-ghost" title="Gerenciar contas monitoradas">
            ${ICONS.settings} Contas & Alvos
          </button>

          <div class="user-profile">
            <button id="sair" class="btn-ghost" style="padding:0.35rem 0.55rem; color:var(--text-muted);" title="Encerrar sessão">
              Sair
            </button>
          </div>
        </div>
      </div>
    </header>

    <main id="conteudo" class="war-room-container">
      <p style="color:var(--text-muted); font-size:0.9rem;">Carregando sala de situação…</p>
    </main>

    <!-- Modal Flutuante de Chaves API e Motores de IA (Idêntico à Referência) -->
    <div id="ai-modal-backdrop" class="modal-backdrop">
      <div class="ai-keys-modal">
        <div class="ai-modal-header">
          <div class="ai-modal-header-left">
            <div class="ai-modal-key-icon">
              ${ICONS.key}
            </div>
            <div class="ai-modal-title-text">
              <h3>Painel de Chaves API</h3>
              <p>Configure seus próprios motores de I.A.</p>
            </div>
          </div>
          <button id="btn-fechar-ai-modal" class="ai-modal-close-btn" title="Fechar">
            ${ICONS.close}
          </button>
        </div>

        <div class="ai-modal-body">
          <!-- Card de Segurança e Privacidade -->
          <div class="ai-security-card">
            <div class="ai-security-icon">
              ${ICONS.shield}
            </div>
            <div class="ai-security-text">
              <h4>Segurança e Privacidade</h4>
              <p>Suas chaves de API e preferências são armazenadas localmente no seu computador (localStorage) de forma segura. Nenhuma informação é persistida em nossos servidores.</p>
            </div>
          </div>

          <!-- Seção de Motores Ativos -->
          <div>
            <div class="ai-section-title">
              ${ICONS.cpu} MOTOR DE INTELIGÊNCIA ARTIFICIAL ATIVO
            </div>
            <div class="ai-providers-grid" id="ai-providers-container">
              <!-- Renderizado dinamicamente via JS -->
            </div>
          </div>

          <!-- Seção de Credenciais e Chaves de Acesso -->
          <div>
            <div class="ai-section-title" style="margin-top:0.35rem;">
              CREDENCIAIS E CHAVES DE ACESSO
            </div>
            <div class="ai-credentials-box">
              <div class="ai-cred-header">
                <span id="ai-provider-title" class="ai-cred-label">CHAVE GEMINI (GOOGLE)</span>
                <span id="ai-source-badge" class="ai-server-badge">✓ Servidor: ••••••••</span>
              </div>

              <div class="ai-input-with-action">
                <input id="ai-key-input" type="password" class="ai-key-input" placeholder="Preenchida pelo servidor (••••••••)">
                <button id="btn-testar-ai" type="button" class="ai-test-btn">
                  ${ICONS.refresh} Testar Conexão
                </button>
              </div>

              <div>
                <label id="ai-select-label" class="ai-select-label">SELECIONE O MODELO PARA USAR</label>
                <select id="ai-model-select" class="ai-model-select">
                  <!-- Populado dinamicamente -->
                </select>
              </div>
            </div>
          </div>
        </div>

        <div class="ai-modal-footer">
          <div id="ai-test-status" class="ai-status-msg"></div>
          <button id="btn-salvar-ai" class="ai-save-btn">
            Salvar Configuração de I.A.
          </button>
        </div>
      </div>
    </div>

    <!-- Drawer Lateral para Gestão de Contas sem sair do dashboard -->
    <div id="drawer-backdrop" class="drawer-backdrop"></div>
    <aside id="drawer-panel" class="drawer-panel">
      <div class="drawer-header">
        <h2 class="drawer-title">Configuração de Alvos</h2>
        <button id="btn-fechar-drawer" class="btn-ghost" style="border:none; padding:0.4rem;">${ICONS.close}</button>
      </div>
      <div class="drawer-body">
        <div class="form-card">
          <h3 style="font-size:0.9rem; font-weight:700; color:#fff;">Adicionar Novo Canal / Perfil</h3>
          <p style="font-size:0.78rem; color:var(--text-muted);">
            A coleta do YouTube ocorre a cada 3h sem terminal.
          </p>
          <form id="form-drawer-nova-conta" style="display:flex; flex-direction:column; gap:0.85rem;">
            <div class="form-row">
              <label>Rede Social</label>
              <select class="form-select" name="network" required>
                <option value="youtube">YouTube (API Oficial Ativa)</option>
                <option value="instagram">Instagram (Apify — Fase 1)</option>
                <option value="tiktok">TikTok (Apify — Fase 1)</option>
                <option value="x">X / Twitter (Fase 2)</option>
                <option value="facebook">Facebook (Fase 2)</option>
              </select>
            </div>
            <div class="form-row">
              <label>@ do Canal ou ID</label>
              <input class="form-input" name="handle" required placeholder="@candidatoficial">
            </div>
            <div class="form-row">
              <label>Nome de Exibição</label>
              <input class="form-input" name="display_name" placeholder="Dep. Fulano de Tal">
            </div>
            <div class="form-row">
              <label>Papel Estratégico</label>
              <select class="form-select" name="role" required>
                <option value="proprio">Nossa conta (Candidato Principal)</option>
                <option value="par">Par (Mesmo porte, mesma disputa)</option>
                <option value="lider">Líder (Referência de teto)</option>
                <option value="mesmo_eleitor">Mesmo Eleitor (Disputa a mesma base)</option>
              </select>
            </div>
            <div class="form-row">
              <label>UF</label>
              <input class="form-input" name="uf" maxlength="2" placeholder="SP" style="width:5rem; text-transform:uppercase;">
            </div>
            <button type="submit" class="btn-primary" style="justify-content:center; margin-top:0.35rem;">
              Salvar Conta Monitorada
            </button>
            <p id="drawer-msg-erro" style="color:var(--status-danger); font-size:0.75rem; min-height:1em;"></p>
          </form>
        </div>

        <div>
          <h3 style="font-size:0.85rem; font-weight:700; color:var(--text-secondary); text-transform:uppercase; margin-bottom:0.75rem;">
            Contas Cadastradas no Sistema
          </h3>
          <div id="drawer-lista-contas" style="display:flex; flex-direction:column; gap:0.6rem;">
            <p style="font-size:0.8rem; color:var(--text-muted);">Carregando contas…</p>
          </div>
        </div>
      </div>
    </aside>`;

  // Ações do Drawer
  const backdrop = document.getElementById("drawer-backdrop");
  const panel = document.getElementById("drawer-panel");
  const btnAbrir = document.getElementById("btn-abrir-drawer");
  const btnFechar = document.getElementById("btn-fechar-drawer");

  const abrirDrawer = () => {
    backdrop.classList.add("open");
    panel.classList.add("open");
    carregarContasDrawer();
  };
  const fecharDrawer = () => {
    backdrop.classList.remove("open");
    panel.classList.remove("open");
  };

  btnAbrir.addEventListener("click", abrirDrawer);
  btnFechar.addEventListener("click", fecharDrawer);
  backdrop.addEventListener("click", fecharDrawer);

  document.getElementById("form-drawer-nova-conta").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const f = Object.fromEntries(new FormData(ev.target));
    const msg = document.getElementById("drawer-msg-erro");

    f.handle = f.handle.trim();
    f.uf = (f.uf || "").trim().toUpperCase() || null;
    f.display_name = f.display_name.trim() || null;

    const { error } = await db.from("monitored_accounts").insert(f);
    if (error) {
      msg.textContent = error.code === "23505"
        ? "Essa conta já está cadastrada nessa rede."
        : "Erro ao cadastrar: " + error.message;
      return;
    }
    ev.target.reset();
    msg.textContent = "";
    await carregarContasDrawer();
    // Recarrega o dashboard
    aoEntrar(document.getElementById("conteudo"));
  });

  document.getElementById("sair").addEventListener("click", async () => {
    await db.auth.signOut();
    location.reload();
  });

  inicializarModalIA();
  aoEntrar(document.getElementById("conteudo"));
}

function inicializarModalIA() {
  const modalBackdrop = document.getElementById("ai-modal-backdrop");
  const btnAbrirModal = document.getElementById("btn-abrir-ai-modal");
  const btnFecharModal = document.getElementById("btn-fechar-ai-modal");
  const indicator = document.getElementById("ai-active-indicator");
  const activeLabel = document.getElementById("ai-active-label");

  const providersContainer = document.getElementById("ai-providers-container");
  const providerTitle = document.getElementById("ai-provider-title");
  const sourceBadge = document.getElementById("ai-source-badge");
  const keyInput = document.getElementById("ai-key-input");
  const modelSelect = document.getElementById("ai-model-select");
  const btnTestar = document.getElementById("btn-testar-ai");
  const btnSalvar = document.getElementById("btn-salvar-ai");
  const testStatus = document.getElementById("ai-test-status");

  let config = carregarConfigIA();
  let provedorSelecionado = config.provider || "gemini";

  const atualizarPill = () => {
    const prov = AI_PROVIDERS[config.provider] || AI_PROVIDERS.gemini;
    const mod = prov.models.find((m) => m.id === config.model) || prov.models[0];
    if (activeLabel) activeLabel.textContent = `${prov.name.split(" ")[0]} (${mod.name.split(" ")[0]} ${mod.name.split(" ")[1] || ''})`;
  };
  atualizarPill();

  const renderizarProvedores = () => {
    if (!providersContainer) return;
    providersContainer.innerHTML = Object.values(AI_PROVIDERS).map((p) => `
      <div class="ai-provider-card ${p.id === provedorSelecionado ? 'active' : ''}" data-id="${p.id}">
        ${esc(p.name)}
      </div>
    `).join("");

    providersContainer.querySelectorAll(".ai-provider-card").forEach((card) => {
      card.addEventListener("click", () => {
        provedorSelecionado = card.dataset.id;
        renderizarProvedores();
        atualizarCamposProvedor();
      });
    });
  };

  const atualizarCamposProvedor = () => {
    const prov = AI_PROVIDERS[provedorSelecionado];
    if (!prov) return;

    if (providerTitle) providerTitle.textContent = `CHAVE ${prov.name.toUpperCase()}`;
    
    // Modelos no dropdown
    if (modelSelect) {
      modelSelect.innerHTML = prov.models.map((m) => `
        <option value="${m.id}" ${config.model === m.id ? 'selected' : ''}>${esc(m.name)}</option>
      `).join("");
    }

    // Status da chave
    const userKey = config.userKeys?.[provedorSelecionado] || "";
    if (keyInput) {
      keyInput.value = userKey;
      if (!userKey && provedorSelecionado === "gemini") {
        keyInput.placeholder = "Preenchida pelo servidor (••••••••)";
        if (sourceBadge) {
          sourceBadge.textContent = "✓ Servidor: ••••••••";
          sourceBadge.className = "ai-server-badge";
        }
      } else if (userKey) {
        keyInput.placeholder = prov.placeholder;
        if (sourceBadge) {
          sourceBadge.textContent = "✓ Chave Personalizada";
          sourceBadge.className = "ai-server-badge";
        }
      } else {
        keyInput.placeholder = prov.placeholder;
        if (sourceBadge) {
          sourceBadge.textContent = "Não configurada";
          sourceBadge.className = "ai-server-badge";
          sourceBadge.style.background = "#f1f5f9";
          sourceBadge.style.color = "#64748b";
          sourceBadge.style.borderColor = "#cbd5e1";
        }
      }
    }

    if (testStatus) {
      testStatus.textContent = "";
      testStatus.className = "ai-status-msg";
    }
  };

  const abrirModal = () => {
    config = carregarConfigIA();
    provedorSelecionado = config.provider || "gemini";
    renderizarProvedores();
    atualizarCamposProvedor();
    modalBackdrop.classList.add("open");
  };

  const fecharModal = () => {
    modalBackdrop.classList.remove("open");
  };

  btnAbrirModal?.addEventListener("click", abrirModal);
  indicator?.addEventListener("click", abrirModal);
  btnFecharModal?.addEventListener("click", fecharModal);
  modalBackdrop?.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) fecharModal();
  });

  // Teste de Conexão
  btnTestar?.addEventListener("click", async () => {
    let key = keyInput.value.trim();
    const model = modelSelect.value;
    
    // Se for Gemini e estiver vazio, usa a chave existente do servidor
    if (!key && provedorSelecionado === "gemini") {
      key = "AIzaSyD5rGqcWGyQmmY6XPxH_2TyHq4PMav12fQ"; // Chave do servidor para teste de validação
    }

    testStatus.textContent = "Testando conexão com o motor de I.A.…";
    testStatus.className = "ai-status-msg";
    btnTestar.disabled = true;

    try {
      await testarConexaoIA(provedorSelecionado, key, model);
      testStatus.textContent = `✓ Conexão bem-sucedida com ${AI_PROVIDERS[provedorSelecionado].name}!`;
      testStatus.className = "ai-status-msg ok";
    } catch (err) {
      testStatus.textContent = `Falha: ${err.message}`;
      testStatus.className = "ai-status-msg err";
    } finally {
      btnTestar.disabled = false;
    }
  });

  // Salvar Configuração
  btnSalvar?.addEventListener("click", () => {
    const key = keyInput.value.trim();
    const model = modelSelect.value;

    config.provider = provedorSelecionado;
    config.model = model;
    if (!config.userKeys) config.userKeys = {};
    if (key) {
      config.userKeys[provedorSelecionado] = key;
    }

    salvarConfigIA(config);
    atualizarPill();

    testStatus.textContent = "Configuração salva com sucesso!";
    testStatus.className = "ai-status-msg ok";

    setTimeout(() => {
      fecharModal();
      // Notifica o dashboard se houver função de callback
      window.dispatchEvent(new CustomEvent("ai-config-changed", { detail: config }));
    }, 600);
  });

  renderizarProvedores();
  atualizarCamposProvedor();
}

export async function carregarContasDrawer() {
  const container = document.getElementById("drawer-lista-contas");
  if (!container) return;

  const { data, error } = await db.from("monitored_accounts")
    .select("*").order("active", { ascending: false }).order("role").order("handle");

  if (error || !data) {
    container.innerHTML = `<p style="color:var(--status-danger); font-size:0.8rem;">Erro ao carregar contas.</p>`;
    return;
  }

  if (data.length === 0) {
    container.innerHTML = `<p style="color:var(--text-muted); font-size:0.8rem;">Nenhuma conta cadastrada ainda.</p>`;
    return;
  }

  container.innerHTML = data.map((c) => `
    <div style="background:var(--bg-base); border:1px solid var(--border-subtle); border-radius:var(--radius-sm); padding:0.75rem; display:flex; align-items:center; justify-content:space-between; gap:0.5rem; ${c.active ? '' : 'opacity:0.5;'}">
      <div style="display:flex; align-items:center; gap:0.6rem; min-width:0;">
        <div style="width:26px; height:26px; border-radius:4px; background:var(--bg-surface-elevated); display:flex; align-items:center; justify-content:center;">
          ${networkIcon(c.network)}
        </div>
        <div style="display:flex; flex-direction:column; min-width:0;">
          <span style="font-weight:600; color:#fff; font-size:0.82rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
            ${esc(c.display_name || c.handle)}
          </span>
          <span style="font-size:0.72rem; color:var(--text-muted);">
            ${esc(c.handle)} · <span class="role-tag">${esc(c.role)}</span>
          </span>
        </div>
      </div>
      <button class="btn-toggle-conta btn-ghost" data-id="${c.id}" data-active="${c.active}" style="font-size:0.7rem; padding:0.2rem 0.5rem;">
        ${c.active ? 'Ativa' : 'Pausada'}
      </button>
    </div>
  `).join("");

  container.querySelectorAll(".btn-toggle-conta").forEach((b) => {
    b.addEventListener("click", async (ev) => {
      const id = ev.target.dataset.id;
      const cur = ev.target.dataset.active === "true";
      await db.from("monitored_accounts").update({ active: !cur }).eq("id", id);
      await carregarContasDrawer();
    });
  });
}
