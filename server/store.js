import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const DEBUG_DIR = path.join(DATA_DIR, 'debug');
export const CHROME_PROFILE_DIR = path.join(DATA_DIR, 'chrome-profile');
export const DB_PATH = path.join(DATA_DIR, 'db.json');

export function ensureDirectories() {
  for (const dir of [DATA_DIR, UPLOADS_DIR, DEBUG_DIR, CHROME_PROFILE_DIR]) {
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
      evler101PostUrl: 'https://www.101evler.com/hesabim/ilan-ver/adim1',
      groupDelaySeconds: 15,
      facebookSafetyProfile: 'safe',
      facebookMaxDailyPosts: 20,
      facebookDuplicateCooldownHours: 24,
      facebookMarketplaceMaxDailyPosts: 4,
      facebookMarketplaceDuplicateCooldownHours: 72,
      facebookFeedMaxDailyPosts: 3,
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
  if (partial.facebookMarketplaceMaxDailyPosts !== undefined) {
    const parsed = Number(partial.facebookMarketplaceMaxDailyPosts);
    next.facebookMarketplaceMaxDailyPosts = Number.isFinite(parsed)
      ? Math.max(1, Math.min(30, Math.round(parsed)))
      : 4;
  }
  if (partial.facebookMarketplaceDuplicateCooldownHours !== undefined) {
    const parsed = Number(partial.facebookMarketplaceDuplicateCooldownHours);
    next.facebookMarketplaceDuplicateCooldownHours = Number.isFinite(parsed)
      ? Math.max(0, Math.min(336, Math.round(parsed)))
      : 72;
  }
  if (partial.facebookFeedMaxDailyPosts !== undefined) {
    const parsed = Number(partial.facebookFeedMaxDailyPosts);
    next.facebookFeedMaxDailyPosts = Number.isFinite(parsed)
      ? Math.max(1, Math.min(20, Math.round(parsed)))
      : 3;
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
      marketplace: String(listingData.captions?.marketplace || '').trim(),
      feed: String(listingData.captions?.feed || '').trim(),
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

export function buildListingFingerprint(listing = {}) {
  const clean = (v) =>
    String(v || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c')
      .replace(/[^a-z0-9]+/g, '')
      .trim();

  return [
    clean(listing.title),
    Math.round(Number(listing.price) || 0),
    clean(listing.city),
    clean(listing.district),
    clean(listing.rooms)
  ].join('|');
}

export function recordFacebookPost({
  channel = 'group',
  listingId,
  listingTitle,
  listingFingerprint = '',
  targetId = '',
  targetUrl = '',
  targetName = '',
  status = 'published'
}) {
  const state = loadState();
  if (!Array.isArray(state.facebookPostHistory)) {
    state.facebookPostHistory = [];
  }
  const normalizedTargetUrl = channel === 'group' ? normalizeFacebookGroupUrl(targetUrl) : String(targetUrl || '').trim();
  state.facebookPostHistory.unshift({
    id: `fbp-${crypto.randomUUID().slice(0, 8)}`,
    channel,
    listingId: String(listingId || ''),
    listingTitle: String(listingTitle || ''),
    listingFingerprint: String(listingFingerprint || ''),
    targetId: String(targetId || ''),
    targetUrl: normalizedTargetUrl,
    targetName: String(targetName || ''),
    // Backward-compatible group fields
    groupId: channel === 'group' ? String(targetId || '') : '',
    groupUrl: channel === 'group' ? normalizedTargetUrl : '',
    groupName: channel === 'group' ? String(targetName || '') : '',
    status: status || 'published',
    postedAt: new Date().toISOString()
  });
  if (state.facebookPostHistory.length > 500) {
    state.facebookPostHistory = state.facebookPostHistory.slice(0, 500);
  }
  saveState();
}

export function recordFacebookGroupPost({
  listingId,
  listingTitle,
  listingFingerprint = '',
  groupId,
  groupUrl,
  groupName,
  status
}) {
  return recordFacebookPost({
    channel: 'group',
    listingId,
    listingTitle,
    listingFingerprint,
    targetId: groupId,
    targetUrl: groupUrl,
    targetName: groupName,
    status
  });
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
  const byChannel = {
    group: { lastHour: 0, last24h: 0 },
    marketplace: { lastHour: 0, last24h: 0 },
    feed: { lastHour: 0, last24h: 0 }
  };
  const recentGroupPosts = {};

  for (const entry of history) {
    const ts = Date.parse(entry.postedAt || '');
    if (!Number.isFinite(ts)) continue;
    const ch = entry.channel === 'marketplace' || entry.channel === 'feed' ? entry.channel : 'group';

    if (ts >= oneHourAgo) {
      lastHourCount++;
      byChannel[ch].lastHour++;
    }
    if (ts >= oneDayAgo) {
      last24hCount++;
      byChannel[ch].last24h++;
      if (ch === 'group') {
        const key = (entry.groupUrl || entry.targetUrl || '').toLowerCase();
        if (key && !recentGroupPosts[key]) {
          recentGroupPosts[key] = entry.postedAt;
        }
      }
    }
  }

  return {
    lastHourCount,
    last24hCount,
    byChannel,
    maxDailyPosts: Number(settings.facebookMaxDailyPosts) || 20,
    duplicateCooldownHours: Number(settings.facebookDuplicateCooldownHours ?? 24),
    marketplaceMaxDailyPosts: Number(settings.facebookMarketplaceMaxDailyPosts) || 4,
    marketplaceDuplicateCooldownHours: Number(settings.facebookMarketplaceDuplicateCooldownHours ?? 72),
    feedMaxDailyPosts: Number(settings.facebookFeedMaxDailyPosts) || 3,
    safetyProfile: settings.facebookSafetyProfile || 'safe',
    uniqueImageHash: settings.facebookUniqueImageHash !== false,
    recentGroupPosts
  };
}

export function findRecentDuplicateGroupPost(listingOrId, groupUrl, cooldownHours = 24) {
  const hours = Number(cooldownHours);
  if (!Number.isFinite(hours) || hours <= 0) return null;
  const state = loadState();
  const history = Array.isArray(state.facebookPostHistory) ? state.facebookPostHistory : [];
  const normTarget = normalizeFacebookGroupUrl(groupUrl || '').toLowerCase();
  const cutoff = Date.now() - hours * 60 * 60 * 1000;
  const listingId = typeof listingOrId === 'string' ? listingOrId : listingOrId?.id || '';
  const targetFp =
    listingOrId && typeof listingOrId === 'object' ? buildListingFingerprint(listingOrId) : '';

  for (const entry of history) {
    if (entry.channel && entry.channel !== 'group') continue;
    const ts = Date.parse(entry.postedAt || '');
    if (!Number.isFinite(ts) || ts < cutoff) continue;
    const sameGroup = (entry.groupUrl || entry.targetUrl || '').toLowerCase() === normTarget;
    const sameId = listingId && entry.listingId === listingId;
    const sameFp = targetFp && entry.listingFingerprint && entry.listingFingerprint === targetFp;
    if (sameGroup && (sameId || sameFp)) {
      return entry;
    }
  }
  return null;
}

export function findRecentDuplicateMarketplacePost(listing, cooldownHours = 72) {
  const hours = Number(cooldownHours);
  if (!Number.isFinite(hours) || hours <= 0 || !listing) return null;
  const state = loadState();
  const history = Array.isArray(state.facebookPostHistory) ? state.facebookPostHistory : [];
  const targetFp = buildListingFingerprint(listing);
  const cutoff = Date.now() - hours * 60 * 60 * 1000;

  for (const entry of history) {
    if (entry.channel !== 'marketplace') continue;
    const ts = Date.parse(entry.postedAt || '');
    if (!Number.isFinite(ts) || ts < cutoff) continue;
    const sameId = listing.id && entry.listingId === listing.id;
    const sameFp = targetFp && entry.listingFingerprint && entry.listingFingerprint === targetFp;
    if (sameId || sameFp) {
      return entry;
    }
  }
  return null;
}

export function findRecentDuplicateFeedPost(listing, cooldownHours = 24) {
  const hours = Number(cooldownHours);
  if (!Number.isFinite(hours) || hours <= 0 || !listing) return null;
  const state = loadState();
  const history = Array.isArray(state.facebookPostHistory) ? state.facebookPostHistory : [];
  const targetFp = buildListingFingerprint(listing);
  const cutoff = Date.now() - hours * 60 * 60 * 1000;

  for (const entry of history) {
    if (entry.channel !== 'feed') continue;
    const ts = Date.parse(entry.postedAt || '');
    if (!Number.isFinite(ts) || ts < cutoff) continue;
    const sameId = listing.id && entry.listingId === listing.id;
    const sameFp = targetFp && entry.listingFingerprint && entry.listingFingerprint === targetFp;
    if (sameId || sameFp) {
      return entry;
    }
  }
  return null;
}
