import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer as createHttp, type Server as HttpServer } from 'node:http';
import { createServer as createHttps } from 'node:https';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHECK_COUNT, type Scan, type ScanMessage } from '../src/data/scan.ts';
import { createApi } from './api.ts';
import { clientHello, parseReply, SUITES, VERSION } from './hello.ts';
import { isOwned, normalizeHost, recordFor } from './ownership.ts';
import { ScanError } from './collect.ts';
import { mixedContent, scanHeaders, weakCsp } from './headers.ts';
import { scanPorts, SERVICES } from './ports.ts';
import { certificateFindings, readPeer, scanHost } from './scanner.ts';

const dir = mkdtempSync(join(tmpdir(), 'bugcade-'));
const children: ChildProcess[] = [];
const servers: { close(): unknown }[] = [];
const listen = (s: Server | HttpServer) =>
  new Promise<number>((ok) => s.listen(0, '127.0.0.1', () => { servers.push(s); ok((s.address() as AddressInfo).port); }));
const freePort = async () => {
  const s = createServer();
  const port = await new Promise<number>((ok) => s.listen(0, '127.0.0.1', () => ok((s.address() as AddressInfo).port)));
  await new Promise((ok) => s.close(ok));
  return port;
};
const ids = (s: Scan) => s.findings.map((f) => f.id).sort();

function makeCert(name: string, args: string[], san = 'DNS:localhost') {
  const [key, crt] = [join(dir, `${name}.key`), join(dir, `${name}.crt`)];
  execFileSync('openssl', ['req', '-x509', '-nodes', '-keyout', key, '-out', crt, '-subj', '/CN=test', '-addext', `subjectAltName=${san}`, ...args], { stdio: 'ignore' });
  return ['-key', key, '-cert', crt];
}
async function openssl(args: string[]): Promise<number> {
  const port = await freePort();
  const p = spawn('openssl', ['s_server', '-accept', `127.0.0.1:${port}`, '-quiet', ...args], { stdio: 'ignore' });
  children.push(p);
  await new Promise((ok) => setTimeout(ok, 400));
  return port;
}
/** Verilen paketlerden birini seçip ServerHello dönen sahte sunucu: OpenSSL'in artık bilmediği şifreler için. */
const fakeServer = (suites: number[], version: number) =>
  listen(createServer((s) => {
    s.on('error', () => {});
    s.once('data', (d) => {
      const at = 44 + d[43];
      const offered = Array.from({ length: d.readUInt16BE(at) / 2 }, (_, i) => d.readUInt16BE(at + 2 + i * 2));
      const pick = suites.find((x) => offered.includes(x));
      if (!pick || d.readUInt16BE(9) < version) return s.end(Buffer.from([21, 3, 1, 0, 2, 2, 40]));
      const body = Buffer.concat([Buffer.from([version >> 8, version & 255]), Buffer.alloc(32, 7), Buffer.from([0, pick >> 8, pick & 255, 0])]);
      const hs = Buffer.concat([Buffer.from([2, 0, 0, body.length]), body]);
      const rec = Buffer.concat([Buffer.from([22, 3, 1, 0, hs.length]), hs]);
      // Parça parça gelen yanıt da çözülebilmeli
      s.write(rec.subarray(0, 9));
      setTimeout(() => s.end(rec.subarray(9)), 20);
    });
  }));

let redirecting = 0;
let plain = 0;
beforeAll(async () => {
  redirecting = await listen(createHttp((_, res) => res.writeHead(301, { Location: 'https://localhost/' }).end()));
  plain = await listen(createHttp((_, res) => res.end('merhaba')));
});
afterAll(() => {
  children.forEach((c) => c.kill());
  servers.forEach((s) => s.close());
});

