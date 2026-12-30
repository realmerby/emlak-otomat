import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  ExternalLink,
  Clock,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { collapseJobChannelsForUser } from './channelHelpers.js';

function renderBadge(status) {
  switch (status) {
    case 'published':
    case 'simulated':
      return (
        <span className="badge badge-success">
          <CheckCircle2 size={12} /> Yayında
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
          <Loader2 size={12} className="spin" /> Devam Ediyor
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

export default function UserPublishCenter({ jobs, activeJobId, onSelectJob, onJobUpdated }) {
  const [liveJob, setLiveJob] = useState(null);
  const [expandedLogs, setExpandedLogs] = useState({});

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
        // ignore
      }
    };
    es.onerror = () => es.close();
    return () => es.close();
  }, [selectedJob?.id]);

  function toggleLog(key) {
    setExpandedLogs((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const collapsedSelectedChannels = collapseJobChannelsForUser(selectedJob);

  return (
    <div className="user-page">
      <div className="user-page-header">
        <h1 className="wizard-title" style={{ marginBottom: 0 }}>Yayın Merkezi</h1>
        <span className="wizard-meta tabular">{jobs.length} işlem</span>
      </div>

      {jobs.length === 0 ? (
        <div className="wizard-empty">
          <Activity size={30} strokeWidth={1.5} color="var(--text-dim)" />
          <p>Henüz paylaşım yapılmadı.</p>
        </div>
      ) : (
        <div className="jobs-layout">
          <aside className="jobs-rail">
            <div className="job-list">
              {jobs.map((job) => {
                const count = collapseJobChannelsForUser(job).length;
                return (
                  <button
                    key={job.id}
                    type="button"
                    className={`job-item ${selectedJob?.id === job.id ? 'active' : ''}`}
                    onClick={() => onSelectJob(job.id)}
                  >
                    <div className="row-between" style={{ marginBottom: 5 }}>
                      <span className="tabular" style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                        {new Date(job.createdAt).toLocaleString('tr-TR')}
                      </span>
                      {renderBadge(job.status)}
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text)' }}>
                      {job.listingTitle}
                    </div>
                    <div className="tabular" style={{ fontSize: 11.5, color: 'var(--text-dim)', marginTop: 2 }}>
                      {count} platform
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {selectedJob && (
            <div className="job-stage">
              <div className="job-stage-head">
                <div>
                  <h2 style={{ margin: 0, fontSize: 19, fontWeight: 600, letterSpacing: '-0.02em' }}>
                    {selectedJob.listingTitle}
                  </h2>
                  <div className="tabular" style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 4 }}>
                    {new Date(selectedJob.createdAt).toLocaleString('tr-TR')}
                  </div>
                </div>
                {renderBadge(selectedJob.status)}
              </div>

              {collapsedSelectedChannels.map((ch) => {
                const logKey = `${selectedJob.id}-${ch.id}`;
                const isOpen =
                  expandedLogs[logKey] !== undefined
                    ? expandedLogs[logKey]
                    : ch.status === 'running' || ch.status === 'error';

                return (
                  <section key={ch.id} className="job-channel-block">
                    <div className="section-bar" style={{ marginBottom: isOpen ? 10 : 0 }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14.5, color: 'var(--text)' }}>
                          {ch.label}
                        </div>
                        {ch.summary && (
                          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                            {ch.summary}
                          </div>
                        )}
                      </div>
                      <div className="row-gap">
                        {ch.externalUrl && (
                          <a
                            href={ch.externalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-sm"
                          >
                            <ExternalLink size={12} /> Aç
                          </a>
                        )}
                        {renderBadge(ch.status)}
                        {ch.steps.length > 0 && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => toggleLog(logKey)}
                          >
                            Detay {isOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                          </button>
                        )}
                      </div>
                    </div>

                    {isOpen && ch.steps.length > 0 && (
                      <div className="terminal">
                        {ch.steps.map((step, idx) => (
                          <div key={idx} className={`log-${step.level || 'info'}`}>
                            <span className="log-time">[{step.time}]</span>
                            {step.message}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
