// Lógica pura da tela híbrida. Sem imports, sem cliente de banco, sem DOM —
// é o que permite testá-la com `node web/logic-tela.test.mjs`.
//
// O `shared.js` reexporta tudo daqui, então quem consome não precisa saber que
// este arquivo existe.

// Abaixo disto não há "semana anterior" para comparar, e o veredito semanal
// seria uma afirmação sobre um período que ninguém mediu.
export const DIAS_PARA_VEREDITO_SEMANAL = 14;

// Post sob ataque (requisito S7): proporção comentários/curtidas muito acima da
// mediana do conjunto medido. É o sinal mais precoce que este sistema produz —
// aparece em horas, não em semanas — e por isso é ele que sustenta a tela
// enquanto não há série para o veredito semanal.
//
// O piso de comentários não é decoração: 2 comentários em 1 curtida dá
// proporção 2,0 e não significa nada. E abaixo de 4 posts medidos não existe
// mediana com sentido, então a função devolve lista vazia em vez de apontar
// ataque onde só há amostra pequena.
export function calcularSobAtaque(postsLatest, { minComentarios = 10, fator = 3 } = {}) {
  const comRazao = (postsLatest ?? [])
    .filter((p) => p.comments !== null && p.comments !== undefined
                && p.likes !== null && p.likes !== undefined && p.likes > 0)
    .map((p) => ({ ...p, razao: p.comments / p.likes }));

  if (comRazao.length < 4) return [];

  const ordenadas = comRazao.map((p) => p.razao).sort((a, b) => a - b);
  const mediana = ordenadas[Math.floor(ordenadas.length / 2)];
  if (!(mediana > 0)) return [];

  return comRazao
    .filter((p) => p.comments >= minComentarios && p.razao >= mediana * fator)
    .sort((a, b) => b.razao - a.razao);
}

// Mínimo de posts medidos de um perfil (conta + rede) para existir "o normal dele".
// Com três posts, a mediana é o do meio de três números — e "3x o normal" sobre
// isso é uma frase precisa apoiada em quase nada.
export const MIN_POSTS_PARA_REGUA_DE_ATAQUE = 4;

/**
 * "Sob ataque agora", separado entre nossa campanha e adversários.
 *
 * A diferença para `calcularSobAtaque` é a régua. Aquela compara cada post com a
 * mediana do conjunto inteiro — YouTube com Instagram, nosso com adversário. Isso
 * erra nos dois sentidos: a conta que sempre recebe muito comentário por curtida
 * parece sob ataque o tempo todo, e a conta pequena que está de fato apanhando some
 * dentro da mediana das grandes. Aqui cada post é comparado com o normal do PRÓPRIO
 * perfil, na MESMA rede. É a invariante 12 aplicada ao alerta: régua só entre o que
 * é comparável, e o que mais é comparável a um post é a própria conta.
 *
 * Nosso e adversário saem separados porque querem dizer o contrário: post nosso sob
 * ataque é crise, post de adversário sob ataque é informação. Misturar os dois numa
 * lista obriga quem lê a clicar para descobrir se tem de agir.
 *
 * Perfil sem régua (menos de MIN_POSTS_PARA_REGUA_DE_ATAQUE posts medidos) fica fora
 * do cálculo e é CONTADO: a tela diz quantos ficaram de fora, em vez de deixar o
 * leitor supor que foram avaliados e estão tranquilos (inv. 13).
 */
export function calcularSobAtaquePorConta(
  posts,
  contas,
  { minComentarios = 10, fator = 3, minPosts = MIN_POSTS_PARA_REGUA_DE_ATAQUE } = {},
) {
  const papel = new Map((contas ?? []).map((c) => [c.id, c.role]));

  // Post sem curtida medida ou sem comentário medido não tem razão: não entra nem na
  // régua nem no alerta. Zero curtida também fica de fora — divisão por zero não é
  // um ataque infinito, é um post que ainda não foi visto.
  const porPerfil = new Map();
  for (const p of posts ?? []) {
    if (!papel.has(p.account_id)) continue;
    if (p.likes === null || p.likes === undefined || !(Number(p.likes) > 0)) continue;
    if (p.comments === null || p.comments === undefined) continue;
    const chave = `${p.account_id}|${p.network}`;
    if (!porPerfil.has(chave)) porPerfil.set(chave, []);
    porPerfil.get(chave).push({ ...p, razao: Number(p.comments) / Number(p.likes) });
  }

  const nossos = [];
  const adversarios = [];
  let perfisSemRegua = 0;
  let perfisSemReguaNossos = 0;
  let perfisSemReguaAdversarios = 0;
  let perfisAvaliadosNossos = 0;
  let perfisAvaliadosAdversarios = 0;

  for (const lista of porPerfil.values()) {
    const ehNosso = papel.get(lista[0]?.account_id) === "proprio";

    if (lista.length < minPosts) {
      perfisSemRegua += 1;
      if (ehNosso) perfisSemReguaNossos += 1;
      else perfisSemReguaAdversarios += 1;
      continue;
    }

    const r = lista.map((p) => p.razao).sort((a, b) => a - b);
    const meio = Math.floor(r.length / 2);
    const mediana = r.length % 2 ? r[meio] : (r[meio - 1] + r[meio]) / 2;
    if (!(mediana > 0)) {
      perfisSemRegua += 1;
      if (ehNosso) perfisSemReguaNossos += 1;
      else perfisSemReguaAdversarios += 1;
      continue;
    }

    if (ehNosso) perfisAvaliadosNossos += 1;
    else perfisAvaliadosAdversarios += 1;

    for (const p of lista) {
      if (Number(p.comments) < minComentarios || p.razao < mediana * fator) continue;
      const item = { ...p, medianaDoPerfil: mediana, vezesONormal: p.razao / mediana };
      (ehNosso ? nossos : adversarios).push(item);
    }
  }

  const maisGravePrimeiro = (a, b) => b.vezesONormal - a.vezesONormal;
  return {
    nossos: nossos.sort(maisGravePrimeiro),
    adversarios: adversarios.sort(maisGravePrimeiro),
    perfisSemRegua,
    perfisAvaliados: porPerfil.size - perfisSemRegua,
    perfisSemReguaNossos,
    perfisSemReguaAdversarios,
    perfisAvaliadosNossos,
    perfisAvaliadosAdversarios,
  };
}

