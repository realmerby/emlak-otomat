import fs from 'node:fs';
import { withBrowserPage, detectAuthOrCaptcha, captureDebugSnapshot } from './browserSession.js';
import {
  buildListingFingerprint,
  recordFacebookPost,
  getFacebookSafetyStats,
  findRecentDuplicateMarketplacePost
} from '../store.js';
import { generateMarketplaceCaption, stripMarketplaceSpamTriggers } from '../../src/utils/captionGenerator.js';
import { getSafetyProfile } from '../../src/utils/facebookSafety.js';
import {
  normTr,
  humanPause,
  detectFacebookRestriction,
  createUniqueFacebookImages,
  simulateNaturalArrival,
  uploadImagesToScope,
  typeMultilineHumanLike
} from './facebookCommon.js';

export function validateMarketplacePreFlight(listing = {}, rawImagePaths = []) {
  const errors = [];
  const price = Number(listing.price);
  if (!Number.isFinite(price) || price < 100) {
    errors.push(
      'Marketplace için gerçekçi bir fiyat girilmelidir (en az 100). Sahte/test fiyatları "Yanıltıcı Fiyat" banına yol açabilir.'
    );
  }

  const validRawImages = (rawImagePaths || []).filter((p) => p && fs.existsSync(p));
  if (validRawImages.length === 0) {
    errors.push('Marketplace ilanı için en az 1 adet orijinal (çerçevesiz) ev fotoğrafı gereklidir.');
  }

  return {
    ok: errors.length === 0,
    errors,
    validImages: validRawImages.slice(0, 20)
  };
}

export function resolveMarketplaceUrl(listing = {}) {
  const cat = normTr(listing.mainCategory);
  const pt = normTr(listing.propertyType);
  if (cat.includes('arsa') || cat.includes('ticari') || pt.includes('arsa') || pt.includes('is yeri') || pt.includes('dukkan') || pt.includes('ofis')) {
    return { url: 'https://www.facebook.com/marketplace/create/item', mode: 'item' };
  }
  return { url: 'https://www.facebook.com/marketplace/create/rental', mode: 'rental' };
}

function extractLeadingNumber(value) {
  const match = String(value || '').match(/\d+/);
  return match ? match[0] : '';
}

export function mapTransactionPatterns(tx) {
  const t = normTr(tx);
  if (t.includes('kiralik')) {
    return ['kiralik', 'for rent', 'rent', 'аренда'];
  }
  return ['satilik', 'for sale', 'sale', 'продажа'];
}

export function mapPropertyTypePatterns(propertyType) {
  const pt = normTr(propertyType);
  if (pt.includes('daire') || pt.includes('residence') || pt.includes('penthouse')) {
    return ['daire', 'apartman', 'apartment', 'condo', 'квартира'];
  }
  if (pt.includes('ikiz') || pt.includes('townhouse')) {
    return ['townhouse', 'sira ev', 'ikiz', 'таунхаус'];
  }
  return ['ev', 'villa', 'mustakil', 'house', 'bungalow', 'дом'];
}

