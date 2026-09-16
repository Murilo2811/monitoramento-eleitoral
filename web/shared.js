// Filtra ruído de extensões do navegador (ex: gerenciadores de senha, tradutores) que retornam true sem responder
if (typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (event) => {
    const msg = event?.reason?.message || String(event?.reason || "");
    if (msg.includes("message channel closed before a response was received") || msg.includes("A listener indicated an asynchronous response")) {
      event.preventDefault();
    }
  });
}

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import {
  AI_PROVIDERS,
  carregarConfigIA,
  salvarConfigIA,
  testarConexaoIA,
  buscarModelosDoProvedor,
  analisarAmostraPolitica,
  analisarTop5Comentarios
} from "./ai-service.js?v=2.8";

export { AI_PROVIDERS, carregarConfigIA, salvarConfigIA, testarConexaoIA, buscarModelosDoProvedor, analisarAmostraPolitica, analisarTop5Comentarios };

export const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Os formatadores (esc, horaSP, horasAtras, estaVelho, num, taxa) moraram aqui até o
// relatório em PDF precisar deles fora do navegador. Este arquivo importa o cliente
// do Supabase de uma URL, o que impede o Node de carregá-lo — então eles passaram
// para o logic-tela.js, que não importa nada, e voltam reexportados logo abaixo.
// Quem consome (index.html, cadastro.html, relatorio.html) não muda uma linha.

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
  info: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`,
  x: `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>`,
  sun: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`,
  moon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`,
  sparkles: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"></path></svg>`,
  lock: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`,
  eye: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path><circle cx="12" cy="12" r="3"></circle></svg>`,
  eyeOff: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"></path><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"></path><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"></path><line x1="2" y1="2" x2="22" y2="22"></line></svg>`,
};

export function networkIcon(net) {
  return ICONS[net] || ICONS.barChart;
}

// ---------------------------------------------------------------- série disponível

// Quantos dias de medição existem. É o que decide qual tela mostrar: o veredito
// semanal compara com a semana anterior, e semana anterior que não existe não
// pode ser comparada. Sem isto, uma instalação recém-ligada mostraria "semana
// estável" — uma afirmação sobre um período que ninguém mediu.
import {
  DIAS_PARA_VEREDITO_SEMANAL,
  MIN_POSTS_PARA_MEDIANA,
  PISO_SENTIMENTO,
  calcularSobAtaque,
  calcularSobAtaquePorConta,
  idadeDoPost,
  MIN_POSTS_PARA_REGUA_DE_ATAQUE,
  compararArranque,
  modoDaTela,
  agruparPorComparabilidade,
  razaoDePorte,
  resumirDesempenhoDePosts,
  taxaEhExibivel,
  resumirSentimento,
  organizarPorRede,
  CRITERIOS_DESTAQUE,
  MIN_CONTAS_PARA_FATIA,
  montarShareOfVoice,
  fraseDoDenominador,
  montarRendimentoPorFormato,
  rotuloFormatadoFormato,
  calcularEficienciaFormato,
  normalizarRanking,
  esc,
  urlSegura,
  horaSP,
  horasAtras,
  estaVelho,
  num,
  taxa,
  TEXTOS_SAIBA_MAIS,
  renderizarBotaoSaibaMais
} from "./logic-tela.js?v=1.5";
export {
  normalizarRanking,
  esc,
  urlSegura,
  horaSP,
  horasAtras,
  estaVelho,
  num,
  taxa,
  DIAS_PARA_VEREDITO_SEMANAL,
  MIN_POSTS_PARA_MEDIANA,
  PISO_SENTIMENTO,
  calcularSobAtaque,
  calcularSobAtaquePorConta,
  idadeDoPost,
  MIN_POSTS_PARA_REGUA_DE_ATAQUE,
  compararArranque,
  modoDaTela,
  agruparPorComparabilidade,
  razaoDePorte,
  resumirDesempenhoDePosts,
  taxaEhExibivel,
  resumirSentimento,
  organizarPorRede,
  CRITERIOS_DESTAQUE,
  MIN_CONTAS_PARA_FATIA,
  montarShareOfVoice,
  fraseDoDenominador,
  montarRendimentoPorFormato,
  rotuloFormatadoFormato,
  calcularEficienciaFormato,
  TEXTOS_SAIBA_MAIS,
  renderizarBotaoSaibaMais
};


export async function carregarDiasDeSerie() {
  const { data, error } = await db
    .from("post_metrics")
    .select("collected_at")
    .order("collected_at", { ascending: true })
    .limit(1);
  if (error || !data || data.length === 0) return 0;
  return Math.floor((Date.now() - new Date(data[0].collected_at).getTime()) / 86_400_000);
}

