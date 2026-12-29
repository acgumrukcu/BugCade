import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { STAGE_IDS, type Scan, type ScanMessage, type StageId } from '../src/data/scan.ts';
import { isOwned, loadSecret, lookupTxt, normalizeHost, recordFor, type TxtLookup } from './ownership.ts';
import { ScanError, type OnCheck, type Target } from './collect.ts';
import { scanFiles } from './files.ts';
import { scanHeaders } from './headers.ts';
import { scanInjection } from './inject.ts';
import { scanMail } from './mail.ts';
import { scanOutdated } from './outdated.ts';
import { scanPorts } from './ports.ts';
import { scanApi } from './rest.ts';
import { scanHost } from './scanner.ts';
import { createWatch } from './watch.ts';

const SCANNERS: Record<StageId, (target: Target, onCheck: OnCheck) => Promise<Scan>> = {
  sovalye: scanHost, kalkan: scanHeaders, kapi: scanPorts,
  ulak: scanMail, hazine: scanFiles, antikaci: scanOutdated, tercuman: scanApi, simyaci: scanInjection,
};

export interface ApiOptions {
  dir: string;
  lookup?: TxtLookup;
  /** Testlerde alan adını yerel sunucuya yöneltir. */
  target?: (host: string) => Target;
  notify?: (title: string, body: string) => void;
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let text = '';
    req.on('data', (c) => {
      text += c;
      if (text.length > 4000) reject(new Error('istek çok büyük'));
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(text));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

export function createApi({ dir, lookup = lookupTxt, target = (host) => ({ host }), notify = () => {} }: ApiOptions) {
  const secret = loadSecret(dir);
  const file = join(dir, 'domains.json');
  const lock = { busy: false };
  const domains = (): string[] => {
    try {
      return JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      return [];
    }
  };
  const remember = (host: string) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify([host, ...domains().filter((d) => d !== host)].slice(0, 12)));
  };

  const watch = createWatch({
    dir, notify, lock,
    owned: (host) => isOwned(host, secret, lookup),
    scan: async (host, stage) => ({ ...(await SCANNERS[stage](target(host), () => {})), target: host }),
  });
  const tick = () => watch.tick().catch((e) => console.error('Nöbet taraması durdu:', e));

  /** İstek API'ye aitse yanıtlar ve true döner. */
  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const path = (req.url ?? '').split('?')[0];
    if (!path.startsWith('/api/')) return false;
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
      return true;
    };
    // Açık başka bir sekmedeki site bu API'yi kullanamasın.
    const name = (req.headers.host ?? '').replace(/:\d+$/, '');
    const origin = req.headers.origin;
    if (!['localhost', '127.0.0.1'].includes(name) || (origin && origin !== `http://${req.headers.host}`)) {
      return json(403, { message: 'Yalnızca bu bilgisayardan kullanılabilir.' });
    }
    if (path === '/api/durum' && req.method === 'GET') return json(200, { bugcade: true, domains: domains() });
    if (path === '/api/nobet' && req.method === 'GET') return json(200, watch.list());
    if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return json(404, { message: 'Bulunamadı.' });

    const body = (await readBody(req).catch(() => undefined)) as { domain?: unknown; stage?: unknown; every?: unknown; stages?: unknown; addresses?: unknown } | undefined;
    const host = normalizeHost(body?.domain);
    if (!host) return json(400, { message: 'Bu bir alan adına benzemiyor. Örnek: magaza.com' });

    if (path === '/api/dogrula') {
      const owned = await isOwned(host, secret, lookup);
      return json(200, { host, owned, record: recordFor(host, secret) });
    }
    if (path === '/api/nobet') {
      if (!(await isOwned(host, secret, lookup))) return json(403, { message: 'Bu alan adının sana ait olduğu doğrulanmadı.' });
      if (!watch.set(host, body?.every, body?.stages)) return json(400, { message: 'En az bir avcı ve bir sıklık seç.' });
      remember(host);
      void tick();
      return json(200, watch.list());
    }
    if (path === '/api/nobet/kaldir') {
      watch.remove(host);
      return json(200, watch.list());
    }
    if (path === '/api/nobet/simdi') {
      watch.soon(host);
      void tick();
      return json(200, watch.list());
    }
    const stage = STAGE_IDS.find((s) => s === body?.stage);
    if (path === '/api/nobet/goruldu' && stage) {
      watch.seen(host, stage);
      return json(200, watch.list());
    }
    if (path !== '/api/tara') return json(404, { message: 'Bulunamadı.' });
    if (!stage) return json(400, { message: 'Bilinmeyen tarama türü.' });
    // Arayüz atlansa bile sahiplik burada yeniden denetlenir.
    if (!(await isOwned(host, secret, lookup))) return json(403, { message: 'Bu alan adının sana ait olduğu doğrulanmadı.' });
    if (lock.busy) return json(429, { message: 'Nöbet ya da başka bir tarama sürüyor. Bir iki dakika sonra yeniden dene.' });

    const addresses = typeof body?.addresses === 'string' ? body.addresses.split(/\s+/).filter(Boolean).slice(0, 5) : [];
    lock.busy = true;
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
    const send = (m: ScanMessage) => res.write(`${JSON.stringify(m)}\n`);
    try {
      const scan = { ...(await SCANNERS[stage]({ ...target(host), addresses }, (check) => send({ type: 'adim', check }))), target: host };
      remember(host);
      watch.record(scan);
      send({ type: 'sonuc', scan });
    } catch (e) {
      if (!(e instanceof ScanError)) console.error(e);
      send({ type: 'hata', message: e instanceof ScanError ? e.message : 'Tarama beklenmedik biçimde durdu. Ayrıntı terminalde.' });
    } finally {
      lock.busy = false;
      res.end();
    }
    return true;
  };
  return Object.assign(handle, { tick });
}
