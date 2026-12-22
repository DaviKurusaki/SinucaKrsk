/** Persistência opcional. Sem credenciais, nada é gravado e o jogo por convite funciona igual. */
export interface MatchResult { mode: string; wins: [number, number]; winner: number | null; reason: string; players: { seat: number; name: string; bot: boolean }[]; highlight: { by: string; score: number; label: string } | null }
export interface Store { kind: string; saveMatch(m: MatchResult): Promise<void> }
export const memoryStore: Store = { kind: 'memoria', saveMatch: async () => {} };
/** Usa a API REST do Supabase com a chave de serviço, que só existe no servidor. */
export function supabaseStore(url: string, key: string, f: typeof fetch = fetch): Store {
  return {
    kind: 'supabase',
    async saveMatch(m) {
      const r = await f(`${url.replace(/\/$/, '')}/rest/v1/partidas`, { method: 'POST', signal: AbortSignal.timeout(8000), headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'return=minimal' }, body: JSON.stringify({ modo: m.mode, placar: m.wins, vencedor: m.winner, motivo: m.reason, jogadores: m.players, destaque: m.highlight }) });
      if (!r.ok) throw new Error(`Supabase respondeu ${r.status}`);
    },
  };
}