describe('tarama motoru', () => {
  it('güncel ayarlı sunucuda yalnızca tanınmayan test sertifikasını bulur', async () => {
    const port = await openssl(makeCert('iyi', ['-newkey', 'rsa:2048', '-days', '90']));
    const scan = await scanHost({ host: 'localhost', port, httpPort: redirecting });
    expect(ids(scan)).toEqual(['untrusted']);
    expect(scan.checks.filter((c) => c.result === 'belirsiz')).toEqual([]);
    expect(scan.checks).toHaveLength(CHECK_COUNT.sovalye);
  });

  it('eski protokolü, kısa anahtarı, yanlış adı, yaklaşan bitişi ve düz HTTP’yi bulur', async () => {
    const cert = makeCert('kotu', ['-newkey', 'rsa:1024', '-days', '5'], 'DNS:baska.example');
    const port = await openssl([...cert, '-no_tls1_3', '-cipher', 'AES128-SHA:AES256-SHA:@SECLEVEL=0']);
    const scan = await scanHost({ host: 'localhost', port, httpPort: plain });
    expect(ids(scan)).toEqual(['expiring', 'hostname', 'nofs', 'notls13', 'plainhttp', 'tls1x', 'untrusted', 'weakcert']);
    expect(scan.findings[0].severity).toBe('kritik');
    expect(scan.findings.find((f) => f.id === 'tls1x')?.title).toBe('TLS 1.0 ve TLS 1.1 hâlâ açık');
  });

  it('süresi dolmuş sertifikayı bulur', async () => {
    const port = await openssl(makeCert('eski', ['-newkey', 'rsa:2048', '-days', '20']));
    const peer = await readPeer('localhost', port);
    const at = (days: number) => certificateFindings('localhost', peer, new Date(Date.now() + days * 86_400_000)).sure.map((f) => f.id);
    expect([at(0), at(10), at(21), at(-2)]).toEqual([[], ['expiring'], ['expired'], ['expired']]);
  });

  it('ara sertifikası gönderilmeyen zinciri ayırt eder', async () => {
    const [, caKey, , caCrt] = makeCert('ca', ['-newkey', 'rsa:2048', '-days', '90']);
    const leaf = makeCert('yaprak', ['-newkey', 'rsa:2048', '-days', '90', '-CA', caCrt, '-CAkey', caKey, '-subj', '/CN=yaprak']);
    const scan = await scanHost({ host: 'localhost', port: await openssl(leaf), httpPort: redirecting });
    expect(ids(scan)).toEqual(['chain']);
  });

  it('SSL 3.0, 3DES, RC4 ve şifresiz paketleri bulur', async () => {
    const port = await fakeServer([SUITES.tripleDes[0], SUITES.rc4[0], SUITES.broken[0]], VERSION.ssl3);
    const scan = await scanHost({ host: 'localhost', port, httpPort: redirecting });
    expect(ids(scan)).toEqual(expect.arrayContaining(['ssl3', 'sweet32', 'rc4', 'nullcipher']));
    expect(scan.checks.find((c) => c.name === 'Sertifika süresi')?.result).toBe('belirsiz');
  });

  it('kapalı portta anlaşılır hata verir', async () => {
    await expect(scanHost({ host: 'localhost', port: await freePort() })).rejects.toBeInstanceOf(ScanError);
  });

  it('bozuk yanıtta çökmez', () => {
    expect(parseReply(Buffer.from([22, 3, 1]))).toBeUndefined();
    expect(parseReply(Buffer.from('HTTP/1.1 400 Bad Request'))?.kind).toBe('belirsiz');
    expect(parseReply(Buffer.from([22, 3, 1, 0, 6, 2, 0, 0, 2, 3, 3]))?.kind).toBe('belirsiz');
    expect(clientHello('a.example', VERSION.tls13, SUITES.tls13)[0]).toBe(22);
  });
});

describe('güvenlik başlıkları', () => {
  type Headers = Record<string, string | string[]>;
  let cert: { key: Buffer; cert: Buffer };
  beforeAll(() => {
    const [, key, , crt] = makeCert('web', ['-newkey', 'rsa:2048', '-days', '90']);
    cert = { key: readFileSync(key), cert: readFileSync(crt) };
  });
  const site = (headers: Headers, body = '', status = 200) =>
    listen(createHttps(cert, (_, res) => res.writeHead(status, headers).end(body)));
  const scan = async (port: number) => scanHeaders({ host: 'localhost', port });

  it('sıkı ayarlı sitede bulgu üretmez', async () => {
    const s = await scan(await site({
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; frame-ancestors 'self'", Server: 'nginx',
      'Access-Control-Allow-Origin': '*', 'Set-Cookie': ['sid=1; Secure; HttpOnly', 'csrftoken=2; Secure'],
    }, '<script src="https://a.example/x.js"></script><a href="http://b.example">b</a>'));
    expect(ids(s)).toEqual([]);
    expect(s.checks).toHaveLength(CHECK_COUNT.kalkan);
  });

  it('gevşek sitede bütün eksikleri bulur', async () => {
    const s = await scan(await listen(createHttps(cert, (q, res) => res.writeHead(200, {
      'X-Powered-By': 'PHP/7.4.3', 'Referrer-Policy': 'unsafe-url', 'Set-Cookie': 'PHPSESSID=1; path=/',
      'Access-Control-Allow-Origin': q.headers.origin!, 'Access-Control-Allow-Credentials': 'true',
    }).end('<script async src="http://a.example/x.js"></script>'))));
    expect(ids(s)).toEqual(['cookiehttponly', 'cookiesecure', 'cors', 'csp', 'frame', 'hsts', 'mixed', 'nosniff', 'referrer', 'version']);
  });

  it('başka alan adına yönlenince ve engellenince durur', async () => {
    await expect(scan(await site({ Location: 'https://baska.example/' }, '', 302))).rejects.toThrow('baska.example');
    await expect(scan(await site({}, '', 403))).rejects.toThrow('403');
  });

  it('CSP ve şifresiz içerik ayrımları', () => {
    expect(weakCsp("script-src 'self' 'unsafe-inline'")).toBeTruthy();
    expect(weakCsp("script-src 'nonce-abc' 'unsafe-inline' 'strict-dynamic' https:")).toBeUndefined();
    expect(weakCsp("frame-ancestors 'none'")).toBeTruthy();
    expect(mixedContent('<!-- <script src="http://a/x.js"> --><img src="http://a/y.png">')).toBeUndefined();
    expect(mixedContent('<link rel="stylesheet" href="http://a/x.css">')).toBe('http://a/x.css');
  });
});

