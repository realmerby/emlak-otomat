import path from 'node:path';
import {
  UPLOADS_DIR,
  createJob,
  getJobById,
  getSettings,
  saveJobUpdate,
  updateListingChannelStatus
} from './store.js';
import { publishToInstagramBrowser } from './connectors/instagramBrowser.js';
import { publishToFacebookGroups } from './connectors/facebookGroups.js';
import { publishToFacebookMarketplace } from './connectors/facebookMarketplace.js';
import { publishToFacebookFeed } from './connectors/facebookFeed.js';
import { publishTo101EvlerBrowser } from './connectors/evler101.js';
import { randomInt } from './connectors/facebookCommon.js';
import {
  generateFacebookGroupCaption,
  generateMarketplaceCaption,
  generateFacebookFeedCaption
} from '../src/utils/captionGenerator.js';
import { getSafetyProfile } from '../src/utils/facebookSafety.js';

const FACEBOOK_CHANNELS = new Set(['facebook_groups', 'facebook_marketplace', 'facebook_feed']);

const listeners = new Map(); // jobId -> Set<res>

function emitJob(job) {
  const subs = listeners.get(job.id);
  if (!subs || subs.size === 0) return;
  const payload = `data: ${JSON.stringify(job)}\n\n`;
  for (const res of subs) {
    try {
      res.write(payload);
    } catch {
      subs.delete(res);
    }
  }
}

