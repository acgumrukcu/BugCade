import type { Scan, StageId } from './scan';

/** Örnek tarama sonuçları. Uydurmadır, hiçbir site taranmamıştır. */
const tls: Scan = {
  stage: 'sovalye',
  target: 'magaza.example',
  real: false,
  checks: [],
  findings: [
    {
      id: 'tls10',
      creature: 'kaplumbaga',
      creatureName: 'Yaşlı Protokol',
      severity: 'orta',
      title: 'TLS 1.0 hâlâ açık',
      summary: 'Sunucu, 2021’de kullanımdan kaldırılan TLS 1.0 ile bağlantı kabul ediyor.',
      evidence: '443/tcp: TLS 1.0 teklif ediliyor',
      fix: 'TLS 1.0 ve 1.1’i kapat, yalnızca TLS 1.2 ve 1.3’e izin ver.',
    },
    {
      id: 'sweet32',
      creature: 'kilit',
      creatureName: 'Paslı Kilit',
      severity: 'orta',
      title: 'Zayıf şifre: 3DES',
      summary: '64 bit bloklu 3DES, uzun oturumlarda SWEET32 saldırısına açık.',
      evidence: 'CVE-2016-2183: TLS_RSA_WITH_3DES_EDE_CBC_SHA',
      fix: '3DES paketlerini listeden çıkar, AES-GCM veya ChaCha20 kullan.',
    },
    {
      id: 'chain',
      creature: 'zincir',
      creatureName: 'Kopuk Zincir',
      severity: 'orta',
      title: 'Sertifika zinciri eksik',
      summary: 'Ara sertifika gönderilmiyor, bazı istemciler siteye güvenmeyi reddeder.',
      evidence: 'Zincir uzunluğu 1, ara sertifika yok',
      fix: 'Sunucuya ara sertifikayı da içeren tam zinciri (fullchain) yükle.',
    },
    {
      id: 'nofs',
      creature: 'hirsiz',
      creatureName: 'Anahtar Hırsızı',
      severity: 'dusuk',
      title: 'İleri gizlilik yok',
      summary: 'Sunucu anahtarı çalınırsa geçmişte kaydedilen trafik de çözülebilir.',
      evidence: 'RSA anahtar değişimi tercih ediliyor',
      fix: 'ECDHE anahtar değişimini zorunlu kıl.',
    },
    {
      id: 'expired',
      creature: 'sertifika',
      creatureName: 'Süresi Dolmuş Sertifika',
      severity: 'kritik',
      title: 'Sertifikanın süresi dolmuş',
      summary: 'Tarayıcılar ziyaretçilere tam sayfa güvenlik uyarısı gösteriyor.',
      evidence: 'Bitiş tarihi 12 gün önce geçmiş',
      fix: 'Sertifikayı hemen yenile ve ACME ile otomatik yenilemeyi kur.',
    },
  ],
};

const headers: Scan = {
  stage: 'kalkan',
  target: 'magaza.example',
  real: false,
  checks: [],
  findings: [
    {
      id: 'csp', creature: 'yilan', creatureName: 'Sızıcı Yılan', severity: 'orta', title: 'İçerik güvenlik politikası yok',
      summary: 'Sayfaya sızan yabancı bir betiği durduracak ikinci bir savunma bulunmuyor.',
      evidence: 'Content-Security-Policy başlığı yok', fix: 'Yalnızca kendi kaynaklarına izin veren bir CSP ekle.',
    },
    {
      id: 'frame', creature: 'hayalet', creatureName: 'Çerçeve Hayaleti', severity: 'orta', title: 'Site çerçeveye alınabiliyor',
      summary: 'Başka bir site sayfanı görünmez bir çerçevede gösterip tıklamaları çalabilir.',
      evidence: 'X-Frame-Options ve frame-ancestors yok', fix: 'CSP’ye frame-ancestors ‘self’ ekle.',
    },
    {
      id: 'cookiehttponly', creature: 'kurabiye', creatureName: 'Kırık Kurabiye', severity: 'orta', title: 'Oturum çerezi betiklere açık',
      summary: 'Sayfaya sızan bir betik oturum çerezini okuyup hesabı ele geçirebilir.',
      evidence: 'HttpOnly eksik: sessionid', fix: 'Oturum çerezlerine HttpOnly ekle.',
    },
    {
      id: 'hsts', creature: 'hirsiz', creatureName: 'Kulak Misafiri', severity: 'orta', title: 'HSTS yok',
      summary: 'Tarayıcı ilk isteği şifresiz gönderebilir, araya giren biri yönlendirmeyi engelleyebilir.',
      evidence: 'Strict-Transport-Security başlığı yok', fix: 'Strict-Transport-Security: max-age=31536000 ekle.',
    },
    {
      id: 'cors', creature: 'truva', creatureName: 'Truva Atı', severity: 'yuksek', title: 'Her siteye kapı açan CORS',
      summary: 'Başka bir site, ziyaretçinin oturumuyla senin verilerini okuyabilir.',
      evidence: 'Yabancı Origin, Allow-Credentials ile kabul edildi', fix: 'İzin verilen kaynakları sabit bir listeyle sınırla.',
    },
  ],
};

