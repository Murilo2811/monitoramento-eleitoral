// Quem pode escrever e gastar. Achado A2 da auditoria de 15/09/2026.
//
// Como era, e por que estava errado. Esta função era uma **lista de proibidos**:
// restringia um e-mail de demonstração e liberava todo o resto. Isso só é seguro
// sob uma premissa — a de que as contas são criadas à mão, uma a uma, pelo dono.
// O CLAUDE.md declara essa premissa, mas ela não estava ligada no Supabase: o
// cadastro público estava aberto (achado C1). Com isso, qualquer pessoa criava
// uma conta, não constava na lista de proibidos, e ganhava permissão total —
// disparar coleta paga, consumir cota de IA, excluir candidatos.
//
// Como é agora: **lista de permissão**. A pergunta deixa de ser "esta pessoa está
// proibida?" e passa a ser "esta pessoa é operadora desta campanha?". A diferença
// é o que acontece com quem o sistema não conhece: antes, tudo; agora, nada.
//
// **Fecha por falta de configuração, de propósito.** Sem `OPERADORES_EMAILS`
// definida, nenhuma escrita passa. É decisão consciente, e ela tem um custo: ao
// implantar sem definir a variável, os botões do painel respondem 403 até ela
// existir. Aceito esse custo porque o modo de falha deste projeto já é declarado
// — ficar sem dado, nunca gastar sem querer — e porque o inverso (liberar quando
// não há configuração) é exatamente o furo que esta mudança existe para fechar.
// A mensagem de erro nomeia a variável, então quem vir o 403 sabe o que fazer.
//
// Leitura não passa por aqui. Quem controla leitura é o RLS do banco, que libera
// para qualquer sessão autenticada — por isso desligar o cadastro público no
// Supabase continua sendo obrigatório, e esta função não substitui aquilo.

// Contas de demonstração: existem para serem entregues a um cliente em potencial.
// Leem tudo e não gastam nada. Ficam restritas mesmo que alguém as coloque por
// engano na lista de operadores — a proibição explícita vence a permissão.
const EMAILS_PADRAO_READONLY = [
  "teste.painel@eleitoral2026.com",
];

function listaDoAmbiente(nomeVar, padrao = []) {
  const doAmbiente = (process.env[nomeVar] || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...padrao, ...doAmbiente]);
}

/**
 * Esta identidade é somente leitura? `true` bloqueia escrita e gasto.
 *
 * Ordem das três perguntas, e ela importa:
 *   1. Sem e-mail no token, não há identidade para autorizar. Restringe.
 *   2. Está na lista de demonstração? Restringe, sem olhar mais nada.
 *   3. Está na lista de operadores? Só então libera. Lista vazia restringe todos.
 */
export function isReadOnlyEmail(email) {
  if (!email || typeof email !== "string") return true;

  const limpo = email.trim().toLowerCase();

  if (listaDoAmbiente("READONLY_EMAILS", EMAILS_PADRAO_READONLY).has(limpo)) {
    return true;
  }

  const operadores = listaDoAmbiente("OPERADORES_EMAILS");
  if (operadores.size === 0) return true;

  return !operadores.has(limpo);
}

export const ERRO_READONLY_MSG =
  "Ação não permitida: esta conta não está na lista de operadores da campanha " +
  "(variável OPERADORES_EMAILS) ou está em modo de demonstração, somente leitura.";
