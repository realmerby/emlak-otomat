import React, { useCallback, useEffect, useState } from 'react';
import { Building2, PlusCircle, LayoutGrid, Activity, Settings, ArrowUpRight, Sun, Moon, ArrowLeft } from 'lucide-react';
import ListingStudio from '../components/ListingStudio.jsx';
import PortfolioView from '../components/PortfolioView.jsx';
import PublishCenter from '../components/PublishCenter.jsx';
import IntegrationsView from '../components/IntegrationsView.jsx';

const DEFAULT_SETTINGS = {
  agencyName: 'Kıbrıs Vizyon Emlak',
  agentName: '',
  phone: '+90 533 000 00 00',
  publicBaseUrl: 'http://localhost:3456',
  evler101PostUrl: 'https://www.101evler.com/hesabim/ilan-ver/adim1',
  groupDelaySeconds: 15,
  facebookSafetyProfile: 'safe',
  facebookMaxDailyPosts: 20,
  facebookDuplicateCooldownHours: 24,
  facebookFeedMaxDailyPosts: 3,
  facebookUniqueImageHash: true,
  facebookGroups: []
};

export default function TestPanelApp() {
  const [tab, setTab] = useState('studio');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [listings, setListings] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [activeJobId, setActiveJobId] = useState(null);
  const [online, setOnline] = useState(true);
  const [toast, setToast] = useState(null);
  const [theme, setTheme] = useState(() => {
    try {
      return document.documentElement.dataset.theme || localStorage.getItem('emlakotomat-theme') || 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('emlakotomat-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const notify = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4200);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [hRes, sRes, lRes, jRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/settings'),
        fetch('/api/listings'),
        fetch('/api/jobs')
      ]);
      setOnline(hRes.ok);
      if (sRes.ok) setSettings(await sRes.json());
      if (lRes.ok) setListings(await lRes.json());
      if (jRes.ok) setJobs(await jRes.json());
    } catch {
      setOnline(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  function handlePublished(savedListing, job) {
    setListings((prev) => [savedListing, ...prev]);
    setJobs((prev) => [job, ...prev]);
    setActiveJobId(job.id);
    setTab('jobs');
  }

  function handleRepublish(job) {
    setJobs((prev) => [job, ...prev]);
    setActiveJobId(job.id);
    setTab('jobs');
  }

  function handleJobUpdated(updatedJob) {
    setJobs((prev) => {
      const exists = prev.some((j) => j.id === updatedJob.id);
      if (!exists) return [updatedJob, ...prev];
      return prev.map((j) => (j.id === updatedJob.id ? updatedJob : j));
    });
    if (updatedJob.status !== 'running') {
      fetch('/api/listings')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) setListings(data);
        })
        .catch(() => {});
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Building2 size={18} strokeWidth={1.8} />
          </div>
          <div>
            <div className="brand-name">EmlakOtomat</div>
            <div className="brand-sub">Test &amp; Geliştirici Paneli</div>
          </div>
        </div>

        <div>
          <div className="nav-section-label">Test Paneli</div>
          <nav className="nav-list">
            <button
              type="button"
              className={`nav-btn ${tab === 'studio' ? 'active' : ''}`}
              onClick={() => setTab('studio')}
            >
              <PlusCircle size={16} strokeWidth={1.8} />
              Yeni İlan &amp; Yayın
            </button>

            <button
              type="button"
              className={`nav-btn ${tab === 'portfolio' ? 'active' : ''}`}
              onClick={() => setTab('portfolio')}
            >
              <LayoutGrid size={16} strokeWidth={1.8} />
              Portföy
              <span className="nav-badge">{listings.length}</span>
            </button>

            <button
              type="button"
              className={`nav-btn ${tab === 'jobs' ? 'active' : ''}`}
              onClick={() => setTab('jobs')}
            >
              <Activity size={16} strokeWidth={1.8} />
              Yayın Merkezi
              <span className="nav-badge">{jobs.length}</span>
            </button>

            <button
              type="button"
              className={`nav-btn ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => setTab('settings')}
            >
              <Settings size={16} strokeWidth={1.8} />
              Entegrasyonlar
            </button>
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="theme-switch" role="group" aria-label="Tema seçimi">
            <button
              type="button"
              className={`theme-btn ${theme === 'light' ? 'active' : ''}`}
              aria-pressed={theme === 'light'}
              onClick={() => setTheme('light')}
            >
              <Sun size={13} strokeWidth={1.9} />
              <span>Açık</span>
            </button>
            <button
              type="button"
              className={`theme-btn ${theme === 'dark' ? 'active' : ''}`}
              aria-pressed={theme === 'dark'}
              onClick={() => setTheme('dark')}
            >
              <Moon size={13} strokeWidth={1.9} />
              <span>Koyu</span>
            </button>
          </div>
          <div className="status-row">
            <span className={`status-dot ${online ? '' : 'offline'}`} />
            <span>{online ? 'Sunucu Bağlı' : 'Bağlantı Yok'}</span>
          </div>
          <div className="sidebar-agency">{settings.agencyName || 'Ofis tanımlanmadı'}</div>
          <a href="/api/feeds/101evler.xml" target="_blank" rel="noreferrer" className="sidebar-xml-link">
            <span>101evler XML Feed</span>
            <ArrowUpRight size={13} />
          </a>
          <a href="/" className="sidebar-xml-link">
            <span>Son Kullanıcı Arayüzü</span>
            <ArrowLeft size={13} />
          </a>
        </div>
      </aside>

      <main className="main-content">
        {tab === 'studio' && (
          <ListingStudio
            settings={settings}
            onSettingsUpdated={setSettings}
            onPublished={handlePublished}
            notify={notify}
          />
        )}

        {tab === 'portfolio' && (
          <PortfolioView
            listings={listings}
            onDeleted={(id) => setListings((prev) => prev.filter((l) => l.id !== id))}
            onRepublish={handleRepublish}
            notify={notify}
          />
        )}

        {tab === 'jobs' && (
          <PublishCenter
            jobs={jobs}
            activeJobId={activeJobId}
            onSelectJob={setActiveJobId}
            onJobUpdated={handleJobUpdated}
          />
        )}

        {tab === 'settings' && (
          <IntegrationsView
            settings={settings}
            onSaved={setSettings}
            notify={notify}
          />
        )}
      </main>

      {toast && (
        <div className={`toast ${toast.type === 'error' ? 'error' : ''}`}>
          {toast.message}
        </div>
      )}
    </div>
  );
}