export function subscribeJob(jobId, res) {
  const job = getJobById(jobId);
  if (!job) {
    res.status(404).end();
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify(job)}\n\n`);

  if (job.status === 'completed' || job.status === 'partial' || job.status === 'failed') {
    res.end();
    return;
  }

  if (!listeners.has(jobId)) {
    listeners.set(jobId, new Set());
  }
  const subs = listeners.get(jobId);
  subs.add(res);

  res.on('close', () => {
    subs.delete(res);
    if (subs.size === 0) {
      listeners.delete(jobId);
    }
  });
}

function addStep(job, channel, level, message) {
  const ch = job.results[channel];
  if (!ch) return;
  ch.steps.push({
    time: new Date().toLocaleTimeString('tr-TR', { hour12: false }),
    level,
    message
  });
  saveJobUpdate();
  emitJob(job);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveListingAssets(listing, settings) {
  const baseUrl = String(settings.publicBaseUrl || 'http://localhost:3456').replace(/\/+$/, '');
  const allImages = listing.images || [];
  const rawOnly = allImages.filter((img) => !img.isSocialCard);
  const socialFirst = [...allImages].sort((a, b) => Number(Boolean(b.isSocialCard)) - Number(Boolean(a.isSocialCard)));

  const toPaths = (list) => list.map((img) => path.join(UPLOADS_DIR, path.basename(img.filename || '')));
  const toUrls = (list) =>
    list.map((img) =>
      img.url?.startsWith('http') ? img.url : `${baseUrl}${img.url || `/uploads/${img.filename}`}`
    );

  return {
    imagePaths: toPaths(socialFirst),
    imageUrls: toUrls(socialFirst),
    rawImagePaths: toPaths(rawOnly.length > 0 ? rawOnly : allImages)
  };
}

async function runSimulationChannel(channel, listing, settings, autoSubmit, log, jobOptions = {}) {
  const imgCount = (listing.images || []).length;

  switch (channel) {
    case '101evler_xml':
      log('info', 'İlan XML şemasına dönüştürülüyor...');
      await wait(350);
      log('info', `${imgCount} fotoğraf mutlak URL ile eşleştirildi.`);
      await wait(350);
      log('success', 'Canlı 101evler XML feed güncellendi!');
      return {
        status: 'published',
        summary: `Canlı XML feed güncellendi (${imgCount} görsel)`,
        externalUrl: '/api/feeds/101evler.xml'
      };

    case '101evler_browser':
      log('info', `Simülasyon: ${settings.evler101PostUrl} sayfası açılıyor...`);
      await wait(500);
      log('info', `Başlık, fiyat (${listing.currency}${listing.price}), ${listing.areaSqm} m², ${listing.rooms} alanları dolduruldu.`);
      await wait(500);
      log('info', `${imgCount} fotoğraf form alanına eklendi.`);
      await wait(400);
      if (autoSubmit) {
        log('success', 'Simülasyon: "İlanı Yayınla" butonuna otomatik basıldı.');
        return {
          status: 'simulated',
          summary: `Test başarılı: 101evler otomatik ilan akışı doğrulandı (${imgCount} görsel)`,
          externalUrl: settings.evler101PostUrl
        };
      }
      log('warn', 'Simülasyon: Form son onayınız için açık bırakıldı.');
      return {
        status: 'ready_for_review',
        summary: 'Test başarılı: Form dolduruldu, onay modunda bekliyor',
        externalUrl: settings.evler101PostUrl
      };

    case 'instagram':
      log('info', 'Simülasyon: Kalıcı Chrome oturumuyla instagram.com açılıyor...');
      await wait(450);
      log('info', `${imgCount || 1} görsel ${imgCount > 1 ? 'Carousel' : 'Tekli Gönderi'} olarak "Oluştur" penceresine yüklendi.`);
      await wait(450);
      log('info', `Açıklama yazıldı (${(listing.captions?.instagram || '').length} karakter).`);
      await wait(350);
      if (autoSubmit) {
        log('success', 'Simülasyon: Instagram "Paylaş" butonuna otomatik basıldı!');
        return {
          status: 'simulated',
          summary: `Test başarılı: Instagram Chrome ${imgCount > 1 ? 'carousel' : 'gönderi'} akışı hazır`,
          externalUrl: 'https://www.instagram.com/'
        };
      }
      log('warn', 'Simülasyon: Instagram gönderisi son onayınız için Chrome sekmesinde açık bırakıldı.');
      return {
        status: 'ready_for_review',
        summary: 'Test başarılı: Instagram gönderisi hazırlandı, onay modunda bekliyor',
        externalUrl: 'https://www.instagram.com/'
      };

    case 'facebook_feed': {
      const profile = getSafetyProfile(jobOptions.facebookSafetyProfile || settings.facebookSafetyProfile);
      const feedText = generateFacebookFeedCaption(listing, settings);
      log('info', `Simülasyon: Facebook Ana Sayfa composer açılıyor (Profil: ${profile.label})...`);
      await wait(400);
      log('info', `${imgCount} görsel benzersiz hash ile hazırlandı (${feedText.length} karakter).`);
      await wait(400);
      if (autoSubmit) {
        log('success', 'Simülasyon: Facebook Ana Sayfa "Paylaş" butonuna otomatik basıldı.');
        return {
          status: 'simulated',
          summary: `Test başarılı: Facebook Ana Sayfa akışı doğrulandı (${imgCount} görsel)`,
          externalUrl: 'https://www.facebook.com/'
        };
      }
      log('warn', 'Simülasyon: Facebook Ana Sayfa gönderisi onay modunda bırakıldı.');
      return {
        status: 'ready_for_review',
        summary: 'Test başarılı: Facebook Ana Sayfa taslağı hazırlandı',
        externalUrl: 'https://www.facebook.com/'
      };
    }

    case 'facebook_marketplace': {
      const profile = getSafetyProfile(jobOptions.facebookSafetyProfile || settings.facebookSafetyProfile);
      const rawCount = (listing.images || []).filter((img) => !img.isSocialCard).length || imgCount;
      const mpCaption = generateMarketplaceCaption(listing, settings);
      const dupHours = Number(
        settings.facebookMarketplaceDuplicateCooldownHours ?? profile.marketplaceDuplicateCooldownHours ?? 72
      );
      log(
        'info',
        `Simülasyon: Facebook Marketplace formu açılıyor (${rawCount} çerçevesiz orijinal görsel • ${dupHours}s duplicate koruması)...`
      );
      await wait(450);
      log(
        'info',
        `Link/telefon temiz açıklama hazırlandı (${mpCaption.length} karakter), fiyat (${listing.currency}${listing.price}), konum (${listing.district}, ${listing.city}).`
      );
      await wait(400);
      if (autoSubmit) {
        log('success', 'Simülasyon: Grup çapraz paylaşımı işaretlenmeden Marketplace "Yayınla" simüle edildi.');
        return {
          status: 'simulated',
          summary: `Test başarılı: Marketplace akışı doğrulandı (${rawCount} orijinal görsel, 72s koruma)`,
          externalUrl: 'https://www.facebook.com/marketplace/create/rental'
        };
      }
      log('warn', 'Simülasyon: Marketplace formu son onayınız için açık bırakıldı.');
      return {
        status: 'ready_for_review',
        summary: 'Test başarılı: Marketplace taslağı hazırlandı',
        externalUrl: 'https://www.facebook.com/marketplace/create/rental'
      };
    }

    case 'facebook_groups': {
      const configuredGroups = settings.facebookGroups || [];
      const selectedIds = Array.isArray(jobOptions.facebookGroupIds) && jobOptions.facebookGroupIds.length > 0
        ? new Set(jobOptions.facebookGroupIds)
        : null;
      const targetGroups = selectedIds
        ? configuredGroups.filter((g) => selectedIds.has(g.id))
        : configuredGroups.filter((g) => g.enabled);
      const activeCount = targetGroups.length || Math.min(configuredGroups.length, 2) || 2;
      const varyText = jobOptions.varyFacebookText !== false;
      const profile = getSafetyProfile(jobOptions.facebookSafetyProfile || settings.facebookSafetyProfile);
      const hashEnabled =
        typeof jobOptions.facebookUniqueImageHash === 'boolean'
          ? jobOptions.facebookUniqueImageHash
          : settings.facebookUniqueImageHash !== false;
      log(
        'info',
        `Simülasyon: Kalıcı Chrome oturumu başlatılıyor (${activeCount} hedef grup • Profil: ${profile.label}${hashEnabled ? ' • Benzersiz Görsel Hash' : ''})...`
      );
      await wait(450);
      const simCount = targetGroups.length > 0 ? targetGroups.length : Math.min(activeCount, 3);
      for (let i = 0; i < simCount; i++) {
        const gName = targetGroups[i]?.name || configuredGroups[i]?.name || `Örnek Emlak Grubu #${i + 1}`;
        const variant = varyText
          ? generateFacebookGroupCaption(listing, settings, i, { groupSeed: targetGroups[i]?.id || gName })
          : { styleLabel: 'Standart Metin' };
        log(
          'info',
          `[${i + 1}/${simCount}] "${gName}" için "${variant.styleLabel}" metni ve ${imgCount} benzersiz görsel hazırlandı.`
        );
        await wait(380);
        if (autoSubmit) {
          log('success', `"${gName}" grubunda paylaşım simüle edildi (${variant.styleLabel}).`);
        } else {
          log('warn', `"${gName}" grubunda onay modunda bırakıldı.`);
        }
      }
      return {
        status: autoSubmit ? 'simulated' : 'ready_for_review',
        summary: autoSubmit
          ? `Test başarılı: ${simCount} Facebook grubu farklı metinlerle simüle edildi`
          : `Test başarılı: ${simCount} grupta taslak hazırlandı`,
        externalUrl: null
      };
    }

    default:
      throw new Error(`Bilinmeyen kanal: ${channel}`);
  }
}

