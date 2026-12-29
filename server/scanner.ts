import { X509Certificate } from 'node:crypto';
import { get } from 'node:http';
import { isIP } from 'node:net';
import { checkServerIdentity, connect, type DetailedPeerCertificate } from 'node:tls';
import { bySeverity, type Check, type Finding, type Scan } from '../src/data/scan.ts';
import { collector, ScanError, type OnCheck, type Target } from './collect.ts';
import { ask, LEGACY, SUITES, VERSION, type Reply } from './hello.ts';

const DAY = 86_400_000;
const date = (d: Date) => d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const hex = (n: number) => `0x${n.toString(16).padStart(4, '0')}`;


interface Peer {
  cert: DetailedPeerCertificate;
  trust: string;
}

export function readPeer(host: string, port: number): Promise<Peer> {
  return new Promise((resolve, reject) => {
    const socket = connect({
      host, port, servername: isIP(host) ? undefined : host,
      // Sorunlu sertifikayı da okuyabilmek için doğrulama sonucu ayrıca değerlendirilir. Veri gönderilmez.
      rejectUnauthorized: false, minVersion: 'TLSv1', ciphers: 'ALL:@SECLEVEL=0',
    });
    socket.setTimeout(8000, () => socket.destroy(new Error('zaman aşımı')));
    socket.once('error', reject);
    socket.once('secureConnect', () => {
      const cert = socket.getPeerCertificate(true);
      const trust = socket.authorized ? '' : String((socket.authorizationError as unknown as { code?: string })?.code ?? socket.authorizationError);
      socket.destroy();
      if (cert?.raw) resolve({ cert, trust });
      else reject(new Error('sertifika yok'));
    });
  });
}

/** Düz HTTP isteğinin HTTPS'e yönlenip yönlenmediği. Yalnızca aynı alan adı içinde izlenir. */
function plainHttp(host: string, port: number, path = '/', hops = 3): Promise<{ result: Check['result']; evidence: string }> {
  return new Promise((resolve) => {
    const req = get({ host, port, path, timeout: 6000, headers: { 'User-Agent': 'BugCade' } }, (res) => {
      res.destroy();
      const status = res.statusCode ?? 0;
      const to = res.headers.location && URL.parse(res.headers.location, `http://${host}:${port}${path}`);
      if (status >= 300 && status < 400 && to) {
        const same = to.hostname === host || to.hostname === `www.${host}` || host === `www.${to.hostname}`;
        if (to.protocol === 'https:') resolve({ result: 'temiz', evidence: '' });
        else if (same && hops > 0) resolve(plainHttp(to.hostname, Number(to.port) || 80, to.pathname + to.search, hops - 1));
        else resolve({ result: 'belirsiz', evidence: '' });
      } else if (status >= 200 && status < 300) resolve({ result: 'acik', evidence: `${port}/tcp: HTTP ${status}, yönlendirme yok` });
      else resolve({ result: status >= 400 ? 'temiz' : 'belirsiz', evidence: '' });
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error(), { code: 'ETIMEDOUT' })));
    // Port kapalıysa şifresiz erişim de yoktur.
    req.on('error', (e: NodeJS.ErrnoException) => resolve({ result: e.code === 'ECONNREFUSED' ? 'temiz' : 'belirsiz', evidence: '' }));
  });
}

/** İmza algoritmasının DER kodu: SHA-1 (RSA, ECDSA) ve MD5. */
const OLD_SIGNATURES = ['06092a864886f70d010105', '06072a8648ce3d0401', '06092a864886f70d010104'].map((h) => Buffer.from(h, 'hex'));