const ports: Scan = {
  stage: 'kapi',
  target: 'magaza.example',
  real: false,
  checks: [],
  findings: [
    {
      id: 'ssh', creature: 'yengec', creatureName: 'Kıskaç Yengeç', severity: 'dusuk', title: 'SSH herkese açık',
      summary: 'SSH girişi internetteki parola deneme botlarına açık duruyor.',
      evidence: '22/tcp açık', fix: 'SSH’yi kendi IP’lerine ya da VPN’e sınırla, parola girişini kapat.',
    },
    {
      id: 'sqldb', creature: 'fici', creatureName: 'Delik Fıçı', severity: 'yuksek', title: 'Veritabanı internete açık',
      summary: 'Veritabanı portuna herkes bağlanıp parola deneyebilir.',
      evidence: '3306/tcp (MySQL) açık', fix: 'Portu güvenlik duvarında kapat, yalnızca uygulama sunucusuna aç.',
    },
    {
      id: 'ftp', creature: 'marti', creatureName: 'Geveze Martı', severity: 'orta', title: 'FTP açık',
      summary: 'FTP parolaları ve dosyaları şifresiz taşıyabilir.',
      evidence: '21/tcp açık', fix: 'FTP’yi kapat, SFTP kullan.',
    },
    {
      id: 'desktop', creature: 'korsan', creatureName: 'Uzaktan Korsan', severity: 'yuksek', title: 'Uzak masaüstü internete açık',
      summary: 'Uzak masaüstü, fidye yazılımlarının en sık kullandığı giriş yollarından biri.',
      evidence: '3389/tcp (RDP) açık', fix: 'Portu kapat, uzak masaüstüne yalnızca VPN ile bağlan.',
    },
    {
      id: 'docker', creature: 'ahtapot', creatureName: 'Sekiz Kollu Kaptan', severity: 'kritik', title: 'Docker yönetimi parolasız açık',
      summary: 'Portu bulan herkes sunucunun tamamını ele geçirebilir.',
      evidence: '2375/tcp: Docker API kimlik sormadan yanıt verdi', fix: 'Portu hemen kapat, Docker’ı yalnızca yerel sokette dinlet.',
    },
  ],
};

const mail: Scan = {
  stage: 'ulak',
  target: 'magaza.example',
  real: false,
  checks: [],
  findings: [
    {
      id: 'dmarc', creature: 'zarf', creatureName: 'Sahte Mektup', severity: 'orta', title: 'DMARC kaydı yok',
      summary: 'Senin adınla gönderilen sahte postalar gelen kutusuna düşebilir.',
      evidence: '_dmarc.magaza.example kaydı yok', fix: 'Önce p=none ile izle, sonra p=reject’e geç.',
    },
    {
      id: 'mtasts', creature: 'guvercin', creatureName: 'Dedikoducu Güvercin', severity: 'dusuk', title: 'Gelen posta için şifreleme zorunlu değil',
      summary: 'Araya giren biri, sana gelen postayı şifresiz gönderilmeye zorlayabilir.',
      evidence: '_mta-sts.magaza.example kaydı yok', fix: 'MTA-STS politikası yayınla.',
    },
    {
      id: 'caa', creature: 'pul', creatureName: 'Damgasız Pul', severity: 'dusuk', title: 'CAA kaydı yok',
      summary: 'Her sertifika kurumu alan adın için sertifika verebilir.',
      evidence: 'magaza.example: CAA kaydı yok', fix: 'Kullandığın sertifika kurumunu CAA kaydına yaz.',
    },
    {
      id: 'dkim', creature: 'pul', creatureName: 'Soluk Pul', severity: 'dusuk', title: 'DKIM anahtarı kısa',
      summary: 'Kısa imza anahtarı kırılırsa postaların senin imzanla taklit edilebilir.',
      evidence: 'default: 1024 bit', fix: '2048 bitlik yeni bir DKIM anahtarı oluştur.',
    },
    {
      id: 'spf', creature: 'maskeli', creatureName: 'Maskeli Gönderici', severity: 'yuksek', title: 'SPF herkese izin veriyor',
      summary: 'Dünyadaki her sunucu senin adınla posta gönderebilir.',
      evidence: 'v=spf1 +all', fix: 'Kaydın sonunu ~all ya da -all yap.',
    },
  ],
};

