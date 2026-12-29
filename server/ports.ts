/**
 * Kapı Avcısı: bilinen servis portlarının dışarıdan açık olup olmadığına bakar.
 * Parola denemez. Dört serviste kimlik sorulup sorulmadığını anlamak için
 * yalnızca sürüm ya da yoklama komutu gönderir, veri okumaz ve değiştirmez.
 */
import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { connect } from 'node:net';
import { bySeverity, type Check, type Finding, type Scan } from '../src/data/scan.ts';
import { collector, ScanError, type OnCheck, type Target } from './collect.ts';

type State = 'acik' | 'kapali' | 'sessiz';

function knock(ip: string, port: number): Promise<State> {
  return new Promise((resolve) => {
    const s = connect({ host: ip, port });
    const done = (state: State) => {
      s.destroy();
      resolve(state);
    };
    s.setTimeout(2500, () => done('sessiz'));
    s.on('connect', () => done('acik'));
    s.on('error', (e: NodeJS.ErrnoException) => done(e.code === 'ECONNREFUSED' ? 'kapali' : 'sessiz'));
  });
}

/** Tek bir zararsız satır gönderip ilk yanıtı okur. */
function say(ip: string, port: number, text: string): Promise<string> {
  return new Promise((resolve) => {
    let got = '';
    const s = connect({ host: ip, port }, () => s.write(text));
    const done = () => {
      s.destroy();
      resolve(got);
    };
    s.setTimeout(2500, done);
    s.on('data', (d) => {
      got += d.toString('latin1');
      if (got.length > 200) done();
    });
    s.on('error', done);
    s.on('close', done);
  });
}