async function fillMarketplaceInput(page, labelPatterns, value, { useSlowTyping = true } = {}) {
  const text = String(value ?? '').trim();
  if (!text) return false;

  const hit = await page
    .evaluate((patterns) => {
      const norm = (s) =>
        String(s || '')
          .toLocaleLowerCase('tr-TR')
          .replace(/\u0307/g, '')
          .replace(/ğ/g, 'g')
          .replace(/ü/g, 'u')
          .replace(/ş/g, 's')
          .replace(/ı/g, 'i')
          .replace(/ö/g, 'o')
          .replace(/ç/g, 'c')
          .replace(/\s+/g, ' ')
          .trim();
      const normalizedPatterns = patterns.map((p) => norm(p));
      const isMatch = (candidate) => {
        const c = norm(candidate);
        if (!c) return false;
        return normalizedPatterns.some((p) => c === p || c.includes(p));
      };

      const inputs = Array.from(
        document.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]), textarea')
      );

      for (const el of inputs) {
        const rect0 = el.getBoundingClientRect();
        if (rect0.width <= 0 || rect0.height <= 0 || rect0.left > 680) continue;

        const aria = el.getAttribute('aria-label') || '';
        const placeholder = el.getAttribute('placeholder') || '';
        const name = el.getAttribute('name') || '';
        const id = el.id || '';
        const labelEl = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
        const wrapLabel = el.closest('label');
        const labelText = `${labelEl?.textContent || ''} ${wrapLabel?.textContent || ''} ${aria} ${placeholder} ${name}`;

        if (isMatch(labelText)) {
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, tag: el.tagName.toLowerCase() };
        }
      }
      return null;
    }, labelPatterns)
    .catch(() => null);

  if (!hit) return false;

  await page.mouse.move(hit.x, hit.y, { steps: 5 });
  await humanPause(page, 200, 450);
  await page.mouse.click(hit.x, hit.y);
  await humanPause(page, 200, 400);

  if (hit.tag === 'textarea') {
    const active = page.locator('textarea:focus').first();
    if ((await active.count()) > 0) {
      await page.keyboard.press('Control+A').catch(() => {});
      await page.keyboard.press('Backspace').catch(() => {});
      await typeMultilineHumanLike(page, active, text);
      return true;
    }
  }

  await page.keyboard.press('Control+A').catch(() => {});
  await page.keyboard.press('Backspace').catch(() => {});
  if (useSlowTyping) {
    for (const ch of text) {
      await page.keyboard.type(ch, { delay: 45 + Math.floor(Math.random() * 55) });
    }
  } else {
    await page.keyboard.insertText(text);
  }
  await humanPause(page, 400, 850);
  return true;
}

async function selectMarketplaceCombobox(page, labelPatterns, optionPatterns) {
  const trigger = await page
    .evaluate((patterns) => {
      const norm = (s) =>
        String(s || '')
          .toLocaleLowerCase('tr-TR')
          .replace(/\u0307/g, '')
          .replace(/ğ/g, 'g')
          .replace(/ü/g, 'u')
          .replace(/ş/g, 's')
          .replace(/ı/g, 'i')
          .replace(/ö/g, 'o')
          .replace(/ç/g, 'c')
          .replace(/\s+/g, ' ')
          .trim();
      const normPatterns = patterns.map((p) => norm(p));
      const matches = (txt) => {
        const c = norm(txt);
        return Boolean(c) && normPatterns.some((p) => c === p || c.includes(p));
      };

      const combos = Array.from(
        document.querySelectorAll('label[role="combobox"], div[role="combobox"], button[role="combobox"], [aria-haspopup="listbox"], label')
      );

      for (const el of combos) {
        const rect0 = el.getBoundingClientRect();
        if (rect0.width < 60 || rect0.height < 24 || rect0.left > 680) continue;
        const isComboLike =
          el.getAttribute('role') === 'combobox' ||
          el.getAttribute('aria-haspopup') === 'listbox' ||
          Boolean(el.querySelector('[role="combobox"], svg'));
        if (!isComboLike) continue;

        const txt = `${el.innerText || ''} ${el.getAttribute('aria-label') || ''}`;
        if (matches(txt)) {
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
      }
      return null;
    }, labelPatterns)
    .catch(() => null);

  if (!trigger) return false;

  await page.mouse.move(trigger.x, trigger.y, { steps: 5 });
  await humanPause(page, 250, 500);
  await page.mouse.click(trigger.x, trigger.y);
  await humanPause(page, 600, 1100);

  const optionHit = await page
    .evaluate((optPatterns) => {
      const norm = (s) =>
        String(s || '')
          .toLocaleLowerCase('tr-TR')
          .replace(/\u0307/g, '')
          .replace(/ğ/g, 'g')
          .replace(/ü/g, 'u')
          .replace(/ş/g, 's')
          .replace(/ı/g, 'i')
          .replace(/ö/g, 'o')
          .replace(/ç/g, 'c')
          .replace(/\s+/g, ' ')
          .trim();
      const normOpts = optPatterns.map((p) => norm(p));
      const options = Array.from(
        document.querySelectorAll('div[role="option"], div[role="menuitemradio"], div[role="menuitem"], ul[role="listbox"] li')
      );

      for (const opt of options) {
        const rect0 = opt.getBoundingClientRect();
        if (rect0.width <= 0 || rect0.height <= 0) continue;
        const txt = norm(opt.innerText || opt.textContent || '');
        if (!txt) continue;
        if (normOpts.some((p) => txt === p || txt.includes(p))) {
          opt.scrollIntoView({ block: 'center', behavior: 'instant' });
          const r = opt.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: opt.innerText };
        }
      }
      return null;
    }, optionPatterns)
    .catch(() => null);

  if (!optionHit) {
    await page.keyboard.press('Escape').catch(() => {});
    return false;
  }

  await page.mouse.move(optionHit.x, optionHit.y, { steps: 4 });
  await humanPause(page, 200, 450);
  await page.mouse.click(optionHit.x, optionHit.y);
  await humanPause(page, 500, 950);
  return true;
}

