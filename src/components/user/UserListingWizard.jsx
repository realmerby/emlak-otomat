import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Chrome,
  ImagePlus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Star,
  Trash2,
  Users,
  Video
} from 'lucide-react';
import {
  generateCaptions,
  generateFacebookGroupCaption,
  generateFacebookFeedCaption,
  formatPrice
} from '../../utils/captionGenerator.js';
import { FACEBOOK_SAFETY_PROFILES, getSafetyProfile } from '../../utils/facebookSafety.js';
import { createBrandedSocialCard } from '../../utils/socialCardCanvas.js';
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
} from '../../data/evler101Options.js';
import { USER_PLATFORMS, expandPlatformsToBackendChannels } from './channelHelpers.js';

const STEPS = [
  { num: 1, label: 'Platformlar' },
  { num: 2, label: 'İlan Bilgileri' },
  { num: 3, label: 'Koruma Profili' },
  { num: 4, label: 'Önizleme' }
];

const DEFAULT_FORM = {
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
  city: 'Girne',
  district: 'Alsancak',
  locationVisible: true,
  rooms: '3+1',
  areaSqm: '',
  landSizeSqm: '',
  bathrooms: '2',
  floor: '',
  totalFloors: '',
  buildingAge: '',
  furnished: 'Eşyasız',
  features: [],
  description: '',
  titleEn: '',
  descriptionEn: '',
  youtubeUrl: '',
  vimeoUrl: '',
  tour360: ''
};

