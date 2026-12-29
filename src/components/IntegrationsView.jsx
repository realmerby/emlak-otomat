import React, { useEffect, useState } from 'react';
import {
  Save,
  CheckCircle2,
  Chrome,
  Plus,
  Trash2,
  Copy,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  Link2,
  RefreshCw
} from 'lucide-react';
import { FACEBOOK_SAFETY_PROFILES } from '../utils/facebookSafety.js';

export default function IntegrationsView({ settings, onSaved, notify }) {
  const [draft, setDraft] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [testingMeta, setTestingMeta] = useState(false);
  const [metaResult, setMetaResult] = useState(null);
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
      notify('Tüm entegrasyon ayarları kaydedildi!');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function testMeta() {
    setTestingMeta(true);
    setMetaResult(null);
    try {
      const res = await fetch('/api/integrations/meta/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metaAccessToken: draft.metaAccessToken,
          facebookPageId: draft.facebookPageId,
          instagramAccountId: draft.instagramAccountId
        })
      });
      const data = await res.json();
      setMetaResult(data);
      notify(data.message, data.ok ? 'success' : 'error');
    } catch (err) {
      setMetaResult({ ok: false, message: err.message });
    } finally {
      setTestingMeta(false);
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
      notify('XML linki panoya kopyalandı!');
    } catch {
      notify('Kopyalanamadı, elle seçip kopyalayın.', 'error');
    }
  }

  return (
    <form onSubmit={saveAll} className="stack">
      <div className="page-header" style={{ marginBottom: 4 }}>
        <div>
          <h1 className="page-title">Entegrasyonlar &amp; Oturumlar</h1>
          <p className="page-desc">
            Ofis profilinizi, Meta API anahtarlarınızı, 101evler XML feed&apos;ini ve kalıcı Chrome oturumlarını buradan yönetin.
          </p>
        </div>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Save size={15} /> {saving ? 'Kaydediliyor...' : 'Ayarları Kaydet'}
        </button>
      </div>

      {/* Agency Profile */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Emlak Ofisi Profili</h2>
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
            <label>Public Base URL (Instagram &amp; XML için)</label>
            <input
              className="input mono"
              placeholder="http://localhost:3456"
              value={draft.publicBaseUrl || ''}
              onChange={(e) => setDraft({ ...draft, publicBaseUrl: e.target.value })}
            />
          </div>
        </div>
      </div>

      {/* 101evler */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Link2 size={17} color="#34d399" /> 101evler (XML Feed + Chrome Otomasyonu)
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            disabled={openingTarget === '101evler'}
            onClick={() => openBrowserLogin('101evler')}
          >
            <Chrome size={14} />
            {openingTarget === '101evler' ? 'Açılıyor...' : '101evler Oturumunu Aç (Chrome)'}
          </button>
        </div>

        <div className="stack" style={{ gap: 12 }}>
          <div className="field">
            <label>Canlı XML İlan Aktarım Linki (101evler Kurumsal Ekibine Verebileceğiniz URL)</label>
            <div className="row-gap" style={{ flexWrap: 'nowrap' }}>
              <input className="input mono" readOnly value={xmlUrl} />
              <button type="button" className="btn btn-sm" onClick={copyXmlUrl}>
                <Copy size={14} /> Kopyala
              </button>
              <a href="/api/feeds/101evler.xml" target="_blank" rel="noreferrer" className="btn btn-sm">
                <ExternalLink size={14} /> Aç
              </a>
            </div>
          </div>

          <div className="field">
            <label>101evler İlan Verme Sayfası URL (Chrome otomasyonu için)</label>
            <input
              className="input mono"
              value={draft.evler101PostUrl || ''}
              onChange={(e) => setDraft({ ...draft, evler101PostUrl: e.target.value })}
            />
          </div>
        </div>
      </div>

      {/* Meta Graph API */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Meta Graph API v21.0 (Instagram &amp; Facebook Sayfası)</h2>
          <button
            type="button"
            className="btn btn-sm"
            disabled={testingMeta}
            onClick={testMeta}
          >
            <CheckCircle2 size={14} />
            {testingMeta ? 'Test ediliyor...' : 'Bağlantıyı Test Et'}
          </button>
        </div>

        <div className="form-grid">
          <div className="field col-span-2">
            <label>Long-Lived Page Access Token</label>
            <input
              type="password"
              className="input mono"
              placeholder="EAAG..."
              value={draft.metaAccessToken || ''}
              onChange={(e) => setDraft({ ...draft, metaAccessToken: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Instagram Business Account ID</label>
            <input
              className="input mono"
              placeholder="17841400000000000"
              value={draft.instagramAccountId || ''}
              onChange={(e) => setDraft({ ...draft, instagramAccountId: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Facebook Page ID</label>
            <input
              className="input mono"
              placeholder="100000000000000"
              value={draft.facebookPageId || ''}
              onChange={(e) => setDraft({ ...draft, facebookPageId: e.target.value })}
            />
          </div>
        </div>

        <div className="alert alert-info" style={{ marginTop: 14 }}>
          <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            Instagram Graph API fotoğrafları herkese açık bir HTTPS URL&apos;sinden indirir. Yerel bilgisayardan canlı Instagram paylaşımı yapacaksanız Cloudflare Tunnel / ngrok URL&apos;sini yukarıdaki <strong>Public Base URL</strong> alanına yazın. Facebook Sayfası ise doğrudan dosya yüklediği için localhost üzerinden de çalışır.
          </div>
        </div>

        {metaResult && (
          <div
            className={`alert ${metaResult.ok ? 'alert-success' : 'alert-danger'}`}
            style={{ marginTop: 12 }}
          >
            <div>
              <strong>{metaResult.message}</strong>
              {metaResult.details?.facebookPage?.name && (
                <div>Sayfa: {metaResult.details.facebookPage.name}</div>
              )}
              {metaResult.details?.instagramAccount?.username && (
                <div>Instagram: @{metaResult.details.instagramAccount.username}</div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Facebook Groups */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Facebook Grupları (Kalıcı Chrome Oturumu)</h2>
          <div className="row-gap">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={syncingGroups}
              onClick={syncFacebookGroups}
            >
              <RefreshCw size={14} className={syncingGroups ? 'spin' : ''} />
              {syncingGroups ? 'Gruplar Çekiliyor...' : 'Üye Olduğum Grupları Getir'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={openingTarget === 'facebook'}
              onClick={() => openBrowserLogin('facebook')}
            >
              <Chrome size={14} />
              {openingTarget === 'facebook' ? 'Açılıyor...' : 'Facebook Oturumunu Aç (Chrome)'}
            </button>
            <button type="button" className="btn btn-sm" onClick={addGroup}>
              <Plus size={14} /> Manuel Ekle
            </button>
          </div>
        </div>

        {syncStatus && (
          <div
            className={`alert ${syncStatus.ok ? 'alert-success' : 'alert-warn'}`}
            style={{ marginBottom: 14 }}
          >
            <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>{syncStatus.message}</div>
          </div>
        )}

        <div className="alert alert-warn" style={{ marginBottom: 14 }}>
          <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Önemli bilgi:</strong> Meta, Nisan 2024&apos;te resmi Facebook Groups API&apos;sini kapattı. Bu nedenle grup paylaşımları kendi açık Chrome oturumunuz üzerinden yapılır. Hesap güvenliği için gruplar arası bekleme süresini yüksek tutun; CAPTCHA veya 2FA çıkarsa sistem otomatik durur ve sizden tamamlamanızı ister.
          </div>
        </div>

        <div className="form-grid" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>Varsayılan Ban Koruma Profili</label>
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
            <label>Günlük Maksimum Grup Paylaşımı</label>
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
            <label>Aynı İlan → Aynı Grup Tekrar Koruması (saat)</label>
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
            <label>Hızlı/Test Modu Temel Bekleme (saniye)</label>
            <input
              type="number"
              min="5"
              max="300"
              className="input mono"
              value={draft.groupDelaySeconds ?? 15}
              onChange={(e) => setDraft({ ...draft, groupDelaySeconds: Number(e.target.value) })}
            />
          </div>
        </div>

        <div className="row-between" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <label className="row-gap" style={{ fontSize: 12.5, color: 'var(--text-muted)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={draft.facebookUniqueImageHash !== false}
              onChange={(e) => setDraft({ ...draft, facebookUniqueImageHash: e.target.checked })}
              style={{ accentColor: '#10b981' }}
            />
            Her grup için fotoğraflara benzersiz dosya hash&apos;i ve sıra uygula (kopya içerik koruması)
          </label>
          {fbStats && (
            <span className="badge badge-success">
              <ShieldCheck size={12} /> Son 24 saat: {fbStats.last24hCount}/{draft.facebookMaxDailyPosts ?? 20} • Son 1 saat: {fbStats.lastHourCount}
            </span>
          )}
        </div>

        <div className="stack" style={{ gap: 10 }}>
          {(draft.facebookGroups || []).map((grp, idx) => (
            <div key={grp.id} className="group-row">
              <input
                type="checkbox"
                checked={Boolean(grp.enabled)}
                onChange={(e) => updateGroup(idx, { enabled: e.target.checked })}
                style={{ width: 17, height: 17, accentColor: '#10b981' }}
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
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </form>
  );
}
