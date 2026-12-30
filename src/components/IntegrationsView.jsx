import React, { useEffect, useState } from 'react';
import {
  Save,
  Chrome,
  Plus,
  Trash2,
  Copy,
  ExternalLink,
  ShieldAlert,
  Link2,
  RefreshCw,
  Instagram,
  Users
} from 'lucide-react';
import { FACEBOOK_SAFETY_PROFILES } from '../utils/facebookSafety.js';

export default function IntegrationsView({ settings, onSaved, notify }) {
  const [draft, setDraft] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [openingTarget, setOpeningTarget] = useState(null);
  const [syncingGroups, setSyncingGroups] = useState(false);
  const [syncStatus, setSyncStatus] = useState(null);
  const [fbStats, setFbStats] = useState(null);

  useEffect(() => {
    setDraft(settings);
    fetch('/api/integrations/facebook/safety-stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setFbStats(data);
      })
      .catch(() => {});
  }, [settings]);

  const xmlUrl = `${(draft.publicBaseUrl || window.location.origin).replace(/\/+$/, '')}/api/feeds/101evler.xml`;

  async function saveAll(e) {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft)
      });
      const updated = await res.json();
      if (!res.ok) throw new Error('Ayarlar kaydedilemedi.');
      onSaved(updated);
      notify('Tüm entegrasyon ayarları kaydedildi.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function openBrowserLogin(target) {
    setOpeningTarget(target);
    try {
      const res = await fetch('/api/integrations/browser/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.message || 'Chrome açılamadı.');
      notify(data.message);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setOpeningTarget(null);
    }
  }

  async function syncFacebookGroups() {
    setSyncingGroups(true);
    setSyncStatus(null);
    try {
      const res = await fetch('/api/integrations/facebook/groups/sync', {
        method: 'POST'
      });
      const data = await res.json();
      setSyncStatus(data);
      if (data.ok && data.settings) {
        setDraft(data.settings);
        onSaved(data.settings);
        notify(data.message);
      } else {
        notify(data.message || 'Gruplar çekilemedi.', 'error');
      }
    } catch (err) {
      setSyncStatus({ ok: false, message: err.message });
      notify(err.message, 'error');
    } finally {
      setSyncingGroups(false);
    }
  }

  function addGroup() {
    setDraft((prev) => ({
      ...prev,
      facebookGroups: [
        ...(prev.facebookGroups || []),
        {
          id: `grp-${Date.now()}`,
          name: 'Yeni Emlak Grubu',
          url: '',
          enabled: true
        }
      ]
    }));
  }

  function updateGroup(idx, patch) {
    setDraft((prev) => ({
      ...prev,
      facebookGroups: (prev.facebookGroups || []).map((g, i) =>
        i === idx ? { ...g, ...patch } : g
      )
    }));
  }

  function removeGroup(idx) {
    setDraft((prev) => ({
      ...prev,
      facebookGroups: (prev.facebookGroups || []).filter((_, i) => i !== idx)
    }));
  }

  async function copyXmlUrl() {
    try {
      await navigator.clipboard.writeText(xmlUrl);
      notify('XML linki panoya kopyalandı.');
    } catch {
      notify('Kopyalanamadı, elle seçip kopyalayın.', 'error');
    }
  }

  return (
    <form onSubmit={saveAll} className="flow-form">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <div className="page-eyebrow">Yapılandırma</div>
          <h1 className="page-title">Entegrasyonlar &amp; Oturumlar</h1>
          <p className="page-desc">
            Ofis profili, 101evler XML feed ve kalıcı Chrome oturumları (101evler, Instagram, Facebook).
          </p>
        </div>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Save size={14} /> {saving ? 'Kaydediliyor...' : 'Ayarları Kaydet'}
        </button>
      </div>

      {/* 01 Agency Profile */}
      <section className="flow-section">
        <div className="section-bar">
          <h2 className="section-title">
            <span className="section-index">01</span> Emlak Ofisi Profili
          </h2>
        </div>
        <div className="form-grid">
          <div className="field">
            <label>Ofis / Marka Adı</label>
            <input
              className="input"
              value={draft.agencyName || ''}
              onChange={(e) => setDraft({ ...draft, agencyName: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Danışman Adı (Opsiyonel)</label>
            <input
              className="input"
              value={draft.agentName || ''}
              onChange={(e) => setDraft({ ...draft, agentName: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Telefon / WhatsApp</label>
            <input
              className="input mono"
              value={draft.phone || ''}
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Public Base URL (101evler XML için)</label>
            <input
              className="input mono"
              placeholder="http://localhost:3456"
              value={draft.publicBaseUrl || ''}
              onChange={(e) => setDraft({ ...draft, publicBaseUrl: e.target.value })}
            />
          </div>
        </div>
      </section>

      {/* 02 101evler */}
      <section className="flow-section">
        <div className="section-bar">
          <h2 className="section-title">
            <span className="section-index">02</span>
            <Link2 size={15} strokeWidth={1.8} /> 101evler (XML Feed &amp; Chrome)
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            disabled={openingTarget === '101evler'}
            onClick={() => openBrowserLogin('101evler')}
          >
            <Chrome size={13} />
            {openingTarget === '101evler' ? 'Açılıyor...' : 'Oturumu Aç'}
          </button>
        </div>

        <div className="stack" style={{ gap: 12 }}>
          <div className="field">
            <label>Canlı XML İlan Aktarım Linki</label>
            <div className="row-gap" style={{ flexWrap: 'nowrap' }}>
              <input className="input mono" readOnly value={xmlUrl} />
              <button type="button" className="btn btn-sm" onClick={copyXmlUrl}>
                <Copy size={13} /> Kopyala
              </button>
              <a href="/api/feeds/101evler.xml" target="_blank" rel="noreferrer" className="btn btn-sm">
                <ExternalLink size={13} /> Aç
              </a>
            </div>
          </div>

          <div className="field">
            <label>101evler İlan Verme Sayfası URL</label>
            <input
              className="input mono"
              value={draft.evler101PostUrl || ''}
              onChange={(e) => setDraft({ ...draft, evler101PostUrl: e.target.value })}
            />
          </div>
        </div>
      </section>

      {/* 03 Instagram */}
      <section className="flow-section">
        <div className="section-bar">
          <h2 className="section-title">
            <span className="section-index">03</span>
            <Instagram size={15} strokeWidth={1.8} /> Instagram (Kalıcı Chrome Oturumu)
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            disabled={openingTarget === 'instagram'}
            onClick={() => openBrowserLogin('instagram')}
          >
            <Chrome size={13} />
            {openingTarget === 'instagram' ? 'Açılıyor...' : 'Oturumu Aç'}
          </button>
        </div>

        <div className="alert alert-info">
          <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            Harici API anahtarı gerekmez. Açılan Chrome penceresinde Instagram hesabınıza bir kez giriş yapın; sonraki ilanlar kapak kartı ve fotoğraflarla tekli veya Carousel olarak paylaşılır.
          </div>
        </div>
      </section>

      {/* 04 Facebook Unified Safety & Groups */}
      <section className="flow-section">
        <div className="section-bar">
          <h2 className="section-title">
            <span className="section-index">04</span>
            <Users size={15} strokeWidth={1.8} /> Facebook (Marketplace, Ana Sayfa &amp; Gruplar)
          </h2>
          <div className="row-gap">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={syncingGroups}
              onClick={syncFacebookGroups}
            >
              <RefreshCw size={13} className={syncingGroups ? 'spin' : ''} />
              {syncingGroups ? 'Çekiliyor...' : 'Gruplarımı Getir'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={openingTarget === 'facebook'}
              onClick={() => openBrowserLogin('facebook')}
            >
              <Chrome size={13} />
              {openingTarget === 'facebook' ? 'Açılıyor...' : 'Oturumu Aç'}
            </button>
            <button type="button" className="btn btn-sm" onClick={addGroup}>
              <Plus size={13} /> Grup Ekle
            </button>
          </div>
        </div>

        {fbStats && (
          <div className="safety-stats-grid">
            <div className="metric-box">
              <div className="metric-label">Toplam (24s)</div>
              <div className="metric-value">
                {fbStats.last24hCount}
                <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}>
                  /{draft.facebookMaxDailyPosts ?? 20}
                </span>
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Marketplace (24s)</div>
              <div className="metric-value">
                {fbStats.byChannel?.marketplace?.last24h ?? 0}
                <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}>
                  /{draft.facebookMarketplaceMaxDailyPosts ?? 4}
                </span>
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Ana Sayfa (24s)</div>
              <div className="metric-value">
                {fbStats.byChannel?.feed?.last24h ?? 0}
                <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}>
                  /{draft.facebookFeedMaxDailyPosts ?? 3}
                </span>
              </div>
            </div>
            <div className="metric-box">
              <div className="metric-label">Gruplar (24s)</div>
              <div className="metric-value">
                {fbStats.byChannel?.group?.last24h ?? 0}
                <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}>
                  {' '}· 1s: {fbStats.lastHourCount}
                </span>
              </div>
            </div>
          </div>
        )}

        {syncStatus && (
          <div
            className={`alert ${syncStatus.ok ? 'alert-success' : 'alert-warn'}`}
            style={{ marginBottom: 14 }}
          >
            <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>{syncStatus.message}</div>
          </div>
        )}

        <div className="alert alert-warn" style={{ marginBottom: 16 }}>
          <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Güvenlik Notu:</strong> Tüm Facebook kanalları (Gruplar, Marketplace, Ana Sayfa) tek hesap bütçesi ve kanallar arası soğuma ile korunur. Kısıtlama veya CAPTCHA algılanırsa <strong>Global Acil Fren</strong> kalan işlemleri durdurur.
          </div>
        </div>

        <div className="form-grid-3" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>Ban Koruma Profili</label>
            <select
              className="select"
              value={draft.facebookSafetyProfile || 'safe'}
              onChange={(e) => setDraft({ ...draft, facebookSafetyProfile: e.target.value })}
            >
              {Object.values(FACEBOOK_SAFETY_PROFILES).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} ({p.minDelaySec}–{p.maxDelaySec} sn)
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Birleşik Günlük Limit</label>
            <input
              type="number"
              min="1"
              max="100"
              className="input mono"
              value={draft.facebookMaxDailyPosts ?? 20}
              onChange={(e) => setDraft({ ...draft, facebookMaxDailyPosts: Number(e.target.value) })}
            />
          </div>
          <div className="field">
            <label>Grup Tekrar Koruması (saat)</label>
            <input
              type="number"
              min="0"
              max="168"
              className="input mono"
              value={draft.facebookDuplicateCooldownHours ?? 24}
              onChange={(e) =>
                setDraft({ ...draft, facebookDuplicateCooldownHours: Number(e.target.value) })
              }
            />
          </div>

          <div className="field">
            <label>Marketplace Günlük Limit</label>
            <input
              type="number"
              min="1"
              max="30"
              className="input mono"
              value={draft.facebookMarketplaceMaxDailyPosts ?? 4}
              onChange={(e) =>
                setDraft({ ...draft, facebookMarketplaceMaxDailyPosts: Number(e.target.value) })
              }
            />
          </div>
          <div className="field">
            <label>Marketplace Tekrar Koruması (saat)</label>
            <input
              type="number"
              min="0"
              max="336"
              className="input mono"
              value={draft.facebookMarketplaceDuplicateCooldownHours ?? 72}
              onChange={(e) =>
                setDraft({ ...draft, facebookMarketplaceDuplicateCooldownHours: Number(e.target.value) })
              }
            />
          </div>
          <div className="field">
            <label>Ana Sayfa Günlük Limit</label>
            <input
              type="number"
              min="1"
              max="20"
              className="input mono"
              value={draft.facebookFeedMaxDailyPosts ?? 3}
              onChange={(e) =>
                setDraft({ ...draft, facebookFeedMaxDailyPosts: Number(e.target.value) })
              }
            />
          </div>
        </div>

        <div className="row-between" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <label className="row-gap" style={{ fontSize: 12.5, color: 'var(--text-muted)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={draft.facebookUniqueImageHash !== false}
              onChange={(e) => setDraft({ ...draft, facebookUniqueImageHash: e.target.checked })}
            />
            Fotoğraflara benzersiz dosya hash&apos;i ve sıra uygula (kopya içerik koruması)
          </label>
          <div className="row-gap" style={{ fontSize: 12, color: 'var(--text-dim)' }}>
            <span>Hızlı mod bekleme (sn):</span>
            <input
              type="number"
              min="5"
              max="300"
              className="input mono"
              style={{ width: 72, padding: '4px 8px', fontSize: 12 }}
              value={draft.groupDelaySeconds ?? 15}
              onChange={(e) => setDraft({ ...draft, groupDelaySeconds: Number(e.target.value) })}
            />
          </div>
        </div>

        <div className="stack" style={{ gap: 8 }}>
          {(draft.facebookGroups || []).map((grp, idx) => (
            <div key={grp.id} className="group-row">
              <input
                type="checkbox"
                checked={Boolean(grp.enabled)}
                onChange={(e) => updateGroup(idx, { enabled: e.target.checked })}
                style={{ width: 16, height: 16 }}
                title="Aktif / Pasif"
              />
              <input
                className="input"
                placeholder="Grup adı"
                value={grp.name}
                onChange={(e) => updateGroup(idx, { name: e.target.value })}
              />
              <input
                className="input mono"
                placeholder="https://www.facebook.com/groups/..."
                value={grp.url}
                onChange={(e) => updateGroup(idx, { url: e.target.value })}
              />
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => removeGroup(idx)}
                title="Sil"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </section>
    </form>
  );
}