/**
 * "publicado há 3 dias". A seção não tem limite de idade (decisão do dono), então a
 * idade tem de estar escrita: é o que impede um post de semanas atrás de passar por
 * urgência embaixo de um título que diz "agora".
 */
export function idadeDoPost(iso, agora = Date.now()) {
  if (!iso) return null;
  const horas = (agora - new Date(iso).getTime()) / 3_600_000;
  if (!Number.isFinite(horas) || horas < 0) return null;
  if (horas < 1) return "há menos de 1 hora";
  if (horas < 48) {
    const h = Math.floor(horas);
    return `há ${h} ${h === 1 ? "hora" : "horas"}`;
  }
  return `há ${Math.floor(horas / 24)} dias`;
}

// Qual das duas telas mostrar. Separada para poder ser testada sozinha: é a
// decisão que faz a tela ser híbrida, e ela precisa ser previsível.
export function modoDaTela(diasDeSerie, temRanking) {
  if (!temRanking) return "vazio";
  if (diasDeSerie === null || diasDeSerie === undefined) return "semanal";
  return diasDeSerie < DIAS_PARA_VEREDITO_SEMANAL ? "reta_final" : "semanal";
}

// Piso de exibição de sentimento. Abaixo disto a tela diz "amostra insuficiente"
// e mostra a contagem crua — nunca percentual. Dois comentários negativos em dois
// analisados dariam "100% negativo", que é aritmeticamente correto e factualmente
// uma invenção. É a mesma regra do piso geográfico (§ 2.4 da spec).
export const PISO_SENTIMENTO = 10;

/**
 * Resume uma linha de v_post_sentiment para a tela.
 *
 * Devolve `null` quando não há análise nenhuma — e ausência não é zero, então quem
 * chama tem de renderizar "não analisado", não "0% negativo". Com análise abaixo do
 * piso, devolve `confiavel: false` e sem percentual: a contagem aparece, a
 * porcentagem não.
 */
export function resumirSentimento(linha, { piso = PISO_SENTIMENTO } = {}) {
  const n = Number(linha?.analisados ?? 0);
  if (!linha || !(n > 0)) return null;

  const parte = (v) => Math.round((Number(v ?? 0) / n) * 100);
  const positivos = Number(linha.positivos ?? 0);
  const negativos = Number(linha.negativos ?? 0);
  const ironicos = Number(linha.ironicos ?? 0);

  if (n < piso) {
    return { analisados: n, confiavel: false, positivos, negativos, ironicos };
  }

  return {
    analisados: n,
    confiavel: true,
    positivos,
    negativos,
    ironicos,
    pct_positivo: parte(positivos),
    pct_negativo: parte(negativos),
    pct_ironico: parte(ironicos),
    // Ironia dominante não vira "negativo": o modelo erra ironia em português
    // político, e é justamente por isso que a categoria de dúvida existe.
    dominante: ironicos >= Math.max(positivos, negativos)
      ? "ironico_indeterminado"
      : (negativos > positivos ? "negativo" : "positivo"),
  };
}

// Mínimo de posts com arranque medido para a mediana da conta virar régua. Com dois
// posts, "mediana" é só o ponto entre dois números — e comparar contra ela produz
// "acima da média" sem média nenhuma.
export const MIN_POSTS_PARA_MEDIANA = 4;

/**
 * Compara o arranque de 6h de um post com a mediana da própria conta.
 *
 * Devolve `null` quando não há medição na janela (ausência, não zero) e
 * `referencia: null` quando a conta ainda não tem posts suficientes para uma
 * mediana significar algo. Nunca compara com outra conta: arranque de portes
 * diferentes não é páreo (invariante 12).
 */
export function compararArranque(arranque, medianaDaConta, { minPosts = MIN_POSTS_PARA_MEDIANA } = {}) {
  const curtidas = arranque?.curtidas_arranque;
  if (!arranque || curtidas === null || curtidas === undefined) return null;

  const horas = Number(arranque.horas_cobertas ?? 0);
  const base = {
    curtidas: Number(curtidas),
    comentarios: arranque.comentarios_arranque ?? null,
    horas,
    medicoes: Number(arranque.medicoes ?? 1),
    // Uma medição a 40 minutos do post não é "arranque de 6 horas". A tela precisa
    // dizer a janela real, ou o rótulo mente sobre o que foi medido.
    janela_parcial: horas < 3,
    referencia: null,
    diferenca_pct: null,
    veredito: null,
  };

  const mediana = Number(medianaDaConta?.mediana_curtidas ?? NaN);
  const posts = Number(medianaDaConta?.posts_com_arranque ?? 0);
  if (!Number.isFinite(mediana) || mediana <= 0 || posts < minPosts) return base;

  const diferenca = Math.round(((base.curtidas - mediana) / mediana) * 100);
  return {
    ...base,
    referencia: mediana,
    diferenca_pct: diferenca,
    // Faixa morta de 20%: variação pequena em amostra pequena é ruído, e apontar
    // "acima" para 6% de diferença treina o operador a ignorar o indicador.
    veredito: diferenca >= 20 ? "acima" : (diferenca <= -20 ? "abaixo" : "no_padrao"),
  };
}

