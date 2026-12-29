/** Sahipliği doğrulanan siteye HTTPS erişimi. Varsayılan istek GET'tir, hiçbir istek veri değiştirmez. */
import type { IncomingHttpHeaders } from 'node:http';
import { request } from 'node:https';
import { ScanError } from './collect.ts';

const MAX_BODY = 512 * 1024;
/** CORS kontrolü için uydurma bir yabancı kaynak. */
export const FOREIGN = 'https://bugcade.example';

export interface Page {
  status: number;
  headers: IncomingHttpHeaders;
  body: string;
}

export interface Ask {
  method?: 'GET' | 'TRACE' | 'POST';
  headers?: Record<string, string>;
  /** Yalnızca GraphQL şema sorgusu için kullanılır. */
  body?: string;
}

export function fetchPage(host: string, port: number, path: string, max = MAX_BODY, { method = 'GET', headers = {}, body }: Ask = {}): Promise<Page> {
  return new Promise((resolve, reject) => {
    const req = request({
      host, port, path, method, timeout: 8000,
      // Sertifika sorunlarını Şifre Şövalyesi raporlar. Buradaki istekte gizli bilgi yok.
      rejectUnauthorized: false,
      headers: { 'User-Agent': 'BugCade', Accept: '*/*', Origin: FOREIGN, ...headers },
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
    req.end(body);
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

/** strict false ise ana sayfası kapalı siteler de kabul edilir: API adreslerinin kökü çoğunlukla 401 ya da 404 döner. */
export async function openSite(host: string, port: number, strict = true): Promise<Site> {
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
      if (strict && ([401, 403, 429].includes(page.status) || page.status >= 500)) {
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

/** Sayfanın kendi sunucusundan çağırdığı betiklerin adresleri. */
export function ownScripts(site: Site): URL[] {
  const html = site.page.body.replace(/<!--[\s\S]*?-->/g, '');
  const base = `https://${site.host}:${site.port}${site.path}`;
  return [...html.matchAll(/<script\b[^>]*?\ssrc\s*=\s*["']?([^"'\s>]+)/gi)]
    .map(([, src]) => URL.parse(src.replaceAll('&amp;', '&'), base))
    .filter((u): u is URL => u?.protocol === 'https:' && u.hostname === site.host);
}

/** Adı bir işlem yaptığını düşündüren adreslere GET bile atılmaz. */
export const RISKY = /delet|remov|destroy|drop|purge|logout|log-out|sign-?out|cikis|unsubscrib|cancel|iptal|\bsil|creat|insert|updat|\bedit|save|kaydet|send|gonder|mail|sms|notif|reset|verif|confirm|onay|activat|approv|\bpay|odeme|checkout|charge|refund|order\/|cart|sepet|\bvote|\blike|publish|upload|import|export|sync|cron|\brun|exec|trigger|\bstart|\bstop|restart|shutdown|install|migrat|webhook/i;

export const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/** Yazılımın iç yapısını ele veren hata çıktıları. */
export const STACK = /Traceback \(most recent call last\)|\bat [\w.$<>]+ ?\([^)\n]*\.(?:js|ts|java|kt|cs):\d+|<b>(?:Fatal error|Warning|Parse error)<\/b>:.{0,300}? on line <b>\d+|Whoops\\|You're seeing this error because you have <code>DEBUG = True|Microsoft \.NET Framework Version:|org\.springframework\.[\w.]+Exception|PHP (?:Fatal error|Warning): |\b(?:ActionController|ActiveRecord)::\w+|goroutine \d+ \[running\]/s;
