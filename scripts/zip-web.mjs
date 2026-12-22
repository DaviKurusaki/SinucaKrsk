// Gera SinucaKrsk-web.zip com index.html na raiz. Sem dependências, funciona em Windows, Mac e Linux.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
const dist = fileURLToPath(new URL('../apps/web/dist', import.meta.url)), out = fileURLToPath(new URL('../SinucaKrsk-web.zip', import.meta.url));
const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));
const parts = [], dir = []; let at = 0;
for (const f of files) {
  const name = Buffer.from(relative(dist, f).split(sep).join('/')), raw = readFileSync(f), z = deflateRawSync(raw, { level: 9 }), h = Buffer.alloc(26);
  h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0x5c21, 8); h.writeUInt32LE(crc32(raw), 10); h.writeUInt32LE(z.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(name.length, 22);
  const tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
  dir.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), h, tail, name); parts.push(Buffer.from([0x50, 0x4b, 3, 4]), h, name, z); at += 30 + name.length + z.length;
}
const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
writeFileSync(out, Buffer.concat([...parts, d, e])); console.log(`${out}: ${files.length} arquivos, ${((at + d.length) / 1048576).toFixed(2)} MB`);
