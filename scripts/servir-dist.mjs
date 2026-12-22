// Servidor estático mínimo com retorno para index.html, para conferir o build como em produção.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../apps/web/dist/', import.meta.url)), port = Number(process.argv[2] ?? process.env.PORT ?? 4173);
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.woff': 'font/woff' };
createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let f = join(root, p);
  try { if (!(await stat(f)).isFile()) throw 0; } catch { if (extname(p)) { r.writeHead(404); r.end('404'); return; } f = join(root, 'index.html'); }
  r.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' }); r.end(await readFile(f));
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
