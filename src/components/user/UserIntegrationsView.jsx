import React, { useEffect, useState } from 'react';
import { Save, Chrome, RefreshCw, Plus, Trash2, Home, Instagram, Users } from 'lucide-react';
import { FACEBOOK_SAFETY_PROFILES } from '../../utils/facebookSafety.js';

export default function UserIntegrationsView({ settings, onSaved, notify }) {
  const [draft, setDraft] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [openingTarget, setOpeningTarget] = useState(null);
  const [syncingGroups, setSyncingGroups] = useState(false);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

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
      notify('Ayarlar kaydedildi.');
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
      if (!res.ok || !data.ok) throw new Error(data.message || 'Oturum açılamadı.');
      notify('Chrome penceresi açıldı.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setOpeningTarget(null);
    }
  }

  async function syncFacebookGroups() {
    setSyncingGroups(true);
    try {
      const res = await fetch('/api/integrations/facebook/groups/sync', { method: 'POST' });
      const data = await res.json();
      if (data.ok && data.settings) {
        setDraft(data.settings);
        onSaved(data.settings);
        notify(data.message);
      } else {
        notify(data.message || 'Gruplar çekilemedi.', 'error');
      }
    } catch (err) {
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
        { id: `grp-${Date.now()}`, name: '', url: '', enabled: true }
      ]
    }));
  }

  function updateGroup(idx, patch) {
    setDraft((prev) => ({
      ...prev,
      facebookGroups: (prev.facebookGroups || []).map((g, i) => (i === idx ? { ...g, ...patch } : g))
    }));
  }

  function removeGroup(idx) {
    setDraft((prev) => ({
      ...prev,
      facebookGroups: (prev.facebookGroups || []).filter((_, i) => i !== idx)
    }));
  }

  const realGroups = (draft.facebookGroups || []).filter((g) => !g.url?.includes('ornek-'));

  return (
    <form onSubmit={saveAll} className="user-page-shell">
      <div className="user-page-top">
        <h1 className="user-page-title">Entegrasyonlar</h1>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Save size={14} /> {saving ? 'Kaydediliyor...' : 'Kaydet'}
        </button>
      </div>

      {/* Ofis Bilgileri */}
      <div className="wizard-section-group">
        <div className="wizard-section-head">
          <h2 className="wizard-section-title">Ofis Bilgileri</h2>
        </div>
        <div className="wizard-card">
          <div className="form-row-3">
            <div className="field">
              <label>Ofis Adı</label>
              <input
                className="input"
                value={draft.agencyName || ''}
                onChange={(e) => setDraft({ ...draft, agencyName: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Danışman Adı</label>
              <input
                className="input"
                value={draft.agentName || ''}
                onChange={(e) => setDraft({ ...draft, agentName: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Telefon</label>
              <input
                className="input tabular"
                value={draft.phone || ''}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Hesap Oturumları */}
      <div className="wizard-section-group">
        <div className="wizard-section-head">
          <h2 className="wizard-section-title">Hesap Oturumları</h2>
        </div>
        <div className="account-list">
          <div className="account-row">
            <div className="account-row-title">
              <span className="platform-icon-box tone-evler101" style={{ width: 34, height: 34 }}>
                <Home size={16} strokeWidth={1.8} />
              </span>
              <span>101evler</span>
            </div>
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

          <div className="account-row">
            <div className="account-row-title">
              <span className="platform-icon-box tone-instagram" style={{ width: 34, height: 34 }}>
                <Instagram size={16} strokeWidth={1.8} />
              </span>
              <span>Instagram</span>
            </div>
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

          <div className="account-row">
            <div className="account-row-title">
              <span
                className="platform-icon-box tone-facebook-groups"
                style={{ width: 34, height: 34 }}
              >
                <Users size={16} strokeWidth={1.8} />
              </span>
              <span>Facebook</span>
            </div>
            <div className="row-gap">
              <button
                type="button"
                className="btn btn-sm"
                disabled={syncingGroups}
                onClick={syncFacebookGroups}
              >
                <RefreshCw size={13} className={syncingGroups ? 'spin' : ''} />
                {syncingGroups ? 'Getiriliyor...' : 'Gruplarımı Getir'}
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
            </div>
          </div>
        </div>
      </div>

      {/* Facebook Grupları & Güvenlik */}
      <div className="wizard-section-group" style={{ marginBottom: 0 }}>
        <div className="wizard-section-head">
          <h2 className="wizard-section-title">Facebook Grupları ve Güvenlik</h2>
          <button type="button" className="btn btn-sm" onClick={addGroup}>
            <Plus size={13} /> Grup Ekle
          </button>
        </div>

        <div className="wizard-card wizard-card-stack">
          <div className="form-row-2">
            <div className="field">
              <label>Varsayılan Koruma Profili</label>
              <div className="seg-control" role="radiogroup" aria-label="Varsayılan Koruma Profili">
                {Object.values(FACEBOOK_SAFETY_PROFILES).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`seg-btn ${(draft.facebookSafetyProfile || 'safe') === p.id ? 'active' : ''}`}
                    onClick={() => setDraft({ ...draft, facebookSafetyProfile: p.id })}
                  >
                    {p.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Günlük Paylaşım Limiti</label>
              <input
                type="number"
                min="1"
                max="100"
                className="input tabular"
                value={draft.facebookMaxDailyPosts ?? 20}
                onChange={(e) =>
                  setDraft({ ...draft, facebookMaxDailyPosts: Number(e.target.value) })
                }
              />
            </div>
          </div>

          {realGroups.length === 0 ? (
            <div className="wizard-empty" style={{ padding: '24px 16px' }}>
              <p style={{ margin: 0 }}>Kayıtlı Facebook grubu yok.</p>
            </div>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              {(draft.facebookGroups || []).map((grp, idx) => {
                if (grp.url?.includes('ornek-')) return null;
                return (
                  <div key={grp.id} className="group-row">
                    <input
                      type="checkbox"
                      checked={Boolean(grp.enabled)}
                      onChange={(e) => updateGroup(idx, { enabled: e.target.checked })}
                      style={{ width: 16, height: 16 }}
                    />
                    <input
                      className="input"
                      placeholder="Grup adı"
                      value={grp.name}
                      onChange={(e) => updateGroup(idx, { name: e.target.value })}
                    />
                    <input
                      className="input"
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
                );
              })}
            </div>
          )}
        </div>
      </div>
    </form>
  );
}
