import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  ExternalLink,
  Clock
} from 'lucide-react';
import { CHANNEL_META } from './ListingStudio.jsx';

function renderBadge(status) {
  switch (status) {
    case 'published':
      return (
        <span className="badge badge-success">
          <CheckCircle2 size={12} /> Yayında
        </span>
      );
    case 'simulated':
      return (
        <span className="badge badge-sim">
          <CheckCircle2 size={12} /> Test OK
        </span>
      );
    case 'ready_for_review':
      return (
        <span className="badge badge-warn">
          <AlertTriangle size={12} /> Onay Bekliyor
        </span>
      );
    case 'needs_login':
      return (
        <span className="badge badge-warn">
          <AlertTriangle size={12} /> Giriş Gerekli
        </span>
      );
    case 'running':
      return (
        <span className="badge badge-sim">
          <Loader2 size={12} className="spin" /> Çalışıyor
        </span>
      );
    case 'error':
    case 'failed':
      return (
        <span className="badge badge-danger">
          <XCircle size={12} /> Hata
        </span>
      );
    case 'completed':
      return (
        <span className="badge badge-success">
          <CheckCircle2 size={12} /> Tamamlandı
        </span>
      );
    case 'partial':
      return (
        <span className="badge badge-warn">
          <AlertTriangle size={12} /> Kısmi
        </span>
      );
    default:
      return (
        <span className="badge badge-muted">
          <Clock size={12} /> Bekliyor
        </span>
      );
  }
}

export default function PublishCenter({ jobs, activeJobId, onSelectJob, onJobUpdated }) {
  const [liveJob, setLiveJob] = useState(null);

  const selectedJob =
    liveJob?.id === activeJobId ? liveJob : jobs.find((j) => j.id === activeJobId) || jobs[0] || null;

  useEffect(() => {
    const id = selectedJob?.id;
    if (!id) return;

    const existing = jobs.find((j) => j.id === id);
    if (existing) setLiveJob(existing);

    if (existing && existing.status !== 'running') {
      return;
    }

    const es = new EventSource(`/api/jobs/${id}/stream`);
    es.onmessage = (event) => {
      try {
        const updated = JSON.parse(event.data);
        setLiveJob(updated);
        onJobUpdated(updated);
        if (updated.status !== 'running') {
          es.close();
        }
      } catch {
        // ignore parse error
      }
    };
    es.onerror = () => {
      es.close();
    };
    return () => es.close();
  }, [selectedJob?.id]);

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-eyebrow">İşlem Takibi</div>
          <h1 className="page-title">Yayın Merkezi</h1>
          <p className="page-desc">
            Her platformdaki yükleme, form eşleştirme ve güvenlik adımlarını canlı olarak izleyin.
          </p>
        </div>
      </div>

      {jobs.length === 0 ? (
        <div className="card empty-state">
          <Activity size={34} strokeWidth={1.5} color="var(--text-dim)" />
          <h3>Henüz yayın görevi çalıştırılmadı</h3>
          <p>Yeni İlan sekmesinden bir ilan kaydedip paylaşımı başlattığınızda kayıtlar burada görünür.</p>
        </div>
      ) : (
        <div className="jobs-layout">
          <div className="card" style={{ padding: 14 }}>
            <div className="card-header" style={{ padding: '4px 4px 0', marginBottom: 10 }}>
              <h2 className="card-title">Görev Geçmişi</h2>
              <span className="badge badge-muted tabular">{jobs.length}</span>
            </div>
            <div className="job-list">
              {jobs.map((job) => (
                <button
                  key={job.id}
                  type="button"
                  className={`job-item ${selectedJob?.id === job.id ? 'active' : ''}`}
                  onClick={() => onSelectJob(job.id)}
                >
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <span className={`badge ${job.mode === 'live' ? 'badge-accent' : 'badge-muted'}`} style={{ fontSize: 10 }}>
                      {job.mode === 'live' ? 'CANLI' : 'TEST'}
                    </span>
                    {renderBadge(job.status)}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 3, color: 'var(--text)' }}>
                    {job.listingTitle}
                  </div>
                  <div className="tabular" style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>
                    {new Date(job.createdAt).toLocaleString('tr-TR')} · {job.channels.length} kanal
                  </div>
                </button>
              ))}
            </div>
          </div>

          {selectedJob && (
            <div className="stack">
              <div className="card">
                <div className="row-between" style={{ flexWrap: 'wrap' }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, letterSpacing: '-0.02em' }}>
                      {selectedJob.listingTitle}
                    </h2>
                    <div className="tabular" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      <span className="mono">{selectedJob.id}</span> ·{' '}
                      {selectedJob.mode === 'live' ? 'Canlı Yayın' : 'Test / Simülasyon'} ·{' '}
                      {selectedJob.autoSubmit ? 'Tam Otomatik' : 'Onay Modu'}
                    </div>
                  </div>
                  {renderBadge(selectedJob.status)}
                </div>
              </div>

              {selectedJob.channels.map((chId) => {
                const meta = CHANNEL_META.find((c) => c.id === chId) || { label: chId };
                const res = selectedJob.results?.[chId] || { status: 'pending', summary: '', steps: [] };
                return (
                  <div key={chId} className="card">
                    <div className="card-header" style={{ marginBottom: 12 }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text)' }}>{meta.label}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                          {res.summary}
                        </div>
                      </div>
                      <div className="row-gap">
                        {res.externalUrl && (
                          <a href={res.externalUrl} target="_blank" rel="noreferrer" className="btn btn-sm">
                            <ExternalLink size={12} /> Aç
                          </a>
                        )}
                        {renderBadge(res.status)}
                      </div>
                    </div>

                    <div className="terminal">
                      {(res.steps || []).length === 0 ? (
                        <div className="log-info">Başlatılması bekleniyor...</div>
                      ) : (
                        res.steps.map((step, idx) => (
                          <div key={idx} className={`log-${step.level || 'info'}`}>
                            <span className="log-time">[{step.time}]</span>
                            {step.message}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