// ---------------------------------------------------------------- invariante 12

// Duas contas só são páreo quando estão na mesma ordem de grandeza de
// seguidores. A view `v_normalized_ranking` já entrega `faixa` =
// floor(log10(seguidores)), mas comparar por igualdade de faixa cria um
// artefato de fronteira: 899.200 (faixa 5) e 1.100.000 (faixa 6) seriam
// "incomparáveis" por 1,22x de diferença, enquanto 127.000 e 990.000 (ambas
// faixa 5) seriam páreo por 7,8x. A fronteira do log10 não é a fronteira do
// fato.
//
// A razão direta entre seguidores não tem esse artefato. 3x é o corte: abaixo
// disso a diferença de taxa ainda é atribuível a desempenho; acima, a taxa
// passa a medir sobretudo o tamanho do denominador.
export const RAZAO_MAXIMA_DE_PORTE = 3;

// Piso da invariante 12: abaixo disto a taxa é ruído de conhecidos, não sinal.
export const PISO_SEGUIDORES = 1000;

export function taxaEhExibivel(conta) {
  if (!conta) return false;
  if (conta.taxa_e_confiavel === false) return false;
  return Number(conta.followers) >= PISO_SEGUIDORES;
}

// Razão de porte entre duas contas, sempre >= 1 (a ordem não importa).
export function razaoDePorte(a, b) {
  const x = Number(a), y = Number(b);
  if (!(x > 0) || !(y > 0)) return Infinity;
  return x > y ? x / y : y / x;
}

// Divide o ranking em grupos por rede e, dentro de cada rede, separa quem é
// páreo da conta própria de quem está fora de faixa.
//
// A rede é o primeiro corte, sempre: comparar entre redes é tão errado quanto
// comparar entre portes, porque a taxa de um vídeo do YouTube e a de um vídeo
// do TikTok medem comportamentos de plataforma diferentes.
//
// Devolve: [{ network, proprio, pareo[], foraDeFaixa[], semAncora }]
//   pareo       — contas comparáveis com a própria (a própria inclusa)
//   foraDeFaixa — contas reais, de outro porte: viram linha de referência
//                 rotulada, nunca posição de ranking
//   semAncora   — true quando não há conta própria na rede. Sem âncora não há
//                 com o que comparar, e o grupo inteiro vira referência.
export function agruparPorComparabilidade(ranking, { razaoMaxima = RAZAO_MAXIMA_DE_PORTE } = {}) {
  const porRede = new Map();
  for (const c of ranking ?? []) {
    if (!porRede.has(c.network)) porRede.set(c.network, []);
    porRede.get(c.network).push(c);
  }

  const grupos = [];
  for (const [network, contas] of porRede) {
    const proprio = contas.find((c) => c.role === "proprio") ?? null;

    if (!proprio) {
      grupos.push({
        network, proprio: null, semAncora: true, pareo: [],
        foraDeFaixa: contas.map((c) => ({ ...c, razao: null, maior: null })),
      });
      continue;
    }

    const pareo = [];
    const foraDeFaixa = [];
    for (const c of contas) {
      const razao = razaoDePorte(c.followers, proprio.followers);
      if (c.account_id === proprio.account_id || razao <= razaoMaxima) {
        pareo.push(c);
      } else {
        foraDeFaixa.push({ ...c, razao, maior: Number(c.followers) > Number(proprio.followers) });
      }
    }

    // Maior taxa primeiro. A conta própria não é promovida artificialmente:
    // se ela está em último no seu próprio páreo, é isso que a tela mostra.
    pareo.sort((a, b) => (b.mobilizacao_pct ?? -1) - (a.mobilizacao_pct ?? -1));
    foraDeFaixa.sort((a, b) => Number(b.followers) - Number(a.followers));

    grupos.push({ network, proprio, semAncora: false, pareo, foraDeFaixa });
  }

  // Rede com mais páreo primeiro: é onde a comparação tem mais o que dizer.
  grupos.sort((a, b) => b.pareo.length - a.pareo.length);
  return grupos;
}

// ---------------------------------------------------------------- desempenho de conteúdo

// Ordena posts por desempenho e devolve os melhores, mais a régua de cada rede.
//
// A mediana é o que impede a leitura ingênua do topo: sem ela, um post de 12
// mil curtidas parece excelente mesmo numa conta que faz 15 mil de rotina.
// É a mesma ideia do `compararArranque` — número sozinho não informa, número
// contra a régua da própria conta informa.
//
// A régua é POR REDE, e isso não é refinamento: era uma mediana só, e ela
// deixava a rede de maior volume definir o normal de todas. Na conta que
// motivou a correção, a mediana do Instagram é 5.322 e a do YouTube é 225 —
// uma régua única de 264 dizia que quase todo post de YouTube é acima do normal
// e todo post de Instagram é excepcional, o que não descreve nenhuma das duas.
// Pior: ordenar pelo número cru punha as barras de YouTube no chão do gráfico,
// ilegíveis, e o melhor post da campanha (7,2× o normal do YouTube) aparecia
// menor que um post de Instagram mediano. É a invariante 12 aplicada ao
// conteúdo, pela mesma razão de `organizarPorRede`.
const SEM_REDE = "—";

function medianaDe(valores) {
  const escala = [...valores].sort((a, b) => a - b);
  return escala.length % 2
    ? escala[(escala.length - 1) / 2]
    : (escala[escala.length / 2 - 1] + escala[escala.length / 2]) / 2;
}