export default function UserListingWizard({ settings, onSettingsUpdated, onPublished, notify }) {
  const [step, setStep] = useState(1);
  const [groupPickerOpen, setGroupPickerOpen] = useState(false);

  // Step 1: Platforms & Facebook Groups
  const [selectedPlatforms, setSelectedPlatforms] = useState(['101evler', 'instagram']);
  const [selectedFbGroupIds, setSelectedFbGroupIds] = useState([]);
  const [fbGroupSearch, setFbGroupSearch] = useState('');
  const [syncingFbGroups, setSyncingFbGroups] = useState(false);
  const [openingFbLogin, setOpeningFbLogin] = useState(false);

  // Step 2: Listing form & photos
  const [form, setForm] = useState(DEFAULT_FORM);
  const [photos, setPhotos] = useState([]);
  const [coverIdx, setCoverIdx] = useState(0);
  const [useSocialCard, setUseSocialCard] = useState(true);
  const [showMediaExtras, setShowMediaExtras] = useState(false);
  const [dragging, setDragging] = useState(false);

  // Step 3: Protection profile & options
  const [safetyProfile, setSafetyProfile] = useState(settings.facebookSafetyProfile || 'safe');
  const [varyFacebookText, setVaryFacebookText] = useState(true);
  const [uniqueImageHash, setUniqueImageHash] = useState(settings.facebookUniqueImageHash !== false);
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [fbSafetyStats, setFbSafetyStats] = useState(null);

  // Step 4: Preview & Confirmation
  const [socialCardPreview, setSocialCardPreview] = useState(null);
  const [previewPlatformId, setPreviewPlatformId] = useState('instagram');
  const [previewFbGroupId, setPreviewFbGroupId] = useState(null);
  const [captions, setCaptions] = useState(() => ({
    ...generateCaptions(DEFAULT_FORM, settings),
    feed: generateFacebookFeedCaption(DEFAULT_FORM, settings)
  }));
  const [captionsDirty, setCaptionsDirty] = useState(false);
  const [customGroupCaptions, setCustomGroupCaptions] = useState({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef(null);
  const didInitGroupsRef = useRef(false);

  const realFacebookGroups = useMemo(
    () => (settings.facebookGroups || []).filter((g) => g && g.url && !g.url.includes('ornek-')),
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

  const anyFacebookSelected =
    selectedPlatforms.includes('facebook_groups') || selectedPlatforms.includes('facebook_feed');

  useEffect(() => {
    if (!didInitGroupsRef.current && realFacebookGroups.length > 0) {
      didInitGroupsRef.current = true;
      const preEnabled = realFacebookGroups.filter((g) => g.enabled).map((g) => g.id);
      if (preEnabled.length > 0) setSelectedFbGroupIds(preEnabled);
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
    if (settings.facebookSafetyProfile) setSafetyProfile(settings.facebookSafetyProfile);
    if (typeof settings.facebookUniqueImageHash === 'boolean') {
      setUniqueImageHash(settings.facebookUniqueImageHash);
    }
    fetch('/api/integrations/facebook/safety-stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setFbSafetyStats(data);
      })
      .catch(() => {});
  }, [settings]);

  useEffect(() => {
    if (!captionsDirty) {
      setCaptions({
        ...generateCaptions(form, settings),
        feed: generateFacebookFeedCaption(form, settings)
      });
    }
  }, [form, settings, captionsDirty]);

  // Generate social card preview only when entering Step 4 (Preview)
  useEffect(() => {
    if (step !== 4) return;
    let active = true;
    if (!useSocialCard || photos.length === 0) {
      setSocialCardPreview(null);
      return;
    }
    const coverPhoto = photos[coverIdx] || photos[0];
    if (!coverPhoto) return;

    createBrandedSocialCard(coverPhoto.file, form, settings)
      .then((card) => {
        if (active) setSocialCardPreview(card.dataUrl);
      })
      .catch(() => {
        if (active) setSocialCardPreview(null);
      });

    return () => {
      active = false;
    };
  }, [step, useSocialCard, photos, coverIdx, form, settings]);

  useEffect(() => {
    return () => {
      photos.forEach((p) => URL.revokeObjectURL(p.preview));
    };
  }, []);

  // Keep previewPlatformId synced with selectedPlatforms
  useEffect(() => {
    if (selectedPlatforms.length > 0 && !selectedPlatforms.includes(previewPlatformId)) {
      setPreviewPlatformId(selectedPlatforms[0]);
    }
  }, [selectedPlatforms, previewPlatformId]);

  const perGroupGeneratedCaptions = useMemo(() => {
    const map = {};
    selectedFacebookGroups.forEach((group, idx) => {
      map[group.id] = generateFacebookGroupCaption(form, settings, idx, {
        groupSeed: group.id || group.url || group.name,
        customBase: captionsDirty ? captions.facebook : '',
        varyCustom: varyFacebookText
      });
    });
    return map;
  }, [selectedFacebookGroups, form, settings, captionsDirty, captions.facebook, varyFacebookText]);

  const activePreviewGroup = useMemo(
    () =>
      selectedFacebookGroups.find((g) => g.id === previewFbGroupId) ||
      selectedFacebookGroups[0] ||
      null,
    [selectedFacebookGroups, previewFbGroupId]
  );

  const activePreviewMeta =
    USER_PLATFORMS.find((p) => p.id === previewPlatformId) || USER_PLATFORMS[0];

  const activePreviewCaption = useMemo(() => {
    if (previewPlatformId === 'facebook_groups' && varyFacebookText && activePreviewGroup) {
      if (typeof customGroupCaptions[activePreviewGroup.id] === 'string') {
        return customGroupCaptions[activePreviewGroup.id];
      }
      return perGroupGeneratedCaptions[activePreviewGroup.id]?.text || captions.facebook || '';
    }
    return captions[activePreviewMeta.captionKey] || '';
  }, [
    previewPlatformId,
    varyFacebookText,
    activePreviewGroup,
    customGroupCaptions,
    perGroupGeneratedCaptions,
    captions,
    activePreviewMeta
  ]);

  const activePreviewImage = useMemo(() => {
    if (photos.length === 0) return null;
    const raw = (photos[coverIdx] || photos[0])?.preview || null;
    if (previewPlatformId === '101evler') return raw;
    if (useSocialCard && socialCardPreview) return socialCardPreview;
    return raw;
  }, [photos, coverIdx, previewPlatformId, useSocialCard, socialCardPreview]);

  const availablePropertyTypes =
    PROPERTY_TYPES_BY_CATEGORY[form.mainCategory] || PROPERTY_TYPES_BY_CATEGORY.Konut;
  const districtSuggestions = DISTRICTS_BY_CITY[form.city] || [];
  const isRental = form.transactionType === 'Kiralık' || form.transactionType === 'Günlük Kiralık';
  const activeProfile = getSafetyProfile(safetyProfile);
  const maxDailyFbPosts = Number(settings.facebookMaxDailyPosts) || activeProfile.maxPerDay;

  function togglePlatform(id) {
    setSelectedPlatforms((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  }

  function toggleFbGroup(groupId) {
    setSelectedFbGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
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
        notify(data.message || 'Gruplar çekilemedi.', 'error');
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
      notify('Facebook penceresi açıldı.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setOpeningFbLogin(false);
    }
  }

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
      if (coverIdx >= updated.length) setCoverIdx(Math.max(0, updated.length - 1));
      else if (index < coverIdx) setCoverIdx(Math.max(0, coverIdx - 1));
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

  function handleStep1Next() {
    if (selectedPlatforms.length === 0) {
      notify('Lütfen en az bir platform seçin.', 'error');
      return;
    }
    if (selectedPlatforms.includes('facebook_groups') && selectedFbGroupIds.length === 0) {
      setGroupPickerOpen(true);
      notify('Lütfen paylaşım yapılacak en az bir Facebook grubu seçin.', 'error');
      return;
    }
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleStep2Next() {
    if (!form.title.trim()) {
      notify('Lütfen ilan başlığını girin.', 'error');
      return;
    }
    if (selectedPlatforms.includes('instagram') && photos.length === 0) {
      notify('Instagram paylaşımı için en az 1 fotoğraf eklemelisiniz.', 'error');
      return;
    }
    setStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleStep3Next() {
    setStep(4);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function goToStep(target) {
    if (target < step) {
      setStep(target);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function regenerateAllCaptions() {
    setCaptions({
      ...generateCaptions(form, settings),
      feed: generateFacebookFeedCaption(form, settings)
    });
    setCaptionsDirty(false);
    setCustomGroupCaptions({});
    notify('Metinler yenilendi.');
  }

  async function executePublish() {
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
        captions: {
          instagram: captions.instagram,
          facebook: captions.facebook,
          feed: captions.feed,
          evler101: captions.evler101
        },
        coverIndex: coverIdx,
        socialCardIndex
      };
      fd.append('payload', JSON.stringify(payload));

      const saveRes = await fetch('/api/listings', { method: 'POST', body: fd });
      const savedListing = await saveRes.json();
      if (!saveRes.ok) throw new Error(savedListing.error || 'İlan kaydedilemedi.');

      const resolvedGroupCaptions = {};
      if (selectedPlatforms.includes('facebook_groups') && selectedFacebookGroups.length > 0) {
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

      const backendChannels = expandPlatformsToBackendChannels(selectedPlatforms);

      const pubRes = await fetch(`/api/listings/${savedListing.id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channels: backendChannels,
          mode: 'live',
          autoSubmit,
          facebookGroupIds: selectedFbGroupIds,
          varyFacebookText,
          facebookGroupCaptions: resolvedGroupCaptions,
          facebookFeedCaption: captions.feed || '',
          facebookSafetyProfile: safetyProfile,
          facebookUniqueImageHash: uniqueImageHash
        })
      });
      const job = await pubRes.json();
      if (!pubRes.ok) throw new Error(job.error || 'Paylaşım başlatılamadı.');

      setConfirmOpen(false);
      notify('Paylaşım başlatıldı.');
      onPublished(savedListing, job);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  // Dedicated Facebook Group Picker sub-page (opened from Step 1)
  if (groupPickerOpen) {
    return (
      <div className="wizard-wrap">
        <div className="wizard-head">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setGroupPickerOpen(false)}
          >
            <ArrowLeft size={14} /> Geri Dön
          </button>
          <div className="row-gap">
            <button
              type="button"
              className="btn btn-sm"
              disabled={openingFbLogin}
              onClick={handleOpenFacebookLogin}
            >
              <Chrome size={14} />
              {openingFbLogin ? 'Açılıyor...' : 'Facebook Oturumu'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={syncingFbGroups}
              onClick={handleSyncFacebookGroups}
            >
              <RefreshCw size={14} className={syncingFbGroups ? 'spin' : ''} />
              {syncingFbGroups ? 'Getiriliyor...' : 'Gruplarımı Getir'}
            </button>
          </div>
        </div>

        <h1 className="wizard-title">Facebook Gruplarını Seçin</h1>

        {realFacebookGroups.length === 0 ? (
          <div className="wizard-empty">
            <Users size={30} strokeWidth={1.6} color="var(--text-dim)" />
            <p>Kayıtlı Facebook grubu bulunamadı.</p>
            <div className="row-gap" style={{ justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={syncingFbGroups}
                onClick={handleSyncFacebookGroups}
              >
                <RefreshCw size={14} className={syncingFbGroups ? 'spin' : ''} />
                {syncingFbGroups ? 'Getiriliyor...' : 'Gruplarımı Getir'}
              </button>
              <button
                type="button"
                className="btn"
                disabled={openingFbLogin}
                onClick={handleOpenFacebookLogin}
              >
                <Chrome size={14} /> Facebook Oturumunu Aç
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="row-between" style={{ marginBottom: 14, gap: 10, flexWrap: 'wrap' }}>
              <div className="fb-search-wrap" style={{ maxWidth: 360 }}>
                <Search size={14} color="var(--text-dim)" />
                <input
                  className="fb-search-input"
                  placeholder="Grup ara..."
                  value={fbGroupSearch}
                  onChange={(e) => setFbGroupSearch(e.target.value)}
                />
              </div>
              <div className="row-gap">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setSelectedFbGroupIds((prev) =>
                      Array.from(new Set([...prev, ...filteredFacebookGroups.map((g) => g.id)]))
                    )
                  }
                >
                  Tümünü Seç
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSelectedFbGroupIds([])}
                >
                  Temizle
                </button>
              </div>
            </div>

            <div className="wizard-group-grid">
              {filteredFacebookGroups.map((grp) => {
                const isSelected = selectedFbGroupIds.includes(grp.id);
                return (
                  <button
                    key={grp.id}
                    type="button"
                    className={`wizard-group-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => toggleFbGroup(grp.id)}
                  >
                    <span className={`fb-check ${isSelected ? 'checked' : ''}`}>
                      {isSelected && <Check size={11} strokeWidth={3} />}
                    </span>
                    <span className="fb-group-name">{grp.name}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        <div className="wizard-footer">
          <span className="wizard-meta tabular">{selectedFbGroupIds.length} grup seçili</span>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setGroupPickerOpen(false)}
          >
            Seçimi Onayla
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="wizard-wrap">
      {/* Stepper */}
      <nav className="wizard-stepper" aria-label="İlan adımları">
        {STEPS.map((s) => {
          const isDone = step > s.num;
          const isActive = step === s.num;
          return (
            <button
              key={s.num}
              type="button"
              className={`wizard-step ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}`}
              disabled={s.num > step}
              onClick={() => goToStep(s.num)}
            >
              <span className="wizard-step-num">
                {isDone ? <Check size={12} strokeWidth={2.5} /> : s.num}
              </span>
              <span className="wizard-step-label">{s.label}</span>
            </button>
          );
        })}
      </nav>

      {/* STEP 1: PLATFORM SELECTION */}
      {step === 1 && (
        <div className="wizard-body">
          <h1 className="wizard-title">İlanınızı hangi platformlarda paylaşmak istiyorsunuz?</h1>

          <div className="platform-select-grid">
            {USER_PLATFORMS.map((plat) => {
              const Icon = plat.icon;
              const checked = selectedPlatforms.includes(plat.id);
              return (
                <button
                  key={plat.id}
                  type="button"
                  className={`platform-select-card ${checked ? 'selected' : ''}`}
                  onClick={() => togglePlatform(plat.id)}
                >
                  <div className="platform-select-top">
                    <div className="platform-select-icon">
                      <Icon size={20} strokeWidth={1.7} />
                    </div>
                    <span className={`platform-check ${checked ? 'checked' : ''}`}>
                      {checked && <Check size={13} strokeWidth={2.8} />}
                    </span>
                  </div>
                  <div className="platform-select-label">{plat.label}</div>
                  {plat.id === 'facebook_groups' && checked && (
                    <div className="platform-select-meta tabular">
                      {selectedFbGroupIds.length > 0
                        ? `${selectedFbGroupIds.length} grup seçili`
                        : 'Grup seçilmedi'}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {selectedPlatforms.includes('facebook_groups') && (
            <div className="wizard-group-cta">
              <div className="wizard-group-cta-info">
                <Users size={16} strokeWidth={1.8} />
                <span>
                  {selectedFacebookGroups.length > 0
                    ? `${selectedFacebookGroups.length} Facebook grubu seçildi`
                    : 'Paylaşım yapılacak Facebook gruplarını seçin'}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setGroupPickerOpen(true)}
              >
                {selectedFacebookGroups.length > 0 ? 'Grupları Düzenle' : 'Facebook Gruplarını Seç'}
                <ArrowRight size={13} />
              </button>
            </div>
          )}

          <div className="wizard-footer">
            <span className="wizard-meta tabular">{selectedPlatforms.length} platform seçili</span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={selectedPlatforms.length === 0}
              onClick={handleStep1Next}
            >
              İleri <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: LISTING DETAILS FORM (NO LIVE PREVIEW) */}
      {step === 2 && (
        <div className="wizard-body">
          <h1 className="wizard-title">İlan Bilgileri</h1>

          <div className="flow-form">
            {/* Photos */}
            <section className="flow-section">
              <div className="section-bar">
                <h2 className="section-title">Fotoğraflar</h2>
                <label className="row-gap" style={{ fontSize: 12.5, color: 'var(--text-muted)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={useSocialCard}
                    onChange={(e) => setUseSocialCard(e.target.checked)}
                  />
                  Sosyal medya kapak kartı oluştur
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
                <ImagePlus size={22} strokeWidth={1.6} className="dropzone-icon" />
                <div className="dropzone-title">Fotoğrafları sürükleyin veya seçin</div>
                <div className="dropzone-sub">JPG, PNG, WEBP · En fazla 10 fotoğraf</div>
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
                          <Star size={12} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          title="Kaldır"
                          onClick={() => removePhoto(idx)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Basic info */}
            <section className="flow-section">
              <div className="section-bar">
                <h2 className="section-title">Temel Bilgiler</h2>
                {Number(form.price) > 0 && (
                  <span className="section-count tabular">{formatPrice(form.price, form.currency)}</span>
                )}
              </div>

              <div className="form-grid">
                <div className="field">
                  <label>İşlem Tipi</label>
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
                  <label>Kategori</label>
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
                  <label>Emlak Tipi</label>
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
                  <label>Fiyat</label>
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

                <div className="field">
                  <label>Koçan Tipi</label>
                  <select
                    className="select"
                    value={form.titleDeed}
                    onChange={(e) => setForm({ ...form, titleDeed: e.target.value })}
                  >
                    <option value="">Seçiniz</option>
                    {TITLE_DEED_OPTIONS.map((td) => (
                      <option key={td} value={td}>
                        {td}
                      </option>
                    ))}
                  </select>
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
                        <option value="">Seçiniz</option>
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
                        <option value="">Seçiniz</option>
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
                  <label>İlan Statüsü</label>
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
                  <label>Referans No</label>
                  <input
                    className="input mono"
                    placeholder="KV-2026-01"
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
                  <label>Site İçinde</label>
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
            </section>

            {/* Location */}
            <section className="flow-section">
              <div className="section-bar">
                <h2 className="section-title">Konum</h2>
              </div>
              <div className="form-grid">
                <div className="field">
                  <label>Şehir</label>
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
                  <label>Bölge</label>
                  <input
                    className="input"
                    list="user-districts-list"
                    placeholder="Alsancak"
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value })}
                  />
                  <datalist id="user-districts-list">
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
                    Harita konumunu göster
                  </label>
                </div>
              </div>
            </section>

            {/* Property Details */}
            <section className="flow-section">
              <div className="section-bar">
                <h2 className="section-title">Emlak Detayları</h2>
              </div>
              <div className="form-grid-3">
                <div className="field">
                  <label>Oda Sayısı</label>
                  <select
                    className="select"
                    value={form.rooms}
                    onChange={(e) => setForm({ ...form, rooms: e.target.value })}
                  >
                    <option value="">Seçiniz</option>
                    {ROOM_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label>Alan (m²)</label>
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
                  <label>Arsa (m²)</label>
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
                    <option value="">Seçiniz</option>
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
                    <option value="">Seçiniz</option>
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
                    <option value="">Seçiniz</option>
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
                    <option value="">Seçiniz</option>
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
                    <option value="">Seçiniz</option>
                    {FURNISHED_OPTIONS.map((fu) => (
                      <option key={fu} value={fu}>
                        {fu}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* Features */}
            <section className="flow-section">
              <div className="section-bar">
                <h2 className="section-title">Özellikler</h2>
                <span className="section-count tabular">{form.features.length} seçili</span>
              </div>
              <div className="stack" style={{ gap: 14 }}>
                {FEATURE_GROUPS.map((grp) => (
                  <div key={grp.key}>
                    <div className="feature-group-title">{grp.title}</div>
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
            </section>

            {/* Title & Description */}
            <section className="flow-section">
              <div className="section-bar">
                <h2 className="section-title">Başlık ve Açıklama</h2>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowMediaExtras((v) => !v)}
                >
                  <Video size={13} /> Ek Alanlar
                  {showMediaExtras ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              </div>

              <div className="stack" style={{ gap: 13 }}>
                <div className="field">
                  <label>İlan Başlığı *</label>
                  <input
                    className="input"
                    placeholder="Girne Alsancak Deniz Manzaralı 3+1 Daire"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label>Açıklama</label>
                  <textarea
                    className="textarea"
                    placeholder="İlan detaylarını yazın..."
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </div>

                {showMediaExtras && (
                  <div
                    className="form-grid"
                    style={{ paddingTop: 12, borderTop: '1px solid var(--hairline)' }}
                  >
                    <div className="field">
                      <label>YouTube URL</label>
                      <input
                        className="input mono"
                        placeholder="https://www.youtube.com/watch?v=..."
                        value={form.youtubeUrl}
                        onChange={(e) => setForm({ ...form, youtubeUrl: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>Vimeo URL</label>
                      <input
                        className="input mono"
                        placeholder="https://vimeo.com/..."
                        value={form.vimeoUrl}
                        onChange={(e) => setForm({ ...form, vimeoUrl: e.target.value })}
                      />
                    </div>
                    <div className="field col-span-2">
                      <label>360° Tur Kodu</label>
                      <textarea
                        className="textarea mono"
                        style={{ minHeight: 64 }}
                        value={form.tour360}
                        onChange={(e) => setForm({ ...form, tour360: e.target.value })}
                      />
                    </div>
                    <div className="field col-span-2">
                      <label>Başlık (İngilizce)</label>
                      <input
                        className="input"
                        value={form.titleEn}
                        onChange={(e) => setForm({ ...form, titleEn: e.target.value })}
                      />
                    </div>
                    <div className="field col-span-2">
                      <label>Açıklama (İngilizce)</label>
                      <textarea
                        className="textarea"
                        style={{ minHeight: 74 }}
                        value={form.descriptionEn}
                        onChange={(e) => setForm({ ...form, descriptionEn: e.target.value })}
                      />
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>

          <div className="wizard-footer">
            <button type="button" className="btn" onClick={() => setStep(1)}>
              <ArrowLeft size={15} /> Geri
            </button>
            <button type="button" className="btn btn-primary" onClick={handleStep2Next}>
              İleri <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: PROTECTION PROFILE */}
      {step === 3 && (
        <div className="wizard-body">
          <h1 className="wizard-title">Koruma Profili</h1>

          <div className="profile-select-grid">
            {Object.values(FACEBOOK_SAFETY_PROFILES).map((prof) => {
              const selected = safetyProfile === prof.id;
              return (
                <button
                  key={prof.id}
                  type="button"
                  className={`profile-select-card ${selected ? 'selected' : ''}`}
                  onClick={() => setSafetyProfile(prof.id)}
                >
                  <div className="row-between" style={{ marginBottom: 10 }}>
                    <span className="profile-select-title">{prof.label}</span>
                    <span className={`platform-check ${selected ? 'checked' : ''}`}>
                      {selected && <Check size={12} strokeWidth={2.8} />}
                    </span>
                  </div>
                  <div className="profile-select-stats">
                    <span>{prof.minDelaySec}–{prof.maxDelaySec} sn bekleme</span>
                    {prof.batchBreakEvery > 0 && (
                      <span>{prof.batchBreakEvery} grupta bir mola</span>
                    )}
                    <span>Günlük {prof.maxPerDay} limit</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="wizard-options-box">
            {selectedPlatforms.includes('facebook_groups') && (
              <label className="wizard-option-row">
                <input
                  type="checkbox"
                  checked={varyFacebookText}
                  onChange={(e) => setVaryFacebookText(e.target.checked)}
                />
                <span>Her grup için farklı metin oluştur</span>
              </label>
            )}

            {anyFacebookSelected && (
              <label className="wizard-option-row">
                <input
                  type="checkbox"
                  checked={uniqueImageHash}
                  onChange={(e) => setUniqueImageHash(e.target.checked)}
                />
                <span>Fotoğraflara benzersiz dosya imzası uygula</span>
              </label>
            )}

            <label className="wizard-option-row">
              <input
                type="checkbox"
                checked={autoSubmit}
                onChange={(e) => setAutoSubmit(e.target.checked)}
              />
              <span>Paylaşımı otomatik tamamla</span>
            </label>

            {anyFacebookSelected && fbSafetyStats && (
              <div className="wizard-quota-line tabular">
                <ShieldCheck size={14} strokeWidth={1.8} />
                <span>
                  Son 24 saat: {fbSafetyStats.last24hCount} / {maxDailyFbPosts}
                </span>
              </div>
            )}
          </div>

          <div className="wizard-footer">
            <button type="button" className="btn" onClick={() => setStep(2)}>
              <ArrowLeft size={15} /> Geri
            </button>
            <button type="button" className="btn btn-primary" onClick={handleStep3Next}>
              Önizlemeye Geç <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: PREVIEW & CONFIRM */}
      {step === 4 && (
        <div className="wizard-body">
          <div className="row-between" style={{ marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
            <h1 className="wizard-title" style={{ marginBottom: 0 }}>Önizleme</h1>
            <button type="button" className="btn btn-sm" onClick={regenerateAllCaptions}>
              <RefreshCw size={13} /> Metinleri Yenile
            </button>
          </div>

          {/* Summary Strip */}
          <div className="preview-summary-strip">
            <div>
              <div className="preview-summary-label">İlan</div>
              <div className="preview-summary-val">{form.title}</div>
            </div>
            <div>
              <div className="preview-summary-label">Fiyat</div>
              <div className="preview-summary-val tabular">{formatPrice(form.price, form.currency)}</div>
            </div>
            <div>
              <div className="preview-summary-label">Konum</div>
              <div className="preview-summary-val">
                {[form.district, form.city].filter(Boolean).join(', ') || '-'}
              </div>
            </div>
            <div>
              <div className="preview-summary-label">Koruma Profili</div>
              <div className="preview-summary-val">{activeProfile.label}</div>
            </div>
          </div>

          {/* Platform tabs (only selected platforms) */}
          <div className="tabs" style={{ marginBottom: 16 }}>
            {selectedPlatforms.map((pid) => {
              const meta = USER_PLATFORMS.find((p) => p.id === pid);
              if (!meta) return null;
              return (
                <button
                  key={pid}
                  type="button"
                  className={`tab-btn ${previewPlatformId === pid ? 'active' : ''}`}
                  onClick={() => setPreviewPlatformId(pid)}
                >
                  {meta.label}
                  {pid === 'facebook_groups' && ` (${selectedFacebookGroups.length})`}
                </button>
              );
            })}
          </div>

          <div className="wizard-preview-grid">
            <div className="preview-frame">
              <div className="preview-media">
                {activePreviewImage ? (
                  <img src={activePreviewImage} alt={form.title} />
                ) : (
                  <div className="preview-media-empty">
                    <ImagePlus size={24} strokeWidth={1.5} />
                    <span>Fotoğraf eklenmedi</span>
                  </div>
                )}
              </div>
              <div className="preview-media-bar tabular">
                <span>{activePreviewMeta.label}</span>
                <span>{photos.length} fotoğraf</span>
              </div>
            </div>

            <div className="stack" style={{ gap: 10 }}>
              {previewPlatformId === 'facebook_groups' &&
                varyFacebookText &&
                selectedFacebookGroups.length > 0 && (
                  <div className="chip-list">
                    {selectedFacebookGroups.map((grp, idx) => (
                      <button
                        key={grp.id}
                        type="button"
                        className={`chip ${activePreviewGroup?.id === grp.id ? 'selected' : ''}`}
                        onClick={() => setPreviewFbGroupId(grp.id)}
                      >
                        {idx + 1}. {grp.name}
                      </button>
                    ))}
                  </div>
                )}

              <textarea
                className="textarea"
                style={{ minHeight: 320, fontSize: 13 }}
                value={activePreviewCaption}
                onChange={(e) => {
                  const val = e.target.value;
                  if (previewPlatformId === 'facebook_groups' && varyFacebookText && activePreviewGroup) {
                    setCustomGroupCaptions((prev) => ({ ...prev, [activePreviewGroup.id]: val }));
                  } else {
                    setCaptionsDirty(true);
                    setCaptions((prev) => ({ ...prev, [activePreviewMeta.captionKey]: val }));
                  }
                }}
              />
            </div>
          </div>

          <div className="wizard-footer">
            <button type="button" className="btn" onClick={() => setStep(3)}>
              <ArrowLeft size={15} /> Geri
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting}
              onClick={() => setConfirmOpen(true)}
            >
              <Send size={15} /> Paylaş
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h2 className="modal-title">Emin misiniz?</h2>
            <p className="modal-desc">
              <strong>{form.title}</strong> ilanı seçili platformlarda paylaşılacaktır.
            </p>
            <ul className="modal-list">
              {selectedPlatforms.map((pid) => {
                const meta = USER_PLATFORMS.find((p) => p.id === pid);
                return (
                  <li key={pid}>
                    {meta?.label || pid}
                    {pid === 'facebook_groups' && ` (${selectedFacebookGroups.length} grup)`}
                  </li>
                );
              })}
            </ul>
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
              >
                Vazgeç
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting}
                onClick={executePublish}
              >
                {submitting ? 'Başlatılıyor...' : 'Evet, Paylaş'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
