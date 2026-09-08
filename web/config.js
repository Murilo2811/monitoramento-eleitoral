// O ÚNICO arquivo que você precisa editar para o painel apontar para o seu banco.
//
// Os dois valores estão no Supabase em: Project Settings -> API.
//
// A chave anônima é pública por desenho — ela vai no código da página e qualquer
// pessoa consegue lê-la. Quem fecha o banco NÃO é o segredo dela, é o RLS: sem
// sessão autenticada, as tabelas não respondem (invariante 8). Foi exatamente
// por isso que o § 2.2 da spec trocou a senha do Vercel por login de verdade.
//
// A chave de serviço (service_role) NUNCA entra aqui. Ela vive no Vault do
// Supabase e só o coletor a usa.

export const SUPABASE_URL = "https://zzifjkovmgnxfsmrjqbd.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_zKAuxFvP7Oa08VcXPiIHLQ_pXidzEwe";
