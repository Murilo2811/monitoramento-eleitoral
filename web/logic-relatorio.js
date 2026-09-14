// Estrutura do relatório em PDF. Lógica pura — sem DOM, sem cliente de banco.
//
// Quem consome: web/relatorio.html (renderiza) e web/logic-relatorio.test.mjs.
// Quem alimenta: as funções da migração 0016, já chamadas com o período do usuário.
//
// A regra que organiza este arquivo inteiro:
//
//   Todo bloco sai como { presente: true, dados } ou { presente: false, motivo }.
//   Nunca um número de preenchimento, nunca um array vazio fingindo bloco vazio.
//   O relatório vai para os responsáveis pela campanha no partido — gente que
//   decide onde o dinheiro entra. Um zero inventado ali não é bug de tela, é
//   decisão de orçamento tomada em cima de dado que não existe (inv. 2, 7 e 13).
//
// Nenhuma métrica é recalculada aqui. Tudo vem de logic-tela.js, que é o mesmo
// código que o painel usa — é o que garante que o PDF e a tela nunca discordem.

import {
  modoDaTela,
  agruparPorComparabilidade,
  resumirDesempenhoDePosts,
  resumirSentimento,
  montarShareOfVoice,
  montarRendimentoPorFormato,
  fraseDoDenominador,
  normalizarRanking,
  PISO_SENTIMENTO,
} from "./logic-tela.js";

// Piso do indicador geográfico (§ 2.4 da spec e decisão fechada em CLAUDE.md).
// Abaixo disto o sinal é anedota, não pista.
export const PISO_REGIONAL = 30;

// Blocos, na ordem em que saem no papel. A ordem não é estética: é a ordem em que
// a coordenação lê — veredito primeiro, prova depois, saúde da coleta por último
// mas nunca escondida (M8).
export const ORDEM_DOS_BLOCOS = [
  "veredito", "ranking", "conteudos", "fatia", "formato", "sentimento", "regional", "saude",
];

const presente = (dados) => ({ presente: true, dados });
const ausente = (motivo) => ({ presente: false, motivo });

const paraData = (v) => (v instanceof Date ? v : new Date(v));

/**
 * Ressalvas que saem em TODO relatório, sem condição.
 *
 * Não são condicionais de propósito. Uma ressalva que só aparece quando o dado está
 * ruim ensina o leitor a ignorá-la quando aparece; aparecendo sempre, ela é lida
 * como parte do método, que é o que ela é.
 */
export const RESSALVAS = [
  "Sentimento é indicativo, não medida. O modelo erra ironia em português político — "
  + "por isso existe a categoria 'irônico/indeterminado'. O comentário original está "
  + "sempre a um clique no painel.",
  "O indicador geográfico é uma pista, não um percentual de audiência. Ele vem de sinal "
  + "geográfico em comentários, é enviesado por construção, e a margem de erro não é "
  + "mensurável.",
  "Compartilhamento público só existe no TikTok. No Instagram e no YouTube a taxa de "
  + "mobilização é aproximada por comentários.",
  "Todo número traz o horário da coleta que o produziu. Dado com mais de 26 horas "
  + "aparece marcado como defasado.",
];

/**
 * Monta a estrutura do relatório.
 *
 * Todas as listas de entrada já vêm filtradas pelo período — quem filtra é o SQL da
 * 0016, não este arquivo. Refazer o corte aqui criaria uma segunda definição de
 * "dentro do período", e as duas divergiriam no primeiro fuso mal convertido.
 */
export function montarRelatorio(entrada = {}, { pisoRegional = PISO_REGIONAL } = {}) {
  const {
    inicio, fim,
    ranking = [], posts = [], saude = [], fatia = [], formato = [],
    sentimento = [], regional = [],
    campanha = null,
    diasDeSerie = null,
    serieComecaEm = null,
    iaConfigurada = false,
    redesComFalha = [],
  } = entrada;

  const dtInicio = paraData(inicio);
  const dtFim = paraData(fim);
  const dias = Math.max(1, Math.round((dtFim - dtInicio) / 86400000));

  const rankingNorm = normalizarRanking(ranking);

  return {
    campanha,
    periodo: {
      inicio: dtInicio.toISOString(),
      fim: dtFim.toISOString(),
      dias,
      modo: modoDaTela(diasDeSerie, rankingNorm.length > 0),
    },
    serie: montarSerie({ dtInicio, diasDeSerie, serieComecaEm }),
    blocos: {
      veredito: blocoVeredito(rankingNorm, diasDeSerie, iaConfigurada),
      ranking: blocoRanking(rankingNorm, campanha),
      conteudos: blocoConteudos(posts),
      fatia: blocoFatia(fatia),
      formato: blocoFormato(formato),
      sentimento: blocoSentimento(sentimento, iaConfigurada),
      regional: blocoRegional(regional, pisoRegional),
      saude: blocoSaude(saude, redesComFalha),
    },
    ressalvas: RESSALVAS,
  };
}

