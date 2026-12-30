import React, { useEffect, useState } from 'react';
import { Save, Chrome, RefreshCw, Plus, Trash2, Building2, Instagram, Users } from 'lucide-react';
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
    <form onSubmit={saveAll} className="wizard-wrap">
      <div className="user-page-header">
        <h1 className="wizard-title" style={{ marginBottom: 0 }}>Entegrasyonlar</h1>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Save size={14} /> {saving ? 'Kaydediliyor...' : 'Kaydet'}
        </button>
      </div>

      <div className="flow-form">
        {/* Office Profile */}
        <section className="flow-section">
          <div className="section-bar">
            <h2 className="section-title">Ofis Bilgileri</h2>
          </div>
          <div className="form-grid-3">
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
                className="input mono"
                value={draft.phone || ''}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              />
            </div>
          </div>
        </section>

        {/* Accounts */}
        <section className="flow-section">
          <div className="section-bar">
            <h2 className="section-title">Hesap Oturumları</h2>
          </div>
          <div className="account-list">
            <div className="account-row">
              <div className="account-row-title">
                <Building2 size={16} strokeWidth={1.8} />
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
                <Instagram size={16} strokeWidth={1.8} />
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
                <Users size={16} strokeWidth={1.8} />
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
        </section>

        {/* Facebook Safety & Groups */}
        <section className="flow-section">
          <div className="section-bar">
            <h2 className="section-title">Facebook Grupları ve Güvenlik</h2>
            <button type="button" className="btn btn-sm" onClick={addGroup}>
              <Plus size={13} /> Grup Ekle
            </button>
          </div>

          <div className="form-grid" style={{ marginBottom: 16 }}>
            <div className="field">
              <label>Varsayılan Koruma Profili</label>
              <select
                className="select"
                value={draft.facebookSafetyProfile || 'safe'}
                onChange={(e) => setDraft({ ...draft, facebookSafetyProfile: e.target.value })}
              >
                {Object.values(FACEBOOK_SAFETY_PROFILES).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Günlük Paylaşım Limiti</label>
              <input
                type="number"
                min="1"
                max="100"
                className="input mono"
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
                );
              })}
            </div>
          )}
        </section>
      </div>
    </form>
  );
}
