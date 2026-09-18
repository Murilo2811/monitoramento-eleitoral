// Tipagens de suporte ao runtime Deno e módulos JSR das Edge Functions do Supabase
declare module "jsr:@supabase/supabase-js@2" {
  export interface SupabaseClient {
    from(table: string): any;
  }
  export function createClient(supabaseUrl: string, supabaseKey: string, options?: any): SupabaseClient;
}

declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};
