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

export const FACEBOOK_VARIATION_STYLES = [
  { id: 'firsat', label: 'Fırsat & Dikkat Çekici' },
  { id: 'kurumsal', label: 'Kurumsal & Düzenli' },
  { id: 'kisa', label: 'Kısa & Vurucu' },
  { id: 'vitrin', label: 'Vitrin & Yaşam' },
  { id: 'detayli', label: 'Madde Madde Net' }
];

const VARIATION_OPENERS = {
  Satılık: [
    '🔥 SATILIK FIRSAT',
    '🏡 YENİ SATILIK PORTFÖY',
    '✨ KAÇIRILMAYACAK SATILIK',
    '🌟 ÖNE ÇIKAN SATILIK İLAN',
    '📌 SATILIK EMLAK İLANI',
    '💎 FIRSAT SATILIK PORTFÖY',
    '🏠 SATILIK YENİ İLAN',
    '📣 YENİ PORTFÖYÜMÜZ SATIŞTA',
    '🌿 SATILIK ÖZEL PORTFÖY',
    '⭐ DEĞERİNDE SATILIK İLAN'
  ],
  Kiralık: [
    '🔑 KİRALIK FIRSAT',
    '🏡 YENİ KİRALIK PORTFÖY',
    '✨ HEMEN TAŞINMAYA HAZIR KİRALIK',
    '🌟 ÖNE ÇIKAN KİRALIK İLAN',
    '📌 KİRALIK EMLAK İLANI',
    '💎 FIRSAT KİRALIK PORTFÖY',
    '🏠 KİRALIK YENİ İLAN',
    '📣 YENİ KİRALIK PORTFÖYÜMÜZ',
    '🌿 KONFORLU KİRALIK SEÇENEK',
    '⭐ KAÇIRILMAYACAK KİRALIK'
  ],
  'Günlük Kiralık': [
    '🌴 GÜNLÜK KİRALIK FIRSAT',
    '🏡 GÜNLÜK KİRALIK PORTFÖY',
    '✨ TATİL & KONAKLAMA FIRSATI',
    '🌟 ÖNE ÇIKAN GÜNLÜK KİRALIK',
    '📌 GÜNLÜK KİRALIK İLAN',
    '☀️ KEYİFLİ GÜNLÜK KONAKLAMA',
    '🌊 TATİL İÇİN GÜNLÜK KİRALIK'
  ]
};

const FEATURE_HEADINGS = [
  'Öne Çıkan Özellikler',
  'Donanım & Artılar',
  'İlan Özellikleri',
  'Neler Sunuyor?',
  'Öne Çıkanlar',
  'Daire / Mülk Özellikleri',
  'Mevcut İmkanlar'
];

const VARIATION_CTAS = [
  (phone, agency, agent) =>
    `📲 WhatsApp & Bilgi: ${phone || 'Mesaj atabilirsiniz'}\n🏢 ${agency}${agent}`,
  (phone, agency, agent) =>
    `📞 Detaylı bilgi ve yerinde sunum için ulaşın: ${phone || 'DM / Mesaj'}\n🏛️ ${agency}${agent}`,
  (phone, agency, agent) =>
    `📩 Bilgi ve randevu için mesaj atın veya arayın!\n☎️ ${phone || 'Özel mesaj ile bilgi alabilirsiniz'} • ${agency}${agent}`,
  (phone, agency, agent) =>
    `🤝 Yerinde görmek ve detaylı bilgi almak için hemen iletişime geçin.\n📲 ${phone || 'Mesaj yoluyla ulaşabilirsiniz'} | ${agency}${agent}`,
  (phone, agency, agent) =>
    `💬 Tüm sorularınız ve randevu için:\n📞 ${phone || 'DM üzerinden yazabilirsiniz'}\n🏢 ${agency}${agent}`,
  (phone, agency, agent) =>
    `📍 Yerinde sunum ve detaylı bilgi için dilediğiniz zaman arayabilirsiniz.\n☎️ ${phone || 'Mesaj atabilirsiniz'} — ${agency}${agent}`,
  (phone, agency, agent) =>
    `✨ Bu portföy hakkında hemen bilgi alın:\n📲 ${phone || 'Özel mesaj ile ulaşabilirsiniz'}\n🏠 ${agency}${agent}`,
  (phone, agency, agent) =>
    `📞 Hızlı bilgi & WhatsApp hattımız: ${phone || 'DM atabilirsiniz'}\n🏢 ${agency}${agent}`
];