export function resumirDesempenhoDePosts(posts, { topo = 6 } = {}) {
  const validos = (posts ?? [])
    .filter((p) => p.likes !== null && p.likes !== undefined)
    .map((p) => ({ ...p, engajamento: Number(p.likes) + Number(p.comments ?? 0) }));

  if (validos.length === 0) return { melhores: [], medianas: new Map(), mediana: null, total: 0 };

  const porRede = new Map();
  for (const p of validos) {
    const rede = p.network ?? SEM_REDE;
    if (!porRede.has(rede)) porRede.set(rede, []);
    porRede.get(rede).push(p.engajamento);
  }

  const medianas = new Map();
  for (const [rede, valores] of porRede) medianas.set(rede, medianaDe(valores));

  const comMultiplo = validos.map((p) => {
    const medianaDaRede = medianas.get(p.network ?? SEM_REDE);
    return {
      ...p,
      medianaDaRede,
      // Régua zerada não divide. Uma conta cujos posts medidos deram todos zero
      // não tem normal para comparar, e 0/0 viraria número inventado (inv. 13).
      multiplo: medianaDaRede > 0 ? p.engajamento / medianaDaRede : null,
    };
  });

  // Ordena pelo múltiplo — "quantas vezes o normal da própria rede" —, não pelo
  // número cru. Quem não tem régua cai para o fim e desempata por engajamento:
  // sem régua não há afirmação a fazer sobre o post, só o número dele.
  const ordenados = [...comMultiplo].sort((a, b) =>
    (b.multiplo ?? -1) - (a.multiplo ?? -1) || b.engajamento - a.engajamento);

  return {
    melhores: ordenados.slice(0, topo),
    medianas,
    // Uma régua única só existe quando há uma rede só. Com duas, um número
    // único é a mediana de duas populações coladas — correto em aritmética e
    // falso em significado. Quem consome decide como mostrar várias.
    mediana: medianas.size === 1 ? [...medianas.values()][0] : null,
    total: validos.length,
  };
}

// ---------------------------------------------------------------- conteúdos por rede
//
// A galeria mostrava todos os posts numa grade só, ordenados por número cru. Isso
// colocava lado a lado uma curtida de TikTok e uma de YouTube como se fossem a
// mesma moeda — a mesma aritmética correta e factualmente falsa que a invariante
// 12 proíbe entre contas de portes diferentes. Agrupar por rede não é organização
// visual: é a condição para o número comparado significar alguma coisa.
export const CRITERIOS_DESTAQUE = ["comentarios", "curtidas", "ataque"];

// Por que o "sob ataque" é calculado DENTRO de cada rede e não no conjunto todo:
// a heurística compara cada post com a mediana dos outros. Misturar redes na
// mesma mediana faz a rede de maior volume definir o normal de todas, e some com
// o post que está apanhando na rede pequena — exatamente o post que a campanha
// precisa ver primeiro.
export function organizarPorRede(posts, { criterio = "comentarios" } = {}) {
  const porRede = new Map();
  for (const p of posts ?? []) {
    const rede = p.network || "desconhecida";
    if (!porRede.has(rede)) porRede.set(rede, []);
    porRede.get(rede).push(p);
  }

  const bandas = [];
  for (const [rede, itens] of porRede.entries()) {
    const sobAtaque = calcularSobAtaque(itens);
    const idsSobAtaque = new Set(sobAtaque.map((p) => p.post_id));

    let destaque = null;
    let motivo = null;

    if (criterio === "ataque") {
      // Sem post sob ataque a faixa não inventa um destaque. "Nada apanhando
      // nesta rede" é uma resposta; promover o menos ruim seria uma invenção.
      destaque = sobAtaque[0] ?? null;
      motivo = destaque ? "ataque" : null;
    } else {
      const campo = criterio === "curtidas" ? "likes" : "comments";
      // Métrica ausente nunca ganha: null não é o maior nem o menor, é desconhecido.
      const comValor = itens.filter((p) => typeof p[campo] === "number");
      destaque = comValor.length
        ? comValor.reduce((a, b) => (b[campo] > a[campo] ? b : a))
        : null;
      motivo = destaque ? criterio : null;
    }

    bandas.push({
      rede,
      total: itens.length,
      destaque,
      motivo,
      idsSobAtaque,
      outros: itens.filter((p) => p !== destaque),
    });
  }

  // Rede com mais posts medidos primeiro. Ordem alfabética esconderia a rede que
  // concentra a atividade atrás de uma que mal publica.
  return bandas.sort((a, b) => b.total - a.total);
}

// ============================================================
// Share of Voice e rendimento por formato (views da 0015)
// ============================================================

// Uma fatia só significa alguma coisa se houver com quem dividir. A view já
// devolve share_of_voice NULL quando não há (e motivo_sem_share diz por quê);
// estas funções decidem o que a TELA faz com esse NULL — e a resposta nunca é
// mostrar zero, nem esconder a linha.
export const MIN_CONTAS_PARA_FATIA = 2;

/**
 * Agrupa v_share_of_voice em blocos por (rede, faixa de porte).
 *
 * O bloco sai com `comparavel: false` quando menos de duas contas têm fatia, e
 * mesmo assim `linhas` continua cheio: a conta aparece com o motivo escrito no
 * lugar da porcentagem. "O Instagram não foi coletado esta semana" é informação
 * que a campanha precisa; uma seção que some da tela não é.
 */