const files: Scan = {
  stage: 'hazine',
  target: 'magaza.example',
  real: false,
  checks: [],
  findings: [
    {
      id: 'git', creature: 'mumya', creatureName: 'Sargısı Çözülen Mumya', severity: 'yuksek', title: 'Git deposu herkese açık',
      summary: 'Sitenin kaynak kodu ve silinmiş parolalar bile buradan indirilebilir.',
      evidence: '/.git/HEAD açılıyor', fix: '.git klasörüne erişimi kapat ve geçmişte kalan parolaları değiştir.',
    },
    {
      id: 'listing', creature: 'yarasa', creatureName: 'Fenerli Yarasa', severity: 'dusuk', title: 'Klasör içeriği listeleniyor',
      summary: 'Klasöre konan her dosya, bağlantısı verilmese bile bulunabilir.',
      evidence: '/uploads/ açılıyor', fix: 'Web sunucusunda klasör listelemeyi kapat.',
    },
    {
      id: 'phpinfo', creature: 'orumcek', creatureName: 'Her Şeyi Gören Örümcek', severity: 'orta', title: 'phpinfo sayfası açık',
      summary: 'Sunucunun sürümleri, yolları ve ayarları saldırgana hazır liste olarak sunuluyor.',
      evidence: '/phpinfo.php açılıyor', fix: 'Dosyayı sunucudan sil.',
    },
    {
      id: 'leftovers', creature: 'kostebek', creatureName: 'İz Bırakan Köstebek', severity: 'dusuk', title: 'Geliştirici dosyaları açık',
      summary: 'Bu dosyalar klasör adlarını ve bazen bağlantı bilgilerini ele verir.',
      evidence: '/.DS_Store açılıyor', fix: 'Dosyayı sil ve yayınlarken gizli dosyaları dışarıda bırak.',
    },
    {
      id: 'env', creature: 'taklit', creatureName: 'Aç Gözlü Sandık', severity: 'kritik', title: '.env dosyası herkese açık',
      summary: 'Veritabanı parolaları ve API anahtarları bu dosyada durur.',
      evidence: '/.env açılıyor', fix: 'Dosyayı sil, sonra içindeki bütün parola ve anahtarları değiştir.',
    },
  ],
};

const outdated: Scan = {
  stage: 'antikaci',
  target: 'magaza.example',
  real: false,
  checks: [],
  findings: [
    {
      id: 'lib-jquery', creature: 'disli', creatureName: 'Paslı jQuery Dişlisi', severity: 'orta', title: 'jQuery 1.12.4 eski',
      summary: 'Sitede kullanılan bu sürümde herkesin bildiği 4 açık var.',
      evidence: 'CVE-2020-11022, CVE-2020-11023 ve 2 tane daha', fix: 'jQuery kütüphanesini güncel sürüme geçir, geçince siteyi dene.',
    },
    {
      id: 'wordpress', creature: 'guguk', creatureName: 'Geç Kalan Guguk', severity: 'dusuk', title: 'WordPress 6.4 güncel değil',
      summary: 'Daha yeni bir WordPress sürümü yayınlanmış.',
      evidence: 'Sayfa kaynağında WordPress 6.4', fix: 'Yedek al, WordPress’i ve eklentileri güncelle.',
    },
    {
      id: 'cve-apache', creature: 'robot', creatureName: 'Apache Avcısı Robot', severity: 'kritik', title: 'Apache 2.4.49: bilinen CVE',
      summary: 'Bu sürümün 1 açığı gerçek saldırılarda kullanılıyor.',
      evidence: 'CVE-2021-41773 (CVSS 7.5)', fix: 'Apache yazılımını güncelle.',
    },
    {
      id: 'lib-bootstrap', creature: 'fare', creatureName: 'Bootstrap Kemirgeni', severity: 'orta', title: 'Bootstrap 3.3.7 eski',
      summary: 'Sitede kullanılan bu sürümde herkesin bildiği açıklar var.',
      evidence: 'CVE-2019-8331', fix: 'Bootstrap kütüphanesini güncel sürüme geçir.',
    },
    {
      id: 'php', creature: 'robot', creatureName: 'Paslı PHP Robotu', severity: 'yuksek', title: 'PHP 5.6 artık güncellenmiyor',
      summary: 'Desteği biten sürümde bulunan yeni açıklar kapatılmaz.',
      evidence: 'PHP/5.6.40', fix: 'Desteklenen bir PHP sürümüne geç.',
    },
  ],
};