// ---------------------------------------------------------------- síntese executiva
// Retorna a síntese dos 30 segundos: veredito claro em linguagem de campanha.
//
// Duas telas, uma função. Com menos de duas semanas de medição não existe
// "semana anterior", então o veredito comparativo é substituído pelo que os
// dados realmente sustentam: o que está acontecendo agora. A troca é automática
// — o operador não escolhe modo nenhum, e quando a série amadurece o veredito
// assume sozinho.
export function calcularTermometroExecutivo(ranking, { diasDeSerie = null } = {}) {
  if (modoDaTela(diasDeSerie, Boolean(ranking && ranking.length)) === "reta_final") {
    const proprio = ranking.find((r) => r.role === "proprio") ?? null;
    return {
      status: "reta_final",
      modo: "reta_final",
      diasDeSerie,
      headline: "Monitoramento de reta final — série ainda curta para veredito semanal",
      narrativa: `A coleta tem ${diasDeSerie} ${diasDeSerie === 1 ? "dia" : "dias"} de histórico. `
        + `Comparar com a semana anterior exigiria ${DIAS_PARA_VEREDITO_SEMANAL} dias, `
        + `então a tela mostra o que os dados sustentam agora: publicações recentes e `
        + `posts com sinal de ataque. O veredito semanal aparece sozinho quando a série amadurecer.`,
      mediaMob: null,
      mediaVaid: null,
      proprio,
    };
  }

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
          <!-- Sem ano fixo: a tela de login é anterior ao login, e a tabela
               campanha so responde para quem esta autenticado (invariante 8).
               Aqui nao ha como saber o ano da eleicao, e chutar 2026 numa
               instalacao municipal de 2028 seria mentira gratuita. -->
          <p style="font-size:0.8rem; color:var(--text-muted);">Sala de Situação &amp; Inteligência Eleitoral</p>
        </div>
        <div class="form-row">
          <!-- for/id: sem isso o rotulo e so texto ao lado da caixa, e o leitor
               de tela anuncia "campo de edicao" sem dizer de que. -->
          <label for="login-email">E-mail Corporativo</label>
          <input id="login-email" class="form-input" type="email" name="email" required autocomplete="username" placeholder="coord@campanha.com.br">
        </div>
        <div class="form-row">
          <label for="login-senha">Senha de Acesso</label>
          <input id="login-senha" class="form-input" type="password" name="senha" required autocomplete="current-password" placeholder="••••••••">
        </div>
        <button type="submit" class="btn-primary" style="justify-content:center; padding:0.65rem; font-size:0.88rem; margin-top:0.5rem;">
          Acessar Sala de Situação
        </button>
        <button type="button" id="btn-demo-login" class="btn-ghost" style="justify-content:center; padding:0.45rem; font-size:0.78rem; margin-top:0.4rem; color:var(--accent-blue); border:1px dashed var(--border-subtle); width:100%; cursor:pointer;">
          🔑 Usar acesso de demonstração local
        </button>
        <p id="erro-login" style="color:var(--status-danger); font-size:0.78rem; text-align:center; min-height:1.2em;" role="alert"></p>
      </form>
    </div>`;

  const btnDemo = document.getElementById("btn-demo-login");
  if (btnDemo) {
    btnDemo.addEventListener("click", () => {
      document.getElementById("login-email").value = "teste.painel@eleitoral2026.com";
      document.getElementById("login-senha").value = "Password@2026!";
      document.getElementById("login").querySelector("button[type=submit]").click();
    });
  }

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

export function ehUsuarioSomenteLeitura(session) {
  const email = (session?.user?.email || "").toLowerCase().trim();
  return email === "teste.painel@eleitoral2026.com" || email.includes("readonly") || email.includes("demo");
}

function montarShell(session, aoEntrar) {
  const isReadOnly = ehUsuarioSomenteLeitura(session);
  if (typeof window !== "undefined") {
    window.isReadOnlyUser = isReadOnly;
    if (isReadOnly) {
      document.body.classList.add("mode-readonly");
    } else {
      document.body.classList.remove("mode-readonly");
    }
  }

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
            <h1>MONITOR ELEITORAL <span class="brand-badge" id="brand-badge">WAR ROOM</span>
              ${isReadOnly ? `<span class="badge-demo-readonly" title="Navegação e visualização liberadas. Alterações e coletas sob demanda bloqueadas.">DEMO · SOMENTE LEITURA</span>` : ""}
            </h1>
            <span class="brand-sub" id="brand-sub">&nbsp;</span>
          </div>
        </div>

        <div class="header-actions">
          <!-- Status real da coleta -->
          <div class="sync-status" id="sync-status">
            <span class="pulse-dot" id="sync-dot"></span>
            <span id="sync-label">Verificando coleta…</span>
          </div>

          <!-- Seletor de Auto-Refresh para War Room / Telões -->
          <div class="autorefresh-box" title="Intervalo de atualização automática da tela">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
            <select id="select-autorefresh" class="autorefresh-select" aria-label="Auto-refresh da tela">
              <option value="0">Auto: Off</option>
              <option value="5">Auto: 5m</option>
              <option value="15">Auto: 15m</option>
              <option value="30">Auto: 30m</option>
            </select>
            <span id="autorefresh-timer" class="autorefresh-timer">05:00</span>
          </div>

          <!-- Botão Global de Atualizar Painel (Re-fetch Supabase) -->
          <button id="btn-refresh-painel" class="btn-refresh" title="Recarregar dados do painel sem F5">
            ${ICONS.refresh}
            <span>Atualizar</span>
          </button>

          <!-- Central de Sincronização e Disparo de Coletas -->
          <button id="btn-abrir-sync-modal" class="btn-sync-header" title="Disparar coletas ativas (TSE, Redes Sociais)">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>
            <span>Sincronizar</span>
          </button>

          <div id="ai-active-indicator" class="ai-active-pill" role="button" tabindex="0" title="Motor de I.A. ativo — clique para configurar">
            <span style="color:#818cf8; display:flex;">${ICONS.cpu}</span>
            <span id="ai-active-label">Gemini 2.5 Flash</span>
          </div>

          <!-- Alternador de Tema Claro / Escuro -->
          <button id="btn-toggle-theme" class="btn-theme-toggle" type="button" title="Alternar Modo Claro / Escuro" aria-label="Alternar tema">
            ${obterTemaAtual() === "light" ? ICONS.moon : ICONS.sun}
            <span>${obterTemaAtual() === "light" ? "Escuro" : "Claro"}</span>
          </button>

          <a id="btn-abrir-drawer" href="./cadastro.html" class="btn-ghost"
             style="text-decoration:none;" title="Cadastrar, editar e arquivar candidatos">
            ${ICONS.settings} Contas & Alvos
          </a>

          <!-- Nova aba de propósito: o relatório é um documento fechado no tempo, e
               perder o painel ao vivo para gerá-lo seria trocar a ferramenta de
               trabalho pela peça de entrega. -->
          <a id="btn-relatorio" href="./relatorio.html" target="_blank" rel="noopener"
             class="btn-ghost" style="text-decoration:none;"
             title="Gerar relatório do período em PDF para enviar ao partido">
            ${ICONS.barChart} Relatório
          </a>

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

    <!-- Modal da Central de Sincronização e Coletas -->
    <div id="sync-modal-backdrop" class="sync-modal-backdrop">
      <div class="sync-modal">
        <div class="sync-modal-header">
          <h3>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2.2"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>
            Central de Sincronização & Coletas
          </h3>
          <button id="btn-fechar-sync-modal" class="btn-ghost" style="padding:0.25rem 0.5rem; font-size:1.2rem;">&times;</button>
        </div>
        <div class="sync-modal-body">
          <div class="sync-grid">
            <!-- Card TSE -->
            <div class="sync-card">
              <div>
                <div class="sync-card-head">
                  <span class="sync-card-title">Tribunal Superior Eleitoral</span>
                  <span class="badge-partido" style="color:#10b981; border-color:rgba(16,185,129,0.3); background:rgba(16,185,129,0.1);">OFICIAL</span>
                </div>
                <p class="sync-card-desc">DivulgaCandContas: candidaturas, partidos, números de urna, fotos e situação jurídica.</p>
              </div>
              <div class="sync-card-footer">
                <span class="sync-card-status">TSE · Dados Vivos</span>
                <button class="btn-sync-section" data-sync-tipo="tse">
                  ${ICONS.refresh} Sincronizar TSE
                </button>
              </div>
            </div>

            <!-- Card YouTube -->
            <div class="sync-card">
              <div>
                <div class="sync-card-head">
                  <span class="sync-card-title">YouTube</span>
                  <span style="display:flex;">${ICONS.youtube}</span>
                </div>
                <p class="sync-card-desc">API Oficial do Google: contagem de inscritos, vídeos recentes, visualizações e curtidas.</p>
              </div>
              <div class="sync-card-footer">
                <span class="sync-card-status">YouTube Data v3</span>
                <button class="btn-sync-section" data-sync-tipo="youtube">
                  ${ICONS.refresh} Coletar YouTube
                </button>
              </div>
            </div>

            <!-- Card Instagram & TikTok -->
            <div class="sync-card" id="sync-card-apify">
              <div>
                <div class="sync-card-head">
                  <span class="sync-card-title">Instagram & TikTok</span>
                  <div style="display:flex; gap:0.3rem;">${ICONS.instagram}${ICONS.tiktok}</div>
                </div>
                <p class="sync-card-desc">Scrapers Apify: seguidores, postagens, engajamento e comentários públicos.</p>

                <!-- Painel de Diagnóstico do Apify -->
                <div class="apify-diag-box" id="apify-diag-box">
                  <div class="apify-diag-row">
                    <span id="apify-badge" class="apify-badge-status pendente">Carregando…</span>
                    <button id="btn-checar-apify-nuvem" class="btn-checar-nuvem" type="button" title="Consultar status dos últimos runs diretamente na API da Apify">
                      ${ICONS.refresh} Checar Apify
                    </button>
                  </div>
                  <div id="apify-diag-desc" class="apify-status-text">Buscando status de coleta…</div>
                  <div id="apify-diag-erro" class="apify-status-erro" style="display:none;"></div>
                </div>
              </div>
              <div class="sync-card-footer">
                <span class="sync-card-status" id="apify-card-status-label">Apify Actors</span>
                <button class="btn-sync-section" data-sync-tipo="apify">
                  ${ICONS.refresh} Coletar Redes
                </button>
              </div>
            </div>

            <!-- Card Histórico 2022 / IBGE -->
            <div class="sync-card">
              <div>
                <div class="sync-card-head">
                  <span class="sync-card-title">TSE 2022 & IBGE</span>
                  <span class="badge-urna" style="font-size:0.65rem;">HISTÓRICO</span>
                </div>
                <p class="sync-card-desc">Votação auditada de 2022 por município e eleitorado das 16 regiões de São Paulo.</p>
              </div>
              <div class="sync-card-footer">
                <span class="sync-card-status">Dados Consolidados</span>
                <button class="btn-sync-section" data-sync-tipo="historico_tse">
                  ${ICONS.refresh} Recarregar Base
                </button>
              </div>
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:center; padding-top:0.75rem; border-top:1px solid var(--border-subtle);">
            <span style="font-size:0.72rem; color:var(--text-muted);">As coletas rodam em segundo plano e a tela atualiza automaticamente ao finalizar.</span>
            <button id="btn-sync-todas" class="btn-primary" style="padding:0.5rem 1.1rem; font-size:0.82rem;">
              ${ICONS.refresh} Sincronizar Tudo
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal de Bloqueio e Autenticação Administrativa (Admin Gate de Chaves API) -->
    <div id="admin-auth-modal-backdrop" class="modal-backdrop">
      <div class="admin-auth-card">
        <div class="admin-auth-header">
          <div class="admin-auth-header-left">
            <div class="admin-auth-icon">
              ${ICONS.lock}
            </div>
            <div>
              <h3 class="admin-auth-title">Acesso Restrito</h3>
              <p class="admin-auth-subtitle">Configuração de Chaves API e Motores de IA</p>
            </div>
          </div>
          <button id="btn-fechar-admin-auth" class="ai-modal-close-btn" title="Fechar" type="button">
            ${ICONS.close}
          </button>
        </div>

        <div class="admin-auth-body">
          <div class="admin-auth-notice">
            <div class="admin-auth-notice-icon">${ICONS.shield}</div>
            <div class="admin-auth-notice-text">Esta área gerencia credenciais pagas e motores de inferência. Insira as credenciais de administrador da campanha para desbloquear o painel.</div>
          </div>

          <form id="form-admin-auth" class="admin-auth-form" onsubmit="return false;">
            <div class="admin-field-group">
              <label for="admin-user-input" class="admin-field-label">Usuário Administrador</label>
              <input id="admin-user-input" type="text" class="admin-text-input" placeholder="Usuário (ex: admin)" autocomplete="username" required>
            </div>

            <div class="admin-field-group">
              <label for="admin-pass-input" class="admin-field-label">Senha de Segurança</label>
              <div class="admin-input-wrapper">
                <input id="admin-pass-input" type="password" class="admin-text-input" placeholder="Senha do administrador" autocomplete="current-password" required>
                <button type="button" id="btn-toggle-admin-pass" class="admin-eye-btn" title="Exibir/ocultar senha">
                  ${ICONS.eye}
                </button>
              </div>
            </div>

            <div id="admin-auth-msg" class="admin-auth-msg" style="display:none;"></div>

            <div class="admin-auth-actions">
              <button type="button" id="btn-cancelar-admin-auth" class="btn-secundario">
                Cancelar
              </button>
              <button type="submit" id="btn-confirmar-admin-auth" class="btn-primary">
                ${ICONS.lock} Desbloquear Painel
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>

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

        <!-- Tarja de Sessão Temporária -->
        <div class="ai-admin-session-strip">
          <div class="ai-admin-session-badge">
            ${ICONS.lock} <span>Sessão de Administrador Ativa</span>
          </div>
          <span class="ai-admin-session-desc">O acesso é bloqueado imediatamente ao fechar este painel.</span>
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
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.35rem;">
                  <label id="ai-select-label" class="ai-select-label" style="margin:0;">SELECIONE O MODELO PARA USAR</label>
                  <button id="btn-atualizar-modelos" type="button" class="btn-ghost" style="font-size:0.72rem; padding:0.18rem 0.55rem; color:#4f46e5; display:inline-flex; align-items:center; gap:0.3rem; border:1px solid rgba(79,70,229,0.25); border-radius:6px; background:#fff; cursor:pointer;">
                    ${ICONS.refresh} Buscar Modelos da API
                  </button>
                </div>
                <select id="ai-model-select" class="ai-model-select">
                  <!-- Populado dinamicamente -->
                </select>
                <div id="ai-models-count" style="font-size:0.72rem; color:#64748b; margin-top:0.35rem; display:flex; justify-content:space-between; align-items:center;">
                  <span id="ai-models-count-text"></span>
                  <span id="ai-models-loading" style="display:none; color:#4f46e5; font-weight:600;">Carregando modelos da API…</span>
                </div>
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

`;

  // -------------------------------------------------------------
  // CONTROLES DE ATUALIZAÇÃO E SINCRONIZAÇÃO
  // -------------------------------------------------------------
  const btnRefreshPainel = document.getElementById("btn-refresh-painel");
  const recarregarPainelCompleto = async () => {
    if (btnRefreshPainel) {
      btnRefreshPainel.disabled = true;
      const svg = btnRefreshPainel.querySelector("svg");
      if (svg) svg.classList.add("anim-spin");
    }
    mostrarToast("Atualizando dados do painel…", "info", 1500);
    try {
      await Promise.all([
        aoEntrar(document.getElementById("conteudo")),
        preencherIdentidadeCampanha(),
        preencherSeloDeColeta()
      ]);
      mostrarToast("Painel atualizado com sucesso!", "success", 2500);
    } catch (e) {
      console.error("Erro ao atualizar painel:", e);
      mostrarToast("Erro ao recarregar dados do painel.", "error", 4000);
    } finally {
      if (btnRefreshPainel) {
        btnRefreshPainel.disabled = false;
        const svg = btnRefreshPainel.querySelector("svg");
        if (svg) svg.classList.remove("anim-spin");
      }
    }
  };

  btnRefreshPainel?.addEventListener("click", recarregarPainelCompleto);

  window.addEventListener("painel:atualizar", () => {
    recarregarPainelCompleto();
  });

  const selectAutoRefresh = document.getElementById("select-autorefresh");
  const timerAutoRefresh = document.getElementById("autorefresh-timer");

  const formatarTempo = (segundos) => {
    const m = Math.floor(segundos / 60);
    const s = segundos % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  selectAutoRefresh?.addEventListener("change", (e) => {
    const minutos = parseFloat(e.target.value);
    if (minutos > 0) {
      if (timerAutoRefresh) timerAutoRefresh.style.display = "inline-block";
      iniciarAutoRefresh(
        minutos,
        (restante) => {
          if (timerAutoRefresh) timerAutoRefresh.textContent = formatarTempo(restante);
        },
        async () => {
          mostrarToast("Atualização periódica automática…", "info", 1500);
          await recarregarPainelCompleto();
        }
      );
      mostrarToast(`Auto-refresh ativado para a cada ${minutos}m.`, "info", 2000);
    } else {
      pararAutoRefresh();
      if (timerAutoRefresh) timerAutoRefresh.style.display = "none";
      mostrarToast("Auto-refresh desativado.", "info", 1500);
    }
  });

  // Modal da Central de Sincronização
  const syncModalBackdrop = document.getElementById("sync-modal-backdrop");
  const btnAbrirSyncModal = document.getElementById("btn-abrir-sync-modal");
  const btnFecharSyncModal = document.getElementById("btn-fechar-sync-modal");

  const abrirSyncModal = () => {
    if (syncModalBackdrop) {
      syncModalBackdrop.classList.add("open");
      carregarDiagnosticoApify(false);
      setTimeout(() => carregarDiagnosticoApify(true), 500);
    }
  };
  const fecharSyncModal = () => {
    if (syncModalBackdrop) syncModalBackdrop.classList.remove("open");
  };

  btnAbrirSyncModal?.addEventListener("click", abrirSyncModal);
  btnFecharSyncModal?.addEventListener("click", fecharSyncModal);
  syncModalBackdrop?.addEventListener("click", (e) => {
    if (e.target === syncModalBackdrop) fecharSyncModal();
  });

  document.getElementById("btn-checar-apify-nuvem")?.addEventListener("click", (e) => {
    e.stopPropagation();
    carregarDiagnosticoApify(true);
  });

  document.querySelectorAll("[data-sync-tipo]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const tipo = btn.dataset.syncTipo;
      await executarColetaRemota(tipo, btn);
      carregarDiagnosticoApify(false);
    });
  });

  document.getElementById("btn-sync-todas")?.addEventListener("click", async (e) => {
    await executarColetaRemota("todas", e.currentTarget);
    carregarDiagnosticoApify(false);
  });

  document.getElementById("sair").addEventListener("click", async () => {
    await db.auth.signOut();
    location.reload();
  });

  configurarAlternadorTema();
  inicializarModalIA();
  preencherIdentidadeCampanha();
  preencherSeloDeColeta();
  aoEntrar(document.getElementById("conteudo"));
}

