import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHECK_COUNT, type Scan } from '../src/data/scan.ts';
import { matchCves, products, scoreOf, type CveSource } from './cve.ts';
import { chosenParams, harvest, passwordForm, reflects, scanInjection, scriptParams, verdict } from './inject.ts';
import { apiPaths, lockedPaths, privateFields, scanApi } from './rest.ts';
import { RISKY } from './site.ts';

const ids = (s: Scan) => s.findings.map((f) => f.id).sort();
const servers: Server[] = [];
let cert: { key: Buffer; cert: Buffer };
beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'bugcade-'));
  const [key, crt] = [join(dir, 'k'), join(dir, 'c')];
  execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-keyout', key, '-out', crt, '-subj', '/CN=t', '-days', '9'], { stdio: 'ignore' });
  cert = { key: readFileSync(key), cert: readFileSync(crt) };
});
afterAll(() => servers.forEach((s) => s.close()));

interface Hit { method: string; url: URL; body: string }
async function site(handler: (hit: Hit, res: ServerResponse, req: IncomingMessage) => void) {
  const log: Hit[] = [];
  const port = await new Promise<number>((ok) => {
    const s = createServer(cert, (req, res) => {
      let body = '';
      req.on('data', (d) => { body += d; }).on('end', () => {
        const hit = { method: req.method!, url: new URL(req.url!, 'https://localhost'), body };
        log.push(hit);
        handler(hit, res, req);
      });
    }).listen(0, '127.0.0.1', () => ok((s.address() as AddressInfo).port));
    servers.push(s);
  });
  return { port, log };
}
const html = (res: ServerResponse, body: string, status = 200) => res.writeHead(status, { 'Content-Type': 'text/html' }).end(body);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const json = (res: ServerResponse, body: unknown, status = 200, headers = {}) => res.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(body));

describe('CVE eşleştirme', () => {
  const source = (over: Partial<CveSource> = {}): CveSource => ({ cves: async () => [], aliases: async () => undefined, exploited: async () => new Set(), ...over });

  it('sürümü Server başlığından okur, belirsiz sürümü sormaz', () => {
    const list = products('Apache/2.4.49 (Unix) OpenSSL/1.0.2k PHP/7.4.3 nginx');
    expect(list.map((p) => p.cpe)).toEqual([
      'cpe:2.3:a:apache:http_server:2.4.49:*:*:*:*:*:*:*', 'cpe:2.3:a:php:php:7.4.3:*:*:*:*:*:*:*', 'cpe:2.3:a:openssl:openssl:1.0.2k:*:*:*:*:*:*:*',
    ]);
    expect(products('Apache/2 nginx cloudflare')).toEqual([]);
    expect(products('nginx/1.18.0 (Ubuntu)')[0].distro).toBe(true);
    expect(products('', '6.4')[0].cpe).toContain('wordpress:wordpress:6.4:');
  });

  it('gerçek saldırılarda kullanılan açığı öne alır ve kritik sayar', async () => {
    const { findings } = await matchCves(products('Apache/2.4.49'), source({
      cves: async () => [{ id: 'CVE-2021-1', score: 9.8 }, { id: 'CVE-2021-41773', score: 7.5 }, { id: 'CVE-2021-3' }, { id: 'CVE-2021-4', score: 5 }],
      exploited: async () => new Set(['CVE-2021-41773']),
    }));
    expect(findings[0].severity).toBe('kritik');
    expect(findings[0].items?.slice(0, 2)).toEqual(['CVE-2021-41773', 'CVE-2021-1']);
    expect(findings[0].evidence).toBe('CVE-2021-41773 (CVSS 7.5), CVE-2021-1 (CVSS 9.8), CVE-2021-4 (CVSS 5) ve 1 tane daha');
  });

  it('dağıtım paketinde sürüme bakıp kesin konuşmaz, servise ulaşamazsa temiz demez', async () => {
    const bad = { cves: async () => [{ id: 'CVE-2021-1', score: 9.8 }] };
    expect((await matchCves(products('nginx/1.18.0 (Ubuntu)'), source(bad))).findings[0].severity).toBe('orta');
    expect((await matchCves(products('nginx/1.18.0'), source(bad))).findings[0].severity).toBe('yuksek');
    expect((await matchCves(products('nginx/1.18.0'), source({ cves: async () => { throw new Error('ağ'); } }))).unclear).toBe(true);
  });

  it('puanı en yeni ölçüden, NVD’nin kendi değerinden alır', () => {
    const m = (type: string, baseScore: number) => ({ type, cvssData: { baseScore } });
    expect(scoreOf({ id: 'x', metrics: { cvssMetricV2: [m('Primary', 5)], cvssMetricV31: [m('Secondary', 9), m('Primary', 7.5)] } })).toBe(7.5);
    expect(scoreOf({ id: 'x' })).toBeUndefined();
  });
});

