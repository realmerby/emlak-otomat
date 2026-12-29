import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ImagePlus,
  Sparkles,
  Trash2,
  Star,
  Send,
  Globe,
  Instagram,
  Share2,
  Users,
  Chrome,
  FlaskConical,
  Radio,
  Info,
  RefreshCw,
  Wand2,
  ChevronDown,
  ChevronUp,
  Video,
  Check,
  Search,
  ShieldCheck
} from 'lucide-react';
import {
  generateCaptions,
  generateFacebookGroupCaption,
  formatPrice
} from '../utils/captionGenerator.js';
import { FACEBOOK_SAFETY_PROFILES, getSafetyProfile } from '../utils/facebookSafety.js';
import { createBrandedSocialCard } from '../utils/socialCardCanvas.js';
import {
  MAIN_CATEGORIES,
  TRANSACTION_TYPES,
  PROPERTY_TYPES_BY_CATEGORY,
  CURRENCIES,
  TITLE_DEED_OPTIONS,
  STATUS_OPTIONS,
  PRICE_FREQ_OPTIONS,
  PAY_INTERVAL_OPTIONS,
  CITIES,
  DISTRICTS_BY_CITY,
  ROOM_OPTIONS,
  BATH_OPTIONS,
  FLOOR_OPTIONS,
  TOTAL_FLOOR_OPTIONS,
  BUILDING_AGE_OPTIONS,
  FURNISHED_OPTIONS,
  FEATURE_GROUPS
} from '../data/evler101Options.js';

export const CHANNEL_META = [
  {
    id: '101evler_xml',
    label: '101evler Canlı XML Feed',
    sub: 'Anında XML dosyasına ekler (resmi kurumsal aktarım)',
    icon: Globe,
    bg: 'rgba(16, 185, 129, 0.16)',
    color: '#34d399'
  },
  {
    id: '101evler_browser',
    label: '101evler Otomatik Form',
    sub: 'Kalıcı Chrome ile formu doldurur ve yayınlar',
    icon: Chrome,
    bg: 'rgba(56, 189, 248, 0.16)',
    color: '#38bdf8'
  },
  {
    id: 'instagram',
    label: 'Instagram (Graph API)',
    sub: 'Tekli veya çoklu carousel gönderisi paylaşır',
    icon: Instagram,
    bg: 'rgba(236, 72, 153, 0.16)',
    color: '#f472b6'
  },
  {
    id: 'facebook_page',
    label: 'Facebook Sayfası (Graph API)',
    sub: 'Resmi API ile doğrudan ofis sayfasında yayınlar',
    icon: Share2,
    bg: 'rgba(59, 130, 246, 0.18)',
    color: '#60a5fa'
  },
  {
    id: 'facebook_groups',
    label: 'Facebook Grupları (Chrome)',
    sub: 'Açık oturumunuz üzerinden seçili gruplara atar',
    icon: Users,
    bg: 'rgba(245, 158, 11, 0.18)',
    color: '#fbbf24'
  }
];

const DEFAULT_FORM = {
  // Genel Bilgiler
  title: '',
  transactionType: 'Satılık',
  mainCategory: 'Konut',
  propertyType: 'Daire',
  price: '',
  currency: '£',
  siteFee: '',
  siteFeeCurrency: '£',
  priceFreq: '',
  payInterval: '',
  titleDeed: 'Eşdeğer Koçanlı',
  refNo: '',
  swap: 'Hayır',
  propertyStatus: 'P',
  inResidence: 'Hayır',
  // Konum
  city: 'Girne',
  district: 'Alsancak',
  locationVisible: true,
  // Emlak Detayları
  rooms: '3+1',
  areaSqm: '',
  landSizeSqm: '',
  bathrooms: '2',
  floor: '',
  totalFloors: '',
  buildingAge: '',
  furnished: 'Eşyasız',
  // Özellikler
  features: ['Teras', 'Otopark', 'Deniz Manzarası'],
  // Açıklama & Video / EN
  description: '',
  titleEn: '',
  descriptionEn: '',
  youtubeUrl: '',
  vimeoUrl: '',
  tour360: ''
};

