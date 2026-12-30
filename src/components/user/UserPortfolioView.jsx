import React, { useState } from 'react';
import { Trash2, Send, Home, Check } from 'lucide-react';
import { formatPrice } from '../../utils/captionGenerator.js';
import {
  USER_PLATFORMS,
  collapseListingStatusesForUser,
  expandPlatformsToBackendChannels
} from './channelHelpers.js';

function statusBadge(status) {
  if (status === 'published') return { cls: 'badge-success', text: 'Yayında' };
  if (status === 'simulated') return { cls: 'badge-sim', text: 'Tamamlandı' };
  if (status === 'ready_for_review') return { cls: 'badge-warn', text: 'Onay Bekliyor' };
  if (status === 'needs_login') return { cls: 'badge-warn', text: 'Giriş Gerekli' };
  return { cls: 'badge-danger', text: 'Hata' };
}

export default function UserPortfolioView({ listings, onDeleted, onRepublish, notify }) {
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [republishTarget, setRepublishTarget] = useState(null);
  const [republishPlatforms, setRepublishPlatforms] = useState(['101evler', 'instagram']);

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/listings/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('İlan silinemedi.');
      onDeleted(deleteTarget.id);
      notify('İlan silindi.');
      setDeleteTarget(null);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function confirmRepublish() {
    if (!republishTarget || republishPlatforms.length === 0) return;
    setBusyId(republishTarget.id);
    try {
      const res = await fetch(`/api/listings/${republishTarget.id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channels: expandPlatformsToBackendChannels(republishPlatforms),
          mode: 'live',
          autoSubmit: true
        })
      });
      const job = await res.json();
      if (!res.ok) throw new Error(job.error || 'Paylaşım başlatılamadı.');
      setRepublishTarget(null);
      onRepublish(job);
      notify('Paylaşım başlatıldı.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  function toggleRepublishPlatform(id) {
    setRepublishPlatforms((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  }

  return (
    <div className="user-page">
      <div className="user-page-header">
        <h1 className="wizard-title" style={{ marginBottom: 0 }}>Portföy</h1>
        <span className="wizard-meta tabular">{listings.length} ilan</span>
      </div>

      {listings.length === 0 ? (
        <div className="wizard-empty">
          <Home size={30} strokeWidth={1.5} color="var(--text-dim)" />
          <p>Henüz kayıtlı ilan yok.</p>
        </div>
      ) : (
        <div className="portfolio-grid">
          {listings.map((item) => {
            const cover =
              item.images?.find((img) => img.isCover && !img.isSocialCard) ||
              item.images?.find((img) => !img.isSocialCard) ||
              item.images?.[0];
            const statuses = collapseListingStatusesForUser(item.channelStatus);

            return (
              <div key={item.id} className="listing-card">
                <div className="listing-cover">
                  {cover ? (
                    <img src={cover.url} alt={item.title} />
                  ) : (
                    <Home size={28} strokeWidth={1.5} color="var(--text-dim)" />
                  )}
                  <span className="listing-cover-tag">{item.transactionType}</span>
                </div>

                <div className="listing-body">
                  <div className="listing-price">{formatPrice(item.price, item.currency)}</div>
                  <h3 className="listing-title">{item.title}</h3>
                  <div className="listing-specs">
                    {[
                      item.rooms,
                      item.areaSqm ? `${item.areaSqm} m²` : null,
                      [item.district, item.city].filter(Boolean).join(', ')
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>

                  {statuses.length > 0 && (
                    <div className="row-gap" style={{ gap: 5, marginTop: 4 }}>
                      {statuses.map((st) => {
                        const b = statusBadge(st.status);
                        return (
                          <span key={st.id} className={`badge ${b.cls}`} style={{ fontSize: 10.5 }}>
                            {st.label}: {b.text}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div className="listing-footer">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyId === item.id}
                      onClick={() => {
                        setRepublishTarget(item);
                        setRepublishPlatforms(['101evler', 'instagram']);
                      }}
                    >
                      <Send size={13} /> Tekrar Paylaş
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busyId === item.id}
                      onClick={() => setDeleteTarget(item)}
                    >
                      <Trash2 size={13} /> Sil
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h2 className="modal-title">İlanı silmek istediğinize emin misiniz?</h2>
            <p className="modal-desc">{deleteTarget.title}</p>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setDeleteTarget(null)}>
                Vazgeç
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busyId === deleteTarget.id}
                onClick={confirmDelete}
              >
                Sil
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Republish Modal */}
      {republishTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h2 className="modal-title">Tekrar Paylaş</h2>
            <p className="modal-desc">{republishTarget.title}</p>
            <div className="modal-check-list">
              {USER_PLATFORMS.map((plat) => {
                const checked = republishPlatforms.includes(plat.id);
                return (
                  <button
                    key={plat.id}
                    type="button"
                    className={`wizard-group-card ${checked ? 'selected' : ''}`}
                    onClick={() => toggleRepublishPlatform(plat.id)}
                  >
                    <span className={`fb-check ${checked ? 'checked' : ''}`}>
                      {checked && <Check size={11} strokeWidth={3} />}
                    </span>
                    <span className="fb-group-name">{plat.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setRepublishTarget(null)}>
                Vazgeç
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={republishPlatforms.length === 0 || busyId === republishTarget.id}
                onClick={confirmRepublish}
              >
                Paylaş
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
