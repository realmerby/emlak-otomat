function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function currencyCode(symbol) {
  switch (symbol) {
    case '£':
    case 'GBP':
      return 'GBP';
    case '€':
    case 'EUR':
      return 'EUR';
    case '$':
    case 'USD':
      return 'USD';
    case '₺':
    case 'TRY':
      return 'TRY';
    default:
      return symbol || 'GBP';
  }
}

export function build101EvlerXml(listings = [], settings = {}) {
  const baseUrl = String(settings.publicBaseUrl || 'http://localhost:3456').replace(/\/+$/, '');
  const now = new Date().toISOString();

  const itemsXml = listings
    .map((listing) => {
      const featuresXml = (listing.features || [])
        .map((feat) => `        <ozellik>${escapeXml(feat)}</ozellik>`)
        .join('\n');

      const allImages = listing.images || [];
      const rawOnly = allImages.filter((img) => !img.isSocialCard);
      const exportImages = rawOnly.length > 0 ? rawOnly : allImages;
      const imagesXml = exportImages
        .map((img, idx) => {
          const url = img.url?.startsWith('http') ? img.url : `${baseUrl}${img.url || `/uploads/${img.filename}`}`;
          return `        <resim sira="${idx + 1}" kapak="${img.isCover ? 'true' : 'false'}">${escapeXml(url)}</resim>`;
        })
        .join('\n');

      const desc = listing.captions?.evler101 || listing.description || '';

      return `    <ilan id="${escapeXml(listing.id)}">
      <referansNo>${escapeXml(listing.refNo || '')}</referansNo>
      <baslik>${escapeXml(listing.title)}</baslik>
      <baslikEn>${escapeXml(listing.titleEn || '')}</baslikEn>
      <kategori>${escapeXml(listing.mainCategory || 'Konut')}</kategori>
      <islemTipi>${escapeXml(listing.transactionType)}</islemTipi>
      <emlakTipi>${escapeXml(listing.propertyType)}</emlakTipi>
      <statu>${escapeXml(listing.propertyStatus || 'P')}</statu>
      <fiyat paraBirimi="${escapeXml(currencyCode(listing.currency))}">${escapeXml(listing.price)}</fiyat>
      <aidat paraBirimi="${escapeXml(currencyCode(listing.siteFeeCurrency || listing.currency))}">${escapeXml(listing.siteFee || 0)}</aidat>
      <minKiralamaSuresi>${escapeXml(listing.priceFreq || '')}</minKiralamaSuresi>
      <kiraOdemeAraligi>${escapeXml(listing.payInterval || '')}</kiraOdemeAraligi>
      <takas>${escapeXml(listing.swap || 'Hayır')}</takas>
      <siteIcinde>${escapeXml(listing.inResidence || 'Hayır')}</siteIcinde>
      <odaSayisi>${escapeXml(listing.rooms)}</odaSayisi>
      <banyoSayisi>${escapeXml(listing.bathrooms || '')}</banyoSayisi>
      <metrekare>${escapeXml(listing.areaSqm)}</metrekare>
      <arsaMetrekare>${escapeXml(listing.landSizeSqm || 0)}</arsaMetrekare>
      <bulunduguKat>${escapeXml(listing.floor || '')}</bulunduguKat>
      <binaKatSayisi>${escapeXml(listing.totalFloors || '')}</binaKatSayisi>
      <binaYasi>${escapeXml(listing.buildingAge || '')}</binaYasi>
      <sehir>${escapeXml(listing.city)}</sehir>
      <bolge>${escapeXml(listing.district)}</bolge>
      <haritaGorunur>${listing.locationVisible === false ? 'false' : 'true'}</haritaGorunur>
      <kocanTipi>${escapeXml(listing.titleDeed)}</kocanTipi>
      <esyaDurumu>${escapeXml(listing.furnished)}</esyaDurumu>
      <youtubeUrl>${escapeXml(listing.youtubeUrl || '')}</youtubeUrl>
      <vimeoUrl>${escapeXml(listing.vimeoUrl || '')}</vimeoUrl>
      <tur360>${escapeXml(listing.tour360 || '')}</tur360>
      <aciklama><![CDATA[${String(desc).replace(/]]>/g, ']]]]><![CDATA[>')}]]></aciklama>
      <aciklamaEn><![CDATA[${String(listing.descriptionEn || '').replace(/]]>/g, ']]]]><![CDATA[>')}]]></aciklamaEn>
      <ozellikler>
${featuresXml}
      </ozellikler>
      <resimler>
${imagesXml}
      </resimler>
      <olusturmaTarihi>${escapeXml(listing.createdAt)}</olusturmaTarihi>
      <guncellemeTarihi>${escapeXml(listing.updatedAt)}</guncellemeTarihi>
    </ilan>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<emlakFeed version="1.0" generator="EmlakOtomat" updatedAt="${escapeXml(now)}">
  <ofis>
    <ad>${escapeXml(settings.agencyName || '')}</ad>
    <danisman>${escapeXml(settings.agentName || '')}</danisman>
    <telefon>${escapeXml(settings.phone || '')}</telefon>
  </ofis>
  <ilanSayisi>${listings.length}</ilanSayisi>
  <ilanlar>
${itemsXml}
  </ilanlar>
</emlakFeed>
`;
}
