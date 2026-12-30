import React, { useState } from 'react';
import { Trash2, Send, ExternalLink, Home, FlaskConical, Radio } from 'lucide-react';
import { formatPrice } from '../utils/captionGenerator.js';
import { CHANNEL_META } from './ListingStudio.jsx';

function statusBadge(status) {
  if (!status) return { cls: 'badge-muted', text: 'Bekliyor' };
  if (status === 'published') return { cls: 'badge-success', text: 'Yayında' };
  if (status === 'simulated') return { cls: 'badge-sim', text: 'Test OK' };
  if (status === 'ready_for_review') return { cls: 'badge-warn', text: 'Onay' };
  if (status === 'needs_login') return { cls: 'badge-warn', text: 'Giriş' };
  return { cls: 'badge-danger', text: 'Hata' };
}

export default function PortfolioView({ listings, onDeleted, onRepublish, notify }) {
  const [busyId, setBusyId] = useState(null);
  const [quickMode, setQuickMode] = useState('simulation');

  async function handleDelete(id) {
    if (!window.confirm('Bu ilanı portföyden silmek istediğinize emin misiniz?')) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/listings/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('İlan silinemedi.');
      onDeleted(id);
      notify('İlan silindi ve XML feed güncellendi.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleQuickPublish(listing) {
    setBusyId(listing.id);
    try {
      const res = await fetch(`/api/listings/${listing.id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channels: CHANNEL_META.map((c) => c.id),
          mode: quickMode,
          autoSubmit: true
        })
      });
      const job = await res.json();
      if (!res.ok) throw new Error(job.error || 'Yayın başlatılamadı.');
      onRepublish(job);
      notify('Tekrar yayın görevi başlatıldı.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-eyebrow">Kayıtlı İlanlar</div>
          <h1 className="page-title">Portföy</h1>
          <p className="page-desc">
            Kaydedilen tüm ilanlar canlı 101evler XML feed&apos;inde otomatik olarak güncel tutulur.
          </p>
        </div>

        <div className="row-gap">
          <div className="mode-switch" style={{ width: 210 }}>
            <button
              type="button"
              className={`mode-btn ${quickMode === 'simulation' ? 'active-sim' : ''}`}
              onClick={() => setQuickMode('simulation')}
            >
              <FlaskConical size={13} /> Test
            </button>
            <button
              type="button"
              className={`mode-btn ${quickMode === 'live' ? 'active-live' : ''}`}
              onClick={() => setQuickMode('live')}
            >
              <Radio size={13} /> Canlı
            </button>
          </div>
          <a href="/api/feeds/101evler.xml" target="_blank" rel="noreferrer" className="btn btn-sm">
            <ExternalLink size={13} /> XML Feed
          </a>
        </div>
      </div>

      {listings.length === 0 ? (
        <div className="card empty-state">
          <Home size={34} strokeWidth={1.5} color="var(--text-dim)" />
          <h3>Henüz kayıtlı ilan yok</h3>
          <p>Yeni İlan sekmesinden ilk portföyünüzü ekleyip tüm kanallara dağıtabilirsiniz.</p>
        </div>
      ) : (
        <div className="portfolio-grid">
          {listings.map((item) => {
            const cover =
              item.images?.find((img) => img.isCover && !img.isSocialCard) ||
              item.images?.find((img) => !img.isSocialCard) ||
              item.images?.[0];
            return (
              <div key={item.id} className="listing-card">
                <div className="listing-cover">
                  {cover ? (
                    <img src={cover.url} alt={item.title} />
                  ) : (
                    <Home size={32} strokeWidth={1.5} color="var(--text-dim)" />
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

                  <div className="row-gap" style={{ gap: 5, marginTop: 4 }}>
                    {CHANNEL_META.map((ch) => {
                      const info = statusBadge(item.channelStatus?.[ch.id]?.status);
                      return (
                        <span
                          key={ch.id}
                          className={`badge ${info.cls}`}
                          style={{ fontSize: 10.5 }}
                          title={item.channelStatus?.[ch.id]?.summary || ch.label}
                        >
                          {ch.shortLabel}: {info.text}
                        </span>
                      );
                    })}
                  </div>

                  <div className="listing-footer">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyId === item.id}
                      onClick={() => handleQuickPublish(item)}
                    >
                      <Send size={13} /> Tekrar Paylaş
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busyId === item.id}
                      onClick={() => handleDelete(item.id)}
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
    </div>
  );
}
