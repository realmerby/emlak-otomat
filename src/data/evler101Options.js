export const MAIN_CATEGORIES = ['Konut', 'Arsa', 'Ticari Emlak'];

export const TRANSACTION_TYPES = ['Satılık', 'Kiralık', 'Günlük Kiralık'];

export const PROPERTY_TYPES_BY_CATEGORY = {
  Konut: [
    'Daire',
    'Villa',
    'İkiz Villa',
    'Müstakil Ev',
    'Penthouse',
    'Bungalow',
    'Residence',
    'Devremülk',
    'Komple Bina',
    'Metruk Bina',
    'Yarım İnşaat'
  ],
  Arsa: ['Arsa', 'Tarla', 'Bahçe', 'Zeytinlik'],
  'Ticari Emlak': ['İş Yeri', 'Ofis', 'Dükkan', 'Depo', 'Otel']
};

export const CURRENCIES = [
  { value: '£', label: '£ (GBP)' },
  { value: '€', label: '€ (EUR)' },
  { value: '$', label: '$ (USD)' },
  { value: '₺', label: '₺ (TRY)' }
];

export const TITLE_DEED_OPTIONS = [
  'Eşdeğer Koçanlı',
  'Türk Koçanlı',
  'Şehit çocuğu',
  'Tahsis',
  'Devlet Sosyal Konut',
  'Yabancı Koçanlı',
  'Mücahit Puanı',
  'Leasehold'
];

export const STATUS_OPTIONS = [
  { value: 'P', label: 'Aktif İlan' },
  { value: 'U', label: 'Pasif İlan' },
  { value: 'S', label: 'Satıldı / Kiralandı' },
  { value: 'D', label: 'Taslak' }
];

export const PRICE_FREQ_OPTIONS = [
  '1 Ay',
  '3 Ay',
  '6 Ay',
  '1 Yıl',
  'Günlük',
  '3 Günlük',
  '5 Günlük',
  'Haftalık'
];

export const PAY_INTERVAL_OPTIONS = [
  'Aylık Ödemeli',
  '3 Aylık Peşin',
  '6 Aylık Peşin',
  '12 Aylık Peşin'
];

export const CITIES = ['Girne', 'Lefkoşa', 'Gazimağusa', 'İskele', 'Güzelyurt', 'Lefke'];

export const DISTRICTS_BY_CITY = {
  Girne: [
    'Ağırdağ',
    'Akçiçek',
    'Akdeniz',
    'Alagadi',
    'Alemdağ',
    'Alsancak',
    'Arapköy',
    'Aşağı Girne',
    'Bahçeli',
    'Bellapais',
    'Beşparmak',
    'Boğaz',
    'Çamlıbel',
    'Çatalköy',
    'Dağyolu',
    'Dikmen',
    'Doğanköy',
    'Edremit',
    'Esentepe',
    'Geçitköy',
    'Girne Merkez',
    'Göçeri',
    'Hisarköy',
    'Ilgaz',
    'İncesu',
    'Karaağaç',
    'Karakum',
    'Karaoğlanoğlu',
    'Karmi',
    'Karşıyaka',
    'Kayalar',
    'Kılıçarslan',
    'Koruçam',
    'Kozan',
    'Kömürcü',
    'Lapta',
    'Malatya',
    'Ozanköy',
    'Pınarbaşı',
    'Sadrazamköy',
    'Şirinevler',
    'Taşkent',
    'Tepebaşı',
    'Türk Mahallesi',
    'Yeşiltepe',
    'Yukarı Girne',
    'Zeytinlik'
  ],
  Lefkoşa: [
    'Alayköy',
    'Çağlayan',
    'Dereboyu',
    'Değirmenlik',
    'Gönyeli',
    'Hamitköy',
    'Haspolat',
    'Kermiya',
    'Kızılbaş',
    'Köşklüçiftlik',
    'Küçük Kaymaklı',
    'Lefkoşa Merkez',
    'Marmara',
    'Metehan',
    'Ortaköy',
    'Surlariçi',
    'Taşkınköy',
    'Yenişehir',
    'Yenikent'
  ],
  Gazimağusa: [
    'Baykal',
    'Canbulat',
    'Çanakkale',
    'Dörtyol',
    'Gazimağusa Merkez',
    'Gülseren',
    'Karakol',
    'Maraş',
    'Mutluyaka',
    'Sakarya',
    'Salamis',
    'Tuzla',
    'Yeni Boğaziçi',
    'Yeni İzmir'
  ],
  İskele: [
    'Bafra',
    'Boğaz',
    'Büyükkonuk',
    'Dipkarpaz',
    'İskele Merkez',
    'Kalecik',
    'Long Beach',
    'Mehmetçik',
    'Ötüken',
    'Tatlısu',
    'Yeni Erenköy',
    'Ziyamet'
  ],
  Güzelyurt: [
    'Aydınköy',
    'Bostancı',
    'Güzelyurt Merkez',
    'Kalkanlı',
    'Serhatköy',
    'Yayla',
    'Zümrütköy'
  ],
  Lefke: ['Cengizköy', 'Gaziveren', 'Gemikonağı', 'Lefke Merkez', 'Yedidalga', 'Yeşilırmak', 'Yeşilyurt']
};

export const ROOM_OPTIONS = [
  '1+0',
  '1+1',
  '2+1',
  '2+2',
  '3+1',
  '3+2',
  '4+1',
  '4+2',
  '5',
  '5+1',
  '5+2',
  '5+3',
  '5+4',
  '6+1',
  '6+2',
  '6+3',
  '6+4',
  '7+1',
  '7+2',
  '7+3',
  '8+'
];

export const BATH_OPTIONS = ['0', '1', '2', '3', '4', '5', '6', '7', '8+'];

export const FLOOR_OPTIONS = [
  '-1 (Bodrum Kat)',
  '0 (Zemin Kat)',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15+'
];

export const TOTAL_FLOOR_OPTIONS = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15+'
];

export const BUILDING_AGE_OPTIONS = [
  'Proje Aşamasında',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6 - 10',
  '11 - 15',
  '16 - 20',
  '21 - 25',
  '26+'
];

export const FURNISHED_OPTIONS = [
  'Eşyasız',
  'Yarı Eşyalı',
  'Eşyalı',
  'Ful Eşyalı',
  'Sadece Beyaz Eşya'
];

export const FEATURE_GROUPS = [
  {
    key: 'dis',
    title: 'Dış Özellikler',
    items: [
      'Barbekü',
      'Kapalı Otopark',
      'Bahçe',
      'Jeneratör',
      'Asansör',
      'Otopark',
      'Özel Havuz',
      'Ortak Havuz',
      'Güvenlik Kamerası',
      'Solar Elektrik Üretimi',
      'Su Kuyusu',
      'Teras'
    ]
  },
  {
    key: 'ic',
    title: 'İç Özellikler',
    items: [
      'Balkon',
      'Yangın Alarmı',
      'Şömine',
      'Çamaşır Odası',
      'Ebeveyn WC',
      'Giyinme Odası',
      'Kiler',
      'Çelik Kapı'
    ]
  },
  {
    key: 'konum',
    title: 'Konum Özellikleri',
    items: [
      'Şehir Manzarası',
      'Doğu Cepheli',
      'Şehir İçi',
      'Dağ Manzarası',
      'Doğa / Yeşillik Manzaralı',
      'Kuzey Cepheli',
      'Denize Sıfır',
      'Deniz Manzarası',
      'Güney Cepheli',
      'Batı Cepheli'
    ]
  }
];
