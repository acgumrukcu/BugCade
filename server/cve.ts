/**
 * Sunucunun söylediği sürümü bilinen açıklarla eşleştirir.
 * Kaynaklar: NVD (sürüme göre CVE), OSV (GHSA numarasının CVE karşılığı) ve
 * CISA'nın gerçek saldırılarda kullanılan açıklar listesi. Bu servislere yalnızca
 * yazılım adı, sürüm ve açık numarası gider; sitenin adresi gitmez.
 */
import type { Finding } from '../src/data/scan.ts';
import { ScanError } from './collect.ts';

export interface Cve {
  id: string;
  /** CVSS puanı; henüz puanlanmadıysa yok. */
  score?: number;
}
export interface CveSource {
  /** Bu sürümü etkileyen açıklar. */
  cves(cpe: string): Promise<Cve[]>;
  aliases(ghsa: string): Promise<string | undefined>;
  exploited(): Promise<Set<string>>;
}

interface NvdCve {
  id: string;
  vulnStatus?: string;
  metrics?: Record<string, { type?: string; cvssData?: { baseScore?: number } }[]>;
}

/** Yeni puanlama varsa o, yoksa bir önceki; NVD'nin kendi puanı ("Primary") öndedir. */
export function scoreOf({ metrics = {} }: NvdCve): number | undefined {
  for (const key of ['cvssMetricV40', 'cvssMetricV31', 'cvssMetricV30', 'cvssMetricV2']) {
    const list = metrics[key] ?? [];
    const score = (list.find((m) => m.type === 'Primary') ?? list[0])?.cvssData?.baseScore;
    if (score !== undefined) return score;
  }
  return undefined;
}

const json = async (url: string, ms: number) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json();
};

const DAY = 86_400_000;
let kev: { at: number; ids: Set<string> } | undefined;

export const onlineCves: CveSource = {
  async cves(cpe) {
    const body = await json(`https://services.nvd.nist.gov/rest/json/cves/2.0?cpeName=${encodeURIComponent(cpe)}&isVulnerable&noRejected`, 25_000);
    return (body.vulnerabilities as { cve: NvdCve }[]).map(({ cve }) => ({ id: cve.id, score: scoreOf(cve) }));
  },
  async aliases(ghsa) {
    const { aliases = [] } = await json(`https://api.osv.dev/v1/vulns/${encodeURIComponent(ghsa)}`, 8000);
    return (aliases as string[]).find((a) => a.startsWith('CVE-'));
  },
  async exploited() {
    if (kev && Date.now() - kev.at < DAY) return kev.ids;
    const { vulnerabilities } = await json('https://raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json', 20_000);
    kev = { at: Date.now(), ids: new Set((vulnerabilities as { cveID: string }[]).map((v) => v.cveID)) };
    return kev.ids;
  },
};

export interface Product {
  id: string;
  label: string;
  version: string;
  cpe: string;
  /** Dağıtımın paketi: açık, sürüm numarası değişmeden kapatılmış olabilir. */
  distro: boolean;
}

const KNOWN: { id: string; label: string; cpe: string; at: RegExp }[] = [
  { id: 'apache', label: 'Apache', cpe: 'apache:http_server', at: /\bApache\/(\d+\.\d+\.\d+)/i },
  { id: 'nginx', label: 'nginx', cpe: 'f5:nginx', at: /\bnginx\/(\d+\.\d+\.\d+)/i },
  { id: 'php', label: 'PHP', cpe: 'php:php', at: /\bPHP\/(\d+\.\d+\.\d+)/i },
  { id: 'openssl', label: 'OpenSSL', cpe: 'openssl:openssl', at: /\bOpenSSL\/(\d+\.\d+\.\d+[a-z]?)/i },
  { id: 'iis', label: 'IIS', cpe: 'microsoft:internet_information_services', at: /\bMicrosoft-IIS\/(\d+\.\d+)/i },
];

export function products(server: string, wordpress?: string): Product[] {
  const distro = /\((?:Ubuntu|Debian|CentOS|Red Hat|Rocky|AlmaLinux|Fedora|Amazon|Unix)[^)]*\)|\+deb\d|ubuntu|\.el\d/i.test(server);
  const list = KNOWN.flatMap(({ at, cpe, ...rest }) => {
    const version = at.exec(server)?.[1];
    return version ? [{ ...rest, version, distro, cpe: `cpe:2.3:a:${cpe}:${version}:*:*:*:*:*:*:*` }] : [];
  });
  if (wordpress) list.push({ id: 'wordpress', label: 'WordPress', version: wordpress, distro: false, cpe: `cpe:2.3:a:wordpress:wordpress:${wordpress}:*:*:*:*:*:*:*` });
  // NVD anahtarsız kullanımda 30 saniyede beş isteğe izin verir.
  return list.slice(0, 3);
}

export async function matchCves(list: Product[], source: CveSource): Promise<{ findings: Finding[]; unclear: boolean }> {
  if (!list.length) return { findings: [], unclear: false };
  let unclear = false;
  const exploited = await source.exploited().catch(() => new Set<string>());
  const findings: Finding[] = [];
  for (const p of list) {
    const found = await source.cves(p.cpe).catch((e) => {
      if (e instanceof ScanError) throw e;
      unclear = true;
      return [];
    });
    if (!found.length) continue;
    const live = found.filter((c) => exploited.has(c.id));
    found.sort((a, b) => Number(exploited.has(b.id)) - Number(exploited.has(a.id)) || (b.score ?? 0) - (a.score ?? 0));
    const top = Math.max(...found.map((c) => c.score ?? 0));
    // Sürüm numarası tek başına kesin kanıt değildir; "kritik" yalnızca gerçek saldırılarda kullanılan açığa verilir.
    const severity = p.distro ? 'orta' : live.length ? 'kritik' : top >= 7 ? 'yuksek' : top >= 4 || !top ? 'orta' : 'dusuk';
    const cves = found.map((c) => c.id);
    findings.push({
      id: `cve-${p.id}`, creature: live.length ? 'robot' : 'fare', creatureName: live.length ? `${p.label} Avcısı Robot` : `${p.label} Kemirgeni`, severity,
      title: `${p.label} ${p.version}: ${found.length} bilinen CVE`,
      summary: live.length ? `Bu sürümün ${live.length} açığı gerçek saldırılarda kullanılıyor.` : 'Bu sürümün numarası bilinen açıklarla eşleşiyor.',
      evidence: found.slice(0, 3).map((c) => (c.score === undefined ? c.id : `${c.id} (CVSS ${c.score})`)).join(', ') + (found.length > 3 ? ` ve ${found.length - 3} tane daha` : ''),
      fix: `${p.label} yazılımını güncelle.${p.distro ? ' İşletim sistemin açıkları sürüm numarasını değiştirmeden kapatmış olabilir, önce paket güncellemelerine bak.' : ''} Bazı CVE’ler yalnızca belirli ayarlarda geçerlidir.`,
      items: cves,
    });
  }
  return { findings, unclear };
}
