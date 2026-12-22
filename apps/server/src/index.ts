import { startServer } from './server.ts';
import { memoryStore, supabaseStore } from './store.ts';

const e = process.env, port = Number(e.PORT ?? 8787);
const origins = (e.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean).map((s) => (s.includes('://') ? s : 'https://' + s).toLowerCase());
const store = e.SUPABASE_URL && e.SUPABASE_SERVICE_ROLE_KEY ? supabaseStore(e.SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY) : memoryStore;
const s = await startServer({ port, origins, store });
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.once(sig, () => void s.close().then(() => process.exit(0)));