describe('açık portlar', () => {
  const service = (reply: (text: string) => string) =>
    listen(createServer((s) => {
      s.on('error', () => {});
      s.on('data', (d) => s.end(reply(d.toString())));
    }));

  it('açık servisleri bulur, kimlik sorulup sorulmadığını ayırt eder', async () => {
    const open: Record<number, number> = {
      22: await service(() => ''), 3306: await service(() => ''), 5432: await service(() => ''),
      6379: await service((t) => (t.startsWith('PING') ? '+PONG\r\n' : '')),
      9200: await service(() => 'HTTP/1.0 401 Unauthorized\r\n\r\n'),
    };
    const closed = await freePort();
    const s = await scanPorts({ host: 'localhost', mapPort: (p) => open[p] ?? closed });
    expect(ids(s)).toEqual(['elastic', 'redis', 'sqldb', 'ssh']);
    expect(s.findings[0]).toMatchObject({ id: 'redis', severity: 'kritik' });
    expect(s.findings.find((f) => f.id === 'elastic')?.severity).toBe('yuksek');
    expect(s.findings.find((f) => f.id === 'sqldb')?.evidence).toBe('3306/tcp (MySQL), 5432/tcp (PostgreSQL) açık');
    expect(s.checks).toHaveLength(CHECK_COUNT.kapi);
    expect(SERVICES).toHaveLength(CHECK_COUNT.kapi);
  });

  it('her portu açık gösteren ağda yanıltıcı sonuç vermez', async () => {
    const port = await service(() => '');
    await expect(scanPorts({ host: 'localhost', mapPort: () => port })).rejects.toBeInstanceOf(ScanError);
  });
});

describe('sahiplik', () => {
  it('adresi sadeleştirir, alan adı olmayanı reddeder', () => {
    expect(normalizeHost(' https://Magaza.com:8443/sepet?x=1 ')).toBe('magaza.com');
    expect(normalizeHost('çiçek.com')).toMatch(/^xn--.+\.com$/);
    for (const bad of ['localhost', '127.0.0.1', '[::1]', '10.0.0.1', '', 'a b.com', '-x.com', null, {}]) expect(normalizeHost(bad)).toBeUndefined();
  });

  it('yalnızca doğru kodla ve kendi alt alan adlarında geçer', async () => {
    const rec = recordFor('magaza.com', 's1');
    const dns = (values: Record<string, string>) => async (n: string) => (values[n] ? [values[n]] : []);
    const good = dns({ [rec.name]: rec.value });
    expect(await isOwned('magaza.com', 's1', good)).toBe(true);
    expect(await isOwned('www.magaza.com', 's1', good)).toBe(true);
    expect(await isOwned('api.magaza.com', 's1', good)).toBe(true);
    expect(await isOwned('magaza.com', 'baska', good)).toBe(false);
    expect(await isOwned('kotumagaza.com', 's1', good)).toBe(false);
    expect(await isOwned('kurban.com', 's1', dns({ '_bugcade.kurban.com': rec.value }))).toBe(false);
  });

  it('API doğrulanmamış alanı taramaz, doğrulanmışı adım adım tarar', async () => {
    const port = await openssl(makeCert('api', ['-newkey', 'rsa:2048', '-days', '90']));
    const zone: Record<string, string[]> = {};
    const api = createApi({ dir: join(dir, 'api'), lookup: async (n) => zone[n] ?? [], target: () => ({ host: 'localhost', port, httpPort: redirecting }) });
    const base = `http://127.0.0.1:${await listen(createHttp((q, s) => void api(q, s)))}`;
    const post = (path: string, domain: string, headers = {}) =>
      fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ domain, stage: 'sovalye' }) });
    expect((await post('/api/tara', 'magaza.com')).status).toBe(403);
    const { record, owned } = await (await post('/api/dogrula', 'magaza.com')).json();
    expect(owned).toBe(false);
    zone[record.name] = [record.value];
    expect((await post('/api/tara', 'magaza.com', { Origin: 'https://kotu.example' })).status).toBe(403);
    const lines = (await (await post('/api/tara', 'magaza.com')).text()).trim().split('\n').map((l) => JSON.parse(l) as ScanMessage);
    expect(lines.filter((l) => l.type === 'adim')).toHaveLength(12);
    expect(lines.at(-1)).toMatchObject({ type: 'sonuc', scan: { target: 'magaza.com', real: true } });
    expect((await (await fetch(`${base}/api/durum`)).json()).domains).toEqual(['magaza.com']);
  });
});
