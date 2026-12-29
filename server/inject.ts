/**
 * Simyacı: adres parametrelerine zararsız deneme girdileri gönderip sitenin onları nasıl karşıladığına bakar.
 *
 * Sınırlar: yalnızca GET istekleri atılır, POST formları gönderilmez, işlem yaptığını düşündüren adreslere
 * dokunulmaz. SQL denemeleri yalnızca koşulu daraltır (AND), veri çekmez, bekletme komutu göndermez.
 * İstekler sırayla ve aralıklı gider, sayıları sınırlıdır; site yavaşla derse tarama durur.
 */
import { randomBytes } from 'node:crypto';
import { bySeverity, type Check, type Finding, type Scan } from '../src/data/scan.ts';
import { collector, ScanError, type OnCheck, type Target } from './collect.ts';
import { fetchPage, FOREIGN, openSite, ownScripts, pause, RISKY, STACK, type Page, type Site } from './site.ts';

const MAX_PARAMS = 10;
const MAX_PAGES = 12;
const GAP = 120;

export interface Param {
  path: string;
  name: string;
  value: string;
  /** Aynı adresteki diğer parametreler. */
  rest: [string, string][];
}

const SQL_ERROR = /You have an error in your SQL syntax|check the manual that corresponds to your (?:MySQL|MariaDB)|Unclosed quotation mark after the character string|quoted string not properly terminated|unterminated quoted string at or near|syntax error at or near "|SQLSTATE\[\w+\]|ORA-\d{5}|SQLite3?::(?:SQLException|query)|SQLITE_ERROR|near "[^"]*": syntax error|PG::SyntaxError|mysqli?_(?:query|fetch)\w*\(\)|System\.Data\.SqlClient|com\.mysql\.jdbc|org\.postgresql\.util\.PSQLException/i;
const REDIRECT = /^(?:next|url|return|return_?(?:url|to)|redirect\w*|dest|destination|continue|goto|target|donus|yonlendir)$/i;

/** Bağlantısı verilmese de sık kullanılan arama adresleri. */
const SEARCH = ['/?s=', '/?q=', '/search?q=', '/arama?q=', '/ara?q='];

/** Aynı sitenin adresiyse asıl adrese çevirir: bağlantılar www'li, www'siz ya da http:// yazılmış olabilir. */
function own(href: string, base: URL): URL | undefined {
  const url = URL.parse(href, base);
  const bare = (h: string) => h.replace(/^www\./, '');
  if (!url || !/^https?:$/.test(url.protocol) || bare(url.hostname) !== bare(base.hostname)) return undefined;
  if (url.port && url.port !== base.port) return undefined;
  return new URL(url.pathname + url.search, base.origin);
}

const text = (html: string) => html.replaceAll('&amp;', '&');

/** Sayfadaki iç bağlantılar ve GET formları; işlem yapan adresler atlanır. */
export function harvest(html: string, base: URL): { links: string[]; params: Param[] } {
  const clean = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[\s\S]*?<\/script>/gi, '');
  const links: string[] = [];
  const params: Param[] = [];
  const add = (url: URL, pairs: [string, string][]) => {
    for (const [name, value] of pairs) {
      if (/csrf|token|nonce|^utm_|^fbclid$|^gclid$/i.test(name)) continue;
      params.push({ path: url.pathname, name, value, rest: pairs.filter(([n]) => n !== name) });
    }
  };
  for (const [, href] of clean.matchAll(/<a\b[^>]*?\shref\s*=\s*["']([^"']+)["']/gi)) {
    const url = own(text(href), base);
    if (!url || RISKY.test(url.pathname + url.search)) continue;
    if (/\.(pdf|zip|jpe?g|png|webp|gif|svg|mp4|docx?|xlsx?|ics|xml)$/i.test(url.pathname)) continue;
    links.push(url.pathname + url.search);
    add(url, [...url.searchParams]);
  }
  for (const [, attrs, inner] of clean.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)) {
    if (/\bmethod\s*=\s*["']?(?!get)\w/i.test(attrs)) continue;
    const url = own(text(/\baction\s*=\s*["']([^"']*)/i.exec(attrs)?.[1] ?? ''), base);
    if (!url || RISKY.test(url.pathname) || /type\s*=\s*["']?password/i.test(inner)) continue;
    const pairs = [...inner.matchAll(/<(?:input|select|textarea)\b[^>]*>/gi)].flatMap(([tag]): [string, string][] => {
      const get = (k: string) => new RegExp(`\\b${k}\\s*=\\s*["']([^"']*)`, 'i').exec(tag)?.[1];
      const name = get('name');
      return name && !/^(submit|button|file|image)$/i.test(get('type') ?? '') ? [[text(name), text(get('value') ?? '') || 'deneme']] : [];
    });
    // İşlem seçen gizli alan (action=delete gibi) varsa form gönderilmez.
    if (!RISKY.test(pairs.flat().join(' '))) add(url, pairs);
  }
  return { links: [...new Set(links)], params };
}

/** Betiklerde geçen parametreli adresler: "/api/ara?q=" + metin gibi. */
export function scriptParams(source: string, base: URL): Param[] {
  return [...source.matchAll(/["'`]((?:https:\/\/[\w.-]+)?\/[\w\-/.]*\?[\w.-]+=[^"'`\s<>\\]*)/g)].flatMap(([, raw]) => {
    const url = own(raw.replace(/\$\{[^}]*\}?/g, ''), base);
    if (!url || RISKY.test(url.pathname + url.search) || /\.(js|css|png|svg|jpe?g|webp|woff2?)$/i.test(url.pathname)) return [];
    return harvest(`<a href="${url.pathname}${url.search.replace(/=(?=&|$)/g, '=1')}">`, base).params;
  });
}

/** İşaret, kaçışsız olarak HTML'e, bir özniteliğe ya da betiğe düştü mü. */
export function reflects(body: string, mark: string): boolean {
  if (body.includes(`<${mark}>`)) return true;
  for (let at = body.indexOf(`${mark}"'`); at >= 0; at = body.indexOf(`${mark}"'`, at + 1)) {
    const before = body.slice(0, at);
    if (before.lastIndexOf('<') > before.lastIndexOf('>')) return true;
    if (before.toLowerCase().lastIndexOf('<script') > before.toLowerCase().lastIndexOf('</script')) return true;
  }
  return false;
}

/** Karşılaştırma için: gönderilen girdi, sayılar ve rastgele kodlar metinden çıkarılır. */
function shape(page: Page, sent: string): string {
  const esc = sent.replaceAll('&', '&amp;').replaceAll("'", '&#039;');
  const forms = [sent, encodeURIComponent(sent), esc, sent.replaceAll("'", '&#39;'), sent.replaceAll("'", '&#x27;'), new URLSearchParams([['', sent]]).toString().slice(1)];
  let body = page.body;
  for (const f of forms) body = body.replaceAll(f, '');
  return `${page.status}|${body.replace(/[0-9a-f]{8,}|\d+/gi, '')}`;
}

export function passwordForm(html: string, base: URL): string | undefined {
  for (const [, attrs, inner] of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)) {
    if (!/type\s*=\s*["']?password/i.test(inner)) continue;
    const action = URL.parse(text(/\baction\s*=\s*["']([^"']*)/i.exec(attrs)?.[1] ?? ''), base);
    if (action?.protocol === 'http:') return 'parola formu http:// adresine gidiyor';
    // Betikle gönderilen formda method yazmayabilir; yalnızca açıkça GET yazan sayılır.
    if (/\bmethod\s*=\s*["']?get\b/i.test(attrs)) return 'parola formu GET ile gönderiliyor';
  }
  return undefined;
}

async function explore(site: Site, base: URL, get: (path: string, max?: number) => Promise<Page | undefined>) {
  const pages: { path: string; body: string }[] = [{ path: site.path, body: site.page.body }];
  const first = harvest(site.page.body, base);
  const found = [...first.params];
  // Betikle çizilen sitelerde bağlantılar sayfada görünmez, site haritasından okunur.
  let map = (await get('/sitemap.xml'))?.body ?? '';
  const locs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<\s]+)/gi)].map(([, l]) => own(text(l), base)).filter((u) => !!u);
  const nested = /<sitemapindex/i.test(map) ? locs(map)[0] : undefined;
  if (nested) map = (await get(nested.pathname + nested.search))?.body ?? '';
  const listed = harvest(locs(map).slice(0, 500).map((u) => `<a href="${u.pathname}${u.search}">`).join(''), base);
  found.push(...listed.params);

  // Her farklı sayfa kalıbından birer örnek yeter.
  const kinds = new Map<string, string>();
  for (const l of [...first.links, ...listed.links]) {
    const kind = l.replace(/\?.*/, '').replace(/[^/]*\d[^/]*/g, '#').split('/').slice(0, 3).join('/');
    if (!kinds.has(kind) && l !== site.path) kinds.set(kind, l);
  }
  for (const path of [...kinds.values()].slice(0, MAX_PAGES)) {
    const page = await get(path);
    if (page?.status !== 200 || !/html/i.test(page.headers['content-type'] ?? 'html')) continue;
    pages.push({ path, body: page.body });
    found.push(...harvest(page.body, new URL(path, base)).params);
  }
  const inline = [...site.page.body.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join('\n');
  const scripts = [inline];
  for (const u of ownScripts(site).slice(0, 8)) scripts.push((await get(u.pathname + u.search, 512 * 1024))?.body ?? '');
  found.push(...scriptParams(scripts.join('\n'), base));
  if (!found.length) {
    // Tahmin edilen adres, aranan sözcüğü sayfada gösteriyorsa gerçekten çalışıyordur.
    for (const guess of SEARCH) {
      const word = `bugcade${randomBytes(3).toString('hex')}`;
      const page = await get(guess + word);
      if (page?.status !== 200 || !page.body.includes(word)) continue;
      found.push(...harvest(`<a href="${guess}deneme">`, base).params);
      break;
    }
  }
  return { pages, found };
}

/** Kullanıcının yazdığı adresleri parametrelerine ayırır; denenemeyecek adresi nedeniyle geri çevirir. */
export function chosenParams(addresses: string[], base: URL): Param[] {
  return addresses.flatMap((a) => {
    const url = own(/^https?:\/\//i.test(a) || a.startsWith('/') ? a : `/${a}`, base);
    const shown = a.slice(0, 80);
    if (!url) throw new ScanError(`${shown} bu siteye ait değil. ${base.hostname} içinden bir adres yaz.`);
    if (!url.search) throw new ScanError(`${shown} adresinde parametre yok. Örnek: /arama?q=deneme`);
    if (RISKY.test(url.pathname + url.search)) throw new ScanError(`${shown} bir işlem yapıyor gibi görünüyor. Zarar vermemek için denenmez.`);
    return [...url.searchParams].map(([name, value], _, all) => ({ path: url.pathname, name, value: value || 'deneme', rest: all.filter(([n]) => n !== name) }));
  });
}

type Kind = 'xss' | 'error' | 'bool' | 'ssti' | 'crlf' | 'go' | 'stack';
/** Bir kontrolün denemelerinin sonu: ok yanıt alındı, engel güvenlik duvarı kesti, kayip yanıt gelmedi, oynak sayfa sürekli değişiyor. */
interface Tally { ok: number; engel: number; kayip: number; oynak: number }

/** Kontrolün denemelerine bakıp temiz denip denemeyeceğine karar verir. */
export function verdict(t: Tally): { result: Check['result']; why?: string } {
  if (t.engel) return { result: 'belirsiz', why: 'Site denemeleri engelledi (403 ya da 406). Güvenlik duvarı kesiyor olabilir: kendi IP adresine kısa süreliğine izin verip yeniden tara.' };
  if (t.kayip) return { result: 'belirsiz', why: 'Bazı denemelere yanıt gelmedi ya da site yavaşla dedi. Biraz sonra yeniden tara.' };
  if (t.oynak) return { result: 'belirsiz', why: 'Sayfanın içeriği her açılışta değiştiği için iki yanıt karşılaştırılamadı.' };
  return { result: 'temiz' };
}

export async function scanInjection(target: Target, onCheck: OnCheck = () => {}): Promise<Scan> {
  const { findings, checks, report } = collector(onCheck);
  const site = await openSite(target.host, target.port ?? 443);
  const base = new URL(`https://${site.host}:${site.port}${site.path}`);
  const asked = chosenParams(target.addresses ?? [], base);
  let stopped = false;
  const get = async (path: string, max = 256 * 1024 + 1) => {
    if (stopped) return undefined;
    await pause(GAP);
    const page = await fetchPage(site.host, site.port, path, max).catch(() => undefined);
    // Site yavaşla diyorsa ya da zorlanıyorsa ısrar edilmez.
    if (page?.status === 429 || page?.status === 503) stopped = true;
    return page;
  };
  const { pages, found } = await explore(site, base, get);
  found.sort((a, b) => Number(REDIRECT.test(b.name)) - Number(REDIRECT.test(a.name)));
  const params = [...new Map([...asked, ...found].map((p) => [`${p.path}|${p.name}`, p])).values()];
  const send = (p: Param, value: string) => get(`${p.path}?${new URLSearchParams([...p.rest, [p.name, value]])}`);
  const where = (list: Param[]) => list.slice(0, 3).map((p) => `${p.path}?${p.name}=`).join(', ').slice(0, 160);
  const items = (list: Param[]) => list.map((p) => `${p.path}?${p.name}`);

  const hit: Record<Kind, Param[]> = { xss: [], error: [], bool: [], ssti: [], crlf: [], go: [], stack: [] };
  const zero = (): Tally => ({ ok: 0, engel: 0, kayip: 0, oynak: 0 });
  const tally: Record<Kind, Tally> = { xss: zero(), error: zero(), bool: zero(), ssti: zero(), crlf: zero(), go: zero(), stack: zero() };
  const KINDS = Object.keys(hit) as Kind[];
  const fits = (k: Kind, p: Param) => k !== 'go' || REDIRECT.test(p.name);
  let tried = 0;
  let dead = 0;
  for (const p of params.slice(0, MAX_PARAMS)) {
    const normal = await send(p, p.value);
    if (!normal || [429, 503].includes(normal.status)) {
      for (const k of KINDS) if (fits(k, p)) tally[k].kayip++;
      continue;
    }
    // Normal istekte de açılmayan adres denenemez.
    if (normal.status >= 400) {
      dead++;
      continue;
    }
    tried++;
    const mark = `bc${randomBytes(4).toString('hex')}`;
    const html = (page?: Page) => /html/i.test(page?.headers['content-type'] ?? 'text/html');
    const probe = async (value: string, ...kinds: Kind[]) => {
      const page = await send(p, value);
      const end = !page || [429, 503].includes(page.status) ? 'kayip' : [403, 406].includes(page.status) ? 'engel' : 'ok';
      for (const k of kinds) tally[k][end]++;
      return page;
    };

    const echo = await probe(`${mark}"'<${mark}>`, 'xss');
    if (echo && html(echo) && reflects(echo.body, mark)) hit.xss.push(p);

    const quote = await probe(`${p.value}'`, 'error', 'stack');
    const broke = (page?: Page) => !!page && SQL_ERROR.test(page.body) && !SQL_ERROR.test(normal.body);
    if (broke(quote)) hit.error.push(p);
    else if (quote && STACK.test(quote.body) && !STACK.test(normal.body)) hit.stack.push(p);

    // Davranış farkı: doğru koşul sayfayı değiştirmez, yanlış koşul değiştirir. İki ayrı sayıyla doğrulanır.
    if (!broke(quote)) {
      const usual = shape(normal, p.value);
      const again = await send(p, p.value);
      if (!again) tally.bool.kayip++;
      else if (shape(again, p.value) !== usual) tally.bool.oynak++;
      else {
        const forms = [(a: number, b: number) => `${p.value}' AND '${a}'='${b}`, ...(/^\d+$/.test(p.value) ? [(a: number, b: number) => `${p.value} AND ${a}=${b}`] : [])];
        for (const form of forms) {
          let same = true;
          for (const n of [41, 73]) {
            const [yes, no] = [form(n, n), form(n, n + 1)];
            const a = await probe(yes, 'bool');
            if (!a || shape(a, yes) !== usual) same = false;
            const b = same ? await probe(no, 'bool') : undefined;
            if (!b || [403, 406, 429, 503].includes(b.status) || shape(b, no) === usual) same = false;
            if (!same) break;
          }
          if (same) {
            hit.bool.push(p);
            break;
          }
        }
      }
    }

    const math = await probe(`${mark}{{1291*3}}\${1291*3}`, 'ssti');
    if (math?.body.includes(`${mark}3873`) || math?.body.includes(`${mark}{{1291*3}}3873`)) hit.ssti.push(p);

    const split = await probe(`${p.value}\r\nX-BugCade: ${mark}`, 'crlf');
    if (split?.headers['x-bugcade'] === mark) hit.crlf.push(p);

    if (REDIRECT.test(p.name)) {
      const moved = await probe(`${FOREIGN}/`, 'go');
      if (moved && moved.status >= 300 && moved.status < 400 && URL.parse(moved.headers.location ?? '', base)?.origin === FOREIGN) hit.go.push(p);
    }
  }

  // Denenecek yer bulunamadıysa ya da denemeler kesildiyse "temiz" demek yanıltıcı olur.
  const judge = (k: Kind): ReturnType<typeof verdict> => {
    const t = tally[k];
    if (t.ok + t.engel + t.kayip + t.oynak) return verdict(t);
    if (k === 'bool' && hit.error.length) return { result: 'yok', why: 'Aynı parametre zaten veritabanı hatası verdiği için ayrıca denenmedi.' };
    if (stopped) return { result: 'belirsiz', why: 'Site yavaşla dedi (429 ya da 503), tarama durduruldu. Biraz sonra yeniden tara.' };
    if (k === 'go' && tried) return { result: 'yok', why: 'Başka adrese yönlendiren bir parametre bulunamadı.' };
    if (dead) return { result: 'belirsiz', why: `Bulunan ${dead} parametreli adresin hiçbiri normal istekte de açılmadı.` };
    return { result: 'yok', why: `Bakılan ${pages.length} sayfada denenecek parametreli adres yok. Bildiğin bir tane varsa “Yeniden tara” ekranında yaz, örneğin /arama?q=deneme.` };
  };
  const settle = (name: string, k: Kind, f: Omit<Finding, 'evidence'>) => {
    const { result, why } = judge(k);
    report(name, result, one(hit[k], f), why);
  };
  const one = (list: Param[], f: Omit<Finding, 'evidence'>): Finding[] => (list.length ? [{ ...f, items: items(list), evidence: where(list) }] : []);
  settle('Yansıyan XSS', 'xss', {
    id: 'xss', creature: 'sise', creatureName: 'Zehirli Şişe', severity: 'yuksek', title: 'XSS: girilen kod sayfaya karışıyor',
    summary: 'Hazırlanmış bir bağlantı, ziyaretçinin tarayıcısında yabancı kod çalıştırabilir.', fix: 'Kullanıcıdan gelen metni sayfaya yazarken HTML olarak kaçışla, şablon motorunun otomatik kaçışını kapatma.',
  });
  settle('SQL Injection: hata mesajı', 'error', {
    id: 'sqlerror', creature: 'kazan', creatureName: 'Taşan Kazan', severity: 'kritik', title: 'SQL Injection belirtisi',
    summary: 'Tek tırnak veritabanı hatası üretti: girdi doğrudan SQL sorgusuna karışıyor.', fix: 'Sorguları parametreli yaz (prepared statement), metin birleştirerek SQL kurma. Veritabanı hatalarını ziyaretçiye gösterme.',
  });
  settle('SQL Injection: davranış farkı', 'bool', {
    id: 'sqlbool', creature: 'balcik', creatureName: 'Şekil Değiştiren Balçık', severity: 'kritik', title: 'Kör SQL Injection belirtisi',
    summary: 'Sayfa, girdiye eklenen SQL koşuluna göre değişiyor.', fix: 'Sorguları parametreli yaz (prepared statement), metin birleştirerek SQL kurma.',
  });
  settle('Şablon enjeksiyonu', 'ssti', {
    id: 'ssti', creature: 'kazan', creatureName: 'Kendi Kendine Kaynayan Kazan', severity: 'kritik', title: 'Şablon enjeksiyonu',
    summary: 'Sunucu, girdinin içindeki işlemi hesapladı. Aynı yolla sunucuda kod çalıştırılabilir.', fix: 'Kullanıcı girdisini şablonun kendisine değil, yalnızca değişken olarak ver.',
  });
  settle('Başlık enjeksiyonu', 'crlf', {
    id: 'crlf', creature: 'sise', creatureName: 'Çatlak Şişe', severity: 'yuksek', title: 'Yanıta başlık eklenebiliyor',
    summary: 'Girdideki satır sonu yanıt başlıklarına karışıyor, çerez ya da yönlendirme eklenebilir.', fix: 'Başlığa yazılan girdiden satır sonu karakterlerini temizle.',
  });
  settle('Açık yönlendirme', 'go', {
    id: 'redirect', creature: 'homunkulus', creatureName: 'Yol Şaşırtan Homunkulus', severity: 'orta', title: 'Bağlantı başka siteye yönlendirilebiliyor',
    summary: 'Senin adresinle başlayan bir bağlantı ziyaretçiyi sahte siteye götürebilir.', fix: 'Yalnızca kendi sitenin içindeki adreslere yönlendir.',
  });
  settle('Hata ayrıntıları', 'stack', {
    id: 'errors', creature: 'sinek', creatureName: 'Laboratuvar Sineği', severity: 'orta', title: 'Hata sayfası iç yapıyı gösteriyor',
    summary: 'Beklenmedik girdi, kod dosyalarını ve yollarını gösteren bir hata dökümü üretti.', fix: 'Yayın ortamında hata ayıklama kipini kapat, genel bir hata sayfası göster.',
  });
  const form = pages.map((p) => ({ path: p.path, why: passwordForm(p.body, new URL(p.path, base)) })).find((p) => p.why);
  report('Parola formları', 'temiz', form ? [{
    id: 'loginform', creature: 'homunkulus', creatureName: 'Fısıldayan Homunkulus', severity: 'yuksek', title: 'Parola formu güvensiz gönderiliyor',
    summary: 'Parola adres çubuğuna, geçmişe ya da şifresiz ağa düşebilir.', evidence: `${form.path}: ${form.why}`.slice(0, 160), fix: 'Formu POST ile ve https:// adresine gönder.',
  }] : []);

  return { stage: 'simyaci', target: target.host, real: true, scannedAt: new Date().toISOString(), findings: findings.sort(bySeverity), checks };
}
