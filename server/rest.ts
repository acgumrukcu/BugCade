/**
 * Tercüman: API'lerin dışarıya fazla konuşup konuşmadığına bakar. Oturum açmaz, yalnızca okuma isteği
 * atar. Yanıttaki değerler rapora yazılmaz; yalnızca adres ve alan adları görünür.
 */
import { randomBytes } from 'node:crypto';
import { bySeverity, type Check, type Finding, type Scan } from '../src/data/scan.ts';
import { collector, ScanError, type OnCheck, type Target } from './collect.ts';
import { fetchPage, FOREIGN, openSite, ownScripts, pause, RISKY, STACK, type Ask, type Page } from './site.ts';

const PEEK = 64 * 1024;
const DOCS = ['/openapi.json', '/swagger.json', '/v3/api-docs', '/v2/api-docs', '/api-docs', '/swagger/v1/swagger.json', '/api/openapi.json', '/api/swagger.json', '/api/docs.json'];
const GRAPHQL = ['/graphql', '/api/graphql', '/v1/graphql', '/graphql/v1'];
const COMMON = ['/api', '/api/v1', '/api/users', '/api/v1/users', '/api/customers', '/api/orders', '/api/admin', '/api/config', '/api/settings'];
const TOOLS: [path: string, match: RegExp][] = [
  ['/metrics', /^# (?:HELP|TYPE) \w+/m], ['/api/metrics', /^# (?:HELP|TYPE) \w+/m], ['/actuator', /"_links"\s*:\s*\{[\s\S]*"(?:health|env|beans|heapdump)"/],
  ['/debug/pprof/', /Types of profiles available|\/debug\/pprof\/<\/title>/], ['/telescope/requests', /<title>Telescope/i], ['/_profiler/', /Symfony Profiler/i], ['/graphiql', /GraphiQL/],
];

/** Kişisel ya da gizli veri taşıyan alan adları. */
const PRIVATE = /^(e-?mail|eposta|phone|telefon|gsm|mobile|password|parola|sifre|passwd|password_?hash|address|adres|birth_?date|dogum_?tarihi|tc_?(no|kimlik)|ssn|iban|card_?number|credit_?card|api_?key|secret|access_?token|refresh_?token)$/i;
const SECRET = /pass|parola|sifre|secret|token|key|card|iban|ssn|tc/i;

export function parse(page: Page | undefined): unknown {
  if (!page || page.status !== 200 || !/^\s*[[{]/.test(page.body)) return undefined;
  try {
    return JSON.parse(Buffer.from(page.body, 'latin1').toString('utf8'));
  } catch {
    return undefined;
  }
}

/** Dolu gelen kişisel alanların adları; değerler hiç saklanmaz. */
export function privateFields(value: unknown, depth = 0): string[] {
  if (!value || typeof value !== 'object' || depth > 5) return [];
  const rows = Array.isArray(value) ? value.slice(0, 5) : [value];
  return [...new Set(rows.flatMap((row) => Object.entries((row ?? {}) as object).flatMap(([k, v]) =>
    PRIVATE.test(k) && ((typeof v === 'string' && v.length > 3 && !/^[*•x.]+$/i.test(v)) || typeof v === 'number') ? [k] : privateFields(v, depth + 1))))];
}

interface Spec {
  basePath?: string;
  servers?: { url?: string }[];
  security?: object[];
  paths?: Record<string, { get?: { security?: object[]; parameters?: { required?: boolean; in?: string }[] } }>;
}
/** Belgeye göre kimlik isteyen, parametresiz GET adresleri. */
export function lockedPaths(spec: Spec, origin: string): string[] {
  const base = spec.basePath ?? URL.parse(spec.servers?.[0]?.url ?? '/', origin)?.pathname ?? '/';
  const server = URL.parse(spec.servers?.[0]?.url ?? '/', origin);
  // Belge başka bir sunucuyu gösteriyorsa oraya istek atılmaz.
  if (server && server.origin !== new URL(origin).origin) return [];
  return Object.entries(spec.paths ?? {}).flatMap(([path, ops]) => {
    const get = ops?.get;
    const security = get?.security ?? spec.security ?? [];
    if (!get || !security.length || security.some((s) => !Object.keys(s).length)) return [];
    if (path.includes('{') || get.parameters?.some((p) => p.required) || RISKY.test(path)) return [];
    return [`${base.replace(/\/$/, '')}${path}`];
  });
}

/** Sayfa betiklerinde geçen, okuma isteği atmaya uygun API adresleri. */
export function apiPaths(source: string): string[] {
  const found = [...source.matchAll(/["'`](\/(?:api|rest|v\d+)\/[\w\-/.]{1,80})["'`]/g)].map((m) => m[1]);
  return [...new Set(found)].filter((p) => !RISKY.test(p) && !/\.(js|css|png|svg|jpe?g|webp|woff2?)$/i.test(p));
}

export async function scanApi(target: Target, onCheck: OnCheck = () => {}): Promise<Scan> {
  const { findings, checks, report } = collector(onCheck);
  const site = await openSite(target.host, target.port ?? 443, false);
  if (site.page.status === 429 || site.page.status >= 500) throw new ScanError(`Site ${site.page.status} yanıtı verdi. Biraz sonra yeniden dene.`);
  const origin = `https://${site.host}:${site.port}`;
  const seen = new Map<string, Page | undefined>();
  let failed = 0;
  const ask = async (path: string, options?: Ask) => {
    const key = JSON.stringify([path, options]);
    if (!seen.has(key)) {
      await pause(60);
      const page = await fetchPage(site.host, site.port, path, PEEK, options).catch(() => undefined);
      if (!page || page.status === 429 || page.status === 503) failed++;
      seen.set(key, page);
    }
    return seen.get(key);
  };
  /** Kontrol sırasında yanıt alınamayan ya da sınıra takılan istek olduysa "temiz" denmez. */
  const check = async (name: string, look: () => Promise<Finding[]>) => {
    const before = failed;
    const found = await look();
    const result: Check['result'] = failed > before ? 'belirsiz' : 'temiz';
    report(name, result, found, 'Site bazı istekleri yanıtlamadı ya da yavaşla dedi. Biraz sonra yeniden tara.');
  };

  let spec: Spec | undefined;
  await check('API belgeleri', async () => {
    for (const path of DOCS) {
      const page = await fetchPage(site.host, site.port, path, 512 * 1024).catch(() => undefined);
      if (!page || page.status === 429 || page.status === 503) failed++;
      const doc = parse(page) as (Spec & { openapi?: string; swagger?: string }) | undefined;
      if (!doc?.paths || !(doc.openapi ?? doc.swagger)) continue;
      spec = doc;
      return [{
        id: 'apidocs', creature: 'tablet', creatureName: 'Konuşan Tablet', severity: 'dusuk', title: 'API belgesi herkese açık',
        summary: 'Bütün API adresleri ve alanları hazır liste olarak okunabiliyor.',
        evidence: `${path}: ${Object.keys(doc.paths).length} adres`, fix: 'Herkese açık olması gerekmiyorsa belgeyi yayın ortamında kapat ya da girişe bağla.',
      }];
    }
    return [];
  });

  await check('GraphQL şeması', async () => {
    const query = '{__schema{queryType{name}}}';
    for (const path of GRAPHQL) {
      const open = (p?: Page) => /"queryType"\s*:\s*\{\s*"name"/.test(p?.body ?? '');
      const page = await ask(`${path}?query=${encodeURIComponent(query)}`);
      if (page?.status === 404 && path !== GRAPHQL[0]) continue;
      if (open(page) || open(await ask(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) }))) {
        return [{
          id: 'graphql', creature: 'sfenks', creatureName: 'Sırrını Söyleyen Sfenks', severity: 'dusuk', title: 'GraphQL şeması herkese açık',
          summary: 'API’nin bütün sorguları ve alanları dışarıdan listelenebiliyor.',
          evidence: `${path} şema sorgusuna yanıt verdi`, fix: 'Yayın ortamında introspection özelliğini kapat, sorgu derinliğine sınır koy.',
        }];
      }
    }
    return [];
  });

  await check('Kimlik sormayan adresler', async () => {
    const open: string[] = [];
    for (const path of spec ? lockedPaths(spec, origin).slice(0, 15) : []) {
      if (parse(await ask(path)) !== undefined) open.push(path);
    }
    return open.length ? [{
      id: 'apiauth', creature: 'sfenks', creatureName: 'Uyuyan Sfenks', severity: 'yuksek', title: 'Giriş isteyen API girişsiz açılıyor',
      summary: 'Belgesinde kimlik gerektiği yazan adresler, kimliksiz isteğe veri döndü.', items: open,
      evidence: open.slice(0, 3).join(', ').slice(0, 160), fix: 'Kimlik ve yetki denetimini bütün API adreslerinde sunucu tarafında zorunlu kıl.',
    }] : [];
  });

  const scripts = await Promise.all(ownScripts(site).slice(0, 6).map((u) => fetchPage(site.host, Number(u.port) || 443, u.pathname + u.search).catch(() => undefined)));
  const known = apiPaths([site.page.body, ...scripts.map((s) => s?.body ?? '')].join('\n'));
  const paths = [...new Set([...known.slice(0, 14), ...COMMON])];
  await check('Kişisel veri sızıntısı', async () => {
    const leaks: { path: string; fields: string[] }[] = [];
    for (const path of paths) {
      const fields = privateFields(parse(await ask(path)));
      if (fields.length) leaks.push({ path, fields });
    }
    const fields = [...new Set(leaks.flatMap((l) => l.fields))];
    return leaks.length ? [{
      id: 'apidata', creature: 'cin', creatureName: 'Geveze Cin', severity: fields.some((f) => SECRET.test(f)) ? 'kritik' : 'yuksek', title: 'API kişisel veri döndürüyor',
      summary: 'Giriş yapmamış biri kişisel ya da gizli görünen alanları okuyabiliyor.', items: leaks.map((l) => l.path),
      evidence: `${leaks[0].path}: ${leaks[0].fields.slice(0, 4).join(', ')} alanları dolu${leaks.length > 1 ? ` ve ${leaks.length - 1} adres daha` : ''}`,
      fix: 'Adresi girişe bağla, her kullanıcıya yalnızca kendi kaydını ve gereken alanları döndür. Bunlar bilerek yayınladığın iletişim bilgileriyse sorun yok.',
    }] : [];
  });

  await check('WordPress kullanıcı listesi', async () => {
    const users = parse(await ask('/wp-json/wp/v2/users'));
    return Array.isArray(users) && users.some((u) => u?.slug) ? [{
      id: 'wpusers', creature: 'cekirge', creatureName: 'Liste Kemiren Çekirge', severity: 'dusuk', title: 'WordPress kullanıcı adları listeleniyor',
      summary: 'Parola deneyen botlar geçerli kullanıcı adlarını buradan öğrenir.',
      evidence: `/wp-json/wp/v2/users: ${users.length} kullanıcı`, fix: 'Bu REST adresini girişsiz ziyaretçilere kapat, iki aşamalı doğrulama kullan.',
    }] : [];
  });

  await check('API kaynak paylaşımı (CORS)', async () => {
    for (const path of paths) {
      const h = (await ask(path))?.headers;
      if (h?.['access-control-allow-origin'] === FOREIGN && /true/i.test(String(h['access-control-allow-credentials']))) {
        return [{
          id: 'apicors', creature: 'cin', creatureName: 'Herkese Hizmet Eden Cin', severity: 'yuksek', title: 'API her siteye kapı açıyor',
          summary: 'Başka bir site, ziyaretçinin oturumuyla API’den veri okuyabilir.',
          evidence: `${path}: yabancı Origin, Allow-Credentials ile kabul edildi`, fix: 'İzin verilen kaynakları sabit bir listeyle sınırla.',
        }];
      }
    }
    return [];
  });

  await check('API hata ayrıntıları', async () => {
    const odd = `bugcade-${randomBytes(4).toString('hex')}`;
    for (const path of [`/api/${odd}`, `/api/${odd}/%5B%5D?id=%5B%5D`, `/api/v1/${odd}`]) {
      const page = await ask(path);
      const hit = STACK.exec(page?.body ?? '');
      if (hit) {
        return [{
          id: 'apierror', creature: 'tablet', creatureName: 'Çatlak Tablet', severity: 'orta', title: 'API hatası iç yapıyı gösteriyor',
          summary: 'Hata yanıtında kod dosyaları ve yolları görünüyor, saldırgana yol gösterir.',
          evidence: `/api altında olmayan bir adres, ${page!.status}: hata dökümü`, fix: 'Yayın ortamında hata ayıklama kipini kapat, kullanıcıya genel bir hata mesajı göster.',
        }];
      }
    }
    return [];
  });

  await check('TRACE yöntemi', async () => {
    const mark = randomBytes(6).toString('hex');
    const page = await ask('/', { method: 'TRACE', headers: { 'X-BugCade': mark } });
    return page?.status === 200 && page.body.includes(mark) ? [{
      id: 'trace', creature: 'cekirge', creatureName: 'Yankı Çekirgesi', severity: 'dusuk', title: 'TRACE yöntemi açık',
      summary: 'Sunucu gelen isteği başlıklarıyla geri okuyor, gizli başlıklar açığa çıkabilir.',
      evidence: 'TRACE / isteği aynen geri döndü', fix: 'Sunucuda TRACE yöntemini kapat (Apache: TraceEnable off).',
    }] : [];
  });

  await check('Geliştirici araçları', async () => {
    const open: string[] = [];
    for (const [path, match] of TOOLS) {
      const page = await ask(path);
      if (page?.status === 200 && match.test(page.body)) open.push(path);
    }
    return open.length ? [{
      id: 'apitools', creature: 'cin', creatureName: 'Şişesinden Kaçan Cin', severity: 'orta', title: 'Geliştirici aracı dışarıya açık', items: open,
      summary: 'Ölçüm ya da hata ayıklama sayfası uygulamanın iç işleyişini gösteriyor.',
      evidence: `${open.join(', ')} açılıyor`, fix: 'Bu adresleri yalnızca iç ağa ya da girişe aç.',
    }] : [];
  });

  return { stage: 'tercuman', target: target.host, real: true, scannedAt: new Date().toISOString(), findings: findings.sort(bySeverity), checks };
}