export function certificateFindings(host: string, { cert, trust }: Peer, now = new Date()): Record<'sure' | 'ad' | 'guven' | 'guc', Finding[]> {
  const out: Record<'sure' | 'ad' | 'guven' | 'guc', Finding[]> = { sure: [], ad: [], guven: [], guc: [] };
  const from = new Date(cert.valid_from);
  const to = new Date(cert.valid_to);
  const left = Math.floor((+to - +now) / DAY);
  if (to < now || from > now) {
    const early = from > now;
    out.sure.push({
      id: 'expired', creature: 'sertifika', creatureName: early ? 'Erken Gelen Sertifika' : 'Süresi Dolmuş Sertifika', severity: 'kritik',
      title: early ? 'Sertifika henüz geçerli değil' : 'Sertifikanın süresi dolmuş',
      summary: 'Tarayıcılar ziyaretçilere tam sayfa güvenlik uyarısı gösteriyor.',
      evidence: early ? `Başlangıç tarihi ${date(from)}` : `Bitiş tarihi ${date(to)}`,
      fix: early ? 'Sunucu saatini ve sertifikanın başlangıç tarihini kontrol et.' : 'Sertifikayı hemen yenile ve ACME ile otomatik yenilemeyi kur.',
    });
  } else if (left < 14) {
    out.sure.push({
      id: 'expiring', creature: 'sertifika', creatureName: 'Yorgun Sertifika', severity: 'orta',
      title: `Sertifika ${left} gün içinde bitiyor`,
      summary: 'Yenilenmezse ziyaretçiler tam sayfa güvenlik uyarısı görecek.',
      evidence: `Bitiş tarihi ${date(to)}`,
      fix: 'Sertifikayı yenile ve otomatik yenilemenin çalıştığını kontrol et.',
    });
  }
  if (checkServerIdentity(host, cert)) {
    out.ad.push({
      id: 'hostname', creature: 'sertifika', creatureName: 'Sahte Kimlik', severity: 'kritik',
      title: 'Sertifika başka bir ada ait',
      summary: `Sertifika ${host} adını kapsamıyor, tarayıcılar bağlantıyı reddediyor.`,
      evidence: `Kapsanan adlar: ${(cert.subjectaltname ?? String(cert.subject?.CN ?? 'yok')).replaceAll('DNS:', '').slice(0, 120)}`,
      fix: 'Bu alan adını içeren yeni bir sertifika al.',
    });
  }
  // Süre ve ad sorunları yukarıda ayrıca raporlanır.
  if (trust && !['CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'ERR_TLS_CERT_ALTNAME_INVALID'].includes(trust)) {
    if (trust === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') {
      out.guven.push({
        id: 'chain', creature: 'zincir', creatureName: 'Kopuk Zincir', severity: 'orta',
        title: 'Sertifika zinciri eksik',
        summary: 'Ara sertifika gönderilmiyor, bazı istemciler siteye güvenmeyi reddeder.',
        evidence: `Sunucu yalnızca site sertifikasını gönderdi, veren: ${cert.issuer?.CN ?? cert.issuer?.O ?? 'bilinmiyor'}`,
        fix: 'Sunucuya ara sertifikayı da içeren tam zinciri (fullchain) yükle.',
      });
    } else {
      out.guven.push({
        id: 'untrusted', creature: 'zincir', creatureName: 'Başıboş Zincir', severity: 'yuksek',
        title: 'Sertifikaya güvenilmiyor',
        summary: 'Sertifika tanınan bir kurumdan gelmiyor ya da kendi kendine imzalanmış.',
        evidence: `Doğrulama sonucu: ${trust}`,
        fix: 'Let’s Encrypt gibi tanınan bir kurumdan sertifika al.',
      });
    }
  }
  const weakKey = !!cert.modulus && (cert.bits ?? 0) < 2048;
  const selfSigned = new X509Certificate(cert.raw).issuer === new X509Certificate(cert.raw).subject;
  const oldSignature = !selfSigned && OLD_SIGNATURES.some((oid) => cert.raw.includes(oid));
  if (weakKey || oldSignature) {
    out.guc.push({
      id: 'weakcert', creature: 'kilit', creatureName: 'Çürük Mühür', severity: 'yuksek',
      title: weakKey ? 'Sertifika anahtarı çok kısa' : 'Sertifika eski imza kullanıyor',
      summary: weakKey ? 'Kısa RSA anahtarı kırılabilir ve site taklit edilebilir.' : 'SHA-1 ve MD5 imzaları taklit edilebilir, tarayıcılar kabul etmez.',
      evidence: weakKey ? `RSA ${cert.bits} bit` : 'İmza algoritması SHA-1 veya MD5',
      fix: 'En az 2048 bit RSA ya da ECDSA P-256 anahtar ve SHA-256 imzayla yeni sertifika al.',
    });
  }
  return out;
}

export async function scanHost(target: Target, onCheck: OnCheck = () => {}): Promise<Scan> {
  const { host, port = 443, httpPort = 80 } = target;
  const { findings, checks, report } = collector(onCheck);
  const probe = (version: number, suites: number[]) => ask(host, port, version, suites);

  const modern = await probe(VERSION.tls12, LEGACY);
  const newest = await probe(VERSION.tls13, SUITES.tls13);
  const has12 = modern.kind === 'kabul' && modern.version === VERSION.tls12;
  const has13 = newest.kind === 'kabul' && newest.version === VERSION.tls13;

  const old: { label: string; reply: Reply; ok: boolean }[] = [];
  for (const [label, version] of [['SSL 3.0', VERSION.ssl3], ['TLS 1.0', VERSION.tls10], ['TLS 1.1', VERSION.tls11]] as const) {
    const reply = await probe(version, LEGACY);
    old.push({ label, reply, ok: reply.kind === 'kabul' && reply.version === version });
  }
  if (modern.kind !== 'kabul' && !has13 && !old.some((o) => o.ok)) {
    throw new ScanError(`${host} adresinin ${port} portunda TLS yanıtı alınamadı. Site yayında mı ve HTTPS açık mı, kontrol et.`);
  }

  try {
    const peer = await readPeer(host, port);
    const c = certificateFindings(host, peer);
    report('Sertifika süresi', 'temiz', c.sure);
    report('Sertifikadaki alan adı', 'temiz', c.ad);
    // Süresi dolmuş sertifikada OpenSSL zincir sonucunu bildirmez.
    report('Sertifika zinciri', c.sure.some((f) => f.id === 'expired') ? 'belirsiz' : 'temiz', c.guven, 'Süresi dolmuş sertifikada zincir denetlenemez. Önce sertifikayı yenile.');
    report('Anahtar ve imza gücü', 'temiz', c.guc);
  } catch {
    for (const name of ['Sertifika süresi', 'Sertifikadaki alan adı', 'Sertifika zinciri', 'Anahtar ve imza gücü']) report(name, 'belirsiz');
  }

  const [ssl3, ...tls1x] = old;
  report('SSL 3.0', ssl3.reply.kind === 'belirsiz' ? 'belirsiz' : 'temiz', ssl3.ok ? [{
    id: 'ssl3', creature: 'kaplumbaga', creatureName: 'Fosil Protokol', severity: 'yuksek',
    title: 'SSL 3.0 açık',
    summary: 'SSL 3.0, POODLE saldırısıyla kırılabilen terk edilmiş bir protokol.',
    evidence: `${port}/tcp: SSL 3.0 kabul edildi`,
    fix: 'SSL 3.0’ı kapat, yalnızca TLS 1.2 ve 1.3’e izin ver.',
  }] : []);

  const open1x = tls1x.filter((o) => o.ok).map((o) => o.label);
  report('TLS 1.0 ve 1.1', tls1x.some((o) => o.reply.kind === 'belirsiz') ? 'belirsiz' : 'temiz', open1x.length ? [{
    id: 'tls1x', creature: 'kaplumbaga', creatureName: 'Yaşlı Protokol', severity: 'orta',
    title: `${open1x.join(' ve ')} hâlâ açık`,
    summary: 'Sunucu, 2021’de kullanımdan kaldırılan eski TLS sürümleriyle bağlantı kabul ediyor.',
    evidence: `${port}/tcp: ${open1x.join(', ')} kabul edildi`,
    fix: 'TLS 1.0 ve 1.1’i kapat, yalnızca TLS 1.2 ve 1.3’e izin ver.',
  }] : []);

  report('TLS 1.3 desteği', newest.kind === 'belirsiz' ? 'belirsiz' : 'temiz', !has13 && newest.kind !== 'belirsiz' ? [{
    id: 'notls13', creature: 'kaplumbaga', creatureName: 'Uykucu Protokol', severity: 'dusuk',
    title: 'TLS 1.3 desteklenmiyor',
    summary: 'Site en güncel, daha hızlı ve daha güvenli protokolü sunmuyor.',
    evidence: `${port}/tcp: TLS 1.3 reddedildi`,
    fix: 'Sunucu yazılımını güncelle ve TLS 1.3’ü aç.',
  }] : []);

  const accepts = async (name: string, suites: number[], finding: Omit<Finding, 'evidence'>) => {
    const r = await probe(VERSION.tls12, suites);
    const hit = r.kind === 'kabul' && suites.includes(r.suite);
    report(name, r.kind === 'belirsiz' ? 'belirsiz' : 'temiz', hit ? [{ ...finding, evidence: `Kabul edilen şifre paketi ${hex(r.suite)}` }] : []);
  };
  await accepts('3DES', SUITES.tripleDes, {
    id: 'sweet32', creature: 'kilit', creatureName: 'Paslı Kilit', severity: 'orta', title: 'Zayıf şifre: 3DES',
    summary: '64 bit bloklu 3DES, uzun oturumlarda SWEET32 saldırısına açık.',
    fix: '3DES paketlerini listeden çıkar, AES-GCM veya ChaCha20 kullan.',
  });
  await accepts('RC4', SUITES.rc4, {
    id: 'rc4', creature: 'kilit', creatureName: 'Kırık Kilit', severity: 'yuksek', title: 'Kırılmış şifre: RC4',
    summary: 'RC4 trafiği yeterince izlenirse çerez gibi gizli veriler çözülebilir.',
    fix: 'RC4 paketlerini kapat, AES-GCM veya ChaCha20 kullan.',
  });
  await accepts('Şifresiz ve kimliksiz paketler', SUITES.broken, {
    id: 'nullcipher', creature: 'kilit', creatureName: 'Açık Kalmış Kilit', severity: 'kritik', title: 'Koruma sağlamayan şifre paketi',
    summary: 'Sunucu şifresiz, kimliksiz ya da ihraç sınıfı bağlantıyı kabul ediyor.',
    fix: 'NULL, anonim ve EXPORT paketlerini hemen kapat.',
  });

  const fs: Reply = has13 ? newest : await probe(VERSION.tls12, SUITES.forward);
  report('İleri gizlilik', fs.kind === 'belirsiz' ? 'belirsiz' : 'temiz', fs.kind === 'ret' && (has12 || modern.kind === 'kabul') ? [{
    id: 'nofs', creature: 'hirsiz', creatureName: 'Anahtar Hırsızı', severity: 'orta', title: 'İleri gizlilik yok',
    summary: 'Sunucu anahtarı çalınırsa geçmişte kaydedilen trafik de çözülebilir.',
    evidence: 'ECDHE ve DHE paketleri reddedildi', fix: 'ECDHE anahtar değişimini aç ve öncelikli yap.',
  }] : []);

  const http = await plainHttp(host, httpPort);
  report('HTTPS yönlendirmesi', http.result, http.result === 'acik' ? [{
    id: 'plainhttp', creature: 'hirsiz', creatureName: 'Kulak Misafiri', severity: 'orta', title: 'Site şifresiz de açılıyor',
    summary: 'HTTP ile gelen ziyaretçi HTTPS’e yönlendirilmiyor, trafiği okunabilir.',
    evidence: http.evidence, fix: '80 portundaki bütün istekleri 301 ile HTTPS’e yönlendir.',
  }] : []);

  return { stage: 'sovalye', target: host, real: true, scannedAt: new Date().toISOString(), findings: findings.sort(bySeverity), checks };
}
