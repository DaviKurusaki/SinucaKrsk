import { botMove, type Level, type MatchPublic } from '@krsk/rules';
self.onmessage = (e: MessageEvent<{ p: MatchPublic; seat: number; level: Level; seed: number; budget: number }>) => { const d = e.data; (self as unknown as Worker).postMessage(botMove(d.p, d.seat, d.level, d.seed, d.budget)); };
