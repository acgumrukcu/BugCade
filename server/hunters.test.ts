import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHECK_COUNT, type Scan } from '../src/data/scan.ts';
import { HUNTS, scanFiles } from './files.ts';
import { dkimBits, dsAnswer, dsQuery, scanMail, type Dns } from './mail.ts';
import { libFromSource, libFromUrl, scanOutdated, type VersionSource } from './outdated.ts';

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
const site = (handler: (req: IncomingMessage, res: ServerResponse) => void) =>
  new Promise<number>((ok) => {
    const s = createServer(cert, handler).listen(0, '127.0.0.1', () => ok((s.address() as AddressInfo).port));
    servers.push(s);
  });

describe('Ulak', () => {
  const key = (bytes: number) => `v=DKIM1; k=rsa; p=${Buffer.alloc(bytes, 7).toString('base64')}`;
  const dns = (txt: Record<string, string[]>, mx = true, extra: Partial<Dns> = {}): Dns => ({
    txt: async (n) => txt[n] ?? [], mx: async () => (mx ? ['mx.a.example'] : []), caa: async () => 0, ds: async () => false, ...extra,
  });

  it('kayıtları tam alan adında bulgu üretmez', async () => {
    const s = await scanMail({ host: 'www.magaza.com', dns: dns({
      'magaza.com': ['v=spf1 include:_spf.a.example ~all', 'baska'], '_dmarc.magaza.com': ['v=DMARC1; p=reject'],
      'google._domainkey.magaza.com': [key(294)], '_mta-sts.magaza.com': ['v=STSv1; id=1'],
    }, true, { caa: async () => 1, ds: async () => true }) });
    expect(ids(s)).toEqual([]);
    expect(s.checks).toHaveLength(CHECK_COUNT.ulak);
    expect(s.checks.every((c) => c.result === 'temiz')).toBe(true);
  });

  it('eksik ve gevşek kayıtları bulur', async () => {
    expect(ids(await scanMail({ host: 'a.com', dns: dns({}) }))).toEqual(['caa', 'dmarc', 'dnssec', 'mtasts', 'spf']);
    const s = await scanMail({ host: 'a.com', dns: dns({ 'a.com': ['v=spf1 +all'], '_dmarc.a.com': ['v=DMARC1;p=none; sp=reject'], 's1._domainkey.a.com': [key(162)] }) });
    expect(s.findings.find((f) => f.id === 'spf')?.severity).toBe('yuksek');
    expect(s.findings.find((f) => f.id === 'dmarc')?.title).toBe('DMARC yalnızca izliyor');
    expect(s.findings.find((f) => f.id === 'dkim')?.evidence).toBe('s1: 1024 bit');
  });

  it('alt alan adında üst alanın DMARC kuralını kullanır, DNS hatasını eksik saymaz', async () => {
    const s = await scanMail({ host: 'app.a.com', dns: dns({ '_dmarc.a.com': ['v=DMARC1; p=none; sp=reject'] }, false, { caa: async () => { throw new Error('SERVFAIL'); } }) });
    expect(ids(s)).toEqual(['dnssec', 'spf']);
    expect(s.checks.find((c) => c.name.includes('CAA'))?.result).toBe('belirsiz');
  });

  it('com.tr uzantısının kaydını sitenin kaydı sanmaz', async () => {
    const s = await scanMail({ host: 'magaza.com.tr', dns: dns({}, true, { ds: async (n) => n === 'com.tr', caa: async (n) => (n === 'com.tr' ? 1 : 0) }) });
    expect(ids(s)).toEqual(expect.arrayContaining(['caa', 'dnssec']));
  });

  it('DS yanıtını çözer', () => {
    const q = dsQuery('a.com', 0x1234);
    const reply = (answers: Buffer, count: number, rcode = 0) => {
      const head = Buffer.from(q);
      head[2] = 0x81;
      head[3] = 0x80 | rcode;
      head[7] = count;
      return Buffer.concat([head, answers]);
    };
    const record = (type: number) => Buffer.from([0xc0, 12, 0, type, 0, 1, 0, 0, 0, 60, 0, 2, 1, 1]);
    expect(dsAnswer(reply(record(43), 1), 0x1234, q.length)).toBe(true);
    expect(dsAnswer(reply(Buffer.concat([record(5), record(43)]), 2), 0x1234, q.length)).toBe(true);
    expect(dsAnswer(reply(Buffer.alloc(0), 0), 0x1234, q.length)).toBe(false);
    expect(dsAnswer(reply(Buffer.alloc(0), 0, 2), 0x1234, q.length)).toBeUndefined();
    expect(dkimBits('v=DKIM1; k=ed25519; p=AAAA')).toBeUndefined();
  });
});

