# BugCade

[English](README.md) · **Türkçe**

Sitenin güvenlik açıklarını arcade oyununa çeviren tarama aracı. Gerçek bir tarama motoru sitende açık arar,
bulduğu her açık bir yaratık olur, en ağırı da boss. Bölüm sonunda her açığın nasıl düzeltileceğini anlatan bir rapor çıkar.

![BugCade oynanışı: avcılar, açık arama, boss dövüşü](docs/bugcade.gif)

**[Örnek veriyle tarayıcıda oyna](https://acgumrukcu.github.io/BugCade/)**. Demo hiçbir siteyi taramaz.

> [!WARNING]
> **Yalnızca kendi siteni tara.** İzinsiz tarama birçok ülkede suç sayılabilir. BugCade, sahipliği DNS kaydıyla kanıtlanmayan
> alan adını taramaz. Bu denetimi kaldırıp başkasının sitesinde kullanma. Sorumluluk kullanana aittir.

## Avcılar

| Karakter | Bölüm | Neyi tarar | Özelliği |
| --- | --- | --- | --- |
| Şifre Şövalyesi | Şifreli Kale | SSL/TLS ayarları | Geniş vuruş |
| Kalkan Muhafızı | Kilim Surları | Güvenlik başlıkları ve çerezler | Önden gelen atışları durdurur |
| Kapı Avcısı | Unutulmuş Liman | Dışarıya açık portlar | Çift zıplama, uzun mızrak |
| Ulak | Bulut Postanesi | E-posta ve DNS ayarları | Zıpla basılıyken süzülür |
| Hazine Avcısı | Kayıp Hazine Mağarası | Açıkta kalan dosyalar | Uzağa ulaşan, sık yapılan tarama |
| Antikacı | Durmuş Saat Kulesi | Eski yazılımlar | Taraması yaratıkları dondurur, atışları yok eder |
| Tercüman | Babil Kulesi | API güvenliği | Vururken sesi dalga olup uzağa gider |
| Simyacı | Zehirli Laboratuvar | SQL Injection ve XSS | İki yanına birden vurur |

## Nasıl çalışır

```mermaid
flowchart TB
  subgraph browser["Tarayıcı"]
    ui["Ekranlar<br/>React, zustand"] --> engine["Oyun kuralları<br/>engine.ts, React ve Three.js'ten bağımsız"]
    engine --> scene["3D voksel sahneler<br/>Three.js, React Three Fiber"]
  end
  subgraph local["Senin bilgisayarın, yalnızca 127.0.0.1"]
    api["Yerel API<br/>Node.js"] --> own{"Alan adı<br/>senin mi?"}
    own -- "evet" --> scan["8 tarayıcı<br/>TLS, başlık, port, e-posta, dosya, sürüm, API, enjeksiyon"]
    watch["Otomatik nöbet"] --> own
    scan --> watch
    watch --> store[(".bugcade/<br/>repoya girmez")]
  end
  sample["Örnek bulgular"] --> ui
  ui <-- "bulgular, NDJSON akışı" --> api
  own -. "DNS TXT" .-> dns(["DNS"])
  scan -- "yalnızca okuyan kontroller" --> site(["Senin siten"])
  watch --> note["Bilgisayar bildirimi"]
```

- Oyun ve tarayıcılar aynı veri şeklini kullanır (`src/data/scan.ts`). Bölüm, gelen bulgulara göre kurulur.
- Oyun kuralları ekrandan bağımsızdır. Testlerde bir bot, sekiz bölümü farklı bulgu sayılarıyla baştan sona bitirir.
- Tarayıcılar, bilerek bozuk ayarlanmış yerel sunuculara karşı test edilir.

## Kendi siteni tara

[Node.js](https://nodejs.org) 22.18 veya üstü gerekir.

```sh
git clone https://github.com/acgumrukcu/BugCade.git
cd BugCade
npm install
npm start        # http://localhost:4173 adresinde açılır
```

1. Karakterini seç ve alan adını yaz.
2. Oyun sana özel bir TXT kaydı gösterir. Kaydı alan adının DNS paneline ekle. Kayıt o alan adının alt alan adlarını da kapsar.
3. Tarama bitince bulgular bölüme saklanır. En ağır bulgu boss olur.

Tarama motoru yalnızca bu bilgisayardan erişilen bir adreste çalışır ve sahipliği doğrulanmayan alan adını taramaz.
Doğrulama anahtarı `.bugcade/` klasöründe durur: silersen kodlar değişir, kimseyle paylaşma. Bu klasör `.gitignore` içindedir.

### Neye bakar

- **Şifre Şövalyesi:** sertifika süresi, adı, zinciri ve gücü; SSL 3.0, TLS 1.0, 1.1 ve 1.3; 3DES, RC4 ve şifresiz paketler; ileri gizlilik; HTTPS'e yönlendirme.
- **Kalkan Muhafızı:** yalnızca ana sayfaya bakar. HSTS, CSP, çerçeve ve içerik türü koruması, adres sızıntısı, çerez işaretleri, sürüm bilgisi, CORS, şifresiz içerik.
- **Kapı Avcısı:** FTP, SSH, Telnet, SMB, SQL veritabanları, uzak masaüstü, Redis, Elasticsearch, Memcached, MongoDB, Docker ve sık unutulan web portları.
- **Ulak:** SPF, DMARC, DKIM, MTA-STS, CAA ve DNSSEC. Yalnızca DNS sorgusu yapar.
- **Hazine Avcısı:** `.env`, Git deposu, veritabanı ve arşiv yedekleri, ayar yedekleri, parola dosyaları, phpinfo, sunucu durum sayfaları, klasör listeleme, geliştirici artıkları.
- **Antikacı:** sayfadaki JavaScript kütüphaneleri, PHP, OpenSSL, Windows sunucusu, WordPress, Drupal ve Joomla sürümleri. Sürümler NVD, OSV ve CISA'nın gerçek saldırılarda kullanılan açıklar listesiyle CVE numaralarına eşleştirilir.
- **Tercüman:** herkese açık API belgeleri, GraphQL şeması, belgesinde giriş isteyip girişsiz açılan adresler, yanıtlardaki kişisel veriler, WordPress kullanıcı listesi, CORS, hata ayrıntıları, TRACE, geliştirici araçları.
- **Simyacı:** yansıyan XSS, hata mesajından ve davranış farkından SQL Injection, şablon ve başlık enjeksiyonu, açık yönlendirme, hata ayrıntıları, parola formları.

Her bulguda OWASP Top 10 2025 başlığı yazar. Rapor ayrıca hangi başlıklara bakıldığını, hangi avcının henüz bakmadığını ve
hangilerinin dışarıdan görülemediğini gösterir.

Hiçbir bölüm parola denemez ya da veri değiştirmez. Kapı Avcısı açık bulduğu Redis, Elasticsearch, Memcached
ve Docker portlarına kimlik sorup sormadığını görmek için tek bir yoklama komutu gönderir.
Hazine Avcısı bilinen 32 adrese istek atar ve bulduğu dosyanın türünü anlamak için yalnızca ilk birkaç kilobaytını okur;
içeriği saklamaz ve rapora yazmaz.

Simyacı parametreli adresleri bağlantılarda, formlarda, betiklerde, site haritasında ve sık kullanılan arama adreslerinde arar.
Bildiğin bir adresi tarama ekranında kendin de yazabilirsin. En çok 10 GET parametresine, sırayla, zararsız deneme girdileri gönderir. POST formu göndermez, işlem yapıyor gibi
görünen adresleri (silme, ödeme, çıkış) atlar, veritabanından veri çekmez ve site yavaşla derse durur. Güvenlik duvarın bunu saldırı
olarak gösterebilir. Sen seçmedikçe otomatik nöbete katılmaz. Tercüman yalnızca okuma isteği ve GraphQL'e tek bir şema sorgusu
gönderir; rapora alan adlarını yazar, değerlerini yazmaz.

Antikacı bilinen açıkları npm'in, WordPress sürümünü wordpress.org'un güncel listesinden öğrenir. npm'e yalnızca
kütüphane adı ve sürümü gider, wordpress.org'dan genel liste indirilir. CVE eşleştirmesi için NVD'ye yazılım adı ve sürümü,
OSV'ye açık numarası gider, CISA listesi GitHub'dan indirilir. Sitenin adresi hiçbirine gönderilmez.

Sınırları:

- Site CDN arkasındaysa CDN'in ayarları ve portları görünür, asıl sunucun değil.
- Paylaşımlı barındırmada portlar barındırma firmasına aittir. Port taramasından önce firmanın kurallarına bak.
- İnternet sağlayıcın 445 gibi portları engelliyorsa o port açık olsa da temiz görünür.
- Bilgisayarındaki antivirüs ya da şirket ağı HTTPS trafiğini açıyorsa sertifika sonuçları yanıltıcı olabilir.
- Ulak DKIM kayıtlarını listeleyemez, sık kullanılan adları dener. Bulamazsa sonuç belirsiz olur.
- Hazine Avcısı yalnızca sık unutulan dosya adlarını dener. Sitenin güvenlik duvarı bu istekleri engelleyebilir.
- Antikacı yalnızca sayfanın ele verdiği sürümleri görür, WordPress eklentilerine bakmaz.
- Sürüm numarası bir CVE'yi işaret eder, sitende kullanılabildiğini kanıtlamaz. Linux dağıtımları açığı çoğu zaman numarayı değiştirmeden kapatır.
- Tercüman ve Simyacı oturum açmaz, giriş arkasındaki sayfalara bakmaz.
- Sonuç vermeyen ya da denenecek yer bulunamayan kontroller temiz sayılmaz. Rapor nedenini yazar.
- Temiz sonuç, sitede başka türden açık olmadığı anlamına gelmez.

## Otomatik nöbet

Açılış ekranındaki **Nöbet kulesi**, seçtiğin siteleri 6 saatte bir, her gün ya da haftada bir kendiliğinden tarar.

- İlk tarama başlangıç kabul edilir. Sonrakilerde yeni bir açık çıkarsa, bilinen bir açık ağırlaşırsa ya da yeni bir port, dosya
  veya kütüphane açığı eklenirse bilgisayar bildirimi gelir ve kaleye baskın başlar.
- Baskında yalnızca yeni açıklar vardır. Baskını savuşturmak açığı kapatmaz: önerileri sunucunda uygula.
- Bir kontrolden sonuç alınamazsa eski bulgu kapanmış sayılmaz, bu yüzden bağlantı sorunu yanlış alarm üretmez.
- Nöbet, `npm start` açık kaldıkça sürer; tarayıcı sekmesi kapalı olabilir. Bilgisayar uyurken kaçan tarama uyanınca yapılır.
- Sahiplik her taramadan önce yeniden denetlenir. TXT kaydını silersen nöbet o siteyi taramaz.
- Kayıtlar yalnızca bu bilgisayarda, `.bugcade/nobet.json` dosyasında durur.
- Bildirim macOS'ta Script Editor adıyla gelir. Görünmüyorsa Sistem Ayarları > Bildirimler bölümünden izin ver.
  Windows'ta bildirim gelmez, haber oyunda ve terminalde görünür.

## Geliştir

```sh
npm run dev      # kod değişince yenilenir, tarama motoru da çalışır
npm test         # motor ve oyun testleri, openssl gerekir
npm run build    # dist/index.html, tek dosya
npm run demo     # docs/index.html: GitHub Pages demosunu günceller
```

## Tuşlar

| Tuş | İş |
| --- | --- |
| ← → ya da A D | Yürü |
| Boşluk, ↑ ya da W | Zıpla |
| K ya da C | Tara: yakındaki gizli açıkları ortaya çıkarır |
| J ya da X | Vur |
| ↓ ya da S | Platformdan in |
| Esc ya da P | Duraklat |
| M | Sesi aç, kapat |

Dokunmatik ekranda düğmeler görünür. Oyun kolu desteği var ama gerçek kolla denenmedi.

## Kod düzeni

- `server/scanner.ts`, `server/hello.ts`: SSL/TLS taraması
- `server/headers.ts`: güvenlik başlıkları taraması
- `server/ports.ts`: açık port taraması
- `server/mail.ts`: e-posta ve DNS taraması
- `server/files.ts`: açıkta kalan dosya taraması
- `server/outdated.ts`: eski yazılım taraması
- `server/cve.ts`: sürümleri CVE numaralarıyla eşleştirme
- `server/rest.ts`: API güvenliği taraması
- `server/inject.ts`: SQL Injection ve XSS taraması
- `server/site.ts`: HTTPS sayfa istekleri
- `server/watch.ts`, `server/notify.ts`: otomatik nöbet ve bildirim
- `server/ownership.ts`: DNS ile sahiplik kontrolü
- `server/api.ts`, `server/index.ts`: oyunu ve motoru açan yerel sunucu
- `src/data/scan.ts`: motor ile oyunun ortak veri şekli
- `src/data/owasp.ts`: bulguların OWASP başlıkları ve kapsam
- `src/data/sampleScan.ts`: örnek bulgular
- `src/data/characters.ts`: karakterler ve bölüm adları
- `src/game/engine.ts`: oyun kuralları, React ve Three.js'ten bağımsız
- `src/game/level1.ts` … `level8.ts`: bölüm haritaları
- `src/scene/themes.ts`: bölümlerin renkleri ve manzaraları
- `src/game/audio.ts`: kodla üretilen müzik ve efektler
- `src/scene/`: 3D sahneler ve voksel modeller
- `src/ui/`: göstergeler, bulgu ekranı, rapor

## Yapay zekâ ile yapıldı

Fikir, yön ve kararlar bana ait. Kodu, testleri ve bu belgeyi Claude (Anthropic) yazdı.

## Lisans

Kod [MIT](LICENSE) lisanslıdır. Bağımlılıkların kendi lisansları geçerlidir: GSAP
[standart ücretsiz lisansını](https://gsap.com/standard-license), Jersey 10 yazı tipi SIL OFL 1.1'i kullanır.
