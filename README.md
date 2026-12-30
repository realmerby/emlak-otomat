# EmlakOtomat

Emlak ofisleri ve danışmanlar için tek panelden çoklu kanal otomatik ilan yayın motoru.

İlan fotoğraflarını ve detaylarını bir kez girerek aşağıdaki kanallara otomatik dağıtım yapabilirsiniz:

- **101evler Canlı XML Feed** (`/api/feeds/101evler.xml`) — ilan eklendiğinde veya silindiğinde otomatik güncellenir.
- **101evler Otomatik Form (Chrome / Playwright)** — 3 adımlı sihirbaz (`Detaylar → Fotoğraflar (Dropzone) → Doping/Sosyal Medya → Onay`) için tam alan eşleştirmesi; ücretli doping/ödeme butonlarına güvenlik gereği tıklamaz.
- **Instagram (Kalıcı Chrome Oturumu)** — API anahtarı gerektirmeden tekli veya çoklu (Carousel) gönderi paylaşımı.
- **Facebook Grupları (Kalıcı Chrome Oturumu)** — üye olunan grupları otomatik çekme, seçili gruplara AI'sız farklı metin varyasyonu, benzersiz görsel hash'i, güvenlik profilleri ve Acil Fren koruması ile paylaşım.

## Özellikler

- 101evler Adım 2 ile birebir uyumlu ilan formu (Genel Bilgiler, Konum, Emlak Detayları, 3 grup / 30 özellik, Video / 360° Tur, opsiyonel EN alanları)
- Tarayıcıda otomatik 1080×1080 çerçeveli sosyal medya kapak kartı üretimi
- Platforma özel otomatik metin üretici (Instagram, Facebook & Gruplar, 101evler)
- Test / Simülasyon modu ve Canlı Yayın modu
- "Tam Otomatik Gönder" anahtarı (son butona bas veya kontrol için açık bırak)
- Canlı SSE destekli Yayın Merkezi ve adım adım log ekranı
- Windows'ta görünür Chrome oturum yönetimi (`Start-Process` + CDP `9333`)

## Hızlı Başlangıç

```bash
npm install
npm run build
```

- **Windows'ta tek tıkla başlatma:** `baslat.bat` dosyasına çift tıklayın (Chrome pencerelerinin görünür açılması için konsol penceresini açık bırakın).
- **Manuel başlatma:**
  ```bash
  npm start
  ```
- **Uygulama adresi:** `http://localhost:3456`
- **Canlı 101evler XML feed:** `http://localhost:3456/api/feeds/101evler.xml`
- **Smoke test:**
  ```bash
  npm run test:smoke
  ```

## Güvenlik Notu

Yerel oturum çerezleri (`data/chrome-profile/`), veritabanı/API anahtarları (`data/db.json`) ve yüklenen görseller (`data/uploads/`) `.gitignore` ile repo dışında tutulur. Canlıya (internete) açmadan önce mutlaka şifreli giriş (auth) katmanı ekleyin.