describe('Tercüman', () => {
  it('fazla konuşan API’nin bütün açıklarını bulur, değerleri rapora yazmaz', async () => {
    const spec = {
      openapi: '3.0.0', servers: [{ url: '/v1' }], security: [{ key: [] }],
      paths: { '/invoices': { get: {} }, '/invoices/{id}': { get: {} }, '/users/delete-all': { get: {} }, '/open': { get: { security: [] } }, '/closed': { get: {} } },
    };
    const { port, log } = await site(({ method, url, body }, res, req) => {
      const cors = { 'Access-Control-Allow-Origin': req.headers.origin ?? '', 'Access-Control-Allow-Credentials': 'true' };
      if (method === 'TRACE') return void res.end(`TRACE / HTTP/1.1\r\nX-BugCade: ${req.headers['x-bugcade']}`);
      if (url.pathname === '/') return html(res, '<script src="/app.js"></script>', 403);
      if (url.pathname === '/app.js') return void res.end('fetch("/api/members");fetch("/api/members/delete");fetch("/api/logout")');
      if (url.pathname === '/openapi.json') return json(res, spec);
      if (url.pathname === '/v1/invoices') return json(res, [{ id: 1 }]);
      if (url.pathname === '/graphql') return json(res, body.includes('__schema') ? { data: { __schema: { queryType: { name: 'Q' } } } } : {}, body ? 200 : 400);
      if (url.pathname === '/api/members') return json(res, { rows: [{ name: 'A', email: 'gizli@ornek.com', password_hash: 'cokgizli' }] }, 200, cors);
      if (url.pathname === '/wp-json/wp/v2/users') return json(res, [{ slug: 'cokgizliadmin' }]);
      if (url.pathname.startsWith('/api/bugcade-')) return void res.writeHead(500).end('Error: x\n    at handler (/srv/app/routes.js:12:5)');
      if (url.pathname === '/metrics') return void res.end('# HELP process_cpu x\n');
      return json(res, {}, url.pathname === '/v1/closed' ? 401 : 404);
    });
    const s = await scanApi({ host: 'localhost', port });
    expect(ids(s)).toEqual(['apiauth', 'apicors', 'apidata', 'apidocs', 'apierror', 'apitools', 'graphql', 'trace', 'wpusers']);
    expect(s.checks).toHaveLength(CHECK_COUNT.tercuman);
    expect(JSON.stringify(s)).not.toMatch(/gizli@|cokgizli/);
    expect(s.findings.find((f) => f.id === 'apiauth')?.items).toEqual(['/v1/invoices']);
    expect(s.findings.find((f) => f.id === 'apidata')?.severity).toBe('kritik');
    const asked = log.map((h) => h.url.pathname);
    expect(asked.filter((p) => /delete|logout|\{/.test(p))).toEqual([]);
    // Okuma dışında yalnızca GraphQL şema sorgusu gider.
    expect(log.filter((h) => h.method === 'POST').every((h) => h.body === '{"query":"{__schema{queryType{name}}}"}')).toBe(true);
  }, 20_000);

  it('her adrese aynı sayfayı dönen sitede yanılmaz, sınıra takılınca temiz demez', async () => {
    const spa = await site((_, res) => html(res, '<!doctype html><title>Mağaza</title><div id=app></div>'));
    const ok = await scanApi({ host: 'localhost', port: spa.port });
    expect(ids(ok)).toEqual([]);
    expect(ok.checks.every((c) => c.result === 'temiz')).toBe(true);
    const slow = await site(({ url }, res) => html(res, '', url.pathname === '/' ? 200 : 429));
    expect((await scanApi({ host: 'localhost', port: slow.port })).checks[0].result).toBe('belirsiz');
  }, 20_000);

  it('yardımcılar', () => {
    expect(privateFields({ data: [{ user: { email: 'a@b.co', phone: null }, iban: '****' }] })).toEqual(['email']);
    expect(lockedPaths({ servers: [{ url: 'https://baska.example/v1' }], security: [{ k: [] }], paths: { '/a': { get: {} } } }, 'https://a.example')).toEqual([]);
    expect(lockedPaths({ security: [{ k: [] }, {}], paths: { '/a': { get: {} } } }, 'https://a.example')).toEqual([]);
    expect(apiPaths(`a("/api/items"),b('/api/items/'+id),c("/api/user/remove"),d("/api/logo.png")`)).toEqual(['/api/items', '/api/items/']);
  });
});

describe('Simyacı', () => {
  const HOME = `<a href="/list?id=7&amp;sort=ad">Liste</a><a href="/go?next=/hesap">Git</a><a href="/logout?x=1">Çık</a><a href="/item/delete?id=3">Sil</a><a href="https://baska.example/?q=1">Dış</a>
    <form action="/search"><input name="q"></form><form method="post" action="/yorum"><input name="metin"></form>
    <form method="get" action="/giris"><input name="u"><input type="password" name="p"></form>`;

  it('bütün enjeksiyon türlerini bulur, işlem yapan adreslere dokunmaz', async () => {
    const { port, log } = await site(({ url }, res) => {
      const q = (k: string) => url.searchParams.get(k) ?? '';
      if (url.pathname === '/') return html(res, HOME);
      if (url.pathname === '/search') return html(res, `<p>${q('q').replace('{{1291*3}}', '3873')}</p>`);
      if (url.pathname === '/go') {
        const [to, extra] = q('next').split('\r\n');
        if (extra) res.setHeader('X-BugCade', extra.split(': ')[1]);
        return void res.writeHead(302, { Location: to.replace(/[^\x20-\x7e]/g, '') || '/' }).end();
      }
      if (url.pathname === '/list') {
        if (q('sort').endsWith("'")) return html(res, 'Error\n at run (/srv/app/list.js:4:2)', 500);
        // id sayı olarak sorguya karışıyor: koşul doğruysa satır döner.
        const m = /^7(?:'? AND '?(\d+)'?='?(\d+))?$/.exec(q('id'));
        return html(res, m && m[1] === m[2] ? `<li>Ürün</li><!-- ${Math.random()} -->` : '<p>Kayıt yok</p>');
      }
      return html(res, 'yok', 404);
    });
    const s = await scanInjection({ host: 'localhost', port });
    expect(ids(s)).toEqual(['crlf', 'errors', 'loginform', 'redirect', 'sqlbool', 'ssti', 'xss']);
    expect(s.checks).toHaveLength(CHECK_COUNT.simyaci);
    expect(s.findings.find((f) => f.id === 'sqlbool')?.items).toEqual(['/list?id']);
    expect(log.every((h) => h.method === 'GET')).toBe(true);
    expect(log.filter((h) => ['/logout', '/item/delete', '/yorum', '/giris'].includes(h.url.pathname))).toEqual([]);
    // Veri çeken, değiştiren ya da bekleten hiçbir deneme gitmez.
    expect(log.filter((h) => /\bOR\b|UNION|SLEEP|WAITFOR|DROP|;|--/.test(decodeURIComponent(h.url.search)))).toEqual([]);
  }, 30_000);

  it('veritabanı hatasını tanır', async () => {
    const { port } = await site(({ url }, res) => html(res, url.pathname === '/' ? '<a href="/u?id=1">a</a>'
      : url.searchParams.get('id')?.includes("'") ? 'You have an error in your SQL syntax; check the manual' : 'tamam'));
    const s = await scanInjection({ host: 'localhost', port });
    expect(ids(s)).toEqual(['sqlerror']);
    expect(s.findings[0].severity).toBe('kritik');
  }, 20_000);

  it('girdiyi güvenle gösteren, içeriği sürekli değişen sitede yanılmaz', async () => {
    const { port } = await site(({ url }, res) => html(res, url.pathname === '/' ? HOME.replace('method="get" action="/giris"', 'method="post" action="/giris"')
      : `<p title="${esc(url.searchParams.get('q') ?? '')}">${esc(url.search)} aranan: ${esc(url.searchParams.get('q') ?? url.searchParams.get('id') ?? '')}</p><i>${Math.random()}</i>`));
    const s = await scanInjection({ host: 'localhost', port });
    expect(ids(s)).toEqual([]);
    expect(s.checks.every((c) => c.result === 'temiz')).toBe(true);
  }, 30_000);

  it('denenecek adres yoksa ya da güvenlik duvarı keserse temiz demez', async () => {
    const bare = await site((_, res) => html(res, '<h1>Merhaba</h1>'));
    const s = await scanInjection({ host: 'localhost', port: bare.port });
    expect(s.checks.slice(0, 7).every((c) => c.result === 'yok' && c.why?.includes('parametreli adres yok'))).toBe(true);
    expect(s.checks[7].result).toBe('temiz');
    const waf = await site(({ url }, res) => html(res, '<a href="/u?id=1">a</a>', /%27|%7B/.test(url.search) ? 403 : 200));
    const cut = Object.fromEntries((await scanInjection({ host: 'localhost', port: waf.port })).checks.map((c) => [c.name, c]));
    expect(cut['Yansıyan XSS']).toMatchObject({ result: 'belirsiz', why: expect.stringContaining('denemeleri engelledi') });
    // Kesilen deneme başka kontrolün sonucunu bozmaz.
    expect(cut['Başlık enjeksiyonu'].result).toBe('temiz');
    expect(cut['Açık yönlendirme'].result).toBe('yok');
    const busy = await site(({ url }, res) => html(res, '<a href="/u?id=1">a</a>', url.search.length > 6 ? 429 : 200));
    await scanInjection({ host: 'localhost', port: busy.port });
    expect(busy.log.filter((h) => h.url.search.length > 6)).toHaveLength(1);
  }, 30_000);

  it('parametreleri site haritasında, betikte, arama adresinde ve kullanıcının yazdığında bulur', async () => {
    const items = async (pages: Record<string, string>, home = '<div id=app></div>', addresses?: string[]) => {
      const { port, log } = await site(({ url }, res) => (url.pathname === '/' ? html(res, home)
        : url.pathname === '/sitemap.xml' && !pages['/sitemap.xml'] ? html(res, '', 404)
          : pages[url.pathname] !== undefined ? html(res, pages[url.pathname].replace('%', url.searchParams.get('q') ?? '')) : html(res, '', 404)));
      const s = await scanInjection({ host: 'localhost', port, addresses });
      return { found: s.findings.find((f) => f.id === 'xss')?.items, log };
    };
    expect((await items({ '/sitemap.xml': '<loc>https://www.localhost/liste?q=1</loc>', '/liste': '%' })).found).toEqual(['/liste?q']);
    expect((await items({ '/a.js': 'fetch(`/api/bul?q=${x}`);fetch("/api/delete?q=1")', '/api/bul': '%', '/api/delete': '%' }, '<script src="/a.js"></script>')).found).toEqual(['/api/bul?q']);
    expect((await items({ '/arama': '%' })).found).toEqual(['/arama?q']);
    expect((await items({ '/ozel': '%' }, undefined, ['ozel?q=1'])).found).toEqual(['/ozel?q']);
  }, 40_000);

  it('açılmayan ya da yanıtsız adresi temiz saymaz', async () => {
    const { port } = await site(({ url }, res) => html(res, '<a href="/u?id=1">a</a>', url.pathname === '/u' ? 500 : 200));
    expect((await scanInjection({ host: 'localhost', port })).checks[0]).toMatchObject({ result: 'belirsiz', why: expect.stringContaining('normal istekte de açılmadı') });
    expect(verdict({ ok: 3, engel: 0, kayip: 1, oynak: 0 }).result).toBe('belirsiz');
    expect(verdict({ ok: 3, engel: 0, kayip: 0, oynak: 0 })).toEqual({ result: 'temiz' });
  }, 20_000);

  it('kullanıcının yazdığı uygunsuz adresi geri çevirir', () => {
    const base = new URL('https://www.a.example/');
    for (const bad of ['https://b.example/?q=1', '/arama', '/urun/sil?id=1', '/logout?x=1']) expect(() => chosenParams([bad], base)).toThrow();
    expect(chosenParams(['http://a.example/ara?q='], base)).toEqual([{ path: '/ara', name: 'q', value: 'deneme', rest: [] }]);
    expect(scriptParams('go("https://b.example/x?q=1")', base)).toEqual([]);
  });

  it('yardımcılar', () => {
    const base = new URL('https://a.example/');
    expect(harvest('<form><input name="action" value="delete"><input name="id"></form>', base).params).toEqual([]);
    expect(harvest('<a href="/a?utm_source=x&csrf_token=1&k=2">', base).params.map((p) => p.name)).toEqual(['k']);
    expect(reflects(`<input value="bc1"'">`, 'bc1')).toBe(true);
    expect(reflects(`<p>bc1"'&lt;bc1&gt;</p>`, 'bc1')).toBe(false);
    expect(reflects(`<script>var a = "bc1"'"</script>`, 'bc1')).toBe(true);
    expect(passwordForm('<form method=post action="http://a.example/x"><input type="password"></form>', base)).toContain('http://');
    expect(passwordForm('<form><input type="password"></form>', base)).toBeUndefined();
    expect(['/api/users', '/urunler', '/categories'].some((p) => RISKY.test(p))).toBe(false);
  });
});