export async function carregarDiagnosticoApify(forcarNuvem = false) {
  const badge = document.getElementById("apify-badge");
  const desc = document.getElementById("apify-diag-desc");
  const erroBox = document.getElementById("apify-diag-erro");
  const btnNuvem = document.getElementById("btn-checar-apify-nuvem");
  const labelRodape = document.getElementById("apify-card-status-label");

  if (!badge || !desc) return;

  if (forcarNuvem) {
    badge.className = "apify-badge-status processando";
    badge.textContent = "Checando Nuvem…";
    if (btnNuvem) btnNuvem.disabled = true;
  }

  try {
    const headers = await obterHeadersAutenticados();
    const url = `/api/status-coleta${forcarNuvem ? "?nuvem=true" : ""}`;
    const res = await fetch(url, { headers });
    const data = await res.json();

    if (!res.ok || !data.ok) {
      badge.className = "apify-badge-status falha";
      badge.textContent = "✕ Erro";
      desc.textContent = data.error || "Falha ao obter diagnóstico.";
      return;
    }

    const apify = data.apify || {};
    const nuvem = data.apify_cloud || null;

    if (!apify.tem_execucao && (!nuvem || !nuvem.runs || nuvem.runs.length === 0)) {
      badge.className = "apify-badge-status pendente";
      badge.textContent = "Aguardando 1ª Coleta";
      desc.textContent = "Nenhuma execução registrada no banco ainda.";
      if (erroBox) erroBox.style.display = "none";
    } else if (apify.ultimo_status === "sucesso" || (nuvem?.runs?.[0]?.status === "SUCCEEDED" && apify.ultimo_status !== "falha")) {
      badge.className = "apify-badge-status sucesso";
      badge.textContent = "● Sucesso";
      const horario = apify.ultimo_fim ? horaSP(apify.ultimo_fim) : (apify.ultimo_inicio ? horaSP(apify.ultimo_inicio) : "");
      desc.textContent = `${apify.itens_coletados} itens gravados · ${horario ? `às ${horario}` : "recente"}`;
      if (erroBox) erroBox.style.display = "none";
      if (labelRodape) labelRodape.textContent = `Apify · ${horario ? `${horario}` : "Ativo"}`;
    } else if (apify.ultimo_status === "falha" || nuvem?.runs?.[0]?.status === "FAILED") {
      badge.className = "apify-badge-status falha";
      badge.textContent = "● Falha";
      const horario = apify.ultimo_fim ? horaSP(apify.ultimo_fim) : (apify.ultimo_inicio ? horaSP(apify.ultimo_inicio) : "");
      desc.textContent = `Última tentativa ${horario ? `às ${horario}` : ""}`;
      if (erroBox) {
        erroBox.textContent = apify.mensagem_erro || nuvem?.runs?.[0]?.erro || "Falha na coleta do ator Apify.";
        erroBox.style.display = "block";
      }
      if (labelRodape) labelRodape.textContent = "Apify · Falha detectada";
    } else if (apify.ultimo_status === "em_andamento" || nuvem?.runs?.[0]?.status === "RUNNING") {
      badge.className = "apify-badge-status processando";
      badge.textContent = "● Em Andamento";
      desc.textContent = "Coleta sendo processada na nuvem...";
      if (erroBox) erroBox.style.display = "none";
    }

    // Informação complementar da nuvem Apify
    if (nuvem && nuvem.runs && nuvem.runs.length > 0) {
      const r = nuvem.runs[0];
      const st = r.status;
      const actShort = (r.actId || "Actor").split("/").pop();
      const stColor = st === "SUCCEEDED" ? "#10b981" : st === "FAILED" ? "#ef4444" : "#38bdf8";
      const divNuvem = document.createElement("div");
      divNuvem.style.marginTop = "0.35rem";
      divNuvem.style.fontSize = "0.68rem";
      divNuvem.style.color = "var(--text-muted)";
      divNuvem.innerHTML = `Nuvem Apify: <strong style="color:${stColor}">${st}</strong> · Run ${r.id.slice(0, 7)}`;
      desc.querySelector(".apify-cloud-line")?.remove();
      divNuvem.className = "apify-cloud-line";
      desc.appendChild(divNuvem);
    } else if (nuvem && nuvem.erro && forcarNuvem) {
      const divNuvem = document.createElement("div");
      divNuvem.className = "apify-cloud-line";
      divNuvem.style.marginTop = "0.35rem";
      divNuvem.style.fontSize = "0.68rem";
      divNuvem.style.color = "#f59e0b";
      divNuvem.textContent = `Nuvem: ${nuvem.erro}`;
      desc.querySelector(".apify-cloud-line")?.remove();
      desc.appendChild(divNuvem);
    }
  } catch (e) {
    console.error("Erro ao carregar diagnóstico Apify:", e);
    badge.className = "apify-badge-status falha";
    badge.textContent = "Indisponível";
    desc.textContent = "Erro de conexão ao ler status.";
  } finally {
    if (btnNuvem) btnNuvem.disabled = false;
  }
}

