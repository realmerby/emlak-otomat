import path from 'node:path';
import {
  UPLOADS_DIR,
  createJob,
  getJobById,
  getSettings,
  saveJobUpdate,
  updateListingChannelStatus
} from './store.js';
import { publishToInstagram, publishToFacebookPage } from './connectors/metaGraph.js';
import { publishToFacebookGroups } from './connectors/facebookGroups.js';
import { publishTo101EvlerBrowser } from './connectors/evler101.js';
import { generateFacebookGroupCaption } from '../src/utils/captionGenerator.js';
import { getSafetyProfile } from '../src/utils/facebookSafety.js';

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
      log('info', 'Simülasyon: Meta Graph API v21.0 medya paketi hazırlanıyor...');
      await wait(450);
      log('info', `${imgCount || 1} görsel ${imgCount > 1 ? 'Carousel' : 'Tekli Gönderi'} olarak işlendi.`);
      await wait(500);
      log('info', `Açıklama doğrulandı (${(listing.captions?.instagram || '').length} karakter).`);
      await wait(400);
      log('success', 'Simülasyon: Instagram gönderisi yayınlandı!');
      return {
        status: 'simulated',
        summary: `Test başarılı: Instagram ${imgCount > 1 ? 'carousel' : 'gönderi'} akışı hazır`,
        externalUrl: null
      };

    case 'facebook_page':
      log('info', 'Simülasyon: Facebook Sayfası multipart fotoğraf yüklemesi yapılıyor...');
      await wait(450);
      log('info', `${imgCount} görsel taslak olarak sayfaya eklendi.`);
      await wait(450);
      log('success', 'Simülasyon: Facebook Sayfası gönderisi yayınlandı!');
      return {
        status: 'simulated',
        summary: `Test başarılı: Facebook Sayfa akışı doğrulandı (${imgCount} görsel)`,
        externalUrl: null
      };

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
  const { imagePaths, imageUrls, rawImagePaths } = resolveListingAssets(listing, settings);

  let okCount = 0;
  let warnCount = 0;
  let errCount = 0;

  for (const channel of job.channels) {
    const chResult = job.results[channel];
    chResult.status = 'running';
    chResult.summary = 'Çalışıyor...';
    saveJobUpdate();
    emitJob(job);

    const log = (level, message) => addStep(job, channel, level, message);

    try {
      let outcome;
      if (job.mode === 'simulation' || channel === '101evler_xml') {
        outcome = await runSimulationChannel(channel, listing, settings, job.autoSubmit, log, jobOptions);
      } else if (channel === 'instagram') {
        outcome = await publishToInstagram(
          listing,
          listing.captions?.instagram || listing.description,
          imageUrls,
          settings,
          log
        );
      } else if (channel === 'facebook_page') {
        outcome = await publishToFacebookPage(
          listing,
          listing.captions?.facebook || listing.description,
          imagePaths,
          settings,
          log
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
  facebookSafetyProfile = null,
  facebookUniqueImageHash = null
}) {
  const settings = getSettings();
  const safeChannels = Array.isArray(channels) && channels.length > 0 ? channels : ['101evler_xml'];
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
      facebookSafetyProfile,
      facebookUniqueImageHash
    }).catch(() => {});
  });

  return job;
}
