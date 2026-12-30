import fs from 'node:fs';
import { withBrowserPage, detectAuthOrCaptcha, captureDebugSnapshot } from './browserSession.js';
import {
  buildListingFingerprint,
  recordFacebookPost,
  getFacebookSafetyStats,
  findRecentDuplicateFeedPost
} from '../store.js';
import { generateFacebookFeedCaption } from '../../src/utils/captionGenerator.js';
import { getSafetyProfile } from '../../src/utils/facebookSafety.js';
import {
  humanPause,
  detectFacebookRestriction,
  createUniqueFacebookImages,
  simulateNaturalArrival,
  findComposerDialog,
  findFacebookPostButton,
  uploadImagesToScope,
  typeMultilineHumanLike
} from './facebookCommon.js';

async function openFeedComposer(page) {
  const candidates = [
    page
      .getByRole('button', {
        name: /ne düşünüyorsun|fotoğraf\/video|what'?s on your mind|photo\/video|о чём вы думаете/i
      })
      .first(),
    page
      .locator('div[role="button"]')
      .filter({ hasText: /ne düşünüyorsun|what'?s on your mind|о чём вы думаете/i })
      .first(),
    page
      .locator('div[role="button"]')
      .filter({ hasText: /fotoğraf\/video|photo\/video|фото\/видео/i })
      .first()
  ];

  for (const loc of candidates) {
    try {
      if ((await loc.count()) > 0 && (await loc.isVisible({ timeout: 2200 }))) {
        await loc.scrollIntoViewIfNeeded().catch(() => {});
        await humanPause(page, 350, 800);
        await loc.click({ timeout: 5000 });
        return true;
      }
    } catch {
      // try next selector
    }
  }

  // Language-independent structural fallback:
  // Wide rounded pill button next to user avatar near top of [role="main"]
  const structuralHit = await page
    .evaluate(() => {
      const main = document.querySelector('[role="main"]') || document.body;
      const buttons = Array.from(main.querySelectorAll('div[role="button"]'));
      for (const btn of buttons) {
        const r = btn.getBoundingClientRect();
        if (r.width < 220 || r.height < 30 || r.height > 72) continue;
        if (r.top < 60 || r.top > 520) continue;
        const container = btn.parentElement?.parentElement;
        if (!container) continue;
        const hasAvatar = Boolean(
          container.querySelector('svg image, img[height="40"], img[width="40"], a[href*="/profile.php"], a[href*="/me"]')
        );
        const txt = (btn.innerText || '').trim();
        if (hasAvatar && txt.length >= 3 && txt.length <= 90) {
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
      }
      return null;
    })
    .catch(() => null);

  if (structuralHit) {
    await page.mouse.move(structuralHit.x, structuralHit.y, { steps: 5 });
    await humanPause(page, 300, 700);
    await page.mouse.click(structuralHit.x, structuralHit.y);
    return true;
  }

  return false;
}

export async function publishToFacebookFeed(
  listing,
  caption,
  imagePaths,
  settings,
  autoSubmit,
  log,
  options = {}
) {
  const profileId = options.facebookSafetyProfile || settings.facebookSafetyProfile || 'safe';
  const profile = getSafetyProfile(profileId);
  const maxDailyTotal = Number(settings.facebookMaxDailyPosts) || profile.maxPerDay;
  const maxDailyFeed = Number(settings.facebookFeedMaxDailyPosts) || profile.feedMaxPerDay || 3;
  const uniqueImageHash =
    typeof options.facebookUniqueImageHash === 'boolean'
      ? options.facebookUniqueImageHash
      : settings.facebookUniqueImageHash !== false;

  const stats = getFacebookSafetyStats(settings);
  if (stats.last24hCount >= maxDailyTotal) {
    throw new Error(
      `Birleşik Facebook günlük güvenlik kotasına ulaşıldı (${stats.last24hCount}/${maxDailyTotal}).`
    );
  }
  if (stats.byChannel.feed.last24h >= maxDailyFeed) {
    throw new Error(
      `Facebook Ana Sayfa günlük güvenlik kotasına ulaşıldı (${stats.byChannel.feed.last24h}/${maxDailyFeed}).`
    );
  }
  if (profile.id !== 'fast' && stats.lastHourCount >= profile.maxPerHour) {
    throw new Error(`Facebook saatlik güvenlik kotasına ulaşıldı (${stats.lastHourCount}/${profile.maxPerHour}).`);
  }

  const dup = findRecentDuplicateFeedPost(listing, 24);
  if (dup) {
    log('warn', 'Facebook Ana Sayfa atlandı — bu ilan son 24 saat içinde zaten paylaşıldı.');
    return {
      status: 'ready_for_review',
      skipped: true,
      summary: 'Duplicate koruması: son 24 saat içinde zaten paylaşıldı',
      externalUrl: 'https://www.facebook.com/'
    };
  }

  const validImages = (imagePaths || []).filter((p) => p && fs.existsSync(p)).slice(0, 10);
  const feedCaption = String(caption || '').trim() || generateFacebookFeedCaption(listing, settings);

  log(
    'info',
    `🛡️ Facebook Ana Sayfa Güvenlik: ${profile.label} | Günlük Feed: ${stats.byChannel.feed.last24h}/${maxDailyFeed} | Birleşik 24s: ${stats.last24hCount}/${maxDailyTotal}`
  );

  return withBrowserPage(async (page, keepOpen) => {
    let imageVariantBundle = null;
    try {
      await page.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await simulateNaturalArrival(page);

      const authCheck = await detectAuthOrCaptcha(page);
      if (authCheck.blocked) {
        keepOpen();
        log('warn', authCheck.reason);
        return {
          status: 'needs_login',
          summary: authCheck.reason,
          externalUrl: page.url()
        };
      }

      const preRestrict = await detectFacebookRestriction(page);
      if (preRestrict.restricted) {
        const snap = await captureDebugSnapshot(page, 'fb-feed-restricted-pre', { reason: preRestrict.reason });
        keepOpen();
        return {
          status: 'error',
          circuitBroken: true,
          summary: `${preRestrict.reason}${snap ? ` (Teşhis: ${snap})` : ''}`,
          externalUrl: page.url()
        };
      }

      const opened = await openFeedComposer(page);
      if (!opened) {
        const snap = await captureDebugSnapshot(page, 'fb-feed-no-composer');
        keepOpen();
        return {
          status: 'error',
          summary: `Facebook Ana Sayfa gönderi kutusu bulunamadı.${snap ? ` (Teşhis: ${snap})` : ''}`,
          externalUrl: page.url()
        };
      }

      const dialog = await findComposerDialog(page);
      if (!dialog) {
        const snap = await captureDebugSnapshot(page, 'fb-feed-no-dialog');
        keepOpen();
        return {
          status: 'error',
          summary: `Facebook Ana Sayfa gönderi penceresi açılamadı.${snap ? ` (Teşhis: ${snap})` : ''}`,
          externalUrl: page.url()
        };
      }
      await humanPause(page, 800, 1400);

      let imagesForFeed = validImages;
      if (validImages.length > 0 && uniqueImageHash) {
        imageVariantBundle = await createUniqueFacebookImages(page.context(), validImages, 0, { reorder: false });
        imagesForFeed = imageVariantBundle.paths;
        log('info', `Facebook Ana Sayfa: ${imagesForFeed.length} görsel benzersiz hash ile hazırlandı.`);
      }

      log('info', `Facebook Ana Sayfa: metin insan hızında yazılıyor (${feedCaption.length} karakter)...`);
      const textbox = dialog.locator('div[role="textbox"][contenteditable="true"]').first();
      await typeMultilineHumanLike(page, textbox, feedCaption);

      if (imagesForFeed.length > 0) {
        await uploadImagesToScope(page, dialog, imagesForFeed, log, 'Facebook Ana Sayfa', { isDialog: true });
      }

      if (!autoSubmit) {
        keepOpen();
        return {
          status: 'ready_for_review',
          summary: 'Facebook Ana Sayfa gönderisi hazırlandı. Açık Chrome sekmesinden kontrol edip Paylaş\'a basın.',
          externalUrl: page.url()
        };
      }

      const enableDeadline = Date.now() + 15000;
      let postBtnHit = null;
      while (Date.now() < enableDeadline) {
        const candidate = await findFacebookPostButton(dialog);
        if (candidate && !candidate.disabled) {
          postBtnHit = candidate;
          break;
        }
        if (candidate) postBtnHit = candidate;
        await page.waitForTimeout(700);
      }

      if (!postBtnHit || postBtnHit.disabled) {
        const snap = await captureDebugSnapshot(page, 'fb-feed-post-btn-issue', { found: Boolean(postBtnHit) });
        keepOpen();
        return {
          status: 'ready_for_review',
          summary: `Facebook Ana Sayfa gönderisi hazırlandı ancak Paylaş butonu doğrulanamadı.${snap ? ` (Teşhis: ${snap})` : ''}`,
          externalUrl: page.url()
        };
      }

      await humanPause(page, 1600, 3200);
      await page.mouse.move(postBtnHit.x, postBtnHit.y, { steps: 5 });
      await humanPause(page, 200, 450);
      await page.mouse.click(postBtnHit.x, postBtnHit.y);

      const closed = await dialog
        .waitFor({ state: 'hidden', timeout: 22000 })
        .then(() => true)
        .catch(() => false);
      await humanPause(page, 1800, 2800);

      const postRestrict = await detectFacebookRestriction(page);
      if (postRestrict.restricted) {
        const snap = await captureDebugSnapshot(page, 'fb-feed-restricted-post', { reason: postRestrict.reason });
        keepOpen();
        return {
          status: 'error',
          circuitBroken: true,
          summary: `${postRestrict.reason}${snap ? ` (Teşhis: ${snap})` : ''}`,
          externalUrl: page.url()
        };
      }

      if (closed) {
        recordFacebookPost({
          channel: 'feed',
          listingId: listing.id,
          listingTitle: listing.title,
          listingFingerprint: buildListingFingerprint(listing),
          targetId: 'feed',
          targetUrl: 'https://www.facebook.com/',
          targetName: 'Facebook Ana Sayfa',
          status: 'published'
        });
        log('success', 'Facebook Ana Sayfa gönderisi başarıyla paylaşıldı!');
        return {
          status: 'published',
          summary: `Facebook Ana Sayfada paylaşıldı (${validImages.length} görsel)`,
          externalUrl: 'https://www.facebook.com/'
        };
      }

      const snap = await captureDebugSnapshot(page, 'fb-feed-post-unconfirmed');
      keepOpen();
      return {
        status: 'ready_for_review',
        summary: `Paylaş tıklandı ancak pencere kapanmadı. Chrome sekmesinden doğrulayın.${snap ? ` (Teşhis: ${snap})` : ''}`,
        externalUrl: page.url()
      };
    } finally {
      imageVariantBundle?.cleanup();
    }
  });
}