export function montarShareOfVoice(linhas, { minContas = MIN_CONTAS_PARA_FATIA, fallbackRede = false } = {}) {
  const blocos = new Map();
  for (const l of linhas ?? []) {
    const chave = `${l.network}|${l.faixa ?? "sem_porte"}`;
    if (!blocos.has(chave)) {
      blocos.set(chave, {
        rede: l.network,
        faixa: l.faixa ?? null,
        linhas: [],
        contas_fora_do_calculo: Number(l.contas_fora_do_calculo ?? 0),
        total_candidatos_disputa: l.total_candidatos_disputa ?? null,
      });
    }
    blocos.get(chave).linhas.push(l);
  }

  const temFatia = (l) => l.share_of_voice !== null && l.share_of_voice !== undefined;

  let listaBlocos = [...blocos.values()]
    .map((b) => {
      const comFatia = b.linhas.filter(temFatia);
      return {
        ...b,
        comparavel: comFatia.length >= minContas,
        contas_com_fatia: comFatia.length,
        motivo: comFatia.length >= minContas ? null : (b.linhas[0]?.motivo_sem_share ?? "sem dado"),
        // Fatia maior primeiro; quem não tem fatia vai para o fim, com o motivo.
        linhas: [...b.linhas].sort(
          (x, y) => Number(y.share_of_voice ?? -1) - Number(x.share_of_voice ?? -1),
        ),
      };
    });

  // Se fallbackRede estiver ativado:
  // Para redes onde NENHUM bloco por faixa foi comparável:
  // 1. Se houver >= 2 contas monitoradas com medição na rede: gera bloco consolidado da rede inteira
  // 2. Se houver exatamente 1 conta na rede inteira: marca o bloco como modo 'conta_unica'
  if (fallbackRede) {
    const redes = [...new Set((linhas ?? []).map((l) => l.network).filter(Boolean))];
    const blocosFinais = [];

    for (const rede of redes) {
      const blocosDaRede = listaBlocos.filter((b) => b.rede === rede);
      const temComparavel = blocosDaRede.some((b) => b.comparavel);

      if (temComparavel) {
        blocosFinais.push(...blocosDaRede);
        continue;
      }

      // Nenhuma faixa da rede tem >= 2 contas comparáveis
      const linhasDaRede = (linhas ?? []).filter((l) => l.network === rede);
      const contasComMedicao = linhasDaRede.filter((l) =>
        (Number(l.posts_medidos) > 0 || Number(l.interacoes) > 0) &&
        l.motivo_sem_share !== "sem medicao de seguidores" &&
        l.motivo_sem_share !== "sem medicao de post na janela"
      );

      if (contasComMedicao.length >= minContas) {
        // Fallback de Rede Consolidada: calcula a distribuição proporcional de interações da rede inteira
        const totalInteracoesRede = contasComMedicao.reduce((acc, c) => acc + (Number(c.interacoes) || 0), 0);

        const linhasConsolidadas = contasComMedicao.map((c) => {
          const inter = Number(c.interacoes) || 0;
          const share = totalInteracoesRede > 0 ? inter / totalInteracoesRede : 0;
          return {
            ...c,
            share_of_voice: share,
            motivo_sem_share: null,
          };
        }).sort((a, b) => Number(b.share_of_voice) - Number(a.share_of_voice));

        blocosFinais.push({
          rede,
          faixa: null,
          modo: "consolidado",
          comparavel: true,
          contas_com_fatia: linhasConsolidadas.length,
          motivo: null,
          aviso_consolidado: `Fatia geral calculada sobre ${linhasConsolidadas.length} contas monitoradas de portes diferentes.`,
          linhas: linhasConsolidadas,
          contas_fora_do_calculo: linhasDaRede.length - contasComMedicao.length,
          total_candidatos_disputa: linhasDaRede[0]?.total_candidatos_disputa ?? null,
        });
      } else if (linhasDaRede.length === 1) {
        // Rede com apenas 1 conta monitorada: vira bloco de conta única para exibição de card de volume
        const bUnico = blocosDaRede[0] || { rede, faixa: null, linhas: linhasDaRede };
        blocosFinais.push({
          ...bUnico,
          modo: "conta_unica",
          conta_unica: true,
          comparavel: false,
        });
      } else {
        blocosFinais.push(...blocosDaRede);
      }
    }

    listaBlocos = blocosFinais;
  }

  return listaBlocos.sort((a, b) => Number(b.comparavel) - Number(a.comparavel) || b.linhas.length - a.linhas.length);
}

/**
 * Frase do denominador da disputa.
 *
 * Sem `total_candidatos_disputa` devolve null e a tela OMITE a frase. "À frente de
 * 3 dos 5 pares" numa câmara com 800 candidatos mente por omissão — e preencher o
 * 800 no chute seria a invariante 13 sendo violada para deixar a frase bonita.
 */
export function fraseDoDenominador(bloco) {
  const total = Number(bloco?.total_candidatos_disputa ?? 0);
  if (!(total > 0)) return null;
  const n = bloco.linhas?.length ?? 0;
  return `entre ${n} ${n === 1 ? "conta monitorada" : "contas monitoradas"}`
       + ` — de ${total} candidatos na disputa`;
}

/**
 * Blocos de rendimento por formato, por conta e por rede.
 *
 * Rede com um formato só não vira bloco: não há comparação, e uma barra sozinha
 * sob um rótulo de comparação É uma comparação inventada. O TikTok cai fora daqui
 * sozinho, porque o coletor grava 'video' em tudo — não há `if rede === 'tiktok'`
 * aqui e não deve haver: no dia em que o coletor distinguir foto de vídeo, o bloco
 * passa a aparecer sem ninguém tocar nesta função.
 */
