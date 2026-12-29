/** OWASP Top 10 2025: her bulgunun hangi başlığa girdiği ve başlığa hangi avcının baktığı. */
import { unsettled, type Check, type Finding, type Scan, type StageId } from './scan';

export type OwaspId = 'A01' | 'A02' | 'A03' | 'A04' | 'A05' | 'A06' | 'A07' | 'A08' | 'A09' | 'A10';

export interface Category {
  id: OwaspId;
  name: string;
  /** Bu başlığa bakabilen avcılar; boşsa dışarıdan taramayla görülemez. */
  hunters: StageId[];
  /** Dışarıdan bakınca görülemeyen kısım. */
  blind: string;
}

export const OWASP: Category[] = [
  { id: 'A01', name: 'Bozuk erişim denetimi', hunters: ['tercuman', 'hazine', 'simyaci', 'kalkan'], blind: 'Bir kullanıcının başkasının kaydını açabildiği yalnızca giriş yapılarak anlaşılır.' },
  { id: 'A02', name: 'Hatalı güvenlik ayarı', hunters: ['kalkan', 'kapi', 'ulak', 'hazine', 'tercuman'], blind: 'Sunucunun iç ayarları görünmez.' },
  { id: 'A03', name: 'Yazılım tedarik zinciri', hunters: ['antikaci'], blind: 'Sunucuda çalışan paketler ve derleme hattı görünmez.' },
  { id: 'A04', name: 'Şifreleme hataları', hunters: ['sovalye', 'kalkan', 'kapi', 'ulak', 'simyaci'], blind: 'Verilerin veritabanında nasıl saklandığı görünmez.' },
  { id: 'A05', name: 'Enjeksiyon', hunters: ['simyaci'], blind: 'POST formları ve giriş arkasındaki sayfalar denenmez.' },
  { id: 'A06', name: 'Güvensiz tasarım', hunters: [], blind: 'İş kurallarındaki hatalar tasarım incelemesi ister.' },
  { id: 'A07', name: 'Kimlik doğrulama hataları', hunters: ['tercuman', 'kalkan'], blind: 'Parola denenmediği için zayıf parola ve sınırsız deneme görülmez.' },
  { id: 'A08', name: 'Yazılım ve veri bütünlüğü', hunters: ['ulak'], blind: 'Yalnızca DNS imzasına bakılır; güncelleme ve veri imzaları görünmez.' },
  { id: 'A09', name: 'Günlük ve uyarı eksikleri', hunters: [], blind: 'Saldırıyı fark edip etmediğin yalnızca içeriden anlaşılır.' },
  { id: 'A10', name: 'Hatalı durumların yönetimi', hunters: ['simyaci', 'tercuman'], blind: 'Yalnızca birkaç beklenmedik girdinin yanıtına bakılır.' },
];

/** Bölümün genel başlığı; ayrılan bulgular aşağıdadır. */
const BY_STAGE: Record<StageId, OwaspId> = {
  sovalye: 'A04', kalkan: 'A02', kapi: 'A02', ulak: 'A02', hazine: 'A01', antikaci: 'A03', tercuman: 'A02', simyaci: 'A05',
};
const BY_FINDING: Record<string, OwaspId> = {
  hsts: 'A04', cookiesecure: 'A04', mixed: 'A04', cors: 'A01', cookiehttponly: 'A07',
  telnet: 'A04', ftp: 'A04',
  dkim: 'A04', mtasts: 'A04', dnssec: 'A08',
  phpinfo: 'A02', status: 'A02', leftovers: 'A02', listing: 'A02',
  apiauth: 'A01', apidata: 'A01', apicors: 'A01', wpusers: 'A07', apierror: 'A10',
  redirect: 'A01', errors: 'A10', loginform: 'A04',
};

/** Kontrolün girdiği başlıklar; yazmayan, bölümün genel başlığındadır. */
const BY_CHECK: Record<string, OwaspId[]> = {
  HSTS: ['A04'], 'Çerezlerde Secure': ['A04'], 'Şifresiz içerik': ['A04'], 'Kaynak paylaşımı (CORS)': ['A01'], 'Oturum çerezinde HttpOnly': ['A07'],
  Telnet: ['A04'], FTP: ['A04'],
  DKIM: ['A04'], 'Posta şifrelemesi (MTA-STS)': ['A04'], 'DNS imzası (DNSSEC)': ['A08'],
  'phpinfo sayfası': ['A02'], 'Sunucu durum sayfaları': ['A02'], 'Geliştirici artıkları': ['A02'], 'Klasör listeleme': ['A02'],
  'Kimlik sormayan adresler': ['A01'], 'Kişisel veri sızıntısı': ['A01'], 'API kaynak paylaşımı (CORS)': ['A01'], 'WordPress kullanıcı listesi': ['A07'], 'API hata ayrıntıları': ['A10'],
  'Açık yönlendirme': ['A01'], 'Hata ayrıntıları': ['A10'], 'Parola formları': ['A04'],
};
export const checkIn = (c: Category, check: Pick<Check, 'name'>, stage: StageId) => (BY_CHECK[check.name] ?? [BY_STAGE[stage]]).includes(c.id);

export const owaspOf = (f: Pick<Finding, 'id'>, stage: StageId): Category => {
  const id = BY_FINDING[f.id] ?? BY_STAGE[stage];
  return OWASP.find((c) => c.id === id)!;
};

export type Coverage =
  | { state: 'acik'; count: number }
  | { state: 'temiz' }
  /** belirsiz: denendi, sonuç çıkmadı. yok: denenecek yer bulunamadı. */
  | { state: 'belirsiz' | 'yok'; checks: Check[] }
  /** kismi: bakan avcıların bir bölümü henüz taramadı ya da bazı kontroller için denenecek yer yoktu. */
  | { state: 'kismi'; left: StageId[]; checks: Check[] }
  | { state: 'baska'; left: StageId[] }
  | { state: 'gorulmez' };

/** Aynı sitenin eldeki taramalarına göre başlığın durumu. */
export function coverage(c: Category, scans: Scan[]): Coverage {
  if (!c.hunters.length) return { state: 'gorulmez' };
  const count = scans.reduce((n, s) => n + s.findings.filter((f) => owaspOf(f, s.stage) === c).length, 0);
  if (count) return { state: 'acik', count };
  const looked = scans.filter((s) => c.hunters.includes(s.stage));
  const left = c.hunters.filter((h) => !looked.some((s) => s.stage === h));
  if (!looked.length) return { state: 'baska', left };
  // Yalnızca bu başlığa giren kontroller sayılır.
  const mine = looked.flatMap((s) => s.checks.filter((k) => checkIn(c, k, s.stage)));
  const open = mine.filter(unsettled);
  if (open.some((k) => k.result === 'belirsiz')) return { state: 'belirsiz', checks: open };
  if (open.length && open.length === mine.length) return { state: 'yok', checks: open };
  return left.length || open.length ? { state: 'kismi', left, checks: open } : { state: 'temiz' };
}