export default function ListingStudio({ settings, onSettingsUpdated, onPublished, notify }) {
  const [form, setForm] = useState(DEFAULT_FORM);
  const [photos, setPhotos] = useState([]);
  const [coverIdx, setCoverIdx] = useState(0);
  const [useSocialCard, setUseSocialCard] = useState(true);
  const [socialCardPreview, setSocialCardPreview] = useState(null);
  const [captionTab, setCaptionTab] = useState('instagram');
  const [captions, setCaptions] = useState(() => generateCaptions(DEFAULT_FORM, settings));
  const [captionsDirty, setCaptionsDirty] = useState(false);
  const [showMediaExtras, setShowMediaExtras] = useState(false);

  const [selectedChannels, setSelectedChannels] = useState([
    '101evler_xml',
    '101evler_browser',
    'instagram',
    'facebook_page',
    'facebook_groups'
  ]);
  const [selectedFbGroupIds, setSelectedFbGroupIds] = useState([]);
  const [fbGroupSearch, setFbGroupSearch] = useState('');
  const [syncingFbGroups, setSyncingFbGroups] = useState(false);
  const [openingFbLogin, setOpeningFbLogin] = useState(false);
  const [varyFacebookText, setVaryFacebookText] = useState(true);
  const [facebookSafetyProfile, setFacebookSafetyProfile] = useState(
    settings.facebookSafetyProfile || 'safe'
  );
  const [facebookUniqueImageHash, setFacebookUniqueImageHash] = useState(
    settings.facebookUniqueImageHash !== false
  );
  const [fbSafetyStats, setFbSafetyStats] = useState(null);
  const [previewFbGroupId, setPreviewFbGroupId] = useState(null);
  const [customGroupCaptions, setCustomGroupCaptions] = useState({});

  const [mode, setMode] = useState('simulation');
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef(null);
  const didInitGroupsRef = useRef(false);

  const realFacebookGroups = useMemo(
    () =>
      (settings.facebookGroups || []).filter(
        (g) => g && g.url && !g.url.includes('ornek-')
      ),
    [settings.facebookGroups]
  );

  const filteredFacebookGroups = useMemo(() => {
    const q = fbGroupSearch.trim().toLocaleLowerCase('tr-TR');
    if (!q) return realFacebookGroups;
    return realFacebookGroups.filter(
      (g) =>
        (g.name || '').toLocaleLowerCase('tr-TR').includes(q) ||
        (g.url || '').toLocaleLowerCase('tr-TR').includes(q)
    );
  }, [realFacebookGroups, fbGroupSearch]);

  const selectedFacebookGroups = useMemo(() => {
    const idOrder = new Map(selectedFbGroupIds.map((id, idx) => [id, idx]));
    return realFacebookGroups
      .filter((g) => idOrder.has(g.id))
      .sort((a, b) => idOrder.get(a.id) - idOrder.get(b.id));
  }, [realFacebookGroups, selectedFbGroupIds]);

  useEffect(() => {
    if (!didInitGroupsRef.current && realFacebookGroups.length > 0) {
      didInitGroupsRef.current = true;
      const preEnabled = realFacebookGroups.filter((g) => g.enabled).map((g) => g.id);
      if (preEnabled.length > 0) {
        setSelectedFbGroupIds(preEnabled);
      }
    } else if (realFacebookGroups.length > 0) {
      const validIds = new Set(realFacebookGroups.map((g) => g.id));
      setSelectedFbGroupIds((prev) => prev.filter((id) => validIds.has(id)));
    }
  }, [realFacebookGroups]);

  useEffect(() => {
    if (selectedFacebookGroups.length === 0) {
      setPreviewFbGroupId(null);
    } else if (!selectedFacebookGroups.some((g) => g.id === previewFbGroupId)) {
      setPreviewFbGroupId(selectedFacebookGroups[0].id);
    }
  }, [selectedFacebookGroups, previewFbGroupId]);

  useEffect(() => {
    if (settings.facebookSafetyProfile) {
      setFacebookSafetyProfile(settings.facebookSafetyProfile);
    }
    if (typeof settings.facebookUniqueImageHash === 'boolean') {
      setFacebookUniqueImageHash(settings.facebookUniqueImageHash);
    }
    fetch('/api/integrations/facebook/safety-stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setFbSafetyStats(data);
      })
      .catch(() => {});
  }, [settings]);

  const activeSafetyProfile = useMemo(
    () => getSafetyProfile(facebookSafetyProfile),
    [facebookSafetyProfile]
  );
  const maxDailyFbPosts = Number(settings.facebookMaxDailyPosts) || activeSafetyProfile.maxPerDay;
  const remainingDailyFbPosts = Math.max(0, maxDailyFbPosts - (fbSafetyStats?.last24hCount || 0));

  const perGroupGeneratedCaptions = useMemo(() => {
    const map = {};
    selectedFacebookGroups.forEach((group, idx) => {
      const generated = generateFacebookGroupCaption(form, settings, idx, {
        groupSeed: group.id || group.url || group.name,
        customBase: captionsDirty ? captions.facebook : '',
        varyCustom: varyFacebookText
      });
      map[group.id] = generated;
    });
    return map;
  }, [selectedFacebookGroups, form, settings, captionsDirty, captions.facebook, varyFacebookText]);

  const activePreviewGroup = useMemo(
    () => selectedFacebookGroups.find((g) => g.id === previewFbGroupId) || selectedFacebookGroups[0] || null,
    [selectedFacebookGroups, previewFbGroupId]
  );

  const activeFacebookDisplayText = useMemo(() => {
    if (varyFacebookText && activePreviewGroup) {
      if (typeof customGroupCaptions[activePreviewGroup.id] === 'string') {
        return customGroupCaptions[activePreviewGroup.id];
      }
      return perGroupGeneratedCaptions[activePreviewGroup.id]?.text || captions.facebook || '';
    }
    return captions.facebook || '';
  }, [varyFacebookText, activePreviewGroup, customGroupCaptions, perGroupGeneratedCaptions, captions.facebook]);

  const availablePropertyTypes =
    PROPERTY_TYPES_BY_CATEGORY[form.mainCategory] || PROPERTY_TYPES_BY_CATEGORY.Konut;
  const districtSuggestions = DISTRICTS_BY_CITY[form.city] || [];
  const isRental = form.transactionType === 'Kiralık' || form.transactionType === 'Günlük Kiralık';

  useEffect(() => {
    if (!captionsDirty) {
      setCaptions(generateCaptions(form, settings));
    }
  }, [form, settings, captionsDirty]);

  useEffect(() => {
    let active = true;
    if (!useSocialCard || photos.length === 0) {
      setSocialCardPreview(null);
      return;
    }
    const coverPhoto = photos[coverIdx] || photos[0];
    if (!coverPhoto) return;

    const timer = setTimeout(async () => {
      try {
        const card = await createBrandedSocialCard(coverPhoto.file, form, settings);
        if (active) setSocialCardPreview(card.dataUrl);
      } catch {
        if (active) setSocialCardPreview(null);
      }
    }, 280);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [useSocialCard, photos, coverIdx, form, settings]);

  useEffect(() => {
    return () => {
      photos.forEach((p) => URL.revokeObjectURL(p.preview));
    };
  }, []);

  const coverPreview = useMemo(() => {
    if (photos.length === 0) return null;
    if (useSocialCard && socialCardPreview) return socialCardPreview;
    return (photos[coverIdx] || photos[0])?.preview || null;
  }, [photos, coverIdx, useSocialCard, socialCardPreview]);

  function addFiles(fileList) {
    const incoming = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) return;

    setPhotos((prev) => {
      const spaceLeft = 10 - prev.length;
      if (spaceLeft <= 0) {
        notify('En fazla 10 fotoğraf yükleyebilirsiniz.', 'error');
        return prev;
      }
      const next = incoming.slice(0, spaceLeft).map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        preview: URL.createObjectURL(file)
      }));
      return [...prev, ...next];
    });
  }

  function removePhoto(index) {
    setPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.preview);
      const updated = prev.filter((_, i) => i !== index);
      if (coverIdx >= updated.length) {
        setCoverIdx(Math.max(0, updated.length - 1));
      } else if (index < coverIdx) {
        setCoverIdx(Math.max(0, coverIdx - 1));
      }
      return updated;
    });
  }

  function handleCategoryChange(nextCategory) {
    const list = PROPERTY_TYPES_BY_CATEGORY[nextCategory] || [];
    setForm((prev) => ({
      ...prev,
      mainCategory: nextCategory,
      propertyType: list[0] || ''
    }));
  }

  function toggleFeature(feat) {
    setForm((prev) => ({
      ...prev,
      features: prev.features.includes(feat)
        ? prev.features.filter((f) => f !== feat)
        : [...prev.features, feat]
    }));
  }

  function toggleChannel(id) {
    setSelectedChannels((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  }

  function toggleFbGroup(groupId) {
    setSelectedFbGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  }

  function selectAllFilteredGroups() {
    const filteredIds = filteredFacebookGroups.map((g) => g.id);
    setSelectedFbGroupIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
  }

  function clearSelectedGroups() {
    setSelectedFbGroupIds([]);
  }

  async function handleSyncFacebookGroups() {
    setSyncingFbGroups(true);
    try {
      const res = await fetch('/api/integrations/facebook/groups/sync', { method: 'POST' });
      const data = await res.json();
      if (data.ok && data.settings) {
        onSettingsUpdated?.(data.settings);
        notify(data.message);
      } else {
        notify(data.message || 'Facebook grupları çekilemedi.', 'error');
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSyncingFbGroups(false);
    }
  }

  async function handleOpenFacebookLogin() {
    setOpeningFbLogin(true);
    try {
      const res = await fetch('/api/integrations/browser/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'facebook' })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Chrome açılamadı.');
      notify(data.message);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setOpeningFbLogin(false);
    }
  }

  function fillDemoListing() {
    setForm({
      ...DEFAULT_FORM,
      title: 'Girne Alsancak Deniz Manzaralı Havuzlu 3+1 Lüks Daire',
      transactionType: 'Satılık',
      mainCategory: 'Konut',
      propertyType: 'Daire',
      price: '165000',
      currency: '£',
      siteFee: '40',
      siteFeeCurrency: '£',
      titleDeed: 'Eşdeğer Koçanlı',
      refNo: 'KV-2026-01',
      swap: 'Hayır',
      propertyStatus: 'P',
      inResidence: 'Evet',
      city: 'Girne',
      district: 'Alsancak',
      locationVisible: true,
      rooms: '3+1',
      areaSqm: '145',
      landSizeSqm: '',
      bathrooms: '2',
      floor: '2',
      totalFloors: '4',
      buildingAge: '1',
      furnished: 'Ful Eşyalı',
      features: [
        'Ortak Havuz',
        'Otopark',
        'Teras',
        'Asansör',
        'Jeneratör',
        'Balkon',
        'Ebeveyn WC',
        'Çelik Kapı',
        'Deniz Manzarası',
        'Dağ Manzarası'
      ],
      description:
        'Denize yalnızca 5 dakika mesafede, önü kapanmaz panoramik deniz ve dağ manzaralı, masrafsız, hemen taşınmaya hazır lüks daire. Kira getirisi yüksek, yatırıma ve oturuma uygun.'
    });
    setCaptionsDirty(false);
    notify('Örnek ilan bilgileri dolduruldu!');
  }

  function regenerateCaptions() {
    setCaptions(generateCaptions(form, settings));
    setCaptionsDirty(false);
    setCustomGroupCaptions({});
    notify('Tüm platform ve grup metinleri yenilendi.');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.title.trim()) {
      notify('Lütfen ilan başlığı girin.', 'error');
      return;
    }
    if (selectedChannels.length === 0) {
      notify('Lütfen en az 1 paylaşım kanalı seçin.', 'error');
      return;
    }
    if (
      mode === 'live' &&
      selectedChannels.includes('facebook_groups') &&
      selectedFbGroupIds.length === 0
    ) {
      notify('Facebook Grupları seçili — lütfen paylaşılacak en az 1 grup seçin.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      let socialCardIndex = -1;

      photos.forEach((p) => fd.append('images', p.file));

      if (useSocialCard && photos.length > 0) {
        const coverPhoto = photos[coverIdx] || photos[0];
        const card = await createBrandedSocialCard(coverPhoto.file, form, settings);
        fd.append('images', card.file);
        socialCardIndex = photos.length;
      }

      const payload = {
        ...form,
        price: Number(form.price) || 0,
        siteFee: Number(form.siteFee) || 0,
        areaSqm: Number(form.areaSqm) || 0,
        landSizeSqm: Number(form.landSizeSqm) || 0,
        captions,
        coverIndex: coverIdx,
        socialCardIndex
      };
      fd.append('payload', JSON.stringify(payload));

      const saveRes = await fetch('/api/listings', {
        method: 'POST',
        body: fd
      });
      const savedListing = await saveRes.json();
      if (!saveRes.ok) {
        throw new Error(savedListing.error || 'İlan kaydedilemedi.');
      }

      const resolvedGroupCaptions = {};
      if (selectedChannels.includes('facebook_groups') && selectedFacebookGroups.length > 0) {
        for (const grp of selectedFacebookGroups) {
          if (varyFacebookText) {
            resolvedGroupCaptions[grp.id] =
              typeof customGroupCaptions[grp.id] === 'string' && customGroupCaptions[grp.id].trim()
                ? customGroupCaptions[grp.id].trim()
                : perGroupGeneratedCaptions[grp.id]?.text || captions.facebook || '';
          } else {
            resolvedGroupCaptions[grp.id] = captions.facebook || '';
          }
        }
      }

      const pubRes = await fetch(`/api/listings/${savedListing.id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channels: selectedChannels,
          mode,
          autoSubmit,
          facebookGroupIds: selectedFbGroupIds,
          varyFacebookText,
          facebookGroupCaptions: resolvedGroupCaptions,
          facebookSafetyProfile,
          facebookUniqueImageHash
        })
      });
      const job = await pubRes.json();
      if (!pubRes.ok) {
        throw new Error(job.error || 'Yayın görevi başlatılamadı.');
      }

      notify(
        mode === 'live'
          ? 'Canlı otomatik paylaşım başlatıldı! Yayın Merkezi açılıyor.'
          : 'Test / Simülasyon yayını başlatıldı! XML feed de güncellendi.'
      );
      onPublished(savedListing, job);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Yeni İlan &amp; Tek Tıkla Dağıtım</h1>
          <p className="page-desc">
            101evler ile birebir aynı alanları bir kez doldurun; tüm kanallara otomatik gönderilsin.
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={fillDemoListing}>
          <Wand2 size={14} /> Örnek İlan Doldur
        </button>
      </div>

      <form onSubmit={handleSubmit} className="studio-grid">
        {/* LEFT COLUMN */}
        <div className="stack">
          {/* Photos */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <ImagePlus size={17} color="#34d399" /> İlan Fotoğrafları
              </h2>
              <label className="row-gap" style={{ fontSize: 12.5, color: 'var(--text-muted)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={useSocialCard}
                  onChange={(e) => setUseSocialCard(e.target.checked)}
                />
                Otomatik çerçeveli kapak kartı üret (1080×1080)
              </label>
            </div>

            <div
              className={`dropzone ${dragging ? 'dragging' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                addFiles(e.dataTransfer.files);
              }}
            >
              <ImagePlus size={28} color="#34d399" style={{ marginBottom: 6 }} />
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                Fotoğrafları buraya sürükleyin veya tıklayıp seçin
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                JPG, PNG, WEBP • En fazla 10 fotoğraf (101evler&apos;e çerçevesiz, sosyal medyaya kartlı gider)
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => addFiles(e.target.files)}
              />
            </div>

            {photos.length > 0 && (
              <div className="thumb-grid">
                {photos.map((photo, idx) => (
                  <div key={photo.id} className={`thumb-item ${idx === coverIdx ? 'cover' : ''}`}>
                    <img src={photo.preview} alt={`Fotoğraf ${idx + 1}`} />
                    {idx === coverIdx && <span className="thumb-badge">KAPAK</span>}
                    <div className="thumb-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        title="Kapak yap"
                        onClick={() => setCoverIdx(idx)}
                      >
                        <Star size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        title="Kaldır"
                        onClick={() => removePhoto(idx)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 1. Genel Bilgiler */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Genel Bilgiler</h2>
              <span className="badge badge-muted">{formatPrice(form.price, form.currency)}</span>
            </div>

            <div className="form-grid">
              <div className="field">
                <label>İşlem Tipi *</label>
                <select
                  className="select"
                  value={form.transactionType}
                  onChange={(e) => setForm({ ...form, transactionType: e.target.value })}
                >
                  {TRANSACTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>İlan Kategorisi *</label>
                <select
                  className="select"
                  value={form.mainCategory}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                >
                  {MAIN_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Emlak Tipi *</label>
                <select
                  className="select"
                  value={form.propertyType}
                  onChange={(e) => setForm({ ...form, propertyType: e.target.value })}
                >
                  {availablePropertyTypes.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>İlan Statüsü *</label>
                <select
                  className="select"
                  value={form.propertyStatus}
                  onChange={(e) => setForm({ ...form, propertyStatus: e.target.value })}
                >
                  {STATUS_OPTIONS.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Fiyat *</label>
                <div className="price-group">
                  <select
                    className="select"
                    value={form.currency}
                    onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.value}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    className="input"
                    placeholder="165000"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                  />
                </div>
              </div>

              <div className="field">
                <label>Aidat (Opsiyonel)</label>
                <div className="price-group">
                  <select
                    className="select"
                    value={form.siteFeeCurrency}
                    onChange={(e) => setForm({ ...form, siteFeeCurrency: e.target.value })}
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.value}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    className="input"
                    placeholder="40"
                    value={form.siteFee}
                    onChange={(e) => setForm({ ...form, siteFee: e.target.value })}
                  />
                </div>
              </div>

              {isRental && (
                <>
                  <div className="field">
                    <label>Minimum Kiralama Süresi</label>
                    <select
                      className="select"
                      value={form.priceFreq}
                      onChange={(e) => setForm({ ...form, priceFreq: e.target.value })}
                    >
                      <option value="">---Seçiniz---</option>
                      {PRICE_FREQ_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Kira Ödeme Aralığı</label>
                    <select
                      className="select"
                      value={form.payInterval}
                      onChange={(e) => setForm({ ...form, payInterval: e.target.value })}
                    >
                      <option value="">---Seçiniz---</option>
                      {PAY_INTERVAL_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              <div className="field">
                <label>Koçan Tipi</label>
                <select
                  className="select"
                  value={form.titleDeed}
                  onChange={(e) => setForm({ ...form, titleDeed: e.target.value })}
                >
                  <option value="">---Seçiniz---</option>
                  {TITLE_DEED_OPTIONS.map((td) => (
                    <option key={td} value={td}>
                      {td}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Referans No</label>
                <input
                  className="input mono"
                  placeholder="Örn: KV-2026-01"
                  value={form.refNo}
                  onChange={(e) => setForm({ ...form, refNo: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Takasa Açık</label>
                <select
                  className="select"
                  value={form.swap}
                  onChange={(e) => setForm({ ...form, swap: e.target.value })}
                >
                  <option value="Hayır">Hayır</option>
                  <option value="Evet">Evet</option>
                </select>
              </div>

              <div className="field">
                <label>Site / Proje İçerisinde mi?</label>
                <select
                  className="select"
                  value={form.inResidence}
                  onChange={(e) => setForm({ ...form, inResidence: e.target.value })}
                >
                  <option value="Hayır">Hayır</option>
                  <option value="Evet">Evet</option>
                </select>
              </div>
            </div>
          </div>

          {/* 2. Konum Bilgileri */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Konum Bilgileri</h2>
            </div>

            <div className="form-grid">
              <div className="field">
                <label>Şehir *</label>
                <select
                  className="select"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value, district: '' })}
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Bölge *</label>
                <input
                  className="input"
                  list="districts-datalist"
                  placeholder="Seçin veya yazın (Örn: Alsancak)"
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                />
                <datalist id="districts-datalist">
                  {districtSuggestions.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>

              <div className="field col-span-2">
                <label className="row-gap" style={{ cursor: 'pointer', color: 'var(--text-muted)', fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(form.locationVisible)}
                    onChange={(e) => setForm({ ...form, locationVisible: e.target.checked })}
                  />
                  Belirlenen harita lokasyonu ziyaretçiler tarafından görüntülenebilsin
                </label>
              </div>
            </div>
          </div>

          {/* 3. Emlak Detayları */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Emlak Detayları</h2>
            </div>

            <div className="form-grid-3">
              <div className="field">
                <label>Oda Sayısı *</label>
                <select
                  className="select"
                  value={form.rooms}
                  onChange={(e) => setForm({ ...form, rooms: e.target.value })}
                >
                  <option value="">---Seçiniz---</option>
                  {ROOM_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Alan (m²) *</label>
                <input
                  type="number"
                  min="0"
                  className="input"
                  placeholder="145"
                  value={form.areaSqm}
                  onChange={(e) => setForm({ ...form, areaSqm: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Arsa Büyüklüğü (m²)</label>
                <input
                  type="number"
                  min="0"
                  className="input"
                  placeholder="Opsiyonel"
                  value={form.landSizeSqm}
                  onChange={(e) => setForm({ ...form, landSizeSqm: e.target.value })}
                />
              </div>

              <div className="field">
                <label>Banyo</label>
                <select
                  className="select"
                  value={form.bathrooms}
                  onChange={(e) => setForm({ ...form, bathrooms: e.target.value })}
                >
                  <option value="">---Seçiniz---</option>
                  {BATH_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Bulunduğu Kat</label>
                <select
                  className="select"
                  value={form.floor}
                  onChange={(e) => setForm({ ...form, floor: e.target.value })}
                >
                  <option value="">---Seçiniz---</option>
                  {FLOOR_OPTIONS.map((fl) => (
                    <option key={fl} value={fl}>
                      {fl}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Bina Kat Sayısı</label>
                <select
                  className="select"
                  value={form.totalFloors}
                  onChange={(e) => setForm({ ...form, totalFloors: e.target.value })}
                >
                  <option value="">---Seçiniz---</option>
                  {TOTAL_FLOOR_OPTIONS.map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Bina Yaşı</label>
                <select
                  className="select"
                  value={form.buildingAge}
                  onChange={(e) => setForm({ ...form, buildingAge: e.target.value })}
                >
                  <option value="">---Seçiniz---</option>
                  {BUILDING_AGE_OPTIONS.map((age) => (
                    <option key={age} value={age}>
                      {age}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field" style={{ gridColumn: 'span 2' }}>
                <label>Eşya Durumu</label>
                <select
                  className="select"
                  value={form.furnished}
                  onChange={(e) => setForm({ ...form, furnished: e.target.value })}
                >
                  <option value="">---Seçiniz---</option>
                  {FURNISHED_OPTIONS.map((fu) => (
                    <option key={fu} value={fu}>
                      {fu}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 4. İlan Özellikleri (3 Grup - 30 Özellik) */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">İlan Özellikleri</h2>
              <span className="badge badge-success">{form.features.length} seçili</span>
            </div>

            <div className="stack" style={{ gap: 15 }}>
              {FEATURE_GROUPS.map((grp) => (
                <div key={grp.key}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
                    {grp.title}
                  </div>
                  <div className="chip-list">
                    {grp.items.map((feat) => {
                      const active = form.features.includes(feat);
                      return (
                        <button
                          key={feat}
                          type="button"
                          className={`chip ${active ? 'selected' : ''}`}
                          onClick={() => toggleFeature(feat)}
                        >
                          {feat}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 5. Açıklama Alanı + Video & 360° Tur */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Açıklama Alanı (TR)</h2>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowMediaExtras((v) => !v)}
              >
                <Video size={14} /> Video / 360° / İngilizce
                {showMediaExtras ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </div>

            <div className="stack" style={{ gap: 13 }}>
              <div className="field">
                <label>Başlık (TR) *</label>
                <input
                  className="input"
                  placeholder="Örn: Girne Alsancak Deniz Manzaralı 3+1 Daire"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                />
              </div>

              <div className="field">
                <label>Açıklama (TR)</label>
                <textarea
                  className="textarea"
                  placeholder="Evin konumu, manzarası, teslim tarihi veya önemli satış avantajlarını yazın..."
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>

              {showMediaExtras && (
                <div
                  className="form-grid"
                  style={{
                    paddingTop: 12,
                    borderTop: '1px solid var(--border)'
                  }}
                >
                  <div className="field">
                    <label>YouTube URL (Opsiyonel)</label>
                    <input
                      className="input mono"
                      placeholder="https://www.youtube.com/watch?v=..."
                      value={form.youtubeUrl}
                      onChange={(e) => setForm({ ...form, youtubeUrl: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label>Vimeo URL (Opsiyonel)</label>
                    <input
                      className="input mono"
                      placeholder="https://vimeo.com/..."
                      value={form.vimeoUrl}
                      onChange={(e) => setForm({ ...form, vimeoUrl: e.target.value })}
                    />
                  </div>
                  <div className="field col-span-2">
                    <label>360° Tur Embed Kodu (Opsiyonel)</label>
                    <textarea
                      className="textarea mono"
                      style={{ minHeight: 68 }}
                      placeholder="<iframe src='...'></iframe>"
                      value={form.tour360}
                      onChange={(e) => setForm({ ...form, tour360: e.target.value })}
                    />
                  </div>
                  <div className="field col-span-2">
                    <label>Başlık (EN - Opsiyonel)</label>
                    <input
                      className="input"
                      placeholder="Ex: 3 bedroom sea view apartment for sale in Alsancak, Kyrenia"
                      value={form.titleEn}
                      onChange={(e) => setForm({ ...form, titleEn: e.target.value })}
                    />
                  </div>
                  <div className="field col-span-2">
                    <label>Açıklama (EN - Opsiyonel)</label>
                    <textarea
                      className="textarea"
                      style={{ minHeight: 80 }}
                      placeholder="English description for international buyers..."
                      value={form.descriptionEn}
                      onChange={(e) => setForm({ ...form, descriptionEn: e.target.value })}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Captions Editor */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Sparkles size={17} color="#fbbf24" /> Platforma Özel Paylaşım Metinleri
              </h2>
              <button type="button" className="btn btn-sm" onClick={regenerateCaptions}>
                <RefreshCw size={13} /> Metinleri Yenile
              </button>
            </div>

            <div className="tabs" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className={`tab-btn ${captionTab === 'instagram' ? 'active' : ''}`}
                onClick={() => setCaptionTab('instagram')}
              >
                Instagram
              </button>
              <button
                type="button"
                className={`tab-btn ${captionTab === 'facebook' ? 'active' : ''}`}
                onClick={() => setCaptionTab('facebook')}
              >
                Facebook &amp; Gruplar
              </button>
              <button
                type="button"
                className={`tab-btn ${captionTab === 'evler101' ? 'active' : ''}`}
                onClick={() => setCaptionTab('evler101')}
              >
                101evler
              </button>
            </div>

            {captionTab === 'facebook' && varyFacebookText && selectedFacebookGroups.length > 0 && (
              <div className="variation-box">
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#fcd34d' }}>
                    Grup Bazlı Otomatik Metinler ({selectedFacebookGroups.length} grup — AI&apos;sız)
                  </span>
                  {activePreviewGroup && perGroupGeneratedCaptions[activePreviewGroup.id] && (
                    <span className="badge badge-muted" style={{ fontSize: 10.5 }}>
                      Stil: {perGroupGeneratedCaptions[activePreviewGroup.id].styleLabel}
                    </span>
                  )}
                </div>
                <div className="chip-list">
                  {selectedFacebookGroups.map((grp, idx) => {
                    const isActive = activePreviewGroup?.id === grp.id;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        className={`chip ${isActive ? 'selected' : ''}`}
                        onClick={() => setPreviewFbGroupId(grp.id)}
                      >
                        #{idx + 1} {grp.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <textarea
              className="textarea"
              style={{ minHeight: 175, fontSize: 13 }}
              value={
                captionTab === 'facebook'
                  ? activeFacebookDisplayText
                  : captions[captionTab] || ''
              }
              onChange={(e) => {
                if (captionTab === 'facebook' && varyFacebookText && activePreviewGroup) {
                  setCustomGroupCaptions((prev) => ({
                    ...prev,
                    [activePreviewGroup.id]: e.target.value
                  }));
                } else {
                  setCaptionsDirty(true);
                  setCaptions((prev) => ({ ...prev, [captionTab]: e.target.value }));
                }
              }}
            />
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div className="stack">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Otomatik Dağıtım Ayarları</h2>
            </div>

            <div className="stack" style={{ gap: 13 }}>
              <div className="mode-switch">
                <button
                  type="button"
                  className={`mode-btn ${mode === 'simulation' ? 'active-sim' : ''}`}
                  onClick={() => setMode('simulation')}
                >
                  <FlaskConical size={14} /> Test / Simülasyon
                </button>
                <button
                  type="button"
                  className={`mode-btn ${mode === 'live' ? 'active-live' : ''}`}
                  onClick={() => setMode('live')}
                >
                  <Radio size={14} /> Canlı Yayın
                </button>
              </div>

              {mode === 'live' ? (
                <div className="alert alert-warn">
                  <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Canlı Mod aktif:</strong> Meta API anahtarları ile Instagram/Sayfa paylaşılır. Facebook Grupları ve 101evler için <strong>kalıcı Chrome penceresi</strong> açılır.
                  </div>
                </div>
              ) : (
                <div className="alert alert-info">
                  <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Test Modu:</strong> Tüm akış simüle edilir ve <strong>101evler XML feed</strong> gerçekten güncellenir.
                  </div>
                </div>
              )}

              <div className="channel-grid">
                {CHANNEL_META.map((ch) => {
                  const Icon = ch.icon;
                  const checked = selectedChannels.includes(ch.id);
                  return (
                    <div
                      key={ch.id}
                      className={`channel-card ${checked ? 'checked' : ''}`}
                      onClick={() => toggleChannel(ch.id)}
                    >
                      <div className="channel-icon" style={{ background: ch.bg, color: ch.color }}>
                        <Icon size={17} />
                      </div>
                      <div className="channel-meta">
                        <div className="channel-name">{ch.label}</div>
                        <div className="channel-sub">{ch.sub}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={checked}
                        readOnly
                        style={{ width: 17, height: 17, accentColor: '#10b981' }}
                      />
                    </div>
                  );
                })}
              </div>

              {selectedChannels.includes('facebook_groups') && (
                <div className="fb-picker-box">
                  <div className="row-between" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <Users size={15} color="#fbbf24" />
                      <strong style={{ fontSize: 13 }}>Paylaşılacak Facebook Grupları</strong>
                      <span className="badge badge-warn" style={{ fontSize: 10.5 }}>
                        {selectedFbGroupIds.length} / {realFacebookGroups.length} seçili
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={syncingFbGroups}
                      onClick={handleSyncFacebookGroups}
                    >
                      <RefreshCw size={12} className={syncingFbGroups ? 'spin' : ''} />
                      {syncingFbGroups ? 'Getiriliyor...' : 'Gruplarımı Getir'}
                    </button>
                  </div>

                  {realFacebookGroups.length === 0 ? (
                    <div className="fb-picker-empty">
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 10 }}>
                        Henüz çekilmiş Facebook grubunuz yok. Önce Chrome&apos;da Facebook hesabınıza giriş yapıp üye olduğunuz grupları otomatik getirin.
                      </div>
                      <div className="row-gap" style={{ justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={syncingFbGroups}
                          onClick={handleSyncFacebookGroups}
                        >
                          <RefreshCw size={13} className={syncingFbGroups ? 'spin' : ''} />
                          {syncingFbGroups ? 'Gruplar Çekiliyor...' : 'Üye Olduğum Grupları Getir'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={openingFbLogin}
                          onClick={handleOpenFacebookLogin}
                        >
                          <Chrome size={13} />
                          {openingFbLogin ? 'Açılıyor...' : 'Facebook Oturumu Aç'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="row-between" style={{ gap: 8, marginBottom: 8 }}>
                        <div className="fb-search-wrap">
                          <Search size={13} color="#64748b" />
                          <input
                            className="fb-search-input"
                            placeholder="Grup ara (ör. test1, Girne)..."
                            value={fbGroupSearch}
                            onChange={(e) => setFbGroupSearch(e.target.value)}
                          />
                        </div>
                        <div className="row-gap" style={{ gap: 5, flexWrap: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '4px 8px', fontSize: 11 }}
                            onClick={selectAllFilteredGroups}
                          >
                            Tümü
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '4px 8px', fontSize: 11 }}
                            onClick={clearSelectedGroups}
                          >
                            Temizle
                          </button>
                        </div>
                      </div>

                      <div className="fb-group-list">
                        {filteredFacebookGroups.length === 0 ? (
                          <div style={{ fontSize: 12, color: 'var(--text-dim)', padding: '10px 6px', textAlign: 'center' }}>
                            Aramayla eşleşen grup bulunamadı.
                          </div>
                        ) : (
                          filteredFacebookGroups.map((grp) => {
                            const selectedIdx = selectedFbGroupIds.indexOf(grp.id);
                            const isSelected = selectedIdx !== -1;
                            return (
                              <button
                                key={grp.id}
                                type="button"
                                className={`fb-group-item ${isSelected ? 'selected' : ''}`}
                                onClick={() => {
                                  toggleFbGroup(grp.id);
                                  if (!isSelected) {
                                    setCaptionTab('facebook');
                                    setPreviewFbGroupId(grp.id);
                                  }
                                }}
                              >
                                <span className={`fb-check ${isSelected ? 'checked' : ''}`}>
                                  {isSelected && <Check size={12} strokeWidth={3} />}
                                </span>
                                <span className="fb-group-info">
                                  <span className="fb-group-name">{grp.name}</span>
                                  {isSelected && varyFacebookText && perGroupGeneratedCaptions[grp.id] && (
                                    <span className="fb-group-style">
                                      #{selectedIdx + 1} • {perGroupGeneratedCaptions[grp.id].styleLabel}
                                    </span>
                                  )}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>

                      <div className="safety-panel">
                        <div className="row-between" style={{ marginBottom: 6 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 700, color: '#6ee7b7', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <ShieldCheck size={13} /> Ban Koruma Profili
                          </span>
                          {fbSafetyStats && (
                            <span className="safety-stats-text">
                              24s: <strong>{fbSafetyStats.last24hCount}/{maxDailyFbPosts}</strong> • 1s: <strong>{fbSafetyStats.lastHourCount}/{activeSafetyProfile.maxPerHour}</strong>
                            </span>
                          )}
                        </div>

                        <div className="safety-pills">
                          {Object.values(FACEBOOK_SAFETY_PROFILES).map((prof) => (
                            <button
                              key={prof.id}
                              type="button"
                              className={`safety-pill ${facebookSafetyProfile === prof.id ? 'active' : ''}`}
                              onClick={() => setFacebookSafetyProfile(prof.id)}
                            >
                              {prof.shortLabel}
                            </button>
                          ))}
                        </div>

                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                          {activeSafetyProfile.desc} • Acil Fren aktif
                        </div>

                        {mode === 'live' && selectedFbGroupIds.length > remainingDailyFbPosts && (
                          <div className="alert alert-warn" style={{ marginTop: 8, padding: '7px 9px', fontSize: 11.5 }}>
                            <div>
                              Seçili grup sayısı ({selectedFbGroupIds.length}) kalan günlük güvenli kotanızı ({remainingDailyFbPosts}) aşıyor; limit dolduğunda sistem hesabınızı korumak için durur.
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="stack" style={{ gap: 6, marginTop: 9 }}>
                        <label
                          className="row-gap"
                          style={{
                            fontSize: 12,
                            color: 'var(--text-muted)',
                            cursor: 'pointer'
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={varyFacebookText}
                            onChange={(e) => setVaryFacebookText(e.target.checked)}
                            style={{ accentColor: '#10b981' }}
                          />
                          Her grup için benzersiz metin varyasyonu üret (AI&apos;sız)
                        </label>
                        <label
                          className="row-gap"
                          style={{
                            fontSize: 12,
                            color: 'var(--text-muted)',
                            cursor: 'pointer'
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={facebookUniqueImageHash}
                            onChange={(e) => setFacebookUniqueImageHash(e.target.checked)}
                            style={{ accentColor: '#10b981' }}
                          />
                          Fotoğraflara benzersiz dosya hash&apos;i &amp; sıra uygula
                        </label>
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className="toggle-row">
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>
                    Tam Otomatik Gönder (Son Butona da Bas)
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                    Açıkken Chrome otomasyonu &quot;Kaydet ve Sonraki / Paylaş&quot; butonuna da otomatik basar. Kapalıyken formları doldurup kontrolünüze bırakır.
                  </div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={autoSubmit}
                    onChange={(e) => setAutoSubmit(e.target.checked)}
                  />
                  <span className="slider" />
                </label>
              </div>

              <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
                <Send size={17} />
                {submitting
                  ? 'Başlatılıyor...'
                  : mode === 'live'
                  ? 'Kaydet ve Canlı Otomatik Paylaş'
                  : 'Kaydet ve Test Yayını Başlat'}
              </button>
            </div>
          </div>

          {/* Live Preview */}
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Canlı Gönderi Önizlemesi</h2>
              <span className="badge badge-sim">
                {captionTab === 'instagram'
                  ? 'Instagram'
                  : captionTab === 'facebook'
                  ? varyFacebookText && activePreviewGroup
                    ? `Facebook • ${activePreviewGroup.name}`
                    : 'Facebook Grup'
                  : '101evler'}
              </span>
            </div>

            <div className="preview-frame">
              <div className="preview-head">
                <div className="avatar-circle">
                  {(settings.agencyName || 'EO').slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>
                    {settings.agencyName || 'Emlak Ofisi'}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {[form.district, form.city].filter(Boolean).join(', ') || 'KKTC'}
                  </div>
                </div>
              </div>

              <div className="preview-media">
                {coverPreview ? (
                  <img src={coverPreview} alt="Önizleme" />
                ) : (
                  <div style={{ textAlign: 'center', color: 'var(--text-dim)', fontSize: 12.5 }}>
                    <ImagePlus size={28} style={{ marginBottom: 6, opacity: 0.5 }} />
                    <div>Kapak fotoğrafı eklendiğinde</div>
                    <div>otomatik sosyal kart burada görünür</div>
                  </div>
                )}
              </div>

              <div className="preview-body">
                {captionTab === 'facebook' ? activeFacebookDisplayText : captions[captionTab] || ''}
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
