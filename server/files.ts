/**
 * Hazine Avcısı: sitede açıkta unutulmuş dosyaları arar. Bilinen adreslere tek tek
 * GET atar, yanıtın yalnızca ilk birkaç kilobaytını türünü anlamak için okur.
 * Dosya içeriği rapora yazılmaz ve saklanmaz.
 */
import { bySeverity, type Finding, type Scan } from '../src/data/scan.ts';
import { collector, type OnCheck, type Target } from './collect.ts';
import { fetchPage, openSite } from './site.ts';

const PEEK = 4096;

interface Hunt {
  check: string;
  paths: string[];
  /** Site her adrese 200 dönebilir; dosya ancak içeriği türüne uyuyorsa bulunmuş sayılır. */
  match: RegExp;
  finding: Omit<Finding, 'evidence'>;
}

const REMOVE = 'Dosyayı sunucudan sil';
export const HUNTS: Hunt[] = [
  { check: '.env dosyası', paths: ['/.env', '/.env.production', '/.env.local', '/.env.backup'], match: /^(?!\s*<)(?:\s*#.*\n|\s*\n)*\s*(?:export\s+)?[A-Z][A-Z0-9_]*\s*=/, finding: {
    id: 'env', creature: 'taklit', creatureName: 'Aç Gözlü Sandık', severity: 'kritik', title: '.env dosyası herkese açık',
    summary: 'Veritabanı parolaları ve API anahtarları bu dosyada durur.', fix: `${REMOVE} ya da erişimi kapat, sonra içindeki bütün parola ve anahtarları değiştir.` } },
  { check: 'Git deposu', paths: ['/.git/HEAD', '/.git/config'], match: /^(ref: refs\/|[0-9a-f]{40}\s*$|\[core\])/, finding: {
    id: 'git', creature: 'mumya', creatureName: 'Sargısı Çözülen Mumya', severity: 'yuksek', title: 'Git deposu herkese açık',
    summary: 'Sitenin kaynak kodu ve silinmiş parolalar bile buradan indirilebilir.', fix: 'Web sunucusunda .git klasörüne erişimi kapat ve geçmişte kalan parolaları değiştir.' } },
  { check: 'Veritabanı yedekleri', paths: ['/backup.sql', '/dump.sql', '/database.sql', '/db.sql'], match: /^(?!\s*<)[\s\S]*?(MySQL dump|PostgreSQL database dump|MariaDB dump|CREATE TABLE|INSERT INTO|phpMyAdmin SQL)/i, finding: {
    id: 'sqldump', creature: 'taklit', creatureName: 'Taşan Sandık', severity: 'kritik', title: 'Veritabanı yedeği herkese açık',
    summary: 'Kullanıcı kayıtları dahil bütün veritabanı tek tıkla indirilebilir.', fix: `${REMOVE}, yedekleri web klasörünün dışında tut ve parolaları değiştir.` } },
  { check: 'Arşiv yedekleri', paths: ['/backup.zip', '/site.zip', '/www.zip', '/backup.tar.gz'], match: /^(PK\x03\x04|\x1f\x8b)/, finding: {
    id: 'archive', creature: 'taklit', creatureName: 'Tıka Basa Sandık', severity: 'yuksek', title: 'Site yedeği indirilebiliyor',
    summary: 'Arşivde kaynak kod ve ayar dosyaları bulunabilir.', fix: `${REMOVE} ve yedekleri web klasörünün dışında tut.` } },
  { check: 'Yapılandırma yedekleri', paths: ['/wp-config.php.bak', '/wp-config.php~', '/wp-config.php.save', '/config.php.bak'], match: /<\?php/, finding: {
    id: 'configbak', creature: 'kostebek', creatureName: 'Ayar Köstebeği', severity: 'kritik', title: 'Ayar dosyasının yedeği okunuyor',
    summary: 'Yedek uzantısı yüzünden dosya çalışmıyor, içindeki parolalar düz metin görünüyor.', fix: `${REMOVE} ve veritabanı parolasını değiştir.` } },
  { check: 'Parola dosyaları', paths: ['/.htpasswd', '/id_rsa', '/.ssh/id_rsa'], match: /^([\w.@-]+:(\$|\{SHA\}|[\w./]{13}\s*$)|-----BEGIN [A-Z ]*PRIVATE KEY)/m, finding: {
    id: 'secrets', creature: 'yarasa', creatureName: 'Anahtar Kapan Yarasa', severity: 'kritik', title: 'Parola ya da anahtar dosyası açık',
    summary: 'Sunucuya giriş için kullanılan bilgiler indirilebiliyor.', fix: `${REMOVE} ve bu parolayı ya da anahtarı hemen geçersiz kıl.` } },
  { check: 'phpinfo sayfası', paths: ['/phpinfo.php', '/info.php'], match: /<title>[^<]*phpinfo\(\)|PHP Version\s*<?/i, finding: {
    id: 'phpinfo', creature: 'orumcek', creatureName: 'Her Şeyi Gören Örümcek', severity: 'orta', title: 'phpinfo sayfası açık',
    summary: 'Sunucunun sürümleri, yolları ve ayarları saldırgana hazır liste olarak sunuluyor.', fix: `${REMOVE}.` } },
  { check: 'Sunucu durum sayfaları', paths: ['/server-status', '/actuator/env'], match: /Apache Server Status|"propertySources"/i, finding: {
    id: 'status', creature: 'orumcek', creatureName: 'Ağ Ören Örümcek', severity: 'yuksek', title: 'Sunucu durum sayfası açık',
    summary: 'Ziyaretçi adresleri ya da uygulama ayarları dışarıdan izlenebiliyor.', fix: 'Sayfayı yalnızca kendi IP adresine aç ya da kapat.' } },
  { check: 'Klasör listeleme', paths: ['/uploads/', '/images/', '/backup/', '/wp-content/uploads/'], match: /<title>\s*(Index of \/|Directory listing for)/i, finding: {
    id: 'listing', creature: 'yarasa', creatureName: 'Fenerli Yarasa', severity: 'dusuk', title: 'Klasör içeriği listeleniyor',
    summary: 'Klasöre konan her dosya, bağlantısı verilmese bile bulunabilir.', fix: 'Web sunucusunda klasör listelemeyi kapat (Apache: Options -Indexes, Nginx: autoindex off).' } },
  { check: 'Geliştirici artıkları', paths: ['/.DS_Store', '/.vscode/sftp.json', '/.idea/workspace.xml'], match: /^(\x00\x00\x00\x01Bud1|\s*\{[\s\S]*"(host|remotePath)"|<\?xml[\s\S]*<project version)/, finding: {
    id: 'leftovers', creature: 'kostebek', creatureName: 'İz Bırakan Köstebek', severity: 'dusuk', title: 'Geliştirici dosyaları açık',
    summary: 'Bu dosyalar klasör adlarını ve bazen bağlantı bilgilerini ele verir.', fix: `${REMOVE} ve yayınlarken gizli dosyaları dışarıda bırak.` } },
];

export async function scanFiles(target: Target, onCheck: OnCheck = () => {}): Promise<Scan> {
  const { findings, checks, report } = collector(onCheck);
  const site = await openSite(target.host, target.port ?? 443);
  for (const { check, paths, match, finding } of HUNTS) {
    const open: string[] = [];
    let unclear = false;
    for (const path of paths) {
      const page = await fetchPage(site.host, site.port, path, PEEK).catch(() => undefined);
      if (!page || page.status === 429 || page.status >= 500) unclear = true;
      else if (page.status === 200 && match.test(page.body)) open.push(path);
    }
    report(check, unclear ? 'belirsiz' : 'temiz', open.length ? [{ ...finding, items: open, evidence: `${open.join(', ')} açılıyor` }] : [], 'Site bu isteklerin bir kısmına yanıt vermedi ya da engelledi. Güvenlik duvarı kesiyor olabilir.');
  }
  return { stage: 'hazine', target: target.host, real: true, scannedAt: new Date().toISOString(), findings: findings.sort(bySeverity), checks };
}
