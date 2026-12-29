/** Ulak: alan adı adına sahte e-posta gönderilmesini zorlaştıran DNS kayıtlarını inceler. Yalnızca DNS sorgusu yapar. */
import { createSocket } from 'node:dgram';
import { getServers, resolveCaa, resolveMx, resolveTxt } from 'node:dns/promises';
import { bySeverity, type Check, type Finding, type Scan } from '../src/data/scan.ts';
import { collector, ScanError, type OnCheck, type Target } from './collect.ts';

/** Kayıt yoksa boş dizi döner, sorgu başarısızsa hata fırlatır. */
export interface Dns {
  txt(name: string): Promise<string[]>;
  mx(name: string): Promise<string[]>;
  caa(name: string): Promise<number>;
  /** DNSSEC: üst bölgede DS kaydı var mı. */
  ds(name: string): Promise<boolean>;
}

const absent = (e: NodeJS.ErrnoException) => {
  if (e.code === 'ENODATA' || e.code === 'ENOTFOUND') return [];
  throw e;
};

export function dsQuery(name: string, id: number): Buffer {
  const labels = name.split('.').map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l, 'ascii')]));
  // Özyinelemeli tek soru: DS (43), IN (1)
  return Buffer.concat([Buffer.from([id >> 8, id & 255, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]), ...labels, Buffer.from([0, 0, 43, 0, 1])]);
}

/** true/false: kesin yanıt. undefined: sunucu soruyu yanıtlayamadı. */
export function dsAnswer(data: Buffer, id: number, question: number): boolean | undefined {
  if (data.length < question || data.readUInt16BE(0) !== id || !(data[2] & 0x80) || (data[3] & 15) !== 0) return undefined;
  let at = question;
  for (let n = data.readUInt16BE(6); n > 0 && at < data.length; n--) {
    while (at < data.length && data[at] !== 0 && data[at] < 0xc0) at += data[at] + 1;
    at += data[at] >= 0xc0 ? 2 : 1;
    if (at + 10 > data.length) return undefined;
    if (data.readUInt16BE(at) === 43) return true;
    at += 10 + data.readUInt16BE(at + 8);
  }
  return false;
}

function hasDs(name: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const server = getServers()[0] ?? '';
    const [, ip, port] = /^\[?([^\]]+?)\]?(?::(\d+))?$/.exec(server.includes('.') || server.startsWith('[') ? server : `[${server}]`) ?? [];
    if (!ip) return reject(new Error('DNS sunucusu yok'));
    const id = Math.floor(Math.random() * 65_536);
    const query = dsQuery(name, id);
    const socket = createSocket(ip.includes(':') ? 'udp6' : 'udp4');
    const done = (result?: boolean) => {
      clearTimeout(timer);
      socket.close();
      if (result === undefined) reject(new Error('DS yanıtı yok'));
      else resolve(result);
    };
    const timer = setTimeout(() => done(), 4000);
    socket.on('error', () => done());
    socket.on('message', (m) => done(dsAnswer(m, id, query.length)));
    socket.send(query, Number(port) || 53, ip);
  });
}

export const systemDns: Dns = {
  txt: (name) => resolveTxt(name).then((rows) => rows.map((r) => r.join('')), absent),
  mx: (name) => resolveMx(name).then((rows) => rows.map((r) => r.exchange).filter(Boolean), absent),
  caa: (name) => resolveCaa(name).then((rows) => rows.length, (e) => absent(e).length),
  ds: hasDs,
};

/** Sık kullanılan DKIM seçicileri. Seçici adı DNS'ten listelenemez, ancak tahmin edilebilir. */
const SELECTORS = ['google', 'default', 'selector1', 'selector2', 'k1', 'k2', 's1', 's2', 'dkim', 'mail', 'smtp', 'zoho', 'resend', 'mandrill', 'pm', 'protonmail', 'mx', 'key1'];

/** RSA açık anahtarının bit uzunluğu (DER içindeki modülden). */
export function dkimBits(record: string): number | undefined {
  if (/\bk\s*=\s*ed25519/i.test(record)) return undefined;
  const key = /\bp\s*=\s*([A-Za-z0-9+/=\s]+)/.exec(record)?.[1].replace(/\s/g, '');
  if (!key) return undefined;
  const size = Buffer.from(key, 'base64').length;
  // SubjectPublicKeyInfo sarmalı: 1024 bit 162, 2048 bit 294 bayt.
  return size < 130 ? 512 : size < 220 ? 1024 : size < 400 ? 2048 : 4096;
}