/**
 * O período pedido cabe na série que existe?
 *
 * Pedir 90 dias num banco com 12 dias de coleta e imprimir "90 dias" é a mentira
 * mais barata deste relatório: nada no número denuncia que 78 dias estão vazios.
 */
function montarSerie({ dtInicio, diasDeSerie, serieComecaEm }) {
  const comecaEm = serieComecaEm ? paraData(serieComecaEm) : null;
  const excede = Boolean(comecaEm && dtInicio < comecaEm);
  return {
    dias_disponiveis: diasDeSerie ?? null,
    comeca_em: comecaEm ? comecaEm.toISOString() : null,
    periodo_excede_serie: excede,
    aviso: excede
      ? "O período pedido começa antes da coleta. Não existe dado anterior a "
        + `${comecaEm.toISOString().slice(0, 10)}, e o relatório cobre só o trecho medido.`
      : null,
  };
}

function blocoVeredito(ranking, diasDeSerie, iaConfigurada) {
  if (ranking.length === 0) {
    return ausente("Nenhuma conta com medição no período — sem base para veredito.");
  }
  const proprio = ranking.find((r) => r.role === "proprio") ?? null;
  if (!proprio) {
    return ausente("Nenhuma conta marcada como 'nossa campanha'. Sem âncora não há "
      + "posição relativa, e ranking sem âncora compara adversários entre si.");
  }
  const concorrentes = ranking.filter((r) => r.role !== "proprio");
  return presente({
    proprio,
    concorrentes: concorrentes.length,
    modo: modoDaTela(diasDeSerie, true),
    // A narrativa de IA entra no Step 5 e é opcional por construção: sem chave, o
    // relatório sai inteiro, só sem o parágrafo (nunca com um texto genérico).
    narrativa_ia: iaConfigurada ? null : "IA não configurada",
  });
}

/**
 * Ranking — invariante 12 aplicada ao papel.
 *
 * Quem está fora da faixa de porte não entra no ranking: vira linha de referência
 * rotulada. E toda posição relativa sai acompanhada do denominador da disputa, porque
 * "à frente de 3 dos 5 monitorados" numa câmara de 800 candidatos mente por omissão —
 * e o partido é exatamente o leitor que faria essa leitura.
 */
function blocoRanking(ranking, campanha) {
  if (ranking.length === 0) return ausente("Sem medição de conta no período.");

  const grupos = agruparPorComparabilidade(ranking);
  const comPareo = grupos.filter((g) => !g.semAncora && g.pareo.length >= 2);

  if (comPareo.length === 0) {
    const soltas = grupos.reduce((n, g) => n + g.foraDeFaixa.length, 0);
    return ausente(
      "Nenhuma rede tem duas contas na mesma ordem de grandeza de seguidores. "
      + `${soltas} ${soltas === 1 ? "conta está" : "contas estão"} fora da faixa comparável `
      + "e aparecem só como referência — comparar entre portes diferentes é "
      + "aritmeticamente correto e factualmente falso.",
    );
  }

  const total = Number(campanha?.total_candidatos_disputa ?? 0);
  return presente({
    grupos: comPareo,
    referencias: grupos.flatMap((g) => g.foraDeFaixa),
    denominador: total > 0 ? `de ${total} candidatos na disputa` : null,
  });
}

function blocoConteudos(posts) {
  // topo: Infinity devolve tudo já ordenado por múltiplo da régua da própria
  // rede — os melhores saem da frente, os piores do fim da MESMA lista.
  //
  // Antes os piores eram os menores em número cru, e num relatório com mais de
  // uma rede isso não respondia "o que não rendeu": devolvia os posts da rede de
  // menor audiência, todas as vezes. O partido leria como fracasso de conteúdo o
  // que era só diferença de tamanho de plateia.
  const resumo = resumirDesempenhoDePosts(posts, { topo: Infinity });
  if (resumo.total === 0) {
    return ausente("Nenhum post com medição no período.");
  }
  const ordenados = resumo.melhores;

  // O relatório vai para quem decide orçamento: mostrar só os melhores é como a
  // campanha perde a discussão que ela mesma abriu.
  return presente({
    melhores: ordenados.slice(0, 5),
    piores: [...ordenados].reverse().slice(0, 5),
    // Array de pares, não Map: este bloco atravessa o caminho do relatório e um
    // Map viraria objeto vazio numa serialização — a régua sumiria da página
    // impressa sem erro nenhum, que é o modo de falha mais caro daqui.
    medianas: [...resumo.medianas],
    mediana: resumo.mediana,
    total: resumo.total,
  });
}