function hashSeed(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function rotateArray(arr, shift) {
  if (!Array.isArray(arr) || arr.length <= 1) return arr || [];
  const offset = ((shift % arr.length) + arr.length) % arr.length;
  return [...arr.slice(offset), ...arr.slice(0, offset)];
}

function buildStructuredContext(listing = {}, settings = {}) {
  const tx = listing.transactionType || 'Satılık';
  const type = listing.propertyType || 'Daire';
  const title = listing.title?.trim() || `${listing.city || 'Girne'} ${tx} ${type}`;
  const priceStr = formatPrice(listing.price, listing.currency);
  const location = [listing.district, listing.city].filter(Boolean).join(', ') || 'Kuzey Kıbrıs';
  const hasSiteFee = Number(listing.siteFee) > 0;
  const siteFeeStr = hasSiteFee ? formatPrice(listing.siteFee, listing.siteFeeCurrency || listing.currency) : '';
  const floorSummary = listing.floor
    ? listing.totalFloors
      ? `${listing.floor} / ${listing.totalFloors}. kat`
      : `${listing.floor}. kat`
    : listing.totalFloors
    ? `${listing.totalFloors} katlı bina`
    : '';
  const isRental = tx === 'Kiralık' || tx === 'Günlük Kiralık';
  const features = Array.isArray(listing.features) ? listing.features.filter(Boolean) : [];
  const agency = settings.agencyName || 'Emlak Ofisi';
  const phone = settings.phone || '';
  const agent = settings.agentName ? ` • ${settings.agentName}` : '';

  const cityTag = slugTag(listing.city || 'kktc');
  const distTag = slugTag(listing.district);
  const txTag = slugTag(tx);
  const typeTag = slugTag(type);

  const rawTags = [
    `#${cityTag || 'kktc'}`,
    distTag ? `#${distTag}` : null,
    `#${txTag}${typeTag}`,
    '#kktcemlak',
    '#kibrisemlak',
    '#emlak'
  ].filter(Boolean);

  return {
    tx,
    type,
    title,
    priceStr,
    location,
    hasSiteFee,
    siteFeeStr,
    floorSummary,
    isRental,
    features,
    agency,
    phone,
    agent,
    rawTags,
    description: listing.description?.trim() || '',
    youtubeUrl: listing.youtubeUrl?.trim() || ''
  };
}

export function generateFacebookGroupCaption(listing = {}, settings = {}, variantIndex = 0, options = {}) {
  const idx = Math.max(0, Math.floor(Number(variantIndex) || 0));
  const seedOffset = options.groupSeed ? hashSeed(options.groupSeed) : 0;
  const c = buildStructuredContext(listing, settings);
  const openers = VARIATION_OPENERS[c.tx] || VARIATION_OPENERS.Satılık;

  // Combinatorial selection with coprime strides so 20+ groups stay distinct
  const opener = openers[(idx * 3 + seedOffset) % openers.length];
  const ctaFn = VARIATION_CTAS[(idx * 5 + (seedOffset >>> 2)) % VARIATION_CTAS.length];
  const cta = ctaFn(c.phone, c.agency, c.agent);
  const featureHeading = FEATURE_HEADINGS[(idx * 2 + (seedOffset >>> 3)) % FEATURE_HEADINGS.length];
  const styleIdx = idx % FACEBOOK_VARIATION_STYLES.length;
  const style = FACEBOOK_VARIATION_STYLES[styleIdx];

  const sepPool = [' • ', ' | ', ' — ', ' / '];
  const sep = sepPool[(idx + (seedOffset >>> 4)) % sepPool.length];
  const rotatedFeatures = rotateArray(c.features, idx + (seedOffset % 5));
  const rotatedTags = rotateArray(c.rawTags, idx + (seedOffset % 7));
  const tagLine = rotatedTags.slice(0, 5).join(' ');

  // If user manually customized the Facebook text and wants subtle per-group variation
  const customBase = typeof options.customBase === 'string' ? options.customBase.trim() : '';
  if (customBase) {
    if (options.varyCustom === false) {
      return { styleId: 'custom', styleLabel: 'Özel Metin', text: customBase };
    }
    const prefixes = [
      `${opener} — ${c.location}`,
      `📣 ${c.location}${sep}${opener}`,
      `✨ ${c.tx.toUpperCase()} ${c.type.toUpperCase()}${sep}${c.priceStr}`,
      `🏡 ${c.location} — ${c.priceStr}`,
      `📌 ${opener} (${c.location})`,
      `💎 ${c.location}${sep}${c.tx.toUpperCase()} ${c.type.toUpperCase()}`
    ];
    const text = idx === 0 ? customBase : `${prefixes[(idx + seedOffset) % prefixes.length]}\n\n${customBase}`;
    return { styleId: 'custom-varied', styleLabel: `Özel + Varyasyon #${idx + 1}`, text };
  }

  let lines = [];

  if (styleIdx === 0) {
    // 1. Fırsat & Dikkat Çekici
    const detailRows = rotateArray(
      [
        listing.rooms ? `🛏️ Oda Sayısı: ${listing.rooms}` : null,
        listing.bathrooms ? `🚿 Banyo: ${listing.bathrooms}` : null,
        listing.areaSqm ? `📐 Kullanım Alanı: ${listing.areaSqm} m²` : null,
        listing.landSizeSqm ? `🌳 Arsa Büyüklüğü: ${listing.landSizeSqm} m²` : null,
        c.floorSummary ? `🏢 Kat: ${c.floorSummary}` : null,
        listing.buildingAge ? `🏗️ Bina Yaşı: ${listing.buildingAge}` : null,
        listing.titleDeed ? `📜 Koçan: ${listing.titleDeed}` : null,
        listing.furnished ? `🛋️ Eşya: ${listing.furnished}` : null
      ].filter(Boolean),
      Math.floor(idx / 5)
    );

    lines = [
      `${opener}${sep}${c.title}`,
      '',
      `📍 Konum: ${c.location}`,
      `💰 Fiyat: ${c.priceStr}${c.hasSiteFee ? ` (Aidat: ${c.siteFeeStr})` : ''}`,
      c.isRental && listing.priceFreq ? `⏳ Min. Kiralama: ${listing.priceFreq}` : null,
      c.isRental && listing.payInterval ? `💳 Ödeme Aralığı: ${listing.payInterval}` : null,
      ...detailRows,
      listing.swap === 'Evet' ? '🔄 Takasa Açık' : null,
      listing.refNo ? `🔖 Ref No: ${listing.refNo}` : null,
      rotatedFeatures.length > 0
        ? `\n${featureHeading}:\n${rotatedFeatures.map((f) => `✅ ${f}`).join('  •  ')}`
        : null,
      c.description ? `\n${c.description}` : null,
      c.youtubeUrl ? `\n🎥 Video Turu: ${c.youtubeUrl}` : null,
      '',
      cta
    ];
  } else if (styleIdx === 1) {
    // 2. Kurumsal & Düzenli
    const summaryBits = rotateArray(
      [
        listing.rooms || null,
        listing.areaSqm ? `${listing.areaSqm} m²` : null,
        listing.furnished || null,
        listing.titleDeed || null
      ].filter(Boolean),
      Math.floor(idx / 5)
    );

    lines = [
      `${opener} — ${c.title}`,
      `📍 ${c.location}${sep}💰 ${c.priceStr}`,
      '',
      summaryBits.length > 0 ? `▪ Genel Bakış: ${summaryBits.join(sep)}` : null,
      listing.bathrooms ? `▪ Banyo Sayısı: ${listing.bathrooms}` : null,
      c.floorSummary ? `▪ Kat Bilgisi: ${c.floorSummary}` : null,
      listing.buildingAge ? `▪ Bina Yaşı: ${listing.buildingAge}` : null,
      listing.landSizeSqm ? `▪ Arsa Alanı: ${listing.landSizeSqm} m²` : null,
      c.hasSiteFee ? `▪ Aidat: ${c.siteFeeStr}` : null,
      c.isRental && listing.priceFreq ? `▪ Min. Kiralama: ${listing.priceFreq}` : null,
      c.isRental && listing.payInterval ? `▪ Ödeme Şekli: ${listing.payInterval}` : null,
      listing.inResidence === 'Evet' ? '▪ Site / Proje İçerisinde' : null,
      listing.swap === 'Evet' ? '▪ Takas Değerlendirilir' : null,
      rotatedFeatures.length > 0 ? `\n▪ ${featureHeading}: ${rotatedFeatures.join(', ')}` : null,
      c.description ? `\n📝 İlan Açıklaması:\n${c.description}` : null,
      listing.refNo ? `\nRef: ${listing.refNo}` : null,
      c.youtubeUrl ? `🎥 Video: ${c.youtubeUrl}` : null,
      '',
      cta,
      tagLine ? `\n${tagLine}` : null
    ];
  } else if (styleIdx === 2) {
    // 3. Kısa & Vurucu
    const quickLine = [
      c.location,
      listing.rooms || null,
      listing.areaSqm ? `${listing.areaSqm} m²` : null,
      c.priceStr
    ]
      .filter(Boolean)
      .join(sep);

    const extraBadges = [
      listing.titleDeed || null,
      listing.furnished || null,
      listing.bathrooms ? `${listing.bathrooms} Banyo` : null,
      c.floorSummary || null,
      listing.swap === 'Evet' ? 'Takasa Açık' : null,
      ...rotatedFeatures.slice(0, 6)
    ].filter(Boolean);

    lines = [
      `${opener}`,
      `${c.title}`,
      '',
      `👉 ${quickLine}`,
      c.hasSiteFee ? `🧾 Aidat: ${c.siteFeeStr}` : null,
      c.isRental && (listing.priceFreq || listing.payInterval)
        ? `📅 ${[listing.priceFreq, listing.payInterval].filter(Boolean).join(sep)}`
        : null,
      extraBadges.length > 0 ? `\n✔ ${extraBadges.join('\n✔ ')}` : null,
      c.description ? `\n${c.description}` : null,
      c.youtubeUrl ? `\n🎥 ${c.youtubeUrl}` : null,
      listing.refNo ? `\n🔖 İlan Kodu: ${listing.refNo}` : null,
      '',
      cta
    ];
  } else if (styleIdx === 3) {
    // 4. Vitrin & Yaşam
    lines = [
      `${opener}`,
      `📍 ${c.location} — ${c.title}`,
      '',
      `💎 Fiyat: ${c.priceStr}${c.isRental && listing.payInterval ? ` (${listing.payInterval})` : ''}`,
      [
        listing.rooms ? `🛏️ ${listing.rooms}` : null,
        listing.areaSqm ? `📐 ${listing.areaSqm} m²` : null,
        listing.bathrooms ? `🚿 ${listing.bathrooms} Banyo` : null
      ]
        .filter(Boolean)
        .join('   |   ') || null,
      [
        listing.titleDeed ? `📜 ${listing.titleDeed}` : null,
        listing.furnished ? `🛋️ ${listing.furnished}` : null,
        c.floorSummary ? `🏢 ${c.floorSummary}` : null
      ]
        .filter(Boolean)
        .join('   |   ') || null,
      c.hasSiteFee ? `🧾 Aidat: ${c.siteFeeStr}` : null,
      listing.landSizeSqm ? `🌳 Arsa: ${listing.landSizeSqm} m²` : null,
      c.description ? `\n${c.description}` : null,
      rotatedFeatures.length > 0
        ? `\n⭐ ${featureHeading}:\n${rotatedFeatures.map((f) => `• ${f}`).join('  ')}`
        : null,
      c.youtubeUrl ? `\n🎬 Video Tur: ${c.youtubeUrl}` : null,
      listing.refNo ? `\nRef No: ${listing.refNo}` : null,
      '',
      cta,
      tagLine ? `\n${tagLine}` : null
    ];
  } else {
    // 5. Madde Madde Net
    lines = [
      `${opener} — ${c.tx.toUpperCase()} ${c.type.toUpperCase()}`,
      c.title,
      '',
      `▸ Bölge: ${c.location}`,
      `▸ Fiyat: ${c.priceStr}`,
      listing.rooms ? `▸ Oda: ${listing.rooms}` : null,
      listing.areaSqm ? `▸ Alan: ${listing.areaSqm} m²` : null,
      listing.landSizeSqm ? `▸ Arsa: ${listing.landSizeSqm} m²` : null,
      listing.bathrooms ? `▸ Banyo: ${listing.bathrooms}` : null,
      c.floorSummary ? `▸ Kat: ${c.floorSummary}` : null,
      listing.buildingAge ? `▸ Bina Yaşı: ${listing.buildingAge}` : null,
      listing.titleDeed ? `▸ Koçan Tipi: ${listing.titleDeed}` : null,
      listing.furnished ? `▸ Eşya Durumu: ${listing.furnished}` : null,
      c.hasSiteFee ? `▸ Aidat: ${c.siteFeeStr}` : null,
      c.isRental && listing.priceFreq ? `▸ Min. Süre: ${listing.priceFreq}` : null,
      c.isRental && listing.payInterval ? `▸ Ödeme: ${listing.payInterval}` : null,
      listing.swap === 'Evet' ? '▸ Takas: Uygun' : null,
      listing.refNo ? `▸ Ref No: ${listing.refNo}` : null,
      rotatedFeatures.length > 0 ? `\n${featureHeading}: ${rotatedFeatures.join(sep)}` : null,
      c.description ? `\nDetay:\n${c.description}` : null,
      c.youtubeUrl ? `\nVideo: ${c.youtubeUrl}` : null,
      '',
      cta
    ];
  }

  const text = lines
    .filter((line) => line !== null && line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    styleId: style.id,
    styleLabel: style.label,
    text
  };
}

export function generateFacebookGroupCaptions(listing = {}, settings = {}, groups = [], options = {}) {
  return (groups || []).map((group, idx) => {
    const generated = generateFacebookGroupCaption(listing, settings, idx, {
      ...options,
      groupSeed: group.id || group.url || group.name
    });
    return {
      groupId: group.id,
      groupName: group.name,
      ...generated
    };
  });
}

export function stripMarketplaceSpamTriggers(text) {
  return String(text || '')
    // Remove external URLs / domains (common Marketplace Commerce Policy rejection trigger)
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\bwww\.\S+/gi, '')
    .replace(/\b(?:wa\.me|bit\.ly|t\.me|101evler\.com|instagram\.com|facebook\.com)\S*/gi, '')
    // Remove phone numbers from body copy
    .replace(/(?:\+?\d[\d\s\-().]{7,}\d)/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeCurrencyCode(symbol) {
  switch (symbol) {
    case '£':
    case 'GBP':
      return 'GBP (£)';
    case '€':
    case 'EUR':
      return 'EUR (€)';
    case '$':
    case 'USD':
      return 'USD ($)';
    case '₺':
    case 'TRY':
      return 'TRY (₺)';
    default:
      return symbol || 'GBP (£)';
  }
}

export function generateMarketplaceCaption(listing = {}, settings = {}) {
  const tx = listing.transactionType || 'Satılık';
  const type = listing.propertyType || 'Daire';
  const title = stripMarketplaceSpamTriggers(
    listing.title?.trim() || `${listing.city || 'Girne'} ${tx} ${type}`
  );
  const priceStr = formatPrice(listing.price, listing.currency);
  const currencyCode = normalizeCurrencyCode(listing.currency);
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
  const cleanDescription = stripMarketplaceSpamTriggers(listing.description);
  const features = Array.isArray(listing.features) ? listing.features.filter(Boolean).slice(0, 12) : [];

  const lines = [
    `${tx} ${type} - ${location}`,
    title !== `${listing.city || 'Girne'} ${tx} ${type}` ? title : null,
    '',
    `Fiyat: ${priceStr} (${currencyCode})`,
    hasSiteFee ? `Aidat: ${siteFeeStr}` : null,
    isRental && listing.priceFreq ? `Minimum Kiralama Süresi: ${listing.priceFreq}` : null,
    isRental && listing.payInterval ? `Ödeme Aralığı: ${listing.payInterval}` : null,
    listing.rooms ? `Oda Sayısı: ${listing.rooms}` : null,
    listing.bathrooms ? `Banyo Sayısı: ${listing.bathrooms}` : null,
    listing.areaSqm ? `Kullanım Alanı: ${listing.areaSqm} m²` : null,
    listing.landSizeSqm ? `Arsa Büyüklüğü: ${listing.landSizeSqm} m²` : null,
    floorSummary ? `Kat Bilgisi: ${floorSummary}` : null,
    listing.buildingAge ? `Bina Yaşı: ${listing.buildingAge}` : null,
    listing.titleDeed ? `Koçan Tipi: ${listing.titleDeed}` : null,
    listing.furnished ? `Eşya Durumu: ${listing.furnished}` : null,
    listing.swap === 'Evet' ? 'Takasa Açık: Evet' : null,
    listing.inResidence === 'Evet' ? 'Site / Proje İçinde: Evet' : null,
    features.length > 0 ? `\nÖne Çıkan Özellikler: ${features.join(', ')}` : null,
    cleanDescription ? `\n${cleanDescription}` : null,
    '',
    settings.agencyName ? `Ofis: ${settings.agencyName}` : null,
    'Detaylı bilgi ve yerinde sunum için Marketplace üzerinden mesaj atabilirsiniz.'
  ];

  return lines
    .filter((line) => line !== null && line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function generateFacebookFeedCaption(listing = {}, settings = {}) {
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
  const agency = settings.agencyName || 'Emlak Ofisi';
  const agent = settings.agentName ? ` • ${settings.agentName}` : '';
  const phone = settings.phone || '';
  const features = Array.isArray(listing.features) ? listing.features.filter(Boolean).slice(0, 8) : [];

  const lines = [
    `🏡 Yeni Portföy | ${tx.toUpperCase()} ${type}`,
    title,
    '',
    `📍 ${location}`,
    `💰 ${priceStr}${hasSiteFee ? ` (Aidat: ${siteFeeStr})` : ''}`,
    [
      listing.rooms ? `🛏️ ${listing.rooms}` : null,
      listing.bathrooms ? `🚿 ${listing.bathrooms} Banyo` : null,
      listing.areaSqm ? `📐 ${listing.areaSqm} m²` : null
    ]
      .filter(Boolean)
      .join(' • ') || null,
    [
      floorSummary ? `🏢 ${floorSummary}` : null,
      listing.buildingAge ? `🏗️ Bina Yaşı: ${listing.buildingAge}` : null,
      listing.titleDeed ? `📜 ${listing.titleDeed}` : null,
      listing.furnished ? `🛋️ ${listing.furnished}` : null
    ]
      .filter(Boolean)
      .join(' • ') || null,
    features.length > 0 ? `\n✨ ${features.join(' · ')}` : null,
    listing.description?.trim() ? `\n${listing.description.trim()}` : null,
    '',
    phone ? `📞 Detaylı bilgi ve sunum için: ${phone}` : '📩 Detaylı bilgi ve sunum için mesaj atabilirsiniz.',
    `🏢 ${agency}${agent}`
  ];

  return lines
    .filter((line) => line !== null && line !== undefined)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
