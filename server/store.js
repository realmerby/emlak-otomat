import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const CHROME_PROFILE_DIR = path.join(DATA_DIR, 'chrome-profile');
export const DB_PATH = path.join(DATA_DIR, 'db.json');

export function ensureDirectories() {
  for (const dir of [DATA_DIR, UPLOADS_DIR, CHROME_PROFILE_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

export function createDefaultState() {
  return {
    settings: {
      agencyName: 'Kıbrıs Vizyon Emlak',
      agentName: '',
      phone: '+90 533 000 00 00',
      publicBaseUrl: 'http://localhost:3456',
      metaAccessToken: '',
      instagramAccountId: '',
      facebookPageId: '',
      evler101PostUrl: 'https://www.101evler.com/hesabim/ilan-ver/adim1',
      groupDelaySeconds: 15,
      facebookSafetyProfile: 'safe',
      facebookMaxDailyPosts: 20,
      facebookDuplicateCooldownHours: 24,
      facebookUniqueImageHash: true,
      facebookGroups: [
        {
          id: 'grp-sample-1',
          name: 'Girne Satılık & Kiralık Emlak (Örnek)',
          url: 'https://www.facebook.com/groups/ornek-girne-emlak',
          enabled: false
        },
        {
          id: 'grp-sample-2',
          name: 'KKTC Emlak İlanları (Örnek)',
          url: 'https://www.facebook.com/groups/ornek-kktc-emlak',
          enabled: false
        }
      ]
    },
    listings: [],
    jobs: [],
    facebookPostHistory: []
  };
}

let stateCache = null;

function persist(state) {
  ensureDirectories();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function loadState() {
  if (stateCache) return stateCache;
  ensureDirectories();
  if (!fs.existsSync(DB_PATH)) {
    stateCache = createDefaultState();
    persist(stateCache);
    return stateCache;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    const defaults = createDefaultState();
    stateCache = {
      settings: {
        ...defaults.settings,
        ...(parsed.settings || {}),
        facebookGroups: Array.isArray(parsed.settings?.facebookGroups)
          ? parsed.settings.facebookGroups
          : defaults.settings.facebookGroups
      },
      listings: Array.isArray(parsed.listings) ? parsed.listings : [],
      jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
      facebookPostHistory: Array.isArray(parsed.facebookPostHistory) ? parsed.facebookPostHistory : []
    };
  } catch {
    stateCache = createDefaultState();
    persist(stateCache);
  }
  return stateCache;
}

export function saveState() {
  if (!stateCache) return;
  persist(stateCache);
}

export function getSettings() {
  return loadState().settings;
}

export function updateSettings(partial = {}) {
  const state = loadState();
  const next = { ...state.settings };

  if (typeof partial.agencyName === 'string') next.agencyName = partial.agencyName.trim();
  if (typeof partial.agentName === 'string') next.agentName = partial.agentName.trim();
  if (typeof partial.phone === 'string') next.phone = partial.phone.trim();
  if (typeof partial.publicBaseUrl === 'string') {
    next.publicBaseUrl = partial.publicBaseUrl.trim().replace(/\/+$/, '') || 'http://localhost:3456';
  }
  if (typeof partial.metaAccessToken === 'string') next.metaAccessToken = partial.metaAccessToken.trim();
  if (typeof partial.instagramAccountId === 'string') next.instagramAccountId = partial.instagramAccountId.trim();
  if (typeof partial.facebookPageId === 'string') next.facebookPageId = partial.facebookPageId.trim();
  if (typeof partial.evler101PostUrl === 'string') {
    next.evler101PostUrl = partial.evler101PostUrl.trim() || 'https://www.101evler.com/hesabim/ilan-ver/adim1';
  }
  if (partial.groupDelaySeconds !== undefined) {
    const parsed = Number(partial.groupDelaySeconds);
    next.groupDelaySeconds = Number.isFinite(parsed) ? Math.max(5, Math.min(300, Math.round(parsed))) : 15;
  }
  if (['safe', 'balanced', 'fast'].includes(partial.facebookSafetyProfile)) {
    next.facebookSafetyProfile = partial.facebookSafetyProfile;
  }
  if (partial.facebookMaxDailyPosts !== undefined) {
    const parsed = Number(partial.facebookMaxDailyPosts);
    next.facebookMaxDailyPosts = Number.isFinite(parsed) ? Math.max(1, Math.min(100, Math.round(parsed))) : 20;
  }
  if (partial.facebookDuplicateCooldownHours !== undefined) {
    const parsed = Number(partial.facebookDuplicateCooldownHours);
    next.facebookDuplicateCooldownHours = Number.isFinite(parsed) ? Math.max(0, Math.min(168, Math.round(parsed))) : 24;
  }
  if (typeof partial.facebookUniqueImageHash === 'boolean') {
    next.facebookUniqueImageHash = partial.facebookUniqueImageHash;
  }
  if (Array.isArray(partial.facebookGroups)) {
    next.facebookGroups = partial.facebookGroups
      .filter((g) => g && typeof g === 'object')
      .map((g) => ({
        id: g.id || `grp-${crypto.randomUUID().slice(0, 8)}`,
        name: String(g.name || 'Facebook Grubu').trim(),
        url: String(g.url || '').trim(),
        enabled: Boolean(g.enabled),
        source: g.source || 'manual'
      }));
  }

  state.settings = next;
  saveState();
  return state.settings;
}

export function normalizeFacebookGroupUrl(url) {
  try {
    const parsed = new URL(String(url || '').trim());
    const match = parsed.pathname.match(/\/groups\/([^/?#]+)/i);
    if (!match) return String(url || '').trim().replace(/\/+$/, '');
    return `https://www.facebook.com/groups/${match[1]}/`;
  } catch {
    return String(url || '').trim();
  }
}

export function mergeSyncedFacebookGroups(syncedGroups = []) {
  const state = loadState();
  const existing = (state.settings.facebookGroups || []).filter(
    (g) => g && g.url && !g.url.includes('ornek-')
  );

  const byKey = new Map();
  for (const g of existing) {
    const norm = normalizeFacebookGroupUrl(g.url).toLowerCase();
    byKey.set(norm, { ...g, url: normalizeFacebookGroupUrl(g.url) });
  }

  let addedCount = 0;
  let updatedCount = 0;

  for (const item of syncedGroups) {
    const normUrl = normalizeFacebookGroupUrl(item.url);
    const key = normUrl.toLowerCase();
    if (!key.includes('/groups/')) continue;

    if (byKey.has(key)) {
      const prev = byKey.get(key);
      if (item.name && item.name !== prev.name) {
        prev.name = item.name;
        updatedCount++;
      }
      prev.source = 'synced';
    } else {
      byKey.set(key, {
        id: `grp-${crypto.randomUUID().slice(0, 8)}`,
        name: String(item.name || 'Facebook Grubu').trim(),
        url: normUrl,
        enabled: false,
        source: 'synced'
      });
      addedCount++;
    }
  }

  state.settings.facebookGroups = Array.from(byKey.values());
  saveState();
  return {
    settings: state.settings,
    groups: state.settings.facebookGroups,
    addedCount,
    updatedCount,
    totalCount: state.settings.facebookGroups.length
  };
}

export function getListings() {
  return loadState().listings;
}

export function getListingById(id) {
  return loadState().listings.find((item) => item.id === id) || null;
}

export function addListing(listingData) {
  const state = loadState();
  const now = new Date().toISOString();
  const allowedTx = ['Satılık', 'Kiralık', 'Günlük Kiralık'];
  const allowedCurrencies = ['£', '€', '$', '₺', 'GBP', 'EUR', 'USD', 'TRY'];
  const listing = {
    id: `lst-${crypto.randomUUID().slice(0, 8)}`,
    title: String(listingData.title || '').trim(),
    transactionType: allowedTx.includes(listingData.transactionType)
      ? listingData.transactionType
      : 'Satılık',
    mainCategory: String(listingData.mainCategory || 'Konut').trim(),
    propertyType: String(listingData.propertyType || 'Daire').trim(),
    price: Number(listingData.price) || 0,
    currency: allowedCurrencies.includes(listingData.currency) ? listingData.currency : '£',
    siteFee: Number(listingData.siteFee) || 0,
    siteFeeCurrency: allowedCurrencies.includes(listingData.siteFeeCurrency)
      ? listingData.siteFeeCurrency
      : '£',
    priceFreq: String(listingData.priceFreq || '').trim(),
    payInterval: String(listingData.payInterval || '').trim(),
    refNo: String(listingData.refNo || '').trim(),
    swap: listingData.swap === 'Evet' ? 'Evet' : 'Hayır',
    propertyStatus: ['P', 'U', 'S', 'D'].includes(listingData.propertyStatus)
      ? listingData.propertyStatus
      : 'P',
    inResidence: listingData.inResidence === 'Evet' ? 'Evet' : 'Hayır',
    locationVisible: listingData.locationVisible !== false,
    rooms: String(listingData.rooms || '').trim(),
    areaSqm: Number(listingData.areaSqm) || 0,
    landSizeSqm: Number(listingData.landSizeSqm) || 0,
    bathrooms: String(listingData.bathrooms || '').trim(),
    floor: String(listingData.floor || '').trim(),
    totalFloors: String(listingData.totalFloors || '').trim(),
    buildingAge: String(listingData.buildingAge || '').trim(),
    city: String(listingData.city || '').trim(),
    district: String(listingData.district || '').trim(),
    titleDeed: String(listingData.titleDeed || '').trim(),
    furnished: String(listingData.furnished || '').trim(),
    features: Array.isArray(listingData.features)
      ? listingData.features.map((f) => String(f).trim()).filter(Boolean)
      : [],
    description: String(listingData.description || '').trim(),
    titleEn: String(listingData.titleEn || '').trim(),
    descriptionEn: String(listingData.descriptionEn || '').trim(),
    youtubeUrl: String(listingData.youtubeUrl || '').trim(),
    vimeoUrl: String(listingData.vimeoUrl || '').trim(),
    tour360: String(listingData.tour360 || '').trim(),
    captions: {
      instagram: String(listingData.captions?.instagram || '').trim(),
      facebook: String(listingData.captions?.facebook || '').trim(),
      evler101: String(listingData.captions?.evler101 || '').trim()
    },
    images: Array.isArray(listingData.images) ? listingData.images : [],
    channelStatus: {},
    createdAt: now,
    updatedAt: now
  };
  state.listings.unshift(listing);
  saveState();
  return listing;
}

export function updateListingChannelStatus(listingId, channel, statusPayload) {
  const state = loadState();
  const listing = state.listings.find((item) => item.id === listingId);
  if (!listing) return null;
  if (!listing.channelStatus) listing.channelStatus = {};
  listing.channelStatus[channel] = {
    ...statusPayload,
    updatedAt: new Date().toISOString()
  };
  listing.updatedAt = new Date().toISOString();
  saveState();
  return listing;
}

export function deleteListing(listingId) {
  const state = loadState();
  const idx = state.listings.findIndex((item) => item.id === listingId);
  if (idx === -1) return null;
  const [removed] = state.listings.splice(idx, 1);
  saveState();

  // Best-effort cleanup of uploaded files
  for (const img of removed.images || []) {
    if (img?.filename) {
      const safeName = path.basename(img.filename);
      const filePath = path.join(UPLOADS_DIR, safeName);
      if (fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
        } catch {
          // ignore unlink error
        }
      }
    }
  }
  return removed;
}

export function getJobs() {
  return loadState().jobs;
}

export function getJobById(jobId) {
  return loadState().jobs.find((j) => j.id === jobId) || null;
}

export function createJob({ listing, channels, mode, autoSubmit, facebookGroupIds = null, varyFacebookText = true }) {
  const state = loadState();
  const results = {};
  for (const ch of channels) {
    results[ch] = {
      status: 'pending',
      summary: 'Kuyrukta bekliyor...',
      externalUrl: null,
      steps: []
    };
  }
  const job = {
    id: `job-${crypto.randomUUID().slice(0, 8)}`,
    listingId: listing.id,
    listingTitle: listing.title,
    mode: mode === 'live' ? 'live' : 'simulation',
    autoSubmit: Boolean(autoSubmit),
    channels: [...channels],
    facebookGroupIds: Array.isArray(facebookGroupIds) ? [...facebookGroupIds] : null,
    varyFacebookText: varyFacebookText !== false,
    status: 'running',
    createdAt: new Date().toISOString(),
    finishedAt: null,
    results
  };
  state.jobs.unshift(job);
  if (state.jobs.length > 50) {
    state.jobs = state.jobs.slice(0, 50);
  }
  saveState();
  return job;
}

export function saveJobUpdate() {
  saveState();
}

export function recordFacebookGroupPost({ listingId, listingTitle, groupId, groupUrl, groupName, status }) {
  const state = loadState();
  if (!Array.isArray(state.facebookPostHistory)) {
    state.facebookPostHistory = [];
  }
  state.facebookPostHistory.unshift({
    id: `fbp-${crypto.randomUUID().slice(0, 8)}`,
    listingId: String(listingId || ''),
    listingTitle: String(listingTitle || ''),
    groupId: String(groupId || ''),
    groupUrl: normalizeFacebookGroupUrl(groupUrl || ''),
    groupName: String(groupName || ''),
    status: status || 'published',
    postedAt: new Date().toISOString()
  });
  if (state.facebookPostHistory.length > 500) {
    state.facebookPostHistory = state.facebookPostHistory.slice(0, 500);
  }
  saveState();
}

export function getFacebookSafetyStats(settingsOverride = null) {
  const state = loadState();
  const settings = settingsOverride || state.settings;
  const history = Array.isArray(state.facebookPostHistory) ? state.facebookPostHistory : [];
  const now = Date.now();
  const oneHourAgo = now - 60 * 60 * 1000;
  const oneDayAgo = now - 24 * 60 * 60 * 1000;

  let lastHourCount = 0;
  let last24hCount = 0;
  const recentGroupPosts = {};

  for (const entry of history) {
    const ts = Date.parse(entry.postedAt || '');
    if (!Number.isFinite(ts)) continue;
    if (ts >= oneHourAgo) lastHourCount++;
    if (ts >= oneDayAgo) {
      last24hCount++;
      const key = (entry.groupUrl || '').toLowerCase();
      if (key && !recentGroupPosts[key]) {
        recentGroupPosts[key] = entry.postedAt;
      }
    }
  }

  return {
    lastHourCount,
    last24hCount,
    maxDailyPosts: Number(settings.facebookMaxDailyPosts) || 20,
    duplicateCooldownHours: Number(settings.facebookDuplicateCooldownHours ?? 24),
    safetyProfile: settings.facebookSafetyProfile || 'safe',
    uniqueImageHash: settings.facebookUniqueImageHash !== false,
    recentGroupPosts
  };
}

export function findRecentDuplicateGroupPost(listingId, groupUrl, cooldownHours = 24) {
  const hours = Number(cooldownHours);
  if (!Number.isFinite(hours) || hours <= 0) return null;
  const state = loadState();
  const history = Array.isArray(state.facebookPostHistory) ? state.facebookPostHistory : [];
  const normTarget = normalizeFacebookGroupUrl(groupUrl || '').toLowerCase();
  const cutoff = Date.now() - hours * 60 * 60 * 1000;

  for (const entry of history) {
    const ts = Date.parse(entry.postedAt || '');
    if (!Number.isFinite(ts) || ts < cutoff) continue;
    const sameGroup = (entry.groupUrl || '').toLowerCase() === normTarget;
    const sameListing = listingId && entry.listingId === listingId;
    if (sameGroup && sameListing) {
      return entry;
    }
  }
  return null;
}
