import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { fileURLToPath } from 'node:url';
import {
  UPLOADS_DIR,
  ensureDirectories,
  getSettings,
  updateSettings,
  mergeSyncedFacebookGroups,
  getFacebookSafetyStats,
  getListings,
  getListingById,
  addListing,
  deleteListing,
  getJobs,
  getJobById
} from './store.js';
import { build101EvlerXml } from './xmlFeed.js';
import { openLoginWindow } from './connectors/browserSession.js';
import { syncFacebookJoinedGroups } from './connectors/facebookGroups.js';
import { startPublishJob, subscribeJob } from './publisher.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

ensureDirectories();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
    const unique = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${safeExt}`;
    cb(null, unique);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 12
  }
});

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  // Static uploads
  app.use('/uploads', express.static(UPLOADS_DIR));

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'EmlakOtomat API',
      listingsCount: getListings().length,
      jobsCount: getJobs().length,
      timestamp: new Date().toISOString()
    });
  });

  // Settings
  app.get('/api/settings', (_req, res) => {
    res.json(getSettings());
  });

  app.put('/api/settings', (req, res) => {
    const updated = updateSettings(req.body || {});
    res.json(updated);
  });

  // Open persistent Chrome login window
  app.post('/api/integrations/browser/login', async (req, res) => {
    const target = req.body?.target;
    try {
      if (target === 'facebook') {
        const result = await openLoginWindow('https://www.facebook.com/', 'Facebook');
        return res.json(result);
      }
      if (target === 'instagram') {
        const result = await openLoginWindow('https://www.instagram.com/', 'Instagram');
        return res.json(result);
      }
      if (target === '101evler') {
        const result = await openLoginWindow('https://www.101evler.com/', '101evler');
        return res.json(result);
      }
      return res
        .status(400)
        .json({ ok: false, message: 'Geçersiz oturum hedefi (facebook, instagram veya 101evler olmalı).' });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        message: `Chrome penceresi açılamadı: ${err.message}`
      });
    }
  });

  // Sync user's joined Facebook groups via persistent Chrome session
  app.post('/api/integrations/facebook/groups/sync', async (_req, res) => {
    try {
      const result = await syncFacebookJoinedGroups();
      if (!result.ok) {
        return res.json(result);
      }
      const merged = mergeSyncedFacebookGroups(result.groups);
      return res.json({
        ok: true,
        needsLogin: false,
        message: `${result.groups.length} Facebook grubu bulundu (${merged.addedCount} yeni eklendi, toplam ${merged.totalCount} grup).`,
        groups: merged.groups,
        addedCount: merged.addedCount,
        totalCount: merged.totalCount,
        settings: merged.settings
      });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        needsLogin: false,
        message: `Facebook grupları çekilemedi: ${err.message}`
      });
    }
  });

  // Facebook anti-ban safety stats (last 1h / 24h post counts)
  app.get('/api/integrations/facebook/safety-stats', (_req, res) => {
    res.json(getFacebookSafetyStats());
  });

  // Listings
  app.get('/api/listings', (_req, res) => {
    res.json(getListings());
  });

  app.post('/api/listings', upload.array('images', 12), (req, res) => {
    try {
      let payload = {};
      if (typeof req.body?.payload === 'string') {
        payload = JSON.parse(req.body.payload);
      } else {
        payload = req.body || {};
      }

      if (!String(payload.title || '').trim()) {
        return res.status(400).json({ error: 'İlan başlığı zorunludur.' });
      }

      const files = Array.isArray(req.files) ? req.files : [];
      const coverIndex = Number(payload.coverIndex) || 0;
      const socialCardIndex = Number.isFinite(Number(payload.socialCardIndex))
        ? Number(payload.socialCardIndex)
        : -1;

      const images = files.map((file, idx) => ({
        filename: file.filename,
        url: `/uploads/${file.filename}`,
        isCover: idx === coverIndex,
        isSocialCard: idx === socialCardIndex
      }));

      const listing = addListing({
        ...payload,
        images
      });

      return res.status(201).json(listing);
    } catch (err) {
      return res.status(400).json({ error: `İlan kaydedilemedi: ${err.message}` });
    }
  });

  app.delete('/api/listings/:id', (req, res) => {
    const removed = deleteListing(req.params.id);
    if (!removed) {
      return res.status(404).json({ error: 'İlan bulunamadı.' });
    }
    return res.json({ ok: true, id: removed.id });
  });

  // Publish job trigger
  app.post('/api/listings/:id/publish', (req, res) => {
    const listing = getListingById(req.params.id);
    if (!listing) {
      return res.status(404).json({ error: 'İlan bulunamadı.' });
    }

    const {
      channels,
      mode = 'simulation',
      autoSubmit = true,
      facebookGroupIds = null,
      varyFacebookText = true,
      facebookGroupCaptions = null,
      facebookMarketplaceCaption = '',
      facebookFeedCaption = '',
      facebookSafetyProfile = null,
      facebookUniqueImageHash = null
    } = req.body || {};
    const job = startPublishJob({
      listing,
      channels,
      mode,
      autoSubmit,
      facebookGroupIds,
      varyFacebookText,
      facebookGroupCaptions,
      facebookMarketplaceCaption,
      facebookFeedCaption,
      facebookSafetyProfile,
      facebookUniqueImageHash
    });
    return res.status(202).json(job);
  });

  // Jobs
  app.get('/api/jobs', (_req, res) => {
    res.json(getJobs());
  });

  app.get('/api/jobs/:id', (req, res) => {
    const job = getJobById(req.params.id);
    if (!job) {
      return res.status(404).json({ error: 'Yayın görevi bulunamadı.' });
    }
    res.json(job);
  });

  app.get('/api/jobs/:id/stream', (req, res) => {
    subscribeJob(req.params.id, res);
  });

  // Live 101evler XML feed
  app.get('/api/feeds/101evler.xml', (_req, res) => {
    const xml = build101EvlerXml(getListings(), getSettings());
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  // Serve built frontend in production
  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        return next();
      }
      return res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  // JSON error handler for malformed JSON / multer upload limit errors
  app.use((err, _req, res, _next) => {
    const status = Number(err?.status || err?.statusCode) || 400;
    return res.status(status).json({
      error: err?.message || 'İstek işlenirken hata oluştu.'
    });
  });

  return app;
}

// Start server when executed directly
const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const PORT = Number(process.env.PORT) || 3456;
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`EmlakOtomat sunucusu çalışıyor: http://localhost:${PORT}`);
    console.log(`101evler canlı XML feed: http://localhost:${PORT}/api/feeds/101evler.xml`);
  });
}
