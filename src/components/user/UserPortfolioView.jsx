import React, { useEffect, useState } from 'react';
import { Trash2, Send, Home, Check, MoreHorizontal } from 'lucide-react';
import { formatPrice } from '../../utils/captionGenerator.js';
import {
  USER_PLATFORMS,
  collapseListingStatusesForUser,
  expandPlatformsToBackendChannels
} from './channelHelpers.js';

function statusMeta(status) {
  if (status === 'published') return { cls: 'state-text-live', text: 'Yayında' };
  if (status === 'simulated') return { cls: 'state-text-live', text: 'Tamamlandı' };
  if (status === 'ready_for_review') return { cls: 'state-text-warn', text: 'Onay Bekliyor' };
  if (status === 'needs_login') return { cls: 'state-text-warn', text: 'Giriş Gerekli' };
  return { cls: 'state-text-error', text: 'Hata' };
}

export default function UserPortfolioView({ listings, onDeleted, onRepublish, notify }) {
  const [busyId, setBusyId] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [republishTarget, setRepublishTarget] = useState(null);
  const [republishPlatforms, setRepublishPlatforms] = useState(['101evler', 'instagram']);

  useEffect(() => {
    if (!openMenuId) return undefined;
    const handleOutsideClick = () => setOpenMenuId(null);
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, [openMenuId]);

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
    <div className="user-page-shell">
      <div className="user-page-top">
        <h1 className="user-page-title">Portföy</h1>
        <span className="wizard-meta tabular">{listings.length} ilan</span>
      </div>

      {listings.length === 0 ? (
        <div className="wizard-empty">
          <Home size={30} strokeWidth={1.5} color="var(--text-dim)" />
          <p>Henüz kayıtlı ilan yok.</p>
        </div>
      ) : (
        <div className="portfolio-grid user-portfolio-grid">
          {listings.map((item) => {
            const cover =
              item.images?.find((img) => img.isCover && !img.isSocialCard) ||
              item.images?.find((img) => !img.isSocialCard) ||
              item.images?.[0];
            const statuses = collapseListingStatusesForUser(item.channelStatus);
            const menuOpen = openMenuId === item.id;

            return (
              <div key={item.id} className="listing-card user-listing-card">
                <div className="listing-cover user-listing-cover">
                  {cover ? (
                    <img src={cover.url} alt={item.title} />
                  ) : (
                    <Home size={28} strokeWidth={1.5} color="var(--text-dim)" />
                  )}
                  <span className="listing-cover-tag">{item.transactionType}</span>
                </div>

                <div className="listing-body user-listing-body">
                  <div className="listing-price">{formatPrice(item.price, item.currency)}</div>
                  <h3 className="listing-title user-listing-title">{item.title}</h3>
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
                    <div className="portfolio-status-plain">
                      {statuses.map((st) => {
                        const meta = statusMeta(st.status);
                        return (
                          <span key={st.id} className="portfolio-status-entry">
                            <span className="portfolio-status-platform">{st.label}</span>{' '}
                            <span className={meta.cls}>{meta.text}</span>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div className="user-listing-footer">
                    <div
                      className="card-menu-anchor"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="card-dots-btn"
                        aria-label="İlan işlemleri"
                        aria-expanded={menuOpen}
                        disabled={busyId === item.id}
                        onClick={() => setOpenMenuId(menuOpen ? null : item.id)}
                      >
                        <MoreHorizontal size={17} strokeWidth={1.9} />
                      </button>

                      {menuOpen && (
                        <div className="card-popover-menu" role="menu">
                          <button
                            type="button"
                            className="card-popover-item"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              setRepublishTarget(item);
                              setRepublishPlatforms(['101evler', 'instagram']);
                            }}
                          >
                            <Send size={13} /> Tekrar Paylaş
                          </button>
                          <button
                            type="button"
                            className="card-popover-item danger"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              setDeleteTarget(item);
                            }}
                          >
                            <Trash2 size={13} /> Sil
                          </button>
                        </div>
                      )}
                    </div>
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
