/**
 * Antikacı: sayfanın kendisinin ele verdiği sürüm numaralarına bakar.
 * Bilinen açıklar npm'in güncel uyarı listesinden, WordPress sürüm durumu
 * wordpress.org'dan sorulur. Bu servislere yalnızca kütüphane adı ve sürüm gider,
 * sitenin adresi gitmez.
 */
import { bySeverity, type Finding, type Scan, type Severity } from '../src/data/scan.ts';
import { collector, type OnCheck, type Target } from './collect.ts';
import { matchCves, onlineCves, products, type CveSource } from './cve.ts';
import { fetchPage, openSite, type Site } from './site.ts';

export interface Advisory {
  severity: string;
  url: string;
}
export interface VersionSource extends CveSource {
  advisories(libs: Record<string, string[]>): Promise<Record<string, Advisory[]>>;
  /** latest, outdated ya da insecure; bilinmiyorsa undefined. */
  wordpress(version: string): Promise<string | undefined>;
}

export const onlineSource: VersionSource = {
  ...onlineCves,
  async advisories(libs) {
    const res = await fetch('https://registry.npmjs.org/-/npm/v1/security/advisories/bulk', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(libs), signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`npm ${res.status}`);
    return res.json();
  },
  async wordpress(version) {
    const res = await fetch('https://api.wordpress.org/core/stable-check/1.0/', { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`wordpress.org ${res.status}`);
    return (await res.json())[version];
  },
};

/** Tanınan kütüphaneler: npm adı, görünen ad, dosya adındaki yazımlar ve dosya başındaki imza. */
const LIBS: { npm: string; label: string; names: string[]; banner?: RegExp }[] = [
  { npm: 'jquery-ui', label: 'jQuery UI', names: ['jquery-ui', 'jqueryui', 'jquery.ui'], banner: /jQuery UI - v(\d+\.\d+\.\d+)/ },
  { npm: 'jquery', label: 'jQuery', names: ['jquery'], banner: /jQuery (?:JavaScript Library )?v(\d+\.\d+\.\d+)/ },
  { npm: 'bootstrap', label: 'Bootstrap', names: ['bootstrap', 'twitter-bootstrap'], banner: /Bootstrap v(\d+\.\d+\.\d+)/ },
  { npm: 'angular', label: 'AngularJS', names: ['angular', 'angularjs', 'angular.js'], banner: /AngularJS v(1\.\d+\.\d+)/ },
  { npm: 'vue', label: 'Vue', names: ['vue'], banner: /Vue\.js v(\d+\.\d+\.\d+)/ },
  { npm: 'lodash', label: 'Lodash', names: ['lodash', 'lodash.js'] },
  { npm: 'underscore', label: 'Underscore', names: ['underscore', 'underscore.js'], banner: /Underscore\.js (\d+\.\d+\.\d+)/ },
  { npm: 'moment', label: 'Moment', names: ['moment', 'moment.js'], banner: /\/\/! (?:moment\.js[\s\S]{0,20}\/\/! )?version : (\d+\.\d+\.\d+)/ },
  { npm: 'handlebars', label: 'Handlebars', names: ['handlebars', 'handlebars.js'], banner: /handlebars v(\d+\.\d+\.\d+)/i },
  { npm: 'axios', label: 'Axios', names: ['axios'], banner: /axios v?(\d+\.\d+\.\d+)/i },
  { npm: 'dompurify', label: 'DOMPurify', names: ['dompurify', 'purify'], banner: /DOMPurify (\d+\.\d+\.\d+)/ },
  { npm: 'select2', label: 'Select2', names: ['select2'], banner: /Select2 (\d+\.\d+\.\d+)/ },
  { npm: 'swiper', label: 'Swiper', names: ['swiper'], banner: /Swiper (\d+\.\d+\.\d+)/ },
  { npm: 'chart.js', label: 'Chart.js', names: ['chart.js', 'chart'], banner: /Chart\.js v?(\d+\.\d+\.\d+)/ },
  { npm: 'datatables.net', label: 'DataTables', names: ['datatables.net', 'datatables', 'jquery.datatables'], banner: /DataTables (\d+\.\d+\.\d+)/ },
];

const esc = (s: string) => s.replace(/[.]/g, '\\.');

/** Adresin kendisinden kütüphane ve sürüm: name@1.2.3, /name/1.2.3/, name-1.2.3.min.js, name.min.js?ver=1.2.3 */
export function libFromUrl(url: string): { npm: string; version: string } | undefined {
  const text = decodeURIComponent(url.replace(/%(?![0-9a-f]{2})/gi, '%25')).toLowerCase();
  for (const { npm, names } of LIBS) {
    for (const name of names) {
      const n = esc(name);
      const m = new RegExp(`/${n}@(\\d+\\.\\d+\\.\\d+)(?![\\w-])|/${n}/v?(\\d+\\.\\d+\\.\\d+)/|/${n}[-.]v?(\\d+\\.\\d+\\.\\d+)(?:\\.slim|\\.bundle|\\.min)*\\.js|/${n}(?:\\.slim|\\.bundle|\\.min)*\\.js\\?(?:ver|v)=(\\d+\\.\\d+\\.\\d+)(?![\\w.-])`).exec(text);
      const version = m?.slice(1).find(Boolean);
      if (version) return { npm, version };
    }
  }
  return undefined;
}

export function libFromSource(head: string): { npm: string; version: string } | undefined {
  for (const { npm, banner } of LIBS) {
    const version = banner?.exec(head)?.[1];
    if (version) return { npm, version };
  }
  return undefined;
}

async function findLibs(site: Site): Promise<Map<string, Set<string>>> {
  const libs = new Map<string, Set<string>>();
  const add = (hit?: { npm: string; version: string }) => {
    if (hit) libs.set(hit.npm, (libs.get(hit.npm) ?? new Set()).add(hit.version));
  };
  const html = site.page.body.replace(/<!--[\s\S]*?-->/g, '');
  const base = `https://${site.host}:${site.port}${site.path}`;
  const own: URL[] = [];
  for (const [, src] of html.matchAll(/<script\b[^>]*?\ssrc\s*=\s*["']?([^"'\s>]+)/gi)) {
    const url = URL.parse(src.replaceAll('&amp;', '&'), base);
    if (!url) continue;
    const hit = libFromUrl(url.pathname + url.search);
    if (hit) add(hit);
    else if (url.protocol === 'https:' && url.hostname === site.host) own.push(url);
  }
  // Sürümü adında yazmayan dosyaların yalnızca başına bakılır ve yalnızca sitenin kendi sunucusunda.
  for (const url of own.slice(0, 8)) {
    const file = await fetchPage(site.host, Number(url.port) || 443, url.pathname + url.search, 8192).catch(() => undefined);
    if (file?.status === 200) add(libFromSource(file.body.slice(0, 8192)));
  }
  return libs;
}

const RANK: Record<string, Severity> = { critical: 'yuksek', high: 'yuksek', moderate: 'orta', low: 'dusuk' };
const ORDER: Severity[] = ['kritik', 'yuksek', 'orta', 'dusuk'];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(' ') : v ?? '');

export async function scanOutdated(target: Target, onCheck: OnCheck = () => {}): Promise<Scan> {
  const { versions = onlineSource } = target;
  const { findings, checks, report } = collector(onCheck);
  const site = await openSite(target.host, target.port ?? 443);
  const server = `${one(site.page.headers.server)} ${one(site.page.headers['x-powered-by'])}`;
  const generator = [...site.page.body.matchAll(/<meta\b[^>]*>/gi)].map(([m]) => m).filter((m) => /name\s*=\s*["']?generator/i.test(m))
    .map((m) => /content\s*=\s*["']([^"']*)/i.exec(m)?.[1] ?? '').join(' ');

  const libs = await findLibs(site);
  if (!libs.size) report('JavaScript kütüphaneleri', 'temiz');
  else {
    try {
      const known = await versions.advisories(Object.fromEntries([...libs].map(([k, v]) => [k, [...v]])));
      const exploited = await versions.exploited().catch(() => new Set<string>());
      const found = (await Promise.all([...libs].map(async ([npm, seen], i): Promise<Finding[]> => {
        const list = (known[npm] ?? []).sort((a, b) => ORDER.indexOf(RANK[a.severity] ?? 'orta') - ORDER.indexOf(RANK[b.severity] ?? 'orta'));
        if (!list.length) return [];
        // npm yalnızca GHSA numarası verir, CVE karşılığı ayrıca sorulur. Alınamazsa GHSA gösterilir.
        const names = await Promise.all(list.slice(0, 8).map((a) => {
          const ghsa = a.url.split('/').at(-1)!;
          return versions.aliases(ghsa).then((c) => c ?? ghsa, () => ghsa);
        }));
        const cves = names.filter((n) => n.startsWith('CVE-')).sort((a, b) => Number(exploited.has(b)) - Number(exploited.has(a)));
        const live = cves.filter((c) => exploited.has(c));
        const lib = LIBS.find((l) => l.npm === npm)!;
        const severity = live.length ? 'yuksek' : RANK[list[0].severity] ?? 'orta';
        return [{
          id: `lib-${npm}`, creature: i % 2 ? 'fare' : 'disli', creatureName: i % 2 ? `${lib.label} Kemirgeni` : `Paslı ${lib.label} Dişlisi`, severity,
          title: `${lib.label} ${[...seen].join(', ')} eski`, summary: `Sitede kullanılan bu sürümde herkesin bildiği ${list.length} açık var.${live.length ? ' En az biri gerçek saldırılarda kullanılıyor.' : ''}`,
          items: list.map((a) => a.url),
          evidence: [...cves, ...names.filter((n) => !cves.includes(n))].slice(0, 3).join(', ') + (list.length > 3 ? ` ve ${list.length - 3} tane daha` : ''),
          fix: `${lib.label} kütüphanesini güncel sürüme geçir, geçince siteyi dene.`,
        }];
      }))).flat();
      report('JavaScript kütüphaneleri', 'temiz', found.sort(bySeverity).slice(0, 5));
    } catch {
      report('JavaScript kütüphaneleri', 'belirsiz', [], 'npm’in açık listesine ulaşılamadı. Biraz sonra yeniden tara.');
    }
  }

  const php = /PHP\/(\d+)\.(\d+)[\d.]*/i.exec(server);
  // 8.1 desteği Aralık 2025'te bitti.
  report('PHP', 'temiz', php && Number(php[1]) * 100 + Number(php[2]) < 802 ? [{
    id: 'php', creature: 'robot', creatureName: 'Paslı PHP Robotu', severity: 'yuksek', title: `PHP ${php[1]}.${php[2]} artık güncellenmiyor`,
    summary: 'Desteği biten sürümde bulunan yeni açıklar kapatılmaz.', evidence: php[0], fix: 'Desteklenen bir PHP sürümüne geç.',
  }] : []);

  const ssl = /OpenSSL\/([01]\.[\d.]+[a-z]*)/i.exec(server);
  report('OpenSSL', 'temiz', ssl ? [{
    id: 'openssl', creature: 'robot', creatureName: 'Yağsız Robot', severity: 'orta', title: `OpenSSL ${ssl[1]} desteği bitti`,
    summary: 'OpenSSL 1.x artık herkese açık güvenlik güncellemesi almıyor.',
    evidence: ssl[0], fix: 'OpenSSL 3 kullanan güncel bir işletim sistemine geç. Dağıtımın bu sürümü kendi yamalıyorsa sorun olmayabilir, kontrol et.',
  }] : []);

  const iis = /Microsoft-IIS\/(\d+)\.(\d+)/i.exec(server);
  report('Windows sunucusu', 'temiz', iis && Number(iis[1]) < 10 ? [{
    id: 'iis', creature: 'robot', creatureName: 'Emekli Robot', severity: 'yuksek', title: 'Windows Server sürümü çok eski',
    summary: 'IIS 8.5 ve öncesi, olağan desteği bitmiş Windows sürümlerinde çalışır.', evidence: iis[0], fix: 'Desteklenen bir Windows Server sürümüne geç.',
  }] : []);

  const wp = /WordPress (\d+\.\d+(?:\.\d+)?)/i.exec(generator)?.[1];
  const state = wp ? await versions.wordpress(wp).catch(() => 'hata') : 'latest';
  report('WordPress', state === 'hata' || state === undefined ? 'belirsiz' : 'temiz', wp && (state === 'insecure' || state === 'outdated') ? [{
    id: 'wordpress', creature: 'guguk', creatureName: 'Geç Kalan Guguk', severity: state === 'insecure' ? 'yuksek' : 'dusuk', title: `WordPress ${wp} güncel değil`,
    summary: state === 'insecure' ? 'Bu sürümün bilinen güvenlik açıkları var.' : 'Daha yeni bir WordPress sürümü yayınlanmış.',
    evidence: `Sayfa kaynağında WordPress ${wp}`, fix: 'Yedek al, WordPress’i ve eklentileri güncelle, otomatik güncellemeyi aç.',
  }] : [], 'WordPress’in sürüm listesine ulaşılamadı ya da bu sürüm listede yok.');

  const cms = /(Drupal|Joomla!?)\D{0,40}?(\d+)/i.exec(generator);
  const last = cms?.[1].toLowerCase().startsWith('drupal') ? 9 : 4;
  report('Drupal ve Joomla', 'temiz', cms && Number(cms[2]) <= last ? [{
    id: 'cms', creature: 'guguk', creatureName: 'Bozuk Guguk', severity: 'yuksek', title: `${cms[1]} ${cms[2]} desteği bitti`,
    summary: 'Desteği biten sürümde bulunan yeni açıklar kapatılmaz.', evidence: generator.slice(0, 80), fix: 'Desteklenen bir ana sürüme yükselt.',
  }] : []);

  const matched = await matchCves(products(server, wp), versions);
  report('Sunucu yazılımında CVE', matched.unclear ? 'belirsiz' : 'temiz', matched.findings, 'NVD açık veritabanı yanıt vermedi. Yoğun olabilir, biraz sonra yeniden tara.');

  return { stage: 'antikaci', target: target.host, real: true, scannedAt: new Date().toISOString(), findings: findings.sort(bySeverity), checks };
}