const api: Scan = {
  stage: 'tercuman',
  target: 'magaza.example',
  real: false,
  checks: [],
  findings: [
    {
      id: 'apidocs', creature: 'tablet', creatureName: 'Konuşan Tablet', severity: 'dusuk', title: 'API belgesi herkese açık',
      summary: 'Bütün API adresleri ve alanları hazır liste olarak okunabiliyor.',
      evidence: '/openapi.json: 42 adres', fix: 'Herkese açık olması gerekmiyorsa belgeyi yayın ortamında kapat.',
    },
    {
      id: 'wpusers', creature: 'cekirge', creatureName: 'Liste Kemiren Çekirge', severity: 'dusuk', title: 'WordPress kullanıcı adları listeleniyor',
      summary: 'Parola deneyen botlar geçerli kullanıcı adlarını buradan öğrenir.',
      evidence: '/wp-json/wp/v2/users: 3 kullanıcı', fix: 'Bu REST adresini girişsiz ziyaretçilere kapat.',
    },
    {
      id: 'apiauth', creature: 'sfenks', creatureName: 'Uyuyan Sfenks', severity: 'yuksek', title: 'Giriş isteyen API girişsiz açılıyor',
      summary: 'Belgesinde kimlik gerektiği yazan adresler, kimliksiz isteğe veri döndü.',
      evidence: '/api/invoices', fix: 'Kimlik ve yetki denetimini bütün API adreslerinde zorunlu kıl.',
    },
    {
      id: 'apitools', creature: 'cin', creatureName: 'Şişesinden Kaçan Cin', severity: 'orta', title: 'Geliştirici aracı dışarıya açık',
      summary: 'Ölçüm ya da hata ayıklama sayfası uygulamanın iç işleyişini gösteriyor.',
      evidence: '/metrics açılıyor', fix: 'Bu adresleri yalnızca iç ağa ya da girişe aç.',
    },
    {
      id: 'apidata', creature: 'sfenks', creatureName: 'Sır Saklamayan Sfenks', severity: 'kritik', title: 'API kişisel veri döndürüyor',
      summary: 'Giriş yapmamış biri kişisel ya da gizli görünen alanları okuyabiliyor.',
      evidence: '/api/customers: email, phone, password_hash alanları dolu', fix: 'Adresi girişe bağla, yalnızca gereken alanları döndür.',
    },
  ],
};

const injection: Scan = {
  stage: 'simyaci',
  target: 'magaza.example',
  real: false,
  checks: [],
  findings: [
    {
      id: 'xss', creature: 'sise', creatureName: 'Zehirli Şişe', severity: 'yuksek', title: 'XSS: girilen kod sayfaya karışıyor',
      summary: 'Hazırlanmış bir bağlantı, ziyaretçinin tarayıcısında yabancı kod çalıştırabilir.',
      evidence: '/arama?q=', fix: 'Kullanıcıdan gelen metni sayfaya yazarken HTML olarak kaçışla.',
    },
    {
      id: 'errors', creature: 'sinek', creatureName: 'Laboratuvar Sineği', severity: 'orta', title: 'Hata sayfası iç yapıyı gösteriyor',
      summary: 'Beklenmedik girdi, kod dosyalarını ve yollarını gösteren bir hata dökümü üretti.',
      evidence: '/urunler?sirala=', fix: 'Yayın ortamında hata ayıklama kipini kapat.',
    },
    {
      id: 'sqlbool', creature: 'balcik', creatureName: 'Şekil Değiştiren Balçık', severity: 'yuksek', title: 'Kör SQL Injection belirtisi',
      summary: 'Sayfa, girdiye eklenen SQL koşuluna göre değişiyor.',
      evidence: '/kategori?id=', fix: 'Sorguları parametreli yaz, metin birleştirerek SQL kurma.',
    },
    {
      id: 'redirect', creature: 'homunkulus', creatureName: 'Yol Şaşırtan Homunkulus', severity: 'orta', title: 'Bağlantı başka siteye yönlendirilebiliyor',
      summary: 'Senin adresinle başlayan bir bağlantı ziyaretçiyi sahte siteye götürebilir.',
      evidence: '/giris?donus=', fix: 'Yalnızca kendi sitenin içindeki adreslere yönlendir.',
    },
    {
      id: 'sqlerror', creature: 'kazan', creatureName: 'Taşan Kazan', severity: 'kritik', title: 'SQL Injection belirtisi',
      summary: 'Tek tırnak veritabanı hatası üretti: girdi doğrudan SQL sorgusuna karışıyor.',
      evidence: '/urun?id=', fix: 'Sorguları parametreli yaz (prepared statement), veritabanı hatalarını gösterme.',
    },
  ],
};

export const SAMPLES: Record<StageId, Scan> = {
  sovalye: tls, kalkan: headers, kapi: ports, ulak: mail, hazine: files, antikaci: outdated,
  tercuman: api, simyaci: injection,
};