describe('Hazine Avcısı', () => {
  it('açıkta kalan her dosya türünü tanır, içeriği rapora yazmaz', async () => {
    const files: Record<string, string> = {
      '/.env': '# ayar\nDB_PASSWORD=cokgizli\n', '/.git/HEAD': 'ref: refs/heads/main\n', '/dump.sql': '-- MySQL dump 10.13\nINSERT INTO x',
      '/backup.zip': 'PK\x03\x04aaaa', '/wp-config.php.bak': "<?php define('DB_PASSWORD','cokgizli');", '/.htpasswd': 'admin:$apr1$cokgizli$x\n',
      '/info.php': '<title>PHP 8.2 - phpinfo()</title>', '/server-status': '<h1>Apache Server Status for a</h1>',
      '/uploads/': '<html><title>Index of /uploads</title>', '/.vscode/sftp.json': '{ "host": "a", "password": "cokgizli" }',
    };
    const port = await site((q, r) => r.writeHead(files[q.url!] || q.url === '/' ? 200 : 404).end(files[q.url!] ?? '', 'latin1'));
    const s = await scanFiles({ host: 'localhost', port });
    expect(ids(s)).toEqual(HUNTS.map((h) => h.finding.id).sort());
    expect(s.checks).toHaveLength(CHECK_COUNT.hazine);
    expect(JSON.stringify(s)).not.toContain('cokgizli');
  });

  it('her adrese aynı sayfayı dönen sitede yanılmaz', async () => {
    const page = '<!doctype html><html><head><title>Mağaza</title></head><body>CREATE TABLE A=1 MySQL dump</body></html>';
    const s = await scanFiles({ host: 'localhost', port: await site((_, r) => r.end(page)) });
    expect(ids(s)).toEqual([]);
  });

  it('istek sınırına takılınca temiz demez', async () => {
    const s = await scanFiles({ host: 'localhost', port: await site((q, r) => r.writeHead(q.url === '/' ? 200 : 429).end()) });
    expect(s.checks.every((c) => c.result === 'belirsiz')).toBe(true);
  });
});

describe('Antikacı', () => {
  const source = (over: Partial<VersionSource> = {}): VersionSource => ({
    advisories: async (libs) => Object.fromEntries(Object.keys(libs).filter((k) => k === 'jquery').map((k) => [k, [
      { severity: 'moderate', url: 'https://github.com/advisories/GHSA-aaaa' }, { severity: 'low', url: 'https://github.com/advisories/GHSA-bbbb' }]])),
    wordpress: async (v) => (v === '5.0' ? 'insecure' : 'latest'),
    cves: async (cpe) => (cpe.includes(':1.0.2k:') ? [{ id: 'CVE-2020-1971', score: 5.9 }] : []), aliases: async (g) => (g === 'GHSA-aaaa' ? 'CVE-2020-11022' : undefined), exploited: async () => new Set(), ...over,
  });

  it('kütüphane sürümünü adresten ve dosya başından okur', () => {
    const url = (u: string) => { const l = libFromUrl(u); return l && `${l.npm} ${l.version}`; };
    expect(url('/npm/bootstrap@4.1.0/dist/js/bootstrap.min.js')).toBe('bootstrap 4.1.0');
    expect(url('/ajax/libs/jqueryui/1.12.1/jquery-ui.min.js')).toBe('jquery-ui 1.12.1');
    expect(url('/js/jquery-3.4.1.slim.min.js')).toBe('jquery 3.4.1');
    expect(url('/wp-includes/js/jquery/jquery.min.js?ver=3.7.1')).toBe('jquery 3.7.1');
    expect(url('/js/jquery-migrate.min.js?ver=3.4.1')).toBeUndefined();
    expect(url('/js/app.js?v=1.2.3')).toBeUndefined();
    expect(url('/js/vue@3.0.0-beta.1/x.js')).toBeUndefined();
    expect(libFromSource('/*! jQuery v1.12.4 | (c) */')).toEqual({ npm: 'jquery', version: '1.12.4' });
    expect(libFromSource('/*! jQuery UI - v1.12.1 - 2016 */')?.npm).toBe('jquery-ui');
  });

  it('eski yazılımları bulur, dış servise yalnızca kütüphane adı ve sürüm gönderir', async () => {
    const port = await site((q, r) => {
      if (q.url === '/lib.js') return void r.end('/*! jQuery v1.12.4 */');
      r.writeHead(200, { Server: 'Apache/2.4 OpenSSL/1.0.2k PHP/7.4.3' })
        .end('<meta content="WordPress 5.0" name="generator"><script src="/lib.js"></script><script src="https://cdn.example/npm/axios@1.7.0/a.js"></script>');
    });
    let sent: unknown;
    const s = await scanOutdated({ host: 'localhost', port, versions: source({ advisories: (libs) => { sent = libs; return source().advisories(libs); } }) });
    expect(ids(s)).toEqual(['cve-openssl', 'lib-jquery', 'openssl', 'php', 'wordpress']);
    expect(sent).toEqual({ jquery: ['1.12.4'], axios: ['1.7.0'] });
    expect(s.findings.find((f) => f.id === 'lib-jquery')?.severity).toBe('orta');
    expect(s.findings.find((f) => f.id === 'lib-jquery')).toMatchObject({ evidence: 'CVE-2020-11022, GHSA-bbbb' });
    expect(s.checks).toHaveLength(CHECK_COUNT.antikaci);
  });

  it('eski IIS ve Drupal’ı bulur, güncel sürümlere dokunmaz', async () => {
    const run = async (server: string, gen: string) => ids(await scanOutdated({ host: 'localhost', versions: source(),
      port: await site((_, r) => r.writeHead(200, { Server: server }).end(`<meta name="generator" content="${gen}">`)) }));
    expect(await run('Microsoft-IIS/8.5', 'Drupal 7 (http://drupal.org)')).toEqual(['cms', 'iis']);
    expect(await run('Microsoft-IIS/10.0 PHP/8.3.1 OpenSSL/3.0.2', 'Drupal 11 (https://www.drupal.org)')).toEqual([]);
    expect(await run('nginx', 'Joomla! - Open Source Content Management')).toEqual([]);
  });

  it('uyarı listesine ulaşılamazsa temiz demez', async () => {
    const port = await site((_, r) => r.end('<script src="/jquery-1.12.4.min.js"></script>'));
    const s = await scanOutdated({ host: 'localhost', port, versions: source({ advisories: async () => { throw new Error('ağ yok'); } }) });
    expect(s.checks[0].result).toBe('belirsiz');
  });
});
