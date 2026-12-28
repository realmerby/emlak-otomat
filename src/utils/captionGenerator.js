export function formatPrice(price, currency = '£') {
  const num = Number(price);
  if (!Number.isFinite(num) || num <= 0) return 'Fiyat Sorunuz';
  const formatted = new Intl.NumberFormat('tr-TR').format(num);
  if (currency === '₺' || currency === 'TRY') return `${formatted} ₺`;
  return `${currency}${formatted}`;
}

function slugTag(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '');
}

export function generateCaptions(listing = {}, settings = {}) {
  const tx = listing.transactionType || 'Satılık';
  const type = listing.propertyType || 'Daire';
  const title = listing.title?.trim() || `${listing.city || 'Girne'} ${tx} ${type}`;
  const priceStr = formatPrice(listing.price, listing.currency);
  const location = [listing.district, listing.city].filter(Boolean).join(', ') || 'Kuzey Kıbrıs';
  const hasSiteFee = Number(listing.siteFee) > 0;
  const siteFeeStr = hasSiteFee ? formatPrice(listing.siteFee, listing.siteFeeCurrency || listing.currency) : '';
  const floorSummary = listing.floor
    ? listing.totalFloors
      ? `${listing.floor} / ${listing.totalFloors} kat`
      : `${listing.floor}. kat`
    : listing.totalFloors
    ? `${listing.totalFloors} katlı bina`
    : '';
  const isRental = tx === 'Kiralık' || tx === 'Günlük Kiralık';

  const specs = [
    listing.rooms ? `🛏️ ${listing.rooms}` : null,
    listing.bathrooms ? `🚿 ${listing.bathrooms} Banyo` : null,
    listing.areaSqm ? `📐 ${listing.areaSqm} m²` : null,
    listing.landSizeSqm ? `🌳 Arsa: ${listing.landSizeSqm} m²` : null,
    floorSummary ? `🏢 Kat: ${floorSummary}` : null,
    listing.buildingAge ? `🏗️ Bina Yaşı: ${listing.buildingAge}` : null,
    listing.titleDeed ? `📜 ${listing.titleDeed}` : null,
    listing.furnished ? `🛋️ ${listing.furnished}` : null,
    hasSiteFee ? `🧾 Aidat: ${siteFeeStr}` : null,
    listing.swap === 'Evet' ? `🔄 Takasa Açık` : null
  ]
    .filter(Boolean)
    .join('\n');

  const featuresLine =
    Array.isArray(listing.features) && listing.features.length > 0
      ? listing.features.map((f) => `✅ ${f}`).join('  •  ')
      : '';

  const agency = settings.agencyName || 'Emlak Ofisi';
  const phone = settings.phone || '';
  const agent = settings.agentName ? ` • ${settings.agentName}` : '';
  const contactLine = [phone ? `📞 ${phone}` : null, agency + agent].filter(Boolean).join(' | ');

  const cityTag = slugTag(listing.city || 'kktc');
  const distTag = slugTag(listing.district);
  const txTag = slugTag(tx);
  const typeTag = slugTag(type);

  const tags = [
    `#${cityTag || 'kktc'}`,
    distTag ? `#${distTag}` : null,
    `#${txTag}${typeTag}`,
    `#kktcemlak`,
    `#kibrisemlak`,
    `#gayrimenkul`,
    `#101evler`,
    `#emlak`
  ]
    .filter(Boolean)
    .join(' ');

  const instagram = [
    `${tx === 'Satılık' ? '🏡' : '🔑'} ${tx.toUpperCase()} | ${title}`,
    `📍 ${location}`,
    `💰 ${priceStr}${isRental && listing.payInterval ? ` (${listing.payInterval})` : ''}`,
    specs ? `\n${specs}` : '',
    featuresLine ? `\n${featuresLine}` : '',
    listing.description?.trim() ? `\n${listing.description.trim()}` : '',
    listing.refNo ? `\n🔖 Ref: ${listing.refNo}` : '',
    `\n📩 Detaylı bilgi ve yerinde sunum için DM veya arayın:\n${contactLine}`,
    `\n${tags}`
  ]
    .filter((line) => line !== '')
    .join('\n');

  const facebook = [
    `🔥 ${tx.toUpperCase()} FIRSAT | ${title}`,
    ``,
    `📍 Konum: ${location}`,
    `💰 Fiyat: ${priceStr}${hasSiteFee ? ` (Aidat: ${siteFeeStr})` : ''}`,
    isRental && listing.priceFreq ? `⏳ Min. Kiralama Süresi: ${listing.priceFreq}` : null,
    isRental && listing.payInterval ? `💳 Ödeme Aralığı: ${listing.payInterval}` : null,
    listing.rooms ? `🛏️ Oda Sayısı: ${listing.rooms}` : null,
    listing.bathrooms ? `🚿 Banyo: ${listing.bathrooms}` : null,
    listing.areaSqm ? `📐 Kullanım Alanı: ${listing.areaSqm} m²` : null,
    listing.landSizeSqm ? `🌳 Arsa Büyüklüğü: ${listing.landSizeSqm} m²` : null,
    floorSummary ? `🏢 Kat: ${floorSummary}` : null,
    listing.buildingAge ? `🏗️ Bina Yaşı: ${listing.buildingAge}` : null,
    listing.titleDeed ? `📜 Koçan Tipi: ${listing.titleDeed}` : null,
    listing.furnished ? `🛋️ Eşya Durumu: ${listing.furnished}` : null,
    listing.swap === 'Evet' ? `🔄 Takasa Açık: Evet` : null,
    listing.refNo ? `🔖 Referans No: ${listing.refNo}` : null,
    featuresLine ? `\nÖne Çıkan Özellikler:\n${featuresLine}` : null,
    listing.description?.trim() ? `\n${listing.description.trim()}` : null,
    listing.youtubeUrl?.trim() ? `\n🎥 Video Turu: ${listing.youtubeUrl.trim()}` : null,
    ``,
    `📲 WhatsApp & Bilgi: ${phone || 'Mesaj atabilirsiniz'}`,
    `🏢 ${agency}${agent}`
  ]
    .filter((line) => line !== null)
    .join('\n');

  const evler101 = [
    title,
    '',
    `Konum: ${location}`,
    `İşlem Tipi: ${tx} ${type}${listing.mainCategory ? ` (${listing.mainCategory})` : ''}`,
    `Fiyat: ${priceStr}`,
    hasSiteFee ? `Aidat: ${siteFeeStr}` : null,
    isRental && listing.priceFreq ? `Minimum Kiralama Süresi: ${listing.priceFreq}` : null,
    isRental && listing.payInterval ? `Kira Ödeme Aralığı: ${listing.payInterval}` : null,
    listing.rooms ? `Oda Sayısı: ${listing.rooms}` : null,
    listing.bathrooms ? `Banyo Sayısı: ${listing.bathrooms}` : null,
    listing.areaSqm ? `Kullanım Alanı: ${listing.areaSqm} m²` : null,
    listing.landSizeSqm ? `Arsa Büyüklüğü: ${listing.landSizeSqm} m²` : null,
    floorSummary ? `Kat Bilgisi: ${floorSummary}` : null,
    listing.buildingAge ? `Bina Yaşı: ${listing.buildingAge}` : null,
    listing.titleDeed ? `Koçan Tipi: ${listing.titleDeed}` : null,
    listing.furnished ? `Eşya Durumu: ${listing.furnished}` : null,
    listing.swap === 'Evet' ? `Takasa Açık: Evet` : null,
    listing.inResidence === 'Evet' ? `Site / Proje İçinde: Evet` : null,
    listing.refNo ? `Referans No: ${listing.refNo}` : null,
    Array.isArray(listing.features) && listing.features.length > 0
      ? `\nÖzellikler: ${listing.features.join(', ')}`
      : null,
    listing.description?.trim() ? `\nDetaylı Açıklama:\n${listing.description.trim()}` : null,
    listing.youtubeUrl?.trim() ? `\nVideo: ${listing.youtubeUrl.trim()}` : null,
    `\nİletişim: ${agency}${agent}${phone ? ` - ${phone}` : ''}`
  ]
    .filter((line) => line !== null)
    .join('\n');

  return { instagram, facebook, evler101 };
}