// O cabeçalho era a string fixa "Eleição 04/10/2026 · Deputado Federal". Agora
// vem da tabela `campanha` (linha única): clonar o projeto para um cliente novo
// — vereador, prefeito, presidente — é editar uma linha no banco, não editar
// este arquivo. Sem isso, "um banco por campanha" (invariante 11) sempre
// exigiria mexer em HTML, e a promessa de clonar em vinte minutos era falsa.
//
// Assíncrono e tolerante: se a leitura falhar ou a linha estiver vazia, o
// cabeçalho fica sem subtítulo. Nunca inventa cargo nem data — dizer "Deputado
// Federal" para um vereador é pior do que não dizer nada.
// O selo do cabeçalho conta a verdade sobre a coleta, ou não conta nada.
async function preencherSeloDeColeta() {
  const dot = document.getElementById("sync-dot");
  const label = document.getElementById("sync-label");
  if (!dot || !label) return;

  const { data, error } = await db.from("v_network_health").select("*");
  if (error) { label.textContent = "Saúde indisponível"; dot.style.background = "var(--text-muted)"; return; }

  const redes = data ?? [];
  const indicator = dot.closest(".sync-indicator");

  if (redes.length === 0) {
    label.textContent = "Nenhuma rede cadastrada";
    dot.style.background = "var(--text-muted)";
    return;
  }
  const comFalha = redes.filter((r) => r.consecutive_failures >= 2).length;
  const ultima = redes.map((r) => r.last_success_at).filter(Boolean).sort().reverse()[0];

  if (!ultima) {
    label.textContent = "Aguardando primeira coleta";
    dot.style.background = "var(--text-muted)";
  } else if (comFalha > 0) {
    label.textContent = `${comFalha} de ${redes.length} com falha`;
    dot.style.background = "var(--status-danger, #ef4444)";
  } else if (estaVelho(ultima)) {
    label.textContent = `Última coleta ${horaSP(ultima)}`;
    dot.style.background = "var(--status-warn, #f59e0b)";
  } else {
    label.textContent = `Coleta ativa · ${horaSP(ultima)}`;
    dot.style.background = "var(--status-ok, #10b981)";
  }

  if (indicator) {
    indicator.style.cursor = "pointer";
    const detalheRedes = redes.map(r => `• ${r.network}: ${r.consecutive_failures >= 2 ? 'Falha' : (r.last_success_at ? horaSP(r.last_success_at) : 'Aguardando')}`).join('\n');
    indicator.title = `Saúde das Coletas:\n${detalheRedes}\n\nClique para abrir a Central de Sincronização`;
    indicator.onclick = () => {
      const syncModalBackdrop = document.getElementById("sync-modal-backdrop");
      if (syncModalBackdrop) {
        syncModalBackdrop.classList.add("open");
        carregarDiagnosticoApify(false);
        setTimeout(() => carregarDiagnosticoApify(true), 500);
      }
    };
  }
}

async function preencherIdentidadeCampanha() {
  const { data } = await db
    .from("campanha")
    .select("candidato, cargo, territorio, data_1_turno, data_2_turno")
    .maybeSingle();
  if (!data) return;

  const urna = data.data_2_turno || data.data_1_turno;
  const badge = document.getElementById("brand-badge");
  const sub = document.getElementById("brand-sub");

  // O ano do badge sai da data da eleição: 2026 é geral, 2028 é municipal.
  if (badge && urna) badge.textContent = `WAR ROOM ${urna.slice(0, 4)}`;

  if (!sub) return;
  const partes = [];
  if (data.data_1_turno) {
    const [a, m, d] = data.data_1_turno.split("-");
    partes.push(`Eleição ${d}/${m}/${a}`);
  }
  if (data.cargo) partes.push(esc(data.cargo));
  if (data.territorio) partes.push(esc(data.territorio));
  sub.innerHTML = partes.join(" · ") || "&nbsp;";
}

