/** Sahipliği doğrulanan siteye HTTPS erişimi. Bütün istekler GET'tir. */
import type { IncomingHttpHeaders } from 'node:http';
import { get } from 'node:https';
import { ScanError } from './collect.ts';

const MAX_BODY = 512 * 1024;
/** CORS kontrolü için uydurma bir yabancı kaynak. */
export const FOREIGN = 'https://bugcade.example';

export interface Page {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

export function fetchPage(host: string, port: number, path: string, max = MAX_BODY): Promise<Page> {
  return new Promise((resolve, reject) => {
    const req = get({
      host, port, path, timeout: 8000,
      // Sertifika sorunlarını Şifre Şövalyesi raporlar. Buradaki istekte gizli bilgi yok.
      rejectUnauthorized: false,
      headers: { 'User-Agent': 'BugCade', Accept: '*/*', Origin: FOREIGN },
    }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      const done = () => {
        clearTimeout(limit);
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString(max < MAX_BODY ? 'latin1' : 'utf8') });
      };
      const limit = setTimeout(() => res.destroy(), 10_000);
      res.on('data', (c: Buffer) => {
        chunks.push(c);
        size += c.length;
        if (size > max) res.destroy();
      });
      res.on('close', done);
      res.on('error', () => {});
    });
    req.on('timeout', () => req.destroy(new Error('zaman aşımı')));
    req.on('error', reject);
  });
}

const bare = (host: string) => host.replace(/^www\./, '');
/** Yönlendirme yalnızca sahipliği doğrulanan alan adının içinde izlenir. */
const inside = (host: string, next: string) => next === bare(host) || next.endsWith(`.${bare(host)}`);

export interface Site {
  host: string;
  port: number;
  path: string;
  /** İlk yanıt ve yönlendirmelerden sonra ulaşılan asıl sayfa. */
  first: Page;
  page: Page;
  cookies: string[];
}

export async function openSite(host: string, port: number): Promise<Site> {
  const cookies: string[] = [];
  let first: Page | undefined;
  let [at, atPort, path] = [host, port, '/'];
  for (let hop = 0; ; hop++) {
    const page = await fetchPage(at, atPort, path).catch(() => {
      throw new ScanError(`${at} adresinden HTTPS yanıtı alınamadı. Site yayında mı, kontrol et.`);
    });
    first ??= page;
    cookies.push(...(page.headers['set-cookie'] ?? []));
    const next = page.status >= 300 && page.status < 400 && page.headers.location
      ? URL.parse(page.headers.location, `https://${at}:${atPort}${path}`) : null;
    if (!next) {
      if ([401, 403, 429].includes(page.status) || page.status >= 500) {
        throw new ScanError(`Site ${page.status} yanıtı verdi, asıl sayfa görülemedi. Bot koruması ya da bakım modu açık olabilir.`);
      }
      return { host: at, port: atPort, path, first, page, cookies };
    }
    if (next.protocol !== 'https:') throw new ScanError(`${at} HTTPS’ten şifresiz bir adrese yönlendiriyor: ${next.origin}. Önce bunu düzelt.`);
    if (!inside(host, next.hostname)) throw new ScanError(`${host} başka bir alan adına yönlendiriyor: ${next.hostname}. Sana aitse onu tara.`);
    if (hop >= 5) throw new ScanError(`${host} sürekli yeniden yönlendiriyor, sayfaya ulaşılamadı.`);
    [at, atPort, path] = [next.hostname, Number(next.port) || 443, next.pathname + next.search];
  }
}
