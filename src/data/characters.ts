import type { StageId } from './scan';

export type CharacterId = StageId;

export interface Character {
  id: CharacterId;
  name: string;
  /** Bölümün adı ve taradığı konu. */
  level: string;
  topic: string;
  hunts: string;
  skill: string;
  /** Açıkların kılığına girdiği eşya için ipucu. */
  disguise: string;
  /** Bu taramanın göremediği şey; raporda söylenir. */
  limit?: string;
}

export const CHARACTERS: Character[] = [
  {
    id: 'sovalye',
    name: 'Şifre Şövalyesi',
    level: 'Bölüm 1: Şifreli Kale',
    topic: 'SSL/TLS ayarları',
    hunts: 'Zayıf şifreleri ve bozuk sertifikaları avlar.',
    skill: 'Dev anahtarı geniş bir alana vurur.',
    disguise: 'vazolardan biri vazo değil',
  },
  {
    id: 'kalkan',
    name: 'Kalkan Muhafızı',
    level: 'Bölüm 2: Kilim Surları',
    topic: 'güvenlik başlıkları',
    hunts: 'Eksik güvenlik başlıklarını ve korumasız çerezleri avlar.',
    skill: 'Önünden gelen atışları kalkanıyla durdurur, vururken ileri atılır.',
    disguise: 'sandıklardan biri sandık değil',
  },
  {
    id: 'kapi',
    name: 'Kapı Avcısı',
    level: 'Bölüm 3: Unutulmuş Liman',
    topic: 'açık portlar',
    hunts: 'Dışarıya açık unutulmuş servisleri avlar.',
    skill: 'Havada ikinci kez zıplar, mızrağı uzağa yetişir.',
    disguise: 'kasalardan biri kasa değil',
  },
  {
    id: 'ulak',
    name: 'Ulak',
    level: 'Bölüm 4: Bulut Postanesi',
    topic: 'e-posta ve DNS ayarları',
    hunts: 'Senin adınla sahte e-posta gönderilmesine yol açan eksikleri avlar.',
    skill: 'Zıpla tuşunu basılı tutunca havada süzülür.',
    disguise: 'paketlerden biri paket değil',
    limit: 'DKIM kayıtları listelenemediği için yalnızca sık kullanılan adlar denendi.',
  },
  {
    id: 'hazine',
    name: 'Hazine Avcısı',
    level: 'Bölüm 5: Kayıp Hazine Mağarası',
    topic: 'açıkta kalan dosyalar',
    hunts: 'Sitede unutulmuş yedekleri, parola dosyalarını ve kaynak kodu avlar.',
    skill: 'Taraması herkesten uzağa ulaşır ve daha sık yapılır.',
    disguise: 'küplerden biri küp değil',
    limit: 'Yalnızca en sık unutulan dosya adları denendi.',
  },
  {
    id: 'antikaci',
    name: 'Antikacı',
    level: 'Bölüm 6: Durmuş Saat Kulesi',
    topic: 'eski yazılımlar',
    hunts: 'Bilinen açığı olan eski kütüphane ve sunucu sürümlerini avlar.',
    skill: 'Taraması zamanı durdurur: yaratıklar donar, atışlar yok olur.',
    disguise: 'saatlerden biri saat değil',
    limit: 'Sürümünü gizleyen yazılımlar görülemez. Sürüm numarası bir açığı işaret eder, sitende gerçekten kullanılabildiğini kanıtlamaz.',
  },
  {
    id: 'tercuman',
    name: 'Tercüman',
    level: 'Bölüm 7: Babil Kulesi',
    topic: 'API güvenliği',
    hunts: 'Sorana her şeyi anlatan, kimlik sormayan API adreslerini avlar.',
    skill: 'Vururken sesi dalga olup uzağa gider.',
    disguise: 'kitaplardan biri kitap değil',
    limit: 'Oturum açılmadığı için yalnızca girişsiz görünen API adreslerine bakıldı.',
  },
  {
    id: 'simyaci',
    name: 'Simyacı',
    level: 'Bölüm 8: Zehirli Laboratuvar',
    topic: 'SQL Injection ve XSS',
    hunts: 'Ziyaretçinin yazdığını kod sanan sayfaları avlar.',
    skill: 'İksiri iki yanına birden sıçrar.',
    disguise: 'şişelerden biri şişe değil',
    limit: 'Yalnızca adres çubuğundan giden, en çok 10 parametre denendi. POST formları ve giriş arkasındaki sayfalar denenmedi.',
  },
];

export const characterOf = (id: CharacterId) => CHARACTERS.find((c) => c.id === id)!;