/** Alan adı ve üstleri. com.tr gibi iki parçalı uzantılara çıkılmaz: oradaki kayıtlar site sahibinin değildir. */
const SUFFIX = /^(com|co|org|or|net|ne|gov|gob|edu|ac|bel|gen|web|k12|biz|info|name|tv|av|dr|pol|tsk|kep|bbs|tel|nom|mil|sch|ltd|plc|me)$/;
const parents = (host: string) => {
  const labels = host.split('.');
  const keep = labels.length > 2 && labels.at(-1)!.length === 2 && SUFFIX.test(labels.at(-2)!) ? 3 : 2;
  return labels.slice(0, 1 - keep).map((_, i) => labels.slice(i).join('.'));
};

export async function scanMail(target: Target, onCheck: OnCheck = () => {}): Promise<Scan> {
  const { host, dns = systemDns } = target;
  const zone = host.replace(/^www\./, '');
  const { findings, checks, report } = collector(onCheck);

  let mail: boolean;
  try {
    mail = (await dns.mx(zone)).length > 0;
  } catch {
    throw new ScanError(`${zone} için DNS yanıtı alınamadı. İnternet bağlantını ve alan adını kontrol et.`);
  }
  /** Sorgu başarısızsa kontrol belirsiz sayılır, "kayıt yok" denmez. */
  const check = async (name: string, look: () => Promise<Finding[] | Check['result']>) => {
    const out = await look().catch(() => 'belirsiz' as const);
    if (typeof out === 'string') report(name, out, [], name === 'DKIM' ? 'DKIM kaydı sık kullanılan adlarda bulunamadı. Posta sağlayıcının panelinden DKIM’in açık olduğuna bak.' : 'DNS sorgusu yanıtsız kaldı. Biraz sonra yeniden tara.');
    else report(name, 'temiz', out);
  };

  await check('SPF', async () => {
    const spf = (await dns.txt(zone)).filter((t) => /^v=spf1(\s|$)/i.test(t));
    const base = { id: 'spf', creature: 'maskeli', creatureName: 'Maskeli Gönderici' } as const;
    if (!spf.length) {
      return [{
        ...base, severity: mail ? 'orta' : 'dusuk', title: 'SPF kaydı yok',
        summary: 'Alıcılar, senin adınla gelen postanın gerçek sunucundan çıkıp çıkmadığını anlayamıyor.',
        evidence: `${zone}: v=spf1 kaydı yok`,
        fix: mail ? 'Posta gönderen servislerini listeleyen ve ~all ya da -all ile biten bir SPF kaydı ekle.' : 'Bu alan adından posta göndermiyorsan “v=spf1 -all” TXT kaydını ekle.',
      }];
    }
    if (spf.length > 1) {
      return [{
        ...base, severity: 'orta', title: 'Birden fazla SPF kaydı var', summary: 'İki SPF kaydı olunca alıcılar ikisini de geçersiz sayar.',
        evidence: `${zone}: ${spf.length} ayrı v=spf1 kaydı`, fix: 'Kayıtları tek bir SPF kaydında birleştir.',
      }];
    }
    const all = /(?:^|\s)([+?~-]?)all(?:\s|$)/i.exec(spf[0])?.[1];
    if (all === '~' || all === '-' || (all === undefined && /\sredirect=/i.test(spf[0]))) return 'temiz';
    const open = all === '' || all === '+';
    return [{
      ...base, severity: open ? 'yuksek' : 'dusuk', title: open ? 'SPF herkese izin veriyor' : 'SPF kaydı karar vermiyor',
      summary: open ? 'Dünyadaki her sunucu senin adınla posta gönderebilir.' : 'Kayıt, listede olmayan sunucular için alıcıya ne yapacağını söylemiyor.',
      evidence: spf[0].slice(0, 120), fix: 'Kaydın sonunu ~all ya da -all yap.',
    }];
  });

  await check('DMARC', async () => {
    let rule: string | undefined;
    let own = true;
    for (const name of parents(zone)) {
      rule = (await dns.txt(`_dmarc.${name}`)).find((t) => /^v=DMARC1/i.test(t));
      if (rule) break;
      own = false;
    }
    const tag = (t: string) => new RegExp(`(?:^|;)\\s*${t}\\s*=\\s*(\\w+)`, 'i').exec(rule ?? '')?.[1].toLowerCase();
    // Üst alan adından gelen kuralda alt alanlar için sp geçerlidir.
    const policy = (own ? undefined : tag('sp')) ?? tag('p');
    if (rule && (policy === 'quarantine' || policy === 'reject')) return 'temiz';
    return [{
      id: 'dmarc', creature: 'zarf', creatureName: rule ? 'Uysal Sahte Mektup' : 'Sahte Mektup', severity: rule ? 'dusuk' : 'orta',
      title: rule ? 'DMARC yalnızca izliyor' : 'DMARC kaydı yok',
      summary: rule ? 'Sahte postalar raporlanıyor ama alıcıya yine de ulaşıyor.' : 'Senin adınla gönderilen sahte postalar gelen kutusuna düşebilir.',
      evidence: rule ? rule.slice(0, 120) : `_dmarc.${zone} kaydı yok`,
      fix: rule ? 'Raporlarda sorun yoksa p=quarantine, sonra p=reject yap.' : 'Önce “v=DMARC1; p=none; rua=mailto:...” ile izle, sonra p=reject’e geç.',
    }];
  });

  await check('DKIM', async () => {
    const found = (await Promise.all(SELECTORS.map(async (s) => (await dns.txt(`${s}._domainkey.${zone}`)).map((record) => ({ s, record }))))).flat();
    const keys = found.filter((k) => /\bp\s*=\s*[A-Za-z0-9+/]/.test(k.record)).map((k) => ({ ...k, bits: dkimBits(k.record) }));
    if (!keys.length) return mail ? 'belirsiz' : 'temiz';
    const weak = keys.filter((k) => k.bits && k.bits < 2048);
    return weak.length ? [{
      id: 'dkim', creature: 'pul', creatureName: 'Soluk Pul', severity: weak.some((k) => k.bits! < 1024) ? 'yuksek' : 'dusuk', title: 'DKIM anahtarı kısa',
      summary: 'Kısa imza anahtarı kırılırsa postaların senin imzanla taklit edilebilir.',
      evidence: weak.map((k) => `${k.s}: ${k.bits} bit`).join(', '), fix: '2048 bitlik yeni bir DKIM anahtarı oluştur.',
    }] : 'temiz';
  });

  await check('Posta şifrelemesi (MTA-STS)', async () => {
    if (!mail) return 'temiz';
    return (await dns.txt(`_mta-sts.${zone}`)).some((t) => /^v=STSv1/i.test(t)) ? 'temiz' : [{
      id: 'mtasts', creature: 'guvercin', creatureName: 'Dedikoducu Güvercin', severity: 'dusuk', title: 'Gelen posta için şifreleme zorunlu değil',
      summary: 'Araya giren biri, sana gelen postayı şifresiz gönderilmeye zorlayabilir.',
      evidence: `_mta-sts.${zone} kaydı yok`, fix: 'MTA-STS politikası yayınla. Posta sağlayıcının yardım sayfasında adımları bulunur.',
    }];
  });

  await check('Sertifika izni (CAA)', async () => {
    for (const name of parents(zone)) if (await dns.caa(name)) return 'temiz';
    return [{
      id: 'caa', creature: 'pul', creatureName: 'Damgasız Pul', severity: 'dusuk', title: 'CAA kaydı yok',
      summary: 'Her sertifika kurumu alan adın için sertifika verebilir, yanlış verilen sertifika fark edilmeyebilir.',
      evidence: `${zone}: CAA kaydı yok`, fix: 'Kullandığın sertifika kurumunu CAA kaydına yaz, örneğin: 0 issue "letsencrypt.org".',
    }];
  });

  await check('DNS imzası (DNSSEC)', async () => {
    for (const name of parents(zone)) if (await dns.ds(name)) return 'temiz';
    return [{
      id: 'dnssec', creature: 'guvercin', creatureName: 'Yolunu Şaşıran Güvercin', severity: 'dusuk', title: 'DNSSEC kapalı',
      summary: 'DNS yanıtları imzasız, ziyaretçi sahte bir adrese yönlendirilirse bunu fark edemez.',
      evidence: `${zone}: DS kaydı yok`, fix: 'DNS sağlayıcının panelinden DNSSEC’i aç ve DS kaydını alan adı firmana ekle.',
    }];
  });

  return { stage: 'ulak', target: host, real: true, scannedAt: new Date().toISOString(), findings: findings.sort(bySeverity), checks };
}