async function runJob(job, listing, settings, jobOptions = {}) {
  const { imagePaths, rawImagePaths } = resolveListingAssets(listing, settings);
  const profile = getSafetyProfile(jobOptions.facebookSafetyProfile || settings.facebookSafetyProfile);

  let okCount = 0;
  let warnCount = 0;
  let errCount = 0;
  let facebookCircuitBrokenReason = null;
  let previousFacebookChannelRan = false;

  for (const channel of job.channels) {
    const chResult = job.results[channel];
    chResult.status = 'running';
    chResult.summary = 'Çalışıyor...';
    saveJobUpdate();
    emitJob(job);

    const log = (level, message) => addStep(job, channel, level, message);

    try {
      let outcome;
      const isFb = FACEBOOK_CHANNELS.has(channel);

      // Global Facebook Circuit Breaker (shared across Feed, Marketplace, and Groups)
      if (job.mode === 'live' && isFb && facebookCircuitBrokenReason) {
        const cbMsg = `🛑 Global Facebook Acil Fren aktif — önceki kanalda kısıtlama algılandığı için "${channel}" durduruldu: ${facebookCircuitBrokenReason}`;
        log('error', cbMsg);
        chResult.status = 'error';
        chResult.summary = cbMsg;
        errCount++;
        updateListingChannelStatus(listing.id, channel, {
          status: 'error',
          summary: cbMsg,
          mode: job.mode
        });
        saveJobUpdate();
        emitJob(job);
        continue;
      }

      // Mandatory cross-channel cooldown between live Facebook surfaces
      if (job.mode === 'live' && isFb && previousFacebookChannelRan) {
        const cooldownSec = randomInt(
          profile.crossChannelCooldownMinSec || 60,
          profile.crossChannelCooldownMaxSec || 120
        );
        log(
          'info',
          `🛡️ Kanallar arası soğuma (${profile.shortLabel}): Önceki Facebook işleminden sonra ${cooldownSec} sn bekleniyor...`
        );
        await wait(cooldownSec * 1000);
      }

      if (job.mode === 'simulation' || channel === '101evler_xml') {
        outcome = await runSimulationChannel(channel, listing, settings, job.autoSubmit, log, jobOptions);
      } else if (channel === 'instagram') {
        outcome = await publishToInstagramBrowser(
          listing,
          listing.captions?.instagram || listing.description,
          imagePaths,
          settings,
          job.autoSubmit,
          log
        );
      } else if (channel === 'facebook_feed') {
        outcome = await publishToFacebookFeed(
          listing,
          jobOptions.facebookFeedCaption || listing.captions?.feed || '',
          imagePaths,
          settings,
          job.autoSubmit,
          log,
          jobOptions
        );
      } else if (channel === 'facebook_marketplace') {
        // STRICT anti-ban rule: Marketplace ALWAYS receives clean raw property photos (never branded social cards!)
        outcome = await publishToFacebookMarketplace(
          listing,
          jobOptions.facebookMarketplaceCaption || listing.captions?.marketplace || '',
          rawImagePaths,
          settings,
          job.autoSubmit,
          log,
          jobOptions
        );
      } else if (channel === 'facebook_groups') {
        outcome = await publishToFacebookGroups(
          listing,
          listing.captions?.facebook || listing.description,
          imagePaths,
          settings,
          job.autoSubmit,
          log,
          jobOptions
        );
      } else if (channel === '101evler_browser') {
        outcome = await publishTo101EvlerBrowser(
          listing,
          listing.captions?.evler101 || listing.description,
          rawImagePaths,
          settings,
          job.autoSubmit,
          log
        );
      } else {
        throw new Error(`Desteklenmeyen kanal: ${channel}`);
      }

      if (job.mode === 'live' && isFb) {
        if (!outcome.skipped && outcome.status !== 'needs_login') {
          previousFacebookChannelRan = true;
        }
        if (outcome.circuitBroken) {
          facebookCircuitBrokenReason = outcome.summary;
        }
      }

      chResult.status = outcome.status;
      chResult.summary = outcome.summary;
      chResult.externalUrl = outcome.externalUrl || null;

      if (outcome.status === 'published' || outcome.status === 'simulated') okCount++;
      else if (outcome.status === 'error') errCount++;
      else warnCount++;

      updateListingChannelStatus(listing.id, channel, {
        status: outcome.status,
        summary: outcome.summary,
        externalUrl: outcome.externalUrl || null,
        mode: job.mode
      });
    } catch (err) {
      chResult.status = 'error';
      chResult.summary = err.message;
      addStep(job, channel, 'error', err.message);
      errCount++;

      updateListingChannelStatus(listing.id, channel, {
        status: 'error',
        summary: err.message,
        mode: job.mode
      });
    }

    saveJobUpdate();
    emitJob(job);
  }

  job.finishedAt = new Date().toISOString();
  if (errCount === 0 && warnCount === 0) job.status = 'completed';
  else if (okCount > 0 || warnCount > 0) job.status = 'partial';
  else job.status = 'failed';

  saveJobUpdate();
  emitJob(job);

  // Close SSE listeners gracefully
  const subs = listeners.get(job.id);
  if (subs) {
    for (const res of subs) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    listeners.delete(job.id);
  }
}

export function startPublishJob({
  listing,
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
}) {
  const settings = getSettings();
  const safeChannels =
    Array.isArray(channels) && channels.filter(Boolean).length > 0
      ? Array.from(new Set(channels.filter(Boolean)))
      : ['101evler_xml'];
  const job = createJob({
    listing,
    channels: safeChannels,
    mode,
    autoSubmit,
    facebookGroupIds,
    varyFacebookText
  });

  // Always run asynchronously so HTTP returns immediately with job id
  setImmediate(() => {
    runJob(job, listing, settings, {
      facebookGroupIds,
      varyFacebookText,
      facebookGroupCaptions,
      facebookMarketplaceCaption,
      facebookFeedCaption,
      facebookSafetyProfile,
      facebookUniqueImageHash
    }).catch(() => {});
  });

  return job;
}