function blocoFatia(linhas) {
  const blocos = montarShareOfVoice(linhas);
  if (blocos.length === 0) return ausente("Sem dado de fatia da conversa no período.");
  const comparaveis = blocos.filter((b) => b.comparavel);
  if (comparaveis.length === 0) {
    return ausente(blocos[0].motivo ?? "Sem duas contas comparáveis na mesma faixa.");
  }
  return presente({
    blocos: comparaveis,
    denominadores: comparaveis.map(fraseDoDenominador).filter(Boolean),
  });
}

function blocoFormato(linhas) {
  const blocos = montarRendimentoPorFormato(linhas);
  if (blocos.length === 0) {
    return ausente("Nenhuma rede com dois formatos distintos medidos — sem comparação "
      + "possível. (O TikTok cai fora sozinho: o coletor grava 'vídeo' em tudo.)");
  }
  return presente({ blocos });
}

/**
 * Sentimento agregado do período — e só o agregado.
 *
 * Nenhum texto de comentário e nenhum @ entram aqui, e não podem entrar depois. O
 * painel mostra comentário porque é tela com login e a fila expira em 7 dias
 * (inv. 10). Um PDF encaminhado não expira nunca e não tem login: o mesmo dado
 * que é aceitável na tela é uma violação no papel.
 */
function blocoSentimento(linhas, iaConfigurada) {
  if (!iaConfigurada) {
    return ausente("Sentimento não configurado — sem chave de IA cadastrada. "
      + "O relatório não estima sentimento sem análise.");
  }
  const soma = (linhas ?? []).reduce((acc, l) => ({
    analisados: acc.analisados + Number(l.analisados ?? 0),
    positivos: acc.positivos + Number(l.positivos ?? 0),
    negativos: acc.negativos + Number(l.negativos ?? 0),
    ironicos: acc.ironicos + Number(l.ironicos ?? 0),
  }), { analisados: 0, positivos: 0, negativos: 0, ironicos: 0 });

  const resumo = resumirSentimento(soma);
  if (!resumo) return ausente("Nenhum comentário analisado no período.");
  if (!resumo.confiavel) {
    return ausente(`Amostra insuficiente: ${resumo.analisados} `
      + `${resumo.analisados === 1 ? "comentário analisado" : "comentários analisados"}, `
      + `abaixo do piso de ${PISO_SENTIMENTO}. Percentual sobre amostra pequena é número `
      + "convincente sem lastro.");
  }
  return presente(resumo);
}

function blocoRegional(linhas, piso) {
  const comSinal = (linhas ?? []).reduce((n, l) => n + Number(l.comentarios ?? 0), 0);
  if (comSinal < piso) {
    return ausente(`Abaixo do piso de ${piso} comentários com sinal geográfico `
      + `(${comSinal} no período). Distribuição sobre amostra menor que isso é ruído `
      + "com cara de mapa.");
  }
  return presente({ unidades: linhas, comentarios_com_sinal: comSinal });
}

/**
 * Saúde da coleta — vai no relatório, não só no painel (M8).
 *
 * Rede que falhou aparece NOMEADA, com a data da última coleta bem-sucedida. O risco
 * nº 1 do projeto não é o sistema cair: é ele mostrar dado de três dias atrás com
 * cara de dado de hoje, e num PDF isso é pior, porque o leitor não tem como conferir.
 */
function blocoSaude(linhas, redesComFalha) {
  if (!linhas || linhas.length === 0) {
    return ausente("Sem registro de ciclo de coleta — não é possível afirmar que os "
      + "números acima estão atualizados.");
  }
  const falhas = (linhas ?? []).filter(
    (l) => Number(l.consecutive_failures ?? 0) > 0 || (redesComFalha ?? []).includes(l.network),
  );
  return presente({
    redes: linhas,
    falhas,
    // Presente e com falhas continua sendo "presente": a informação de que uma rede
    // parou é justamente o que precisa aparecer, não sumir junto com ela (M10).
    todas_saudaveis: falhas.length === 0,
  });
}

/**
 * Lista os blocos ausentes, na ordem do papel, para o sumário da capa.
 *
 * A capa dizendo "não há dado de X, porque Y" é o que separa este relatório de um
 * relatório que simplesmente não tem a seção X — e o leitor não distingue as duas
 * coisas sozinho.
 */
export function ausenciasDeclaradas(relatorio) {
  return ORDEM_DOS_BLOCOS
    .filter((nome) => relatorio?.blocos?.[nome] && !relatorio.blocos[nome].presente)
    .map((nome) => ({ bloco: nome, motivo: relatorio.blocos[nome].motivo }));
}