function inicializarModalIA() {
  const modalBackdrop = document.getElementById("ai-modal-backdrop");
  const btnFecharModal = document.getElementById("btn-fechar-ai-modal");
  const indicator = document.getElementById("ai-active-indicator");
  const activeLabel = document.getElementById("ai-active-label");

  const providersContainer = document.getElementById("ai-providers-container");
  const providerTitle = document.getElementById("ai-provider-title");
  const sourceBadge = document.getElementById("ai-source-badge");
  const keyInput = document.getElementById("ai-key-input");
  const modelSelect = document.getElementById("ai-model-select");
  const btnAtualizarModelos = document.getElementById("btn-atualizar-modelos");
  const modelsCountText = document.getElementById("ai-models-count-text");
  const modelsLoading = document.getElementById("ai-models-loading");
  const btnTestar = document.getElementById("btn-testar-ai");
  const btnSalvar = document.getElementById("btn-salvar-ai");
  const testStatus = document.getElementById("ai-test-status");

  let config = carregarConfigIA();
  let provedorSelecionado = config.provider || "gemini";

  const atualizarPill = () => {
    const prov = AI_PROVIDERS[config.provider] || AI_PROVIDERS.gemini;
    const modId = config.providerModels?.[config.provider] || config.model || prov.defaultModel || "";
    const shortMod = modId ? modId.split("/").pop().split(":")[0] : "Sem modelo";
    if (activeLabel) activeLabel.textContent = `${prov.name.split(" ")[0]} (${shortMod})`;
  };
  atualizarPill();

  // Salva a chave em tempo real enquanto o usuário digita
  keyInput?.addEventListener("input", (e) => {
    if (!config.userKeys) config.userKeys = {};
    config.userKeys[provedorSelecionado] = e.target.value.trim();
    if (sourceBadge) {
      if (e.target.value.trim()) {
        sourceBadge.textContent = "✓ Chave Preenchida";
        sourceBadge.className = "ai-server-badge";
        sourceBadge.style = "";
      } else if (provedorSelecionado === "gemini") {
        sourceBadge.textContent = "✓ Servidor: ••••••••";
        sourceBadge.className = "ai-server-badge";
        sourceBadge.style = "";
      } else {
        sourceBadge.textContent = "Não configurada";
        sourceBadge.className = "ai-server-badge";
        sourceBadge.style.background = "#f1f5f9";
        sourceBadge.style.color = "#64748b";
        sourceBadge.style.borderColor = "#cbd5e1";
      }
    }
  });

  // Salva a preferência de modelo ao mudar
  modelSelect?.addEventListener("change", (e) => {
    if (!config.providerModels) config.providerModels = {};
    config.providerModels[provedorSelecionado] = e.target.value;
    config.model = e.target.value;
    atualizarPill();
  });

  // Sincronização dinâmica dos modelos via API do provedor (com fallback para catálogo oficial)
  const sincronizarModelosAPI = async (provId, chave, force = false) => {
    const prov = AI_PROVIDERS[provId];
    if (!prov || !modelSelect) return;

    const temChaveServidor = Boolean(config.hasServerKey && (provId === "nvidia" || provId === "gemini"));
    const key = chave || (config.userKeys?.[provId] || "");

    if (!key && !temChaveServidor) {
      if (prov.models && prov.models.length > 0) {
        const modeloAtual = config.providerModels?.[provId] || prov.defaultModel || prov.models[0].id;
        modelSelect.innerHTML = prov.models.map((m) => `
          <option value="${m.id}" ${modeloAtual === m.id ? 'selected' : ''}>
            ${esc(m.name)}
          </option>
        `).join("");
        modelSelect.value = modeloAtual;
        if (modelsCountText) {
          modelsCountText.textContent = `✓ ${prov.models.length} modelos oficiais disponíveis (insira sua chave para inferência)`;
          modelsCountText.style.color = "var(--text-muted, #64748b)";
        }
      } else {
        modelSelect.innerHTML = `<option value="" disabled selected>— Digite a chave de API e clique em "Buscar Modelos da API" —</option>`;
        if (modelsCountText) {
          modelsCountText.textContent = "Nenhum modelo carregado. Insira a chave da API para buscar.";
          modelsCountText.style.color = "var(--text-muted, #64748b)";
        }
      }
      return;
    }

    if (modelsLoading) modelsLoading.style.display = "inline";
    if (modelsCountText) {
      modelsCountText.textContent = `Consultando API de ${prov.name}…`;
      modelsCountText.style.color = "var(--text-muted, #64748b)";
    }

    try {
      const modelosRemotos = await buscarModelosDoProvedor(provId, key);
      const modelosFinais = (modelosRemotos && modelosRemotos.length > 0)
        ? modelosRemotos
        : (prov.models && prov.models.length > 0 ? prov.models : []);

      if (modelosFinais.length > 0) {
        prov.models = modelosFinais;
        if (!config.cachedModels) config.cachedModels = {};
        config.cachedModels[provId] = modelosFinais;

        const modeloSalvo = config.providerModels?.[provId] 
          || (config.provider === provId ? config.model : null)
          || prov.defaultModel;
        
        const modeloExiste = modelosFinais.some(m => m.id === modeloSalvo);
        const modeloFinal = modeloExiste ? modeloSalvo : modelosFinais[0].id;

        modelSelect.innerHTML = modelosFinais.map((m) => `
          <option value="${m.id}" ${modeloFinal === m.id ? 'selected' : ''}>
            ${esc(m.name)}
          </option>
        `).join("");
        
        modelSelect.value = modeloFinal;
        if (!config.providerModels) config.providerModels = {};
        config.providerModels[provId] = modeloFinal;
        if (config.provider === provId) config.model = modeloFinal;
        atualizarPill();

        if (modelsCountText) {
          const sufixoChave = !key && temChaveServidor ? " (Chave do servidor ativa)" : "";
          modelsCountText.textContent = `✓ ${modelosFinais.length} modelos disponíveis para ${prov.name}${sufixoChave}`;
          modelsCountText.style.color = "var(--status-ok, #059669)";
        }
      } else {
        throw new Error("A API retornou lista vazia de modelos para esta credencial");
      }
    } catch (err) {
      if (prov.models && prov.models.length > 0) {
        const modeloAtual = config.providerModels?.[provId] || prov.defaultModel || prov.models[0].id;
        modelSelect.innerHTML = prov.models.map((m) => `
          <option value="${m.id}" ${modeloAtual === m.id ? 'selected' : ''}>
            ${esc(m.name)}
          </option>
        `).join("");
        modelSelect.value = modeloAtual;
        if (modelsCountText) {
          modelsCountText.textContent = `Catálogo oficial ativo (${prov.models.length} modelos). ${err.message}`;
          modelsCountText.style.color = "var(--text-muted, #64748b)";
        }
      } else {
        modelSelect.innerHTML = `<option value="" disabled selected>— Falha: ${esc(err.message)} —</option>`;
        if (modelsCountText) {
          modelsCountText.textContent = `Aviso: ${err.message}`;
          modelsCountText.style.color = "var(--status-danger, #ef4444)";
        }
      }
    } finally {
      if (modelsLoading) modelsLoading.style.display = "none";
    }
  };

  btnAtualizarModelos?.addEventListener("click", () => {
    let key = keyInput ? keyInput.value.trim() : "";
    sincronizarModelosAPI(provedorSelecionado, key, true);
  });

  const renderizarProvedores = () => {
    if (!providersContainer) return;
    providersContainer.innerHTML = Object.values(AI_PROVIDERS).map((prov) => `
      <div class="ai-provider-card ${prov.id === provedorSelecionado ? 'selected' : ''}" data-id="${prov.id}">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.25rem;">
          <div style="font-weight:700; font-size:0.95rem;">${esc(prov.name)}</div>
          ${prov.badge ? `<span class="ai-badge">${esc(prov.badge)}</span>` : ''}
        </div>
        <div style="font-size:0.75rem; color:var(--text-muted);">Padrão: ${esc(prov.defaultModel)}</div>
      </div>
    `).join("");

    providersContainer.querySelectorAll(".ai-provider-card").forEach((card) => {
      card.addEventListener("click", () => {
        // Salva estado do provedor anterior antes de alternar
        if (keyInput) {
          if (!config.userKeys) config.userKeys = {};
          config.userKeys[provedorSelecionado] = keyInput.value.trim();
        }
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
    
    // Status e preenchimento da chave
    const temChaveServidor = Boolean(config.hasServerKey && (provedorSelecionado === "nvidia" || provedorSelecionado === "gemini"));
    const userKey = config.userKeys?.[provedorSelecionado] || "";
    if (keyInput) {
      keyInput.value = userKey;
      if (!userKey && temChaveServidor) {
        keyInput.placeholder = "Preenchida pelo servidor (••••••••)";
        if (sourceBadge) {
          sourceBadge.textContent = "✓ Servidor: ••••••••";
          sourceBadge.className = "ai-server-badge";
          sourceBadge.style = "";
        }
      } else if (userKey) {
        keyInput.placeholder = prov.placeholder;
        if (sourceBadge) {
          sourceBadge.textContent = "✓ Chave Preenchida";
          sourceBadge.className = "ai-server-badge";
          sourceBadge.style = "";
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

    // Se já temos modelos em cache ou pré-configurados para este provedor
    const modelosDisponiveis = config.cachedModels?.[provedorSelecionado] || (prov.models?.length ? prov.models : null);
    if (modelosDisponiveis && modelosDisponiveis.length > 0) {
      const modeloSalvo = config.providerModels?.[provedorSelecionado] 
        || (config.provider === provedorSelecionado ? config.model : null) 
        || prov.defaultModel;
      const modeloExiste = modelosDisponiveis.some(m => m.id === modeloSalvo);
      const modeloAtual = modeloExiste ? modeloSalvo : modelosDisponiveis[0].id;
      modelSelect.innerHTML = modelosDisponiveis.map((m) => `
        <option value="${m.id}" ${modeloAtual === m.id ? 'selected' : ''}>
          ${esc(m.name)}
        </option>
      `).join("");
      modelSelect.value = modeloAtual;
      if (modelsCountText) {
        const sufixoChave = !userKey && temChaveServidor ? " (Chave do servidor ativa)" : "";
        modelsCountText.textContent = `✓ ${modelosDisponiveis.length} modelos disponíveis para ${prov.name}${sufixoChave}`;
        modelsCountText.style.color = "var(--status-ok, #059669)";
      }
    } else {
      modelSelect.innerHTML = `<option value="" disabled selected>— Digite a chave de API e clique em "Buscar Modelos da API" —</option>`;
      if (modelsCountText) {
        modelsCountText.textContent = "Nenhum modelo carregado. Insira a chave da API para buscar.";
        modelsCountText.style.color = "var(--text-muted, #64748b)";
      }
    }
  };

  // Elementos do Modal de Autenticação Administrativa (Admin Gate)
  const adminAuthBackdrop = document.getElementById("admin-auth-modal-backdrop");
  const btnFecharAdminAuth = document.getElementById("btn-fechar-admin-auth");
  const btnCancelarAdminAuth = document.getElementById("btn-cancelar-admin-auth");
  const formAdminAuth = document.getElementById("form-admin-auth");
  const adminUserInput = document.getElementById("admin-user-input");
  const adminPassInput = document.getElementById("admin-pass-input");
  const btnToggleAdminPass = document.getElementById("btn-toggle-admin-pass");
  const adminAuthMsg = document.getElementById("admin-auth-msg");
  const btnConfirmarAdminAuth = document.getElementById("btn-confirmar-admin-auth");

  let isAdminAutenticado = false;

  const abrirAuthAdmin = () => {
    // Invariante de Segurança: Zero persistência — sempre exige login e senha ao abrir
    isAdminAutenticado = false;
    if (adminUserInput) adminUserInput.value = "";
    if (adminPassInput) {
      adminPassInput.value = "";
      adminPassInput.type = "password";
    }
    if (btnToggleAdminPass) {
      btnToggleAdminPass.innerHTML = ICONS.eye;
    }
    if (adminAuthMsg) {
      adminAuthMsg.style.display = "none";
      adminAuthMsg.textContent = "";
      adminAuthMsg.className = "admin-auth-msg";
    }
    adminAuthBackdrop?.classList.add("open");
    setTimeout(() => adminUserInput?.focus(), 120);
  };

  const fecharAuthAdmin = () => {
    adminAuthBackdrop?.classList.remove("open");
    if (adminUserInput) adminUserInput.value = "";
    if (adminPassInput) adminPassInput.value = "";
    if (adminAuthMsg) adminAuthMsg.style.display = "none";
  };

  const abrirPainelChavesReal = () => {
    config = carregarConfigIA();
    provedorSelecionado = config.provider || "gemini";
    renderizarProvedores();
    atualizarCamposProvedor();
    modalBackdrop.classList.add("open");
  };

  const fecharModal = () => {
    modalBackdrop.classList.remove("open");
    // Destruição imediata da autorização: qualquer nova tentativa exigirá login e senha
    isAdminAutenticado = false;
    fecharAuthAdmin();
  };

  // Alternar visibilidade da senha
  btnToggleAdminPass?.addEventListener("click", () => {
    if (!adminPassInput) return;
    const isPassword = adminPassInput.type === "password";
    adminPassInput.type = isPassword ? "text" : "password";
    btnToggleAdminPass.innerHTML = isPassword ? ICONS.eyeOff : ICONS.eye;
  });

  const exibirErroAdmin = (mensagem) => {
    if (!adminAuthMsg) return;
    adminAuthMsg.textContent = mensagem;
    adminAuthMsg.className = "admin-auth-msg err";
    adminAuthMsg.style.display = "block";
    
    // Animação de tremor (shake) no card do modal
    const card = adminAuthBackdrop?.querySelector(".admin-auth-card");
    if (card) {
      card.classList.remove("auth-shake");
      void card.offsetWidth; // Trigger reflow
      card.classList.add("auth-shake");
    }
  };

  const processarLoginAdmin = async () => {
    const usuario = (adminUserInput?.value || "").trim();
    const senha = adminPassInput?.value || "";

    if (!usuario || !senha) {
      exibirErroAdmin("Preencha o usuário e a senha de administrador.");
      if (!usuario) adminUserInput?.focus();
      else adminPassInput?.focus();
      return;
    }

    if (btnConfirmarAdminAuth) {
      btnConfirmarAdminAuth.disabled = true;
      btnConfirmarAdminAuth.innerHTML = "Verificando...";
    }

    try {
      const resp = await fetch("/api/verificar-admin-chaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuario, senha })
      });

      const data = await resp.json().catch(() => ({}));

      if (!resp.ok || !data.ok) {
        exibirErroAdmin(data.error || "Credenciais administrativas incorretas.");
        if (adminPassInput) {
          adminPassInput.value = "";
          adminPassInput.focus();
        }
        return;
      }

      // Sucesso na validação!
      isAdminAutenticado = true;
      fecharAuthAdmin();
      abrirPainelChavesReal();
    } catch (err) {
      exibirErroAdmin("Erro de comunicação ao verificar credenciais.");
    } finally {
      if (btnConfirmarAdminAuth) {
        btnConfirmarAdminAuth.disabled = false;
        btnConfirmarAdminAuth.innerHTML = `${ICONS.lock} Desbloquear Painel`;
      }
    }
  };

  // Submissão do formulário de autenticação
  formAdminAuth?.addEventListener("submit", (e) => {
    e.preventDefault();
    processarLoginAdmin();
  });

  btnFecharAdminAuth?.addEventListener("click", fecharAuthAdmin);
  btnCancelarAdminAuth?.addEventListener("click", fecharAuthAdmin);
  adminAuthBackdrop?.addEventListener("click", (e) => {
    if (e.target === adminAuthBackdrop) fecharAuthAdmin();
  });

  // O painel de chaves é acessível diretamente pelo usuário logado no Supabase
  indicator?.addEventListener("click", () => {
    abrirPainelChavesReal();
  });
  indicator?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirPainelChavesReal(); }
  });
  btnFecharModal?.addEventListener("click", fecharModal);
  modalBackdrop?.addEventListener("click", (e) => {
    if (e.target === modalBackdrop) fecharModal();
  });

  // Teste de Conexão
  btnTestar?.addEventListener("click", async () => {
    const key = keyInput.value.trim();
    const model = modelSelect.value;

    testStatus.textContent = "Testando conexão com o motor de I.A.…";
    testStatus.className = "ai-status-msg";
    btnTestar.disabled = true;

    try {
      await testarConexaoIA(provedorSelecionado, key, model);
      testStatus.textContent = `✓ Conexão bem-sucedida com ${AI_PROVIDERS[provedorSelecionado].name}!`;
      testStatus.className = "ai-status-msg ok";
      
      // Sincroniza todos os modelos da API após conexão bem-sucedida
      sincronizarModelosAPI(provedorSelecionado, key, true);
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
    if (!config.providerModels) config.providerModels = {};
    
    config.userKeys[provedorSelecionado] = key;
    config.providerModels[provedorSelecionado] = model;

    salvarConfigIA(config);
    atualizarPill();

    testStatus.textContent = "✓ Configuração salva e motor de I.A. ativado com sucesso!";
    testStatus.className = "ai-status-msg ok";

    setTimeout(() => {
      fecharModal();
      window.dispatchEvent(new CustomEvent("ai-config-changed", { detail: config }));
    }, 700);
  });

  renderizarProvedores();
  atualizarCamposProvedor();
}


// ---------------------------------------------------------------- Módulo Regional & Vazios Eleitorais
// Percentual do território. NULL significa "não há votação histórica carregada
// para este cargo" — que é diferente de 0%. Invariante 7: ausência nunca é
// renderizada como número. Sem isto a tela imprimia "null%".
export function pctTerritorio(v) {
  return v === null || v === undefined ? "sem dado" : `${v}%`;
}

export const QUADRANTE_CONFIG = {
  // Quadrante novo (0007): a unidade existe na hierarquia, mas não há votação
  // histórica dela para o cargo em disputa. Numa instalação de vereador isso é
  // o caso NORMAL no início — dados de bairro raramente existem. Aparece como
  // ausência declarada, jamais como "baixa prioridade".
  sem_dado_eleitoral: {
    nome: "Sem dado eleitoral",
    badge: "Sem base",
    cor: "var(--text-muted, #94a3b8)",
    bg: "rgba(148, 163, 184, 0.10)",
    border: "rgba(148, 163, 184, 0.25)",
    descricao: "Não há votação histórica carregada para este cargo nesta unidade. Não é peso baixo — é ausência de base de comparação.",
    icone: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`
  },
  fortaleza: {
    nome: "Fortaleza Eleitoral",
    badge: "Dominando",
    cor: "var(--status-ok, #10b981)",
    bg: "rgba(16, 185, 129, 0.12)",
    border: "rgba(16, 185, 129, 0.3)",
    descricao: "Alto peso eleitoral no TSE e forte presença digital da campanha.",
    icone: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`
  },
  ponto_cego: {
    nome: "Ponto Cego (Vazio)",
    badge: "Crítico",
    cor: "var(--status-danger, #ef4444)",
    bg: "rgba(239, 68, 68, 0.12)",
    border: "rgba(239, 68, 68, 0.3)",
    descricao: "Alto peso eleitoral no TSE, mas campanha ausente ou com baixa presença.",
    icone: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`
  },
  mobilizacao_emergente: {
    nome: "Mobilização Emergente",
    badge: "Oportunidade",
    cor: "var(--color-primary, #3b82f6)",
    bg: "rgba(59, 130, 246, 0.12)",
    border: "rgba(59, 130, 246, 0.3)",
    descricao: "Menor peso eleitoral histórico, mas alta atividade e engajamento orgânico.",
    icone: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`
  },
  monitoramento_neutro: {
    nome: "Baixa Prioridade",
    badge: "Neutro",
    cor: "var(--text-muted, #94a3b8)",
    bg: "rgba(148, 163, 184, 0.08)",
    border: "rgba(148, 163, 184, 0.2)",
    descricao: "Baixo peso eleitoral geral e pouca atividade registrada no momento.",
    icone: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`
  }
};

// Dados regionais. Antes esta função tinha um fallback com 16 regiões de São
// Paulo e números de engajamento FABRICADOS (sinais_proprio: 18, quadrantes já
// classificados). Se a consulta falhasse ou viesse vazia, o painel renderizava
// atividade de campanha que nunca existiu, com cara de coleta real.
//
// Isso é a invariante 2 ao contrário e elevada: falha não virava zero, virava
// número convincente. E numa instalação de vereador a consulta vem vazia por
// construção — o cliente veria as regiões de São Paulo com atividade fictícia.
//
// Agora: lista vazia. Quem decide o que mostrar é a tela, e "sem dados" é
// visualmente distinto de valor baixo real (invariante 7).
const ELEITORADOS_REGIOES_OFICIAIS = {
  sp_capital: 9314259,
  sp_grande_sp: 5972410,
  sp_campinas: 4328905,
  sp_vale_paraiba: 1912440,
  sp_sorocaba: 1894230,
  sp_santos: 1428560,
  sp_ribeirao_preto: 1245600,
  sp_sj_rio_preto: 1184320,
  sp_bauru: 1054210,
  sp_piracicaba: 1042890,
  sp_central: 812450,
  sp_franca: 542100,
  sp_marilia: 512340,
  sp_pres_prudente: 638920,
  sp_aracatuba: 598430,
  sp_registro: 212720
};

export async function carregarDadosRegionais() {
  const [quadrantsRes, unidadesRes] = await Promise.all([
    db.from("v_regional_quadrants").select("*").then(r => r).catch(e => ({ error: e, data: [] })),
    db.from("unidades_geograficas").select("id, eleitorado, codigo_ibge").then(r => r).catch(e => ({ error: e, data: [] }))
  ]);

  if (quadrantsRes?.error) {
    console.warn("v_regional_quadrants:", quadrantsRes.error.message || quadrantsRes.error);
    return [];
  }
  if (unidadesRes?.error) {
    console.warn("unidades_geograficas:", unidadesRes.error.message || unidadesRes.error);
  }

  const eleitoradosMap = new Map((unidadesRes?.data || []).map((u) => [u.id, u.eleitorado]));
  return (quadrantsRes?.data ?? []).map((d) => {
    const eleit = d.total_eleitorado ?? d.eleitorado ?? eleitoradosMap.get(d.unidade_id) ?? ELEITORADOS_REGIOES_OFICIAIS[d.unidade_id] ?? null;
    return {
      ...d,
      eleitorado: eleit,
      total_eleitorado: eleit
    };
  });
}

// Unidades filhas de uma unidade. Serve município dentro de região tanto quanto
// bairro dentro de município — a hierarquia da 0007 é auto-referente, então a
// mesma consulta funciona em qualquer nível.
export async function carregarMunicipiosRegiao(unidadeId) {
  try {
    const { data, error } = await db.from("unidades_geograficas")
      .select("id, nome, codigo_ibge, eleitorado, nivel")
      .eq("pai_id", unidadeId)
      .order("eleitorado", { ascending: false, nullsFirst: false });
    if (error) {
      console.warn("unidades_geograficas:", error.message);
      return [];
    }
    return data ?? [];
  } catch (err) {
    console.warn("Falha ao consultar municípios da região:", err.message);
    return [];
  }
}

// ============================================================
// SISTEMA DE NOTIFICAÇÃO TOAST
// ============================================================
export function mostrarToast(mensagem, tipo = "info", duracaoMs = 4500) {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.className = "toast-container";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `toast toast-${tipo}`;

  let iconeSvg = ICONS.info;
  if (tipo === "success") iconeSvg = ICONS.check;
  if (tipo === "warning") iconeSvg = ICONS.alert;
  if (tipo === "error") iconeSvg = ICONS.close;

  toast.innerHTML = `
    <span class="toast-icon" style="color:${tipo === 'success' ? 'var(--status-ok)' : tipo === 'error' ? '#ef4444' : tipo === 'warning' ? '#f59e0b' : '#38bdf8'};">
      ${iconeSvg}
    </span>
    <span class="toast-msg">${esc(mensagem)}</span>
    <button class="toast-close" title="Fechar">&times;</button>
  `;

  const fechar = () => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(10px) scale(0.95)";
    setTimeout(() => toast.remove(), 250);
  };

  toast.querySelector(".toast-close").addEventListener("click", fechar);
  container.appendChild(toast);

  if (duracaoMs > 0) {
    setTimeout(fechar, duracaoMs);
  }

  return toast;
}

// ============================================================
// EXECUÇÃO REMOTA DE COLETAS (VIA API DO SISTEMA)
// ============================================================
export async function executarColetaRemota(tipo = "todas", btnElemento = null) {
  let icone = null;
  if (btnElemento) {
    btnElemento.disabled = true;
    icone = btnElemento.querySelector("svg");
    if (icone) icone.classList.add("anim-spin");
  }

  // Intercepta disparo sob demanda para contas de demonstração / somente leitura
  if (typeof window !== "undefined" && window.isReadOnlyUser) {
    mostrarToast("Ação desabilitada no modo de demonstração (somente leitura).", "warning", 4500);
    if (btnElemento) {
      btnElemento.disabled = false;
      if (icone) icone.classList.remove("anim-spin");
    }
    return { ok: false, error: "Modo somente leitura" };
  }

  const nomes = {
    tse: "Tribunal Superior Eleitoral (TSE)",
    youtube: "YouTube",
    apify: "Redes Sociais (Instagram / TikTok)",
    comentarios: "Comentários e Engajamento (Redes Sociais)",
    historico_tse: "Histórico Eleitoral 2022 / IBGE",
    todas: "Todas as fontes"
  };
  const rotulo = nomes[tipo] || tipo.toUpperCase();

  mostrarToast(`Iniciando sincronização de ${rotulo}...`, "info", 3500);

  try {
    const headers = await obterHeadersAutenticados();
    if (!headers.Authorization) {
      mostrarToast("Acesso não autenticado. Faça login para acionar coletas.", "warning", 5000);
      return { ok: false, error: "Usuário não autenticado." };
    }
    const res = await fetch("/api/executar-coleta", {
      method: "POST",
      headers,
      body: JSON.stringify({ tipo })
    });

    let data = {};
    try {
      data = await res.json();
    } catch {
      data = { ok: false, error: `Servidor indisponível temporariamente (HTTP ${res.status}).` };
    }

    if (res.ok && data.ok) {
      const dur = data.duracao_s ? ` em ${data.duracao_s}s` : "";
      mostrarToast(`✓ Sincronização de ${rotulo} concluída com sucesso${dur}!`, "success", 5000);
      // Fecha o modal de sincronização se estiver aberto
      const syncModalBackdrop = document.getElementById("sync-modal-backdrop");
      if (syncModalBackdrop) syncModalBackdrop.classList.remove("open");
      // Atualiza o painel inteiro imediatamente com os novos dados
      window.dispatchEvent(new CustomEvent("painel:atualizar"));
      return data;
    } else {
      const msgErro = data.error || data.mensagem || `Falha na sincronização (HTTP ${res.status}).`;
      mostrarToast(`Aviso na sincronização de ${rotulo}: ${msgErro}`, "warning", 6000);
      window.dispatchEvent(new CustomEvent("painel:atualizar"));
      return data;
    }
  } catch (err) {
    console.error(`Erro ao sincronizar ${tipo}:`, err);
    mostrarToast(`Erro ao sincronizar ${rotulo}: ${err.message}`, "error", 5000);
    window.dispatchEvent(new CustomEvent("painel:atualizar"));
    throw err;
  } finally {
    if (btnElemento) {
      btnElemento.disabled = false;
      if (icone) icone.classList.remove("anim-spin");
    }
  }
}

// ============================================================
// GERENCIADOR DE AUTO-REFRESH DA TELA
// ============================================================
let autoRefreshTimerId = null;
let autoRefreshCountdown = 0;

export function iniciarAutoRefresh(minutos, onTick, onDisparo) {
  pararAutoRefresh();
  if (!minutos || minutos <= 0) return;

  const intervaloSegundos = Math.round(minutos * 60);
  autoRefreshCountdown = intervaloSegundos;

  if (onTick) onTick(autoRefreshCountdown);

  autoRefreshTimerId = setInterval(() => {
    autoRefreshCountdown -= 1;
    if (onTick) onTick(autoRefreshCountdown);

    if (autoRefreshCountdown <= 0) {
      autoRefreshCountdown = intervaloSegundos;
      if (onDisparo) onDisparo();
    }
  }, 1000);
}

export function pararAutoRefresh() {
  if (autoRefreshTimerId) {
    clearInterval(autoRefreshTimerId);
    autoRefreshTimerId = null;
  }
  autoRefreshCountdown = 0;
}

// ============================================================
// GERENCIADOR DE TEMA (MODO CLARO E ESCURO)
// ============================================================
export const THEME_KEY = "eleitoral_theme";

export function obterTemaAtual() {
  const salvo = localStorage.getItem(THEME_KEY);
  if (salvo === "light" || salvo === "dark") return salvo;
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  return "dark";
}

export function aplicarTema(tema) {
  const finalTema = (tema === "light") ? "light" : "dark";
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", finalTema);
  }
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(THEME_KEY, finalTema);
  }

  // Atualiza botões de alternância na tela
  const btns = document.querySelectorAll(".btn-theme-toggle");
  btns.forEach((btn) => {
    btn.innerHTML = finalTema === "light"
      ? `${ICONS.moon}<span>Escuro</span>`
      : `${ICONS.sun}<span>Claro</span>`;
    btn.setAttribute("title", finalTema === "light" ? "Alternar para Modo Escuro" : "Alternar para Modo Claro");
    btn.setAttribute("aria-label", finalTema === "light" ? "Alternar para Modo Escuro" : "Alternar para Modo Claro");
  });

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("tema:alterado", { detail: { tema: finalTema } }));
  }
}

export function alternarTema() {
  const atual = obterTemaAtual();
  const novo = atual === "light" ? "dark" : "light";
  aplicarTema(novo);
  mostrarToast(`Modo ${novo === 'light' ? 'Claro' : 'Escuro'} ativado`, "info", 1800);
}

export function configurarAlternadorTema() {
  const tema = obterTemaAtual();
  aplicarTema(tema);

  const btns = document.querySelectorAll(".btn-theme-toggle");
  btns.forEach((btn) => {
    btn.onclick = () => alternarTema();
  });
}


// ============================================================
// SHARE OF VOICE E RENDIMENTO POR FORMATO (views da 0015)
// ============================================================

// Erro de consulta devolve lista vazia, e lista vazia faz a tela escrever
// "sem dado" — nunca um número (invariante 13). O `console.error` é o que
// diferencia "não coletou" de "a consulta quebrou" para quem for depurar.
export async function carregarShareOfVoice() {
  const { data, error } = await db.from("v_share_of_voice").select("*");
  if (error) {
    console.error("v_share_of_voice:", error.message);
    return [];
  }
  return montarShareOfVoice(data ?? [], { fallbackRede: true });
}

export async function carregarRendimentoPorFormato(accountId = null) {
  const { data, error } = await db.from("v_rendimento_por_formato").select("*");
  if (error) {
    console.error("v_rendimento_por_formato:", error.message);
    return [];
  }
  return montarRendimentoPorFormato(data ?? [], accountId);
}

// ============================================================
// CONTROLE GLOBAL DOS POPOVERS "SAIBA MAIS"
// ============================================================
let _saibaMaisIniciado = false;

export function fecharTodosSaibaMais() {
  if (typeof document === "undefined") return;
  const popovers = document.querySelectorAll(".saiba-mais-popover.ativo");
  popovers.forEach((pop) => {
    pop.classList.remove("ativo");
    pop.setAttribute("aria-hidden", "true");
  });
  const btns = document.querySelectorAll(".btn-saiba-mais[aria-expanded='true']");
  btns.forEach((b) => b.setAttribute("aria-expanded", "false"));
}

export function configurarSaibaMaisGlobal(_ignorado = null) {
  if (_saibaMaisIniciado || typeof document === "undefined") return;
  _saibaMaisIniciado = true;

  function ajustarPosicao(popover, trigger) {
    if (!popover || !trigger) return;
    popover.classList.remove("align-right", "align-left");
    
    // Ler posições após o render
    const rect = popover.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth;
    
    if (rect.right > vw - 16) {
      popover.classList.add("align-right");
    } else if (rect.left < 16) {
      popover.classList.add("align-left");
    }
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-saiba-mais");
    const closeBtn = e.target.closest(".saiba-mais-close, .saiba-mais-btn-ok");
    
    if (btn) {
      e.stopImmediatePropagation();
      e.preventDefault();
      const targetId = btn.getAttribute("data-saiba-mais-target");
      const wrapper = btn.closest(".saiba-mais-wrapper");
      const popover = document.getElementById(targetId) || wrapper?.querySelector(".saiba-mais-popover");
      if (!popover) return;
      
      const jaEstavaAtivo = popover.classList.contains("ativo");
      fecharTodosSaibaMais();
      
      if (!jaEstavaAtivo) {
        popover.classList.add("ativo");
        popover.setAttribute("aria-hidden", "false");
        btn.setAttribute("aria-expanded", "true");
        ajustarPosicao(popover, btn);
      }
      return;
    }

    if (closeBtn) {
      e.stopImmediatePropagation();
      e.preventDefault();
      const popover = closeBtn.closest(".saiba-mais-popover");
      if (popover) {
        popover.classList.remove("ativo");
        popover.setAttribute("aria-hidden", "true");
        const wrapper = popover.closest(".saiba-mais-wrapper");
        const trigger = wrapper?.querySelector(".btn-saiba-mais");
        if (trigger) trigger.setAttribute("aria-expanded", "false");
      }
      return;
    }

    if (!e.target.closest(".saiba-mais-wrapper")) {
      fecharTodosSaibaMais();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      fecharTodosSaibaMais();
    }
  });

  window.addEventListener("resize", () => {
    fecharTodosSaibaMais();
  });
}

// Auto-inicializa para garantir que qualquer página com shared.js tenha Saiba Mais ativo imediatamente
if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => configurarSaibaMaisGlobal());
  } else {
    configurarSaibaMaisGlobal();
  }
}

export async function obterHeadersAutenticados(customHeaders = {}) {
  const { data: { session } } = await db.auth.getSession();
  const token = session?.access_token;
  return {
    "Content-Type": "application/json",
    ...(token ? { "Authorization": `Bearer ${token}` } : {}),
    ...customHeaders
  };
}

if (typeof window !== "undefined") {
  window.obterHeadersAutenticados = obterHeadersAutenticados;
  window.carregarDiagnosticoApify = carregarDiagnosticoApify;
  window.montarShell = montarShell;
}