export function montarRendimentoPorFormato(linhas, accountId = null) {
  const porContaRede = new Map();
  for (const l of linhas ?? []) {
    if (accountId && l.account_id !== accountId) continue;
    const chave = `${l.account_id}|${l.network}`;
    if (!porContaRede.has(chave)) porContaRede.set(chave, []);
    porContaRede.get(chave).push(l);
  }

  const temFormato = (l) => l.format !== null && l.format !== undefined;
  const blocos = [];

  for (const itens of porContaRede.values()) {
    const comparaveis = itens.filter(temFormato);
    if (Number(itens[0]?.formatos_na_rede ?? comparaveis.length) < MIN_CONTAS_PARA_FATIA) continue;
    blocos.push({
      account_id: itens[0].account_id,
      rede: itens[0].network,
      formatos: [...comparaveis].sort(
        (a, b) => Number(b.mediana_interacoes) - Number(a.mediana_interacoes),
      ),
      // Post que o coletor não soube classificar vira nota de rodapé visível,
      // nunca um post somado a um formato que talvez não seja o dele.
      sem_formato: itens.find((l) => !temFormato(l)) ?? null,
      posts_na_rede: Number(itens[0]?.posts_na_rede ?? 0),
    });
  }

  return blocos.sort((a, b) => b.posts_na_rede - a.posts_na_rede);
}

// ---------------------------------------------------------------- ranking normalizado

/**
 * Traduz uma linha de ranking (view ou função) para os nomes que a tela usa.
 *
 * `taxa_de_mobilizacao_aprox` entra como alternativa porque Instagram e YouTube não
 * expõem compartilhamento público — lá a mobilização é aproximada por comentário, e
 * `mobilizacao_e_completa` diz qual das duas é.
 *
 * Estava solto dentro do index.html. Passou para cá quando o relatório em PDF
 * precisou da mesma tradução: duas cópias divergem, e divergir aqui faria a tela e o
 * relatório discordarem sobre o mesmo número — sem nenhum erro visível nos dois.
 *
 * `mobilizacao_pct` e `vaidade_pct` preservam null: ausência de taxa não é taxa zero
 * (inv. 2, 7 e 13).
 */
export function normalizarRanking(linhas) {
  return (linhas ?? []).map((r) => ({
    ...r,
    mobilizacao_pct: r.taxa_de_mobilizacao ?? r.taxa_de_mobilizacao_aprox ?? null,
    vaidade_pct: r.taxa_de_vaidade ?? null,
  }));
}

// ---------------------------------------------------------------- formatadores
//
// Estavam no shared.js, que importa o cliente do Supabase de uma URL. Isso tornava
// impossível testá-los no Node e impossível reaproveitá-los em qualquer módulo que
// não fosse o painel. Aqui não há import nenhum — é o que permite ao teste do
// relatório renderizar HTML de verdade sem servidor, sem rede e sem banco.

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

