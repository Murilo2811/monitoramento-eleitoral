// Regras puras do disparo, separadas do index.ts para poderem ser testadas fora
// do Deno (o index chama Deno.serve no topo e não importa em Node).

export type Rede = "instagram" | "tiktok";
export type Modo = "completo" | "arranque";

export interface Conta {
  id: string;
  network: Rede;
  handle: string;
  role: string;
}

// Quantos posts pedir por conta em cada modo. No modo arranque só interessam os
// mais recentes: o que está sendo medido é a primeira curva deles, e o acervo
// antigo já veio na varredura do dia.
export const LIMITE_POSTS: Record<Modo, number> = { completo: 12, arranque: 3 };

export function entrada(rede: Rede, handles: string[], limite: number) {
  if (rede === "instagram") {
    // addParentData anexa o perfil a cada post: seguidor é o denominador das
    // taxas, e sem ele a coleta vem pela metade.
    return {
      directUrls: handles.map((h) => `https://www.instagram.com/${h}/`),
      resultsLimit: limite,
      resultsType: "posts",
      addParentData: true,
    };
  }
  return { profiles: handles, resultsPerPage: limite };
}

/**
 * Quem entra neste disparo.
 *
 * Duas peneiras em ordem. A de orçamento primeiro (M12): a 90% do teto o
 * adversário sai e a conta própria fica, porque é a série da campanha que não
 * pode ter buraco. Depois a peneira de camada: arranque é medição cara e
 * repetida, só vale enquanto a conta tem post com menos de 24h — sem isso,
 * estaríamos pagando três vezes por dia para remedir post que já está na camada
 * diária, e é exatamente essa conta que faz o teto de USD 5 não fechar o mês.
 */
export function selecionarContas(
  contas: Conta[],
  modo: Modo,
  estagio: string | null,
  recentes: Set<string>,
): Conta[] {
  // 'parado' nunca chega aqui: o chamador desiste antes de gastar.
  const porOrcamento = estagio === "proprio_apenas"
    ? contas.filter((c) => c.role === "proprio")
    : contas;

  if (modo === "completo") return porOrcamento;

  return porOrcamento.filter((c) => c.role === "proprio" && recentes.has(c.id));
}