async function fillMarketplaceLocation(page, locationText) {
  const query = String(locationText || '').trim();
  if (!query) return false;

  const filled = await fillMarketplaceInput(page, ['konum', 'location', 'şehir', 'city', 'местоположение'], query, {
    useSlowTyping: true
  });
  if (!filled) return false;

  // Wait for autocomplete suggestions and pick the first matching option
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const suggestion = await page
      .evaluate(() => {
        const items = Array.from(
          document.querySelectorAll('ul[role="listbox"] li, div[role="option"], div[role="listbox"] [role="option"]')
        );
        for (const item of items) {
          const r = item.getBoundingClientRect();
          if (r.width > 80 && r.height > 20) {
            return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: (item.innerText || '').trim() };
          }
        }
        return null;
      })
      .catch(() => null);

    if (suggestion) {
      await page.mouse.move(suggestion.x, suggestion.y, { steps: 4 });
      await humanPause(page, 250, 500);
      await page.mouse.click(suggestion.x, suggestion.y);
      await humanPause(page, 500, 950);
      return true;
    }
    await page.waitForTimeout(450);
  }

  return false;
}

async function findMarketplaceActionButton(page, targetLabels) {
  return page
    .evaluate((labels) => {
      const norm = (s) =>
        String(s || '')
          .toLocaleLowerCase('tr-TR')
          .replace(/\u0307/g, '')
          .replace(/ğ/g, 'g')
          .replace(/ü/g, 'u')
          .replace(/ş/g, 's')
          .replace(/ı/g, 'i')
          .replace(/ö/g, 'o')
          .replace(/ç/g, 'c')
          .replace(/\s+/g, ' ')
          .trim();
      const wanted = new Set(labels.map((l) => norm(l)));
      const buttons = Array.from(document.querySelectorAll('div[role="button"], button, a[role="button"]'));

      // Priority 1: Exact semantic label match inside left form column (or anywhere visible)
      for (const btn of buttons) {
        const rect0 = btn.getBoundingClientRect();
        if (rect0.width <= 0 || rect0.height <= 0 || rect0.left > 720) continue;
        const txt = norm(btn.innerText || btn.getAttribute('aria-label') || '');
        if (wanted.has(txt)) {
          btn.scrollIntoView({ block: 'center', behavior: 'instant' });
          const r = btn.getBoundingClientRect();
          return {
            x: r.left + r.width / 2,
            y: r.top + r.height / 2,
            disabled: btn.getAttribute('aria-disabled') === 'true' || Boolean(btn.disabled),
            text: (btn.innerText || btn.getAttribute('aria-label') || '').trim(),
            via: 'label'
          };
        }
      }

      // Priority 2: Structural fallback — bottom-most wide button in left form column
      let best = null;
      let bestEl = null;
      for (const btn of buttons) {
        const r = btn.getBoundingClientRect();
        if (r.width < 120 || r.height < 28 || r.height > 60) continue;
        if (r.left > 560 || r.top < window.innerHeight - 160) continue;
        const txt = (btn.innerText || btn.getAttribute('aria-label') || '').trim();
        if (!txt || txt.length > 28) continue;
        if (!best || r.bottom > best.bottom) {
          bestEl = btn;
          best = {
            bottom: r.bottom,
            disabled: btn.getAttribute('aria-disabled') === 'true' || Boolean(btn.disabled),
            text: txt,
            via: 'bottom-left-structural'
          };
        }
      }
      if (best && bestEl) {
        bestEl.scrollIntoView({ block: 'center', behavior: 'instant' });
        const r = bestEl.getBoundingClientRect();
        return {
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          bottom: r.bottom,
          disabled: best.disabled,
          text: best.text,
          via: best.via
        };
      }
      return null;
    }, targetLabels)
    .catch(() => null);
}

