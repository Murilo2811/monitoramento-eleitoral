// ---------------------------------------------------------------- reconciliação
//
// Decide, campo a campo, o que o TSE pode sobrescrever e o que precisa passar
// pelo operador. Separada do resto do coletor de proposito: e a unica logica
// daqui que erra em silencio — sobrescrever demais apaga correcao humana,
// perguntar demais ensina o operador a clicar sem ler — e a unica que da para
// verificar sem rede, sem banco e sem TSE. Ver coletar-tse.test.mjs.
//
// `conta` e a linha de monitored_accounts como esta no banco; `valoresTSE` sao
// os campos negociaveis que o TSE acabou de entregar.
export function reconciliarComTSE(conta, valoresTSE, agora = new Date()) {
  const snap = conta.tse_snapshot ?? {};
  const aplicadoAntes = snap.aplicado ?? {};
  const recusado = snap.recusado ?? {};
  const payload = {};
  const pendente = {};

  for (const [campo, valorTSE] of Object.entries(valoresTSE)) {
    if (!valorTSE) continue;

    // Ja perguntamos isto e o operador respondeu "fico com o meu". Repetir a
    // pergunta a cada sincronizacao transformaria a decisao dele em ruido. Se o
    // TSE mudar de ideia e trouxer outro valor, a pergunta volta — porque ai e
    // uma pergunta diferente.
    if (recusado[campo] === valorTSE) continue;

    const atual = conta[campo];
    const editadoPorHumano = Boolean(atual) && atual !== aplicadoAntes[campo];

    if (editadoPorHumano && atual !== valorTSE) pendente[campo] = valorTSE;
    else payload[campo] = valorTSE;
  }

  // O retrato guarda o que o TSE entregou agora, aplicado ou nao: e contra ele
  // que a proxima visita distingue edicao humana de mudanca do proprio TSE.
  payload.tse_snapshot = {
    aplicado: { ...aplicadoAntes, ...valoresTSE },
    recusado,
    pendente: Object.keys(pendente).length ? pendente : null,
    visto_em: agora.toISOString()
  };

  return { payload, pendente };
}
