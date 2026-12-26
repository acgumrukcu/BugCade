/** Kalkan Muhafızı: ana sayfanın yanıt başlıklarını, çerezlerini ve HTML'ini inceler. Yalnızca GET isteği atar. */
import { bySeverity, type Finding, type Scan } from '../src/data/scan.ts';
import { collector, type OnCheck, type Target } from './collect.ts';
import { FOREIGN, openSite } from './site.ts';

const HALF_YEAR = 15_552_000;

/** script-src, yoksa default-src değerleri. */
export function scriptPolicy(csp: string): string[] | undefined {
  const rules = new Map(csp.split(';').map((d) => {
    const [name, ...values] = d.trim().toLowerCase().split(/\s+/);
    return [name, values] as const;
  }));
  return rules.get('script-src') ?? rules.get('default-src');
}

export function weakCsp(csp: string): string | undefined {
  const values = scriptPolicy(csp);
  if (!values) return 'script-src ve default-src tanımlı değil';
  // nonce ya da hash varsa tarayıcı 'unsafe-inline' değerini yok sayar.
  const guarded = values.some((v) => /^'(nonce-|sha(256|384|512)-)/.test(v));
  if (values.includes("'unsafe-inline'") && !guarded) return "script-src 'unsafe-inline' içeriyor";
  const open = values.find((v) => ['*', 'http:', 'https:', 'data:'].includes(v));
  if (open && !values.includes("'strict-dynamic'")) return `script-src ${open} kaynağına izin veriyor`;
  return undefined;
}

export function mixedContent(html: string): string | undefined {
  const clean = html.replace(/<!--[\s\S]*?-->/g, '');
  const src = /<(?:script|iframe)\b[^>]*?\ssrc\s*=\s*["']?(http:\/\/[^"'\s>]+)/i.exec(clean);
  const css = /<link\b(?=[^>]*\srel\s*=\s*["']?stylesheet)[^>]*?\shref\s*=\s*["']?(http:\/\/[^"'\s>]+)/i.exec(clean);
  return (src ?? css)?.[1];
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join(', ') : v ?? '');

export async function scanHeaders(target: Target, onCheck: OnCheck = () => {}): Promise<Scan> {
  const { host, port = 443 } = target;
  const { findings, checks, report } = collector(onCheck);

  const { first, page, cookies } = await openSite(host, port);
  const h = page.headers;
  const hsts = one(first.headers['strict-transport-security']);
  const maxAge = Number(/max-age\s*=\s*"?(\d+)/i.exec(hsts)?.[1] ?? 0);
  report('HSTS', 'temiz', maxAge >= HALF_YEAR ? [] : [{
    id: 'hsts', creature: 'hirsiz', creatureName: 'Kulak Misafiri', severity: 'orta', title: maxAge ? 'HSTS süresi çok kısa' : 'HSTS yok',
    summary: 'Tarayıcı ilk isteği şifresiz gönderebilir, araya giren biri yönlendirmeyi engelleyebilir.',
    evidence: hsts ? `Strict-Transport-Security: ${hsts.slice(0, 80)}` : 'Strict-Transport-Security başlığı yok',
    fix: 'Bütün sayfaların HTTPS ile açıldığından emin ol, sonra Strict-Transport-Security: max-age=31536000 ekle.',
  }]);

  const csp = one(h['content-security-policy']);
  const weak = csp ? weakCsp(csp) : undefined;
  report('İçerik güvenlik politikası', 'temiz', csp && !weak ? [] : [{
    id: 'csp', creature: 'yilan', creatureName: 'Sızıcı Yılan', severity: weak ? 'dusuk' : 'orta',
    title: weak ? 'İçerik güvenlik politikası gevşek' : 'İçerik güvenlik politikası yok',
    summary: weak ? 'Politika var ama sayfaya sızan bir betiği durdurmuyor.' : 'Sayfaya sızan yabancı bir betiği durduracak ikinci bir savunma bulunmuyor.',
    evidence: weak ?? (h['content-security-policy-report-only'] ? 'Politika yalnızca raporlama modunda' : 'Content-Security-Policy başlığı yok'),
    fix: weak ? 'Satır içi betikler için nonce kullan, izin verilen kaynakları tek tek yaz.' : 'Önce Report-Only ile dene, sonra yalnızca kendi kaynaklarına izin veren bir CSP ekle.',
  }]);

  const framed = !/^\s*(deny|sameorigin)/i.test(one(h['x-frame-options'])) && !/(^|[;,\s])frame-ancestors\s/i.test(csp);
  report('Çerçeve koruması', 'temiz', framed ? [{
    id: 'frame', creature: 'hayalet', creatureName: 'Çerçeve Hayaleti', severity: 'orta', title: 'Site çerçeveye alınabiliyor',
    summary: 'Başka bir site sayfanı görünmez bir çerçevede gösterip tıklamaları çalabilir.',
    evidence: 'X-Frame-Options ve frame-ancestors yok', fix: 'CSP’ye frame-ancestors ‘self’ ekle.',
  }] : []);

  report('İçerik türü koruması', 'temiz', /nosniff/i.test(one(h['x-content-type-options'])) ? [] : [{
    id: 'nosniff', creature: 'yilan', creatureName: 'Kılık Değiştiren Yılan', severity: 'dusuk', title: 'İçerik türü koruması yok',
    summary: 'Tarayıcı, yüklenen bir dosyayı betik sanıp çalıştırabilir.',
    evidence: 'X-Content-Type-Options başlığı yok', fix: 'X-Content-Type-Options: nosniff ekle.',
  }]);

  // Başlık hiç yoksa güncel tarayıcılar zaten güvenli varsayılanı kullanır.
  const referrer = one(h['referrer-policy']).toLowerCase().split(',').map((v) => v.trim()).filter(Boolean).at(-1);
  report('Adres sızıntısı', 'temiz', referrer === 'unsafe-url' ? [{
    id: 'referrer', creature: 'papagan', creatureName: 'Adres Fısıldayan', severity: 'dusuk', title: 'Tam adres başka sitelere gidiyor',
    summary: 'Bağlantıya tıklayan ziyaretçinin bulunduğu tam adres karşı siteye bildiriliyor.',
    evidence: 'Referrer-Policy: unsafe-url', fix: 'Referrer-Policy: strict-origin-when-cross-origin kullan.',
  }] : []);

  const parsed = cookies.map((c) => ({ name: c.split('=')[0].trim(), flags: c.split(';').slice(1).map((f) => f.trim().toLowerCase()) }));
  const names = (list: typeof parsed) => [...new Set(list.map((c) => c.name))].slice(0, 4).join(', ').slice(0, 100);
  const insecure = parsed.filter((c) => !c.flags.includes('secure'));
  report('Çerezlerde Secure', 'temiz', insecure.length ? [{
    id: 'cookiesecure', creature: 'kurabiye', creatureName: 'Bayat Kurabiye', severity: 'orta', title: 'Çerezler şifresiz gidebilir',
    summary: 'Secure işareti olmayan çerez, şifresiz bir istekte açıkta taşınır.',
    evidence: `Secure eksik: ${names(insecure)}`, fix: 'Bütün çerezlere Secure ekle.',
  }] : []);
  // CSRF çerezlerini betiklerin okuması gerekebilir, onlar sayılmaz.
  const readable = parsed.filter((c) => /sess|sid$|auth|token|jwt/i.test(c.name) && !/csrf|xsrf/i.test(c.name) && !c.flags.includes('httponly'));
  report('Oturum çerezinde HttpOnly', 'temiz', readable.length ? [{
    id: 'cookiehttponly', creature: 'kurabiye', creatureName: 'Kırık Kurabiye', severity: 'orta', title: 'Oturum çerezi betiklere açık',
    summary: 'Sayfaya sızan bir betik oturum çerezini okuyup hesabı ele geçirebilir.',
    evidence: `HttpOnly eksik: ${names(readable)}`, fix: 'Oturum çerezlerine HttpOnly ekle.',
  }] : []);

  const leaks = (['server', 'x-powered-by', 'x-aspnet-version'] as const)
    .filter((k) => /\d+\.\d+/.test(one(h[k])) || (k === 'x-aspnet-version' && h[k])).map((k) => `${k}: ${one(h[k]).slice(0, 60)}`);
  report('Sürüm bilgisi', 'temiz', leaks.length ? [{
    id: 'version', creature: 'papagan', creatureName: 'Geveze Papağan', severity: 'dusuk', title: 'Sunucu sürümünü söylüyor',
    summary: 'Sürümü bilen biri, o sürümün bilinen açıklarını doğrudan deneyebilir.',
    evidence: leaks.join(', '), fix: 'Sunucu ayarından sürüm bilgisini gizle ve yazılımı güncel tut.',
  }] : []);

  const cors = one(h['access-control-allow-origin']) === FOREIGN && /true/i.test(one(h['access-control-allow-credentials']));
  report('Kaynak paylaşımı (CORS)', 'temiz', cors ? [{
    id: 'cors', creature: 'truva', creatureName: 'Truva Atı', severity: 'yuksek', title: 'Her siteye kapı açan CORS',
    summary: 'Başka bir site, ziyaretçinin oturumuyla senin verilerini okuyabilir.',
    evidence: 'Yabancı Origin, Allow-Credentials ile kabul edildi', fix: 'İzin verilen kaynakları sabit bir listeyle sınırla.',
  }] : []);

  const mixed = mixedContent(page.body);
  report('Şifresiz içerik', 'temiz', mixed ? [{
    id: 'mixed', creature: 'hirsiz', creatureName: 'Araya Giren', severity: 'orta', title: 'Sayfa şifresiz dosya çağırıyor',
    summary: 'HTTP ile çağrılan dosyalar engellenir ya da yolda değiştirilebilir.',
    evidence: mixed.slice(0, 120), fix: 'Dosya adreslerini https:// ile başlat.',
  }] : []);

  return { stage: 'kalkan', target: host, real: true, scannedAt: new Date().toISOString(), findings: (findings as Finding[]).sort(bySeverity), checks };
}
