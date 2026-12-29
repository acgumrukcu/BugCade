/** Tarama motoru ile oyunun ortak dili. Hem sunucu hem tarayıcı bu dosyayı kullanır. */
export type Severity = 'kritik' | 'yuksek' | 'orta' | 'dusuk';

/** Bulgunun oyundaki bedeni: engine.ts her tür için ayrı davranış tanımlar. */
export type Creature =
  | 'kaplumbaga' | 'kilit' | 'zincir' | 'hirsiz' | 'sertifika'
  | 'yilan' | 'kurabiye' | 'hayalet' | 'papagan' | 'truva'
  | 'yengec' | 'fici' | 'marti' | 'korsan' | 'ahtapot'
  | 'zarf' | 'guvercin' | 'pul' | 'maskeli'
  | 'yarasa' | 'mumya' | 'orumcek' | 'taklit' | 'kostebek'
  | 'robot' | 'guguk' | 'disli' | 'fare'
  | 'tablet' | 'sfenks' | 'cekirge' | 'cin'
  | 'balcik' | 'sise' | 'kazan' | 'sinek' | 'homunkulus';

/** Her bölüm ayrı bir tarama türü ve ayrı bir karakterdir. */
export type StageId = 'sovalye' | 'kalkan' | 'kapi' | 'ulak' | 'hazine' | 'antikaci' | 'tercuman' | 'simyaci';
export const STAGE_IDS: StageId[] = ['sovalye', 'kalkan', 'kapi', 'ulak', 'hazine', 'antikaci', 'tercuman', 'simyaci'];
/** Siteye deneme girdisi gönderen avcılar; nöbete ancak kullanıcı seçerse katılır. */
export const ACTIVE_STAGES: StageId[] = ['simyaci'];
/** Taramadaki kontrol sayısı; ilerleme çubuğu bunu kullanır. */
export const CHECK_COUNT: Record<StageId, number> = { sovalye: 12, kalkan: 10, kapi: 12, ulak: 6, hazine: 10, antikaci: 7, tercuman: 9, simyaci: 8 };

export interface Finding {
  id: string;
  creature: Creature;
  creatureName: string;
  severity: Severity;
  title: string;
  /** Bulgu ekranında görünen tek cümle. */
  summary: string;
  evidence: string;
  fix: string;
  /** Bulguyu üreten kontrolün adı. */
  check?: string;
  /** Bulgunun kapsadığı portlar, dosyalar ya da açık numaraları; nöbet yeni ekleneni bununla anlar. */
  items?: string[];
}

export interface Check {
  name: string;
  /** belirsiz: denendi, sonuç alınamadı. yok: sitede denenecek bir yer bulunamadı. İkisi de temiz sayılmaz. */
  result: 'temiz' | 'acik' | 'belirsiz' | 'yok';
  /** Sonuç çıkmadıysa nedeni; kullanıcıya olduğu gibi gösterilir. */
  why?: string;
}

/** Temiz ya da açık denemeyen kontrol. */
export const unsettled = (c: Check) => c.result === 'belirsiz' || c.result === 'yok';

export interface Scan {
  stage: StageId;
  target: string;
  /** false ise uydurma örnek veridir. */
  real: boolean;
  scannedAt?: string;
  findings: Finding[];
  checks: Check[];
  /** Nöbetin bulduğu, yalnızca yeni açıklardan oluşan bölüm. */
  raid?: boolean;
}

/** Nöbetin kaç saatte bir tarayabileceği. */
export const WATCH_HOURS = [6, 24, 168] as const;
export interface Watch {
  host: string;
  every: number;
  /** Sıradaki taramanın zamanı (ms). */
  next: number;
  running: boolean;
  problem?: string;
  results: { stage: StageId; at?: string; count: number; fresh: Finding[]; error?: string }[];
}

export const SEVERITY: Record<Severity, { label: string; points: number; color: string }> = {
  kritik: { label: 'Kritik', points: 5000, color: '#d93a2b' },
  yuksek: { label: 'Yüksek', points: 2500, color: '#d93a2b' },
  orta: { label: 'Orta', points: 1500, color: '#a85a00' },
  dusuk: { label: 'Düşük', points: 1000, color: '#1b3fa0' },
};

const ORDER: Severity[] = ['kritik', 'yuksek', 'orta', 'dusuk'];
export const bySeverity = (a: Finding, b: Finding) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity);
export const worse = (a: Finding, b: Finding) => bySeverity(a, b) < 0;

/** En ağır bulgu bölümün boss'u olur. */
export const bossOf = (scan: Scan): Finding | undefined => [...scan.findings].sort(bySeverity)[0];

/** Alan adı sahipliğini kanıtlayan DNS kaydı. */
export interface TxtRecord {
  name: string;
  value: string;
}

export type ScanMessage =
  | { type: 'adim'; check: Check }
  | { type: 'sonuc'; scan: Scan }
  | { type: 'hata'; message: string };