// Achado M1 da auditoria: previne javascript:... em links gerados com URLs externas da Apify ou banco.
// Aceita estritamente protocolos seguros https:// ou http://.
export function urlSegura(url, fallback = "#") {
  if (!url || typeof url !== "string") return fallback;
  const limpo = url.trim();
  if (/^https?:\/\//i.test(limpo)) {
    return limpo;
  }
  return fallback;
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

/**
 * Traduz o formato técnico do banco para um rótulo amigável com ícone contextual.
 */
export function rotuloFormatadoFormato(format, network = "") {
  const f = String(format || "").toLowerCase().trim();
  const net = String(network || "").toLowerCase().trim();

  if (f === "short") return "⚡ Short";
  if (f === "reel") return "⚡ Reel";
  if (f === "video") {
    if (net === "youtube") return "🎬 Vídeo Longo";
    return "🎬 Vídeo";
  }
  if (f === "photo" || f === "foto") return "🖼️ Foto";
  if (f === "carousel" || f === "carrossel") return "📑 Carrossel";
  if (!f) return "📄 Sem Formato";
  return `📄 ${f.charAt(0).toUpperCase() + f.slice(1)}`;
}

/**
 * Calcula a eficiência do formato líder em relação ao 2º colocado.
 * Retorna { temComparacao, deltaPct, lider, vice, frase, badge }
 */
export function calcularEficienciaFormato(formatos = [], network = "") {
  if (!formatos || formatos.length < 2) {
    return {
      temComparacao: false,
      deltaPct: null,
      lider: formatos?.[0] || null,
      vice: null,
      frase: null,
      badge: null
    };
  }

  const lider = formatos[0];
  const vice = formatos[1];
  const m1 = Number(lider.mediana_interacoes) || 0;
  const m2 = Number(vice.mediana_interacoes) || 0;

  const nomeLider = rotuloFormatadoFormato(lider.format, network);
  const nomeVice = rotuloFormatadoFormato(vice.format, network);

  if (m2 <= 0) {
    return {
      temComparacao: true,
      deltaPct: null,
      lider,
      vice,
      frase: `${nomeLider} é o único formato com interações registradas nesta conta.`,
      badge: "🏆 Líder em Interações"
    };
  }

  const delta = ((m1 - m2) / m2) * 100;
  const deltaPct = Math.round(delta * 10) / 10;

  if (deltaPct >= 1) {
    const formatadoDelta = deltaPct % 1 === 0 ? deltaPct.toFixed(0) : deltaPct.toFixed(1).replace(".", ",");
    return {
      temComparacao: true,
      deltaPct,
      lider,
      vice,
      frase: `💡 <strong>${nomeLider}</strong> gera <strong>+${formatadoDelta}%</strong> mais interações por post que <strong>${nomeVice}</strong> nesta conta.`,
      badge: `🏆 Mais Eficiente (+${formatadoDelta}%)`
    };
  }

  return {
    temComparacao: true,
    deltaPct: 0,
    lider,
    vice,
    frase: `⚖️ <strong>${nomeLider}</strong> e <strong>${nomeVice}</strong> apresentam rendimento equivalente nesta conta.`,
    badge: "⚖️ Rendimento Equivalente"
  };
}

// ============================================================
// DICIONÁRIO DE EXPLICAÇÕES E BOTÃO "SAIBA MAIS" (Linguagem Acessível)
// ============================================================
export const TEXTOS_SAIBA_MAIS = {
  saude_coleta: {
    titulo: "Saúde das Coletas",
    oQueMostra: "Mostra se o sistema conseguiu buscar as informações mais recentes das redes sociais nas últimas horas.",
    paraQueServe: "Garante que você está olhando para números atualizados da eleição hoje, e não para dados velhos."
  },
  vitrine_candidatos: {
    titulo: "Candidatos Monitorados",
    oQueMostra: "Um resumo rápido de cada candidato na disputa, com número de seguidores e volume de publicações.",
    paraQueServe: "Permite comparar de imediato o tamanho da presença digital de cada candidato na eleição."
  },
  termometro_executivo: {
    titulo: "Termômetro da Campanha",
    oQueMostra: "Mostra a 'temperatura' da sua campanha (fria, morna ou fervendo) com base na reação do público aos seus posts.",
    paraQueServe: "Serve para saber de bater o olho se as pessoas estão engajadas ou se a campanha precisa de novo fôlego."
  },
  sob_ataque: {
    titulo: "Sob Ataque Agora",
    oQueMostra: "Posts recebendo muito mais comentário por curtida do que o normal da própria conta, na mesma rede — o sinal mais rápido de que um post virou alvo. Os nossos aparecem primeiro, separados dos adversários. Mede volume de comentário, não se ele é contra: o sentimento vem logo abaixo de cada post.",
    paraQueServe: "No nosso post é crise: abra os comentários originais e decida se esclarece, aciona o jurídico ou deixa esfriar. No do adversário é informação: mostra o tema em que ele está apanhando, para a campanha propor sobre ele — nunca para repetir a acusação. É indício, não veredito."
  },
  taxas_mobilizacao_vaidade: {
    titulo: "Mobilização vs. Vaidade",
    oQueMostra: "Separa comentários e compartilhamentos reais (mobilização) de curtidas automáticas e superficiais (vaidade).",
    paraQueServe: "Evita que a equipe seja enganada por números inflados. Mostra quem realmente tem eleitores engajados."
  },
  top_comentarios: {
    titulo: "O que o Povo está Falando",
    oQueMostra: "A inteligência artificial lê os comentários nos vídeos e resume se o público está elogiando, criticando ou cobrando.",
    paraQueServe: "Ajuda você a entender o sentimento do eleitor sem precisar ler manualmente centenas de mensagens."
  },
  confronto_desempenho: {
    titulo: "Confronto Direto",
    oQueMostra: "Coloca a sua campanha lado a lado com qualquer adversário para comparar seguidores, posts e engajamento.",
    paraQueServe: "Mostra exatamente onde o concorrente está crescendo e onde a sua campanha tem vantagem para explorar."
  },
  share_of_voice: {
    titulo: "Fatia da Conversa (Share of Voice)",
    oQueMostra: "Gráfico que mostra qual candidato está dominando os assuntos e atraindo mais atenção na internet.",
    paraQueServe: "Quem tem a maior fatia dita a pauta da eleição. Se a sua fatia estiver baixa, é hora de lançar pautas mais fortes."
  },
  rendimento_formato: {
    titulo: "Rendimento por Formato",
    oQueMostra: "Mostra qual tipo de conteúdo dá mais engajamento: vídeos curtos (Reels/Shorts), fotos ou vídeos longos.",
    paraQueServe: "Orienta a equipe de mídia a produzir o formato que mais traz eleitores, economizando tempo e dinheiro."
  },
  analise_regional: {
    titulo: "Força nas Regiões / Cidades",
    oQueMostra: "Mapeia em quais bairros ou cidades a sua campanha tem mais apoio e onde a oposição está mais presente.",
    paraQueServe: "Ajuda a planejar visitas de rua, caminhadas, comícios e onde focar os anúncios de internet."
  },
  diretrizes_taticas: {
    titulo: "Recomendações Táticas da IA",
    oQueMostra: "A inteligência artificial analisa os dados do dia e sugere temas e tom de voz para os próximos discursos.",
    paraQueServe: "Funciona como um consultor 24h, dando ideias práticas para responder aos adversários e atrair eleitores."
  },
  desempenho_conteudo: {
    titulo: "Mapa de Sucesso dos Posts",
    oQueMostra: "Gráfico onde cada ponto é um post. Pontos mais altos ou destacados são os que explodiram em engajamento.",
    paraQueServe: "Ajuda a identificar os posts que deram muito certo para repetir a fórmula nos próximos dias."
  },
  galeria_publicacoes: {
    titulo: "Últimos Posts e Sentimento",
    oQueMostra: "Lista das publicações mais recentes com a reação do público indicada por cores (positivo, neutro ou negativo).",
    paraQueServe: "Permite vigiar o que os adversários estão postando em tempo real e acompanhar a reação aos seus vídeos."
  },
  relatorio_resumo_executivo: {
    titulo: "Resumo Executivo do Período",
    oQueMostra: "Síntese dos números e destaques mais importantes da campanha para a liderança.",
    paraQueServe: "Permite tomar decisões estratégicas rápidas durante reuniões de alinhamento com a equipe."
  },
  relatorio_posicao_disputa: {
    titulo: "Posição e Equilíbrio da Disputa",
    oQueMostra: "Comparativo consolidado do alcance e da força de cada candidato perante o páreo.",
    paraQueServe: "Mede se as ações da semana passada aumentaram a distância contra os concorrentes."
  },
  relatorio_conteudos: {
    titulo: "O que Rendeu e o que Não Rendeu",
    oQueMostra: "Lista os melhores e piores conteúdos medidos comparados com a média normal da conta.",
    paraQueServe: "Entender quais temas conectaram com o público e quais postagens floparam e devem ser evitadas."
  },
  relatorio_fatia: {
    titulo: "Fatia da Conversa Consolidada",
    oQueMostra: "Distribuição percentual da atenção do eleitorado entre todos os concorrentes medidos.",
    paraQueServe: "Saber quem teve maior presença nas redes no período e se nossa campanha está ganhando espaço."
  },
  relatorio_formato: {
    titulo: "Eficiência dos Formatos",
    oQueMostra: "Comparação de rendimento entre formatos (vídeos curtos, fotos, carrosséis) no período.",
    paraQueServe: "Definir a meta de produção audiovisual da semana com base no formato campeão."
  },
  relatorio_clima_opiniao: {
    titulo: "Sentimento Geral do Eleitorado",
    oQueMostra: "Divisão geral entre elogios, neutralidade e críticas recebidas nas redes.",
    paraQueServe: "Detecta desgaste de imagem e rejeição antes que apareçam em pesquisas eleitorais."
  },
  relatorio_saude: {
    titulo: "Registro de Confiabilidade da Coleta",
    oQueMostra: "Histórico de estabilidade das coletas de dados durante a geração deste relatório.",
    paraQueServe: "Garante transparência sobre a precisão e integridade dos números apurados."
  },
  cadastro_campanha: {
    titulo: "A Sua Campanha",
    oQueMostra: "Identificação oficial do candidato titular contratante e suas informações eleitorais.",
    paraQueServe: "Define o ponto de referência principal da plataforma para todas as comparações e gráficos."
  },
  cadastro_concorrentes: {
    titulo: "Cadastro de Concorrentes",
    oQueMostra: "Perfis das redes sociais dos adversários que devem ser vigiados pelo sistema.",
    paraQueServe: "Alimenta os robôs de coleta com as contas que precisam ser monitoradas diariamente."
  },
  cadastro_arquivados: {
    titulo: "Candidatos Arquivados",
    oQueMostra: "Candidatos que desistiram ou saíram da eleição e foram pausados do monitoramento.",
    paraQueServe: "Guarda o histórico sem poluir os gráficos atuais nem gastar recursos de coleta."
  },
  cadastro_ia_diretrizes: {
    titulo: "Diretrizes e Tom de Voz da IA",
    oQueMostra: "Informações sobre os valores, propostas e estilo de comunicação do candidato.",
    paraQueServe: "Ensina a IA a gerar orientações táticas que combinem perfeitamente com a personalidade da campanha."
  },
  cadastro_geral: {
    titulo: "Cadastro da Campanha e Concorrentes",
    oQueMostra: "Painel de configuração onde você define quem é o candidato titular da campanha e cadastra os adversários a serem monitorados.",
    paraQueServe: "Garante que a sua campanha seja o centro de todas as análises e que os concorrentes certos sejam vigiados 24h por dia."
  }
};

/**
 * Renderiza um botão de "Saiba mais" discreto com Popover explicativo em 2 partes
 * ("O que mostra" + "Para que serve") em linguagem acessível.
 */
export function renderizarBotaoSaibaMais(chave, customTitle = null, inlineStyle = "") {
  const info = TEXTOS_SAIBA_MAIS[chave] || {
    titulo: customTitle || "Saiba mais",
    oQueMostra: "Informação detalhada sobre esta seção ou gráfico da plataforma.",
    paraQueServe: "Ajuda na tomada de decisões e acompanhamento da campanha."
  };

  const id = "sm-" + Math.random().toString(36).slice(2, 9);
  const tituloExibido = customTitle || info.titulo;

  return `
    <span class="saiba-mais-wrapper" style="${inlineStyle}">
      <button type="button" class="btn-saiba-mais" data-saiba-mais-target="${id}" title="Saiba mais sobre ${esc(tituloExibido)}" aria-label="Saiba mais sobre ${esc(tituloExibido)}" aria-expanded="false">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
        <span class="saiba-mais-label">Saiba mais</span>
      </button>
      <div id="${id}" class="saiba-mais-popover" role="tooltip" aria-hidden="true">
        <div class="saiba-mais-header">
          <span class="saiba-mais-title">ℹ️ ${esc(tituloExibido)}</span>
          <button type="button" class="saiba-mais-close" aria-label="Fechar explicação" title="Fechar">&times;</button>
        </div>
        <div class="saiba-mais-body">
          <div class="saiba-mais-item">
            <span class="saiba-mais-tag tag-mostra">💡 O que mostra</span>
            <p class="saiba-mais-text">${esc(info.oQueMostra)}</p>
          </div>
          <div class="saiba-mais-item">
            <span class="saiba-mais-tag tag-serve">🎯 Para que serve</span>
            <p class="saiba-mais-text">${esc(info.paraQueServe)}</p>
          </div>
        </div>
        <div class="saiba-mais-footer">
          <button type="button" class="saiba-mais-btn-ok">Entendi</button>
        </div>
      </div>
    </span>
  `;
}

