/** Oyunu ve tarama motorunu bu bilgisayarda açar: npm start */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { createApi } from './api.ts';
import { notify } from './notify.ts';

const root = join(import.meta.dirname, '..');
const port = Number(process.env.PORT) || 4174;
const page = readFileSync(join(root, 'dist', 'index.html'));
const api = createApi({ dir: join(root, '.bugcade'), notify });

const server = createServer(async (req, res) => {
  if (await api(req, res)) return;
  const home = req.url === '/' || req.url === '/index.html';
  res.writeHead(home ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(home ? page : 'Bulunamadı');
});

server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `${port} portu dolu. Başka bir portla dene: PORT=4200 npm start` : e);
  process.exit(1);
});
// Yalnızca bu bilgisayardan erişilir.
server.listen(port, '127.0.0.1', () => {
  const url = `http://localhost:${port}`;
  // Zamanı gelen nöbet taraması var mı diye dakikada iki kez bakılır; bilgisayar uyandığında kaçan tarama yapılır.
  void api.tick();
  setInterval(() => void api.tick(), 30_000);
  console.log(`BugCade hazır: ${url}  (kapatmak için Ctrl+C)`);
  if (process.platform === 'darwin' && !process.env.BUGCADE_NO_OPEN) spawn('open', [url], { stdio: 'ignore' });
});