/** CDN'ler kendi portlarını açık tutar; o portlar sitenin sunucusunu göstermez. */
function behindCdn(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = get({ host, port, path: '/', timeout: 5000, rejectUnauthorized: false, headers: { 'User-Agent': 'BugCade' } }, (res) => {
      const h = res.headers;
      res.destroy();
      resolve(!!(h['cf-ray'] || h['x-amz-cf-id'] || h['x-served-by'] || h['x-akamai-transformed']) || /cloudflare|akamai|cloudfront/i.test(String(h.server ?? '')));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

interface Service {
  check: string;
  ports: Record<number, string>;
  finding: Omit<Finding, 'evidence'>;
  /** Servis kimlik sormadan yanıt verirse bulgu kritik olur. */
  probe?: { send: string; open: RegExp; title: string; summary: string };
}

const HTTP = (path: string) => `GET ${path} HTTP/1.0\r\nHost: localhost\r\n\r\n`;
const CLOSE = 'Portu güvenlik duvarında kapat, yalnızca kendi sunucularına aç.';

export const SERVICES: Service[] = [
  { check: 'FTP', ports: { 21: 'FTP' }, finding: {
    id: 'ftp', creature: 'marti', creatureName: 'Geveze Martı', severity: 'orta', title: 'FTP açık',
    summary: 'FTP parolaları ve dosyaları şifresiz taşıyabilir.', fix: 'FTP’yi kapat, SFTP kullan.' } },
  { check: 'SSH', ports: { 22: 'SSH' }, finding: {
    id: 'ssh', creature: 'yengec', creatureName: 'Kıskaç Yengeç', severity: 'dusuk', title: 'SSH herkese açık',
    summary: 'SSH girişi internetteki parola deneme botlarına açık duruyor.', fix: 'SSH’yi kendi IP’lerine ya da VPN’e sınırla, parola girişini kapatıp anahtar kullan.' } },
  { check: 'Telnet', ports: { 23: 'Telnet' }, finding: {
    id: 'telnet', creature: 'marti', creatureName: 'Bağıran Martı', severity: 'yuksek', title: 'Telnet açık',
    summary: 'Telnet, parola dahil her şeyi şifresiz taşır.', fix: 'Telnet’i kapat, SSH kullan.' } },
  { check: 'Windows dosya paylaşımı', ports: { 445: 'SMB' }, finding: {
    id: 'smb', creature: 'korsan', creatureName: 'Ambar Korsanı', severity: 'yuksek', title: 'Dosya paylaşımı internete açık',
    summary: 'SMB, WannaCry gibi solucanların yayılmak için kullandığı servis.', fix: CLOSE } },
  { check: 'SQL veritabanları', ports: { 1433: 'SQL Server', 3306: 'MySQL', 5432: 'PostgreSQL' }, finding: {
    id: 'sqldb', creature: 'fici', creatureName: 'Delik Fıçı', severity: 'yuksek', title: 'Veritabanı internete açık',
    summary: 'Veritabanı portuna herkes bağlanıp parola deneyebilir.', fix: CLOSE } },
  { check: 'Uzak masaüstü', ports: { 3389: 'RDP', 5900: 'VNC' }, finding: {
    id: 'desktop', creature: 'korsan', creatureName: 'Uzaktan Korsan', severity: 'yuksek', title: 'Uzak masaüstü internete açık',
    summary: 'Uzak masaüstü, fidye yazılımlarının en sık kullandığı giriş yollarından biri.', fix: 'Portu kapat, uzak masaüstüne yalnızca VPN ile bağlan.' } },
  { check: 'Redis', ports: { 6379: 'Redis' }, finding: {
    id: 'redis', creature: 'fici', creatureName: 'Kırmızı Fıçı', severity: 'yuksek', title: 'Redis internete açık',
    summary: 'Redis iç ağ için tasarlanmıştır, dışarıdan erişilmemelidir.', fix: CLOSE },
    probe: { send: 'PING\r\n', open: /^\+PONG/, title: 'Redis parolasız açık', summary: 'Portu bulan herkes veriyi okuyup değiştirebilir.' } },
  { check: 'Elasticsearch', ports: { 9200: 'Elasticsearch' }, finding: {
    id: 'elastic', creature: 'fici', creatureName: 'Taşan Fıçı', severity: 'yuksek', title: 'Elasticsearch internete açık',
    summary: 'Arama veritabanı dışarıdan erişilebilir durumda.', fix: CLOSE },
    probe: { send: HTTP('/'), open: /^HTTP\/1\.[01] 200/, title: 'Elasticsearch parolasız açık', summary: 'Portu bulan herkes bütün kayıtları okuyabilir.' } },
  { check: 'Memcached', ports: { 11211: 'Memcached' }, finding: {
    id: 'memcached', creature: 'yengec', creatureName: 'Unutkan Yengeç', severity: 'yuksek', title: 'Memcached internete açık',
    summary: 'Önbellekteki veriler dışarıdan okunabilir.', fix: CLOSE },
    probe: { send: 'version\r\n', open: /^VERSION/, title: 'Memcached parolasız açık', summary: 'Portu bulan herkes önbellekteki veriyi okuyup değiştirebilir.' } },
  { check: 'MongoDB', ports: { 27017: 'MongoDB' }, finding: {
    id: 'mongo', creature: 'fici', creatureName: 'Yosunlu Fıçı', severity: 'yuksek', title: 'MongoDB internete açık',
    summary: 'Veritabanı portuna herkes bağlanabiliyor.', fix: CLOSE } },
  { check: 'Docker yönetimi', ports: { 2375: 'Docker' }, finding: {
    id: 'docker', creature: 'ahtapot', creatureName: 'Sekiz Kollu Kaptan', severity: 'yuksek', title: 'Docker yönetim portu açık',
    summary: 'Docker yönetimi dışarıdan erişilebilir durumda.', fix: 'Portu hemen kapat, Docker’ı yalnızca yerel sokette dinlet.' },
    probe: { send: HTTP('/version'), open: /^HTTP\/1\.[01] 200/, title: 'Docker yönetimi parolasız açık', summary: 'Portu bulan herkes sunucunun tamamını ele geçirebilir.' } },
  { check: 'Unutulmuş web servisleri', ports: { 3000: 'web', 5000: 'web', 8000: 'web', 8080: 'web', 8888: 'web', 9000: 'web' }, finding: {
    id: 'altweb', creature: 'ahtapot', creatureName: 'Unutkan Ahtapot', severity: 'dusuk', title: 'Ek web portu açık',
    summary: 'Test ya da yönetim paneli gibi unutulmuş bir servis dışarıdan görünüyor olabilir.', fix: 'Bu portta ne çalıştığına bak, gerekmiyorsa kapat.' } },
];

export async function scanPorts(target: Target, onCheck: OnCheck = () => {}): Promise<Scan> {
  const { host, mapPort = (p: number) => p } = target;
  const { findings, checks, report } = collector(onCheck);
  const ip = await lookup(host, { family: 4 }).then((r) => r.address, () => {
    throw new ScanError(`${host} için IPv4 adresi bulunamadı. DNS kaydını kontrol et.`);
  });

  // Normalde kapalı olan iki port: ikisi de açıksa aradaki bir ağ cihazı her bağlantıyı kabul ediyordur.
  const [web, plain, ...odd] = await Promise.all([443, 80, 47, 4919].map((p) => knock(ip, mapPort(p))));
  if (odd.every((s) => s === 'acik')) {
    throw new ScanError('Bütün portlar açık görünüyor. VPN, vekil sunucu ya da güvenlik duvarı sonucu değiştiriyor olabilir. Başka bir ağdan dene.');
  }
  let anyReply = [web, plain, ...odd].some((s) => s !== 'sessiz');
  const cdn = web === 'acik' && (await behindCdn(host, mapPort(443)));

  const results: { service: Service; open: number[] }[] = [];
  for (const service of SERVICES) {
    const ports = Object.keys(service.ports).map(Number);
    const states = await Promise.all(ports.map((p) => knock(ip, mapPort(p))));
    anyReply ||= states.some((s) => s !== 'sessiz');
    results.push({ service, open: ports.filter((_, i) => states[i] === 'acik') });
    const { check, finding, probe } = service;
    const open = results.at(-1)!.open;
    let result: Check['result'] = 'temiz';
    let found: Finding[] = [];
    if (cdn && finding.id === 'altweb') result = 'belirsiz';
    else if (open.length) {
      const free = probe ? probe.open.test(await say(ip, mapPort(open[0]), probe.send)) : false;
      const list = open.map((p) => `${p}/tcp${service.ports[p] === 'web' ? '' : ` (${service.ports[p]})`}`).join(', ');
      found = [{
        ...finding,
        ...(free && probe ? { severity: 'kritik' as const, title: probe.title, summary: probe.summary } : {}),
        items: open.map(String),
        evidence: free ? `${list}: kimlik sormadan yanıt verdi` : `${list} açık`,
      }];
    }
    report(check, result, found, 'Site bir CDN arkasında: görünen portlar sunucunun değil CDN’in.');
  }
  if (!anyReply) throw new ScanError(`${host} (${ip}) hiçbir portta yanıt vermedi. Sunucu kapalı ya da bağlantın engelleniyor olabilir.`);
  return { stage: 'kapi', target: host, real: true, scannedAt: new Date().toISOString(), findings: findings.sort(bySeverity), checks };
}