export async function publishToFacebookMarketplace(
  listing,
  caption,
  rawImagePaths,
  settings,
  autoSubmit,
  log,
  options = {}
) {
  const preFlight = validateMarketplacePreFlight(listing, rawImagePaths);
  if (!preFlight.ok) {
    throw new Error(preFlight.errors.join(' '));
  }

  const profileId = options.facebookSafetyProfile || settings.facebookSafetyProfile || 'safe';
  const profile = getSafetyProfile(profileId);
  const maxDailyTotal = Number(settings.facebookMaxDailyPosts) || profile.maxPerDay;
  const maxDailyMarketplace = Number(settings.facebookMarketplaceMaxDailyPosts) || profile.marketplaceMaxPerDay || 4;
  const duplicateCooldownHours = Number(
    settings.facebookMarketplaceDuplicateCooldownHours ?? profile.marketplaceDuplicateCooldownHours ?? 72
  );
  const uniqueImageHash =
    typeof options.facebookUniqueImageHash === 'boolean'
      ? options.facebookUniqueImageHash
      : settings.facebookUniqueImageHash !== false;

  const stats = getFacebookSafetyStats(settings);
  if (stats.last24hCount >= maxDailyTotal) {
    throw new Error(
      `Birleşik Facebook günlük güvenlik kotasına ulaşıldı (${stats.last24hCount}/${maxDailyTotal}). Hesabınızı korumak için Marketplace yayını durduruldu.`
    );
  }
  if (stats.byChannel.marketplace.last24h >= maxDailyMarketplace) {
    throw new Error(
      `Marketplace günlük güvenlik kotasına ulaşıldı (${stats.byChannel.marketplace.last24h}/${maxDailyMarketplace}).`
    );
  }
  if (profile.id !== 'fast' && stats.lastHourCount >= profile.maxPerHour) {
    throw new Error(
      `Facebook saatlik güvenlik kotasına ulaşıldı (${stats.lastHourCount}/${profile.maxPerHour}). Bir süre bekleyin.`
    );
  }

  const dup = findRecentDuplicateMarketplacePost(listing, duplicateCooldownHours);
  if (dup) {
    log(
      'warn',
      `Marketplace atlandı — bu ilan son ${duplicateCooldownHours} saat içinde Marketplace'de zaten listelendi.`
    );
    return {
      status: 'ready_for_review',
      skipped: true,
      summary: `Duplicate koruması: son ${duplicateCooldownHours} saat içinde zaten paylaşıldı`,
      externalUrl: 'https://www.facebook.com/marketplace/you/selling'
    };
  }

  const cleanCaption =
    stripMarketplaceSpamTriggers(String(caption || '').trim()) ||
    generateMarketplaceCaption(listing, settings);
  const target = resolveMarketplaceUrl(listing);

  log(
    'info',
    `🛡️ Marketplace Güvenlik: ${profile.label} | Günlük Marketplace: ${stats.byChannel.marketplace.last24h}/${maxDailyMarketplace} | Birleşik 24s: ${stats.last24hCount}/${maxDailyTotal}`
  );
  if (listing.currency && !['₺', 'TRY'].includes(listing.currency)) {
    log(
      'info',
      `Not: İlan para birimi ${listing.currency}. Facebook Marketplace hesabınızın varsayılan para birimini kullanır; açıklama içine gerçek para birimi eklendi.`
    );
  }
  log('info', `Marketplace ilan sayfası açılıyor: ${target.url}`);

  return withBrowserPage(async (page, keepOpen) => {
    let imageVariantBundle = null;
    try {
      await page.goto(target.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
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
        const snap = await captureDebugSnapshot(page, 'fb-marketplace-restricted-pre', {
          reason: preRestrict.reason
        });
        keepOpen();
        return {
          status: 'error',
          circuitBroken: true,
          summary: `${preRestrict.reason}${snap ? ` (Teşhis: ${snap})` : ''}`,
          externalUrl: page.url()
        };
      }

      const filled = [];
      const skipped = [];

      // 1. Clean raw images (never branded social card!) with optional unique perceptual/file hash
      let uploadImages = preFlight.validImages;
      if (uniqueImageHash) {
        imageVariantBundle = await createUniqueFacebookImages(page.context(), preFlight.validImages, 0, {
          reorder: false
        });
        uploadImages = imageVariantBundle.paths;
        log('info', `${uploadImages.length} orijinal görsel benzersiz hash ile hazırlandı (çerçevesiz).`);
      }

      const imgUpload = await uploadImagesToScope(page, page, uploadImages, log, 'Marketplace', {
        isDialog: false
      });
      if (imgUpload.uploaded) filled.push(`Fotoğraflar (${imgUpload.count})`);
      else skipped.push('Fotoğraflar');

      // 2. Listing fields tailored to rental vs item form
      if (target.mode === 'rental') {
        const txOk = await selectMarketplaceCombobox(
          page,
          ['satılık veya kiralık', 'satış/kiralama', 'home for sale or rent', 'type'],
          mapTransactionPatterns(listing.transactionType)
        );
        if (txOk) filled.push(`İşlem (${listing.transactionType})`);
        else skipped.push('İşlem Tipi');

        const ptOk = await selectMarketplaceCombobox(
          page,
          ['emlak türü', 'konut türü', 'property type', 'тип недвижимости'],
          mapPropertyTypePatterns(listing.propertyType)
        );
        if (ptOk) filled.push(`Emlak Tipi (${listing.propertyType})`);
        else skipped.push('Emlak Tipi');

        const bedrooms = extractLeadingNumber(listing.rooms);
        if (bedrooms) {
          const bedOk = await fillMarketplaceInput(page, [
            'yatak odası',
            'oda sayısı',
            'bedrooms',
            'number of bedrooms',
            'спален'
          ], bedrooms);
          if (bedOk) filled.push(`Yatak Odası (${bedrooms})`);
          else skipped.push('Yatak Odası');
        }

        const baths = extractLeadingNumber(listing.bathrooms);
        if (baths) {
          const bathOk = await fillMarketplaceInput(page, [
            'banyo',
            'bathrooms',
            'number of bathrooms',
            'ванных'
          ], baths);
          if (bathOk) filled.push(`Banyo (${baths})`);
          else skipped.push('Banyo');
        }

        if (listing.areaSqm) {
          const sqmOk = await fillMarketplaceInput(page, [
            'metrekare',
            'alan',
            'square feet',
            'square meters',
            'area'
          ], String(Math.round(Number(listing.areaSqm))));
          if (sqmOk) filled.push(`Alan (${listing.areaSqm} m²)`);
        }
      } else {
        const titleOk = await fillMarketplaceInput(page, ['başlık', 'title', 'название'], listing.title);
        if (titleOk) filled.push('Başlık');
        else skipped.push('Başlık');
      }

      // 3. Price
      const priceOk = await fillMarketplaceInput(
        page,
        ['fiyat', 'price', 'aylık fiyat', 'price per month', 'цена'],
        String(Math.round(Number(listing.price)))
      );
      if (priceOk) filled.push(`Fiyat (${listing.price})`);
      else skipped.push('Fiyat');

      // 4. Location autocomplete
      const locationText = [listing.district, listing.city].filter(Boolean).join(', ') || listing.city;
      if (locationText) {
        const locOk = await fillMarketplaceLocation(page, locationText);
        if (locOk) filled.push(`Konum (${locationText})`);
        else skipped.push(`Konum (${locationText})`);
      }

      // 5. Clean description (no links/phone spam)
      const descOk = await fillMarketplaceInput(
        page,
        ['açıklama', 'konut açıklaması', 'description', 'rental description', 'описание'],
        cleanCaption,
        { useSlowTyping: false }
      );
      if (descOk) filled.push('Açıklama (link/spam temiz)');
      else skipped.push('Açıklama');

      log('success', `Marketplace doldurulan alanlar (${filled.length}): ${filled.join(', ')}`);
      if (skipped.length > 0) {
        log('warn', `Eşleşmeyen / atlanan alanlar: ${skipped.join(', ')}`);
      }

      if (!autoSubmit) {
        keepOpen();
        return {
          status: 'ready_for_review',
          summary: `Marketplace formu dolduruldu (${filled.length} alan). Kontrol edip İleri/Yayınla'ya basın.`,
          externalUrl: page.url()
        };
      }

      // Step 1 -> Step 2 ("İleri" / "Next")
      const nextBtn = await findMarketplaceActionButton(page, ['ileri', 'next', 'далее']);
      if (nextBtn && !nextBtn.disabled) {
        log('info', `Marketplace: "${nextBtn.text}" tıklanıyor (grup çapraz paylaşımı işaretlenmeyecek)...`);
        await humanPause(page, 1400, 2600);
        await page.mouse.move(nextBtn.x, nextBtn.y, { steps: 5 });
        await humanPause(page, 200, 450);
        await page.mouse.click(nextBtn.x, nextBtn.y);
        await humanPause(page, 2200, 3600);
      }

      // Step 2: NEVER check "List in more places" group checkboxes (prevent double posting with facebook_groups)
      const publishBtn = await findMarketplaceActionButton(page, ['yayınla', 'publish', 'опубликовать']);
      if (!publishBtn) {
        const snap = await captureDebugSnapshot(page, 'fb-marketplace-no-publish-btn', { filled, skipped });
        keepOpen();
        return {
          status: 'ready_for_review',
          summary: `Marketplace formu hazırlandı (${filled.length} alan) ancak Yayınla butonu doğrulanamadı.${snap ? ` (Teşhis: ${snap})` : ''}`,
          externalUrl: page.url()
        };
      }

      if (publishBtn.disabled) {
        const snap = await captureDebugSnapshot(page, 'fb-marketplace-publish-disabled', { filled, skipped });
        keepOpen();
        return {
          status: 'ready_for_review',
          summary: `Marketplace Yayınla butonu henüz aktif değil (zorunlu alan eksik olabilir).${snap ? ` (Teşhis: ${snap})` : ''}`,
          externalUrl: page.url()
        };
      }

      await humanPause(page, 1800, 3400);
      await page.mouse.move(publishBtn.x, publishBtn.y, { steps: 5 });
      await humanPause(page, 200, 450);
      await page.mouse.click(publishBtn.x, publishBtn.y);
      await humanPause(page, 3000, 4800);

      const postRestrict = await detectFacebookRestriction(page);
      if (postRestrict.restricted) {
        const snap = await captureDebugSnapshot(page, 'fb-marketplace-restricted-post', {
          reason: postRestrict.reason
        });
        keepOpen();
        return {
          status: 'error',
          circuitBroken: true,
          summary: `${postRestrict.reason}${snap ? ` (Teşhis: ${snap})` : ''}`,
          externalUrl: page.url()
        };
      }

      const confirmed =
        /\/marketplace\/you\/selling/i.test(page.url()) ||
        (await page
          .evaluate(() => {
            const t = (document.body?.innerText || '').toLocaleLowerCase('tr-TR');
            return (
              t.includes('ilanın yayınlandı') ||
              t.includes('inceleniyor') ||
              t.includes('listing published') ||
              t.includes('under review')
            );
          })
          .catch(() => false));

      if (confirmed) {
        recordFacebookPost({
          channel: 'marketplace',
          listingId: listing.id,
          listingTitle: listing.title,
          listingFingerprint: buildListingFingerprint(listing),
          targetId: 'marketplace',
          targetUrl: 'https://www.facebook.com/marketplace/',
          targetName: 'Facebook Marketplace',
          status: 'published'
        });
        log('success', 'Facebook Marketplace ilanı başarıyla gönderildi!');
        return {
          status: 'published',
          summary: `Facebook Marketplace'de yayınlandı (${filled.length} alan, ${preFlight.validImages.length} orijinal görsel)`,
          externalUrl: page.url()
        };
      }

      const snap = await captureDebugSnapshot(page, 'fb-marketplace-unconfirmed', { filled });
      keepOpen();
      return {
        status: 'ready_for_review',
        summary: `Marketplace Yayınla tıklandı ancak onay ekranı doğrulanamadı. Chrome sekmesinden kontrol edin.${snap ? ` (Teşhis: ${snap})` : ''}`,
        externalUrl: page.url()
      };
    } finally {
      imageVariantBundle?.cleanup();
    }
  });
}
