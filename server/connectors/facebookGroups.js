import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { withBrowserPage, detectAuthOrCaptcha, captureDebugSnapshot } from './browserSession.js';
import {
  UPLOADS_DIR,
  recordFacebookGroupPost,
  getFacebookSafetyStats,
  findRecentDuplicateGroupPost
} from '../store.js';
import { generateFacebookGroupCaption } from '../../src/utils/captionGenerator.js';
import { getSafetyProfile } from '../../src/utils/facebookSafety.js';

const RESERVED_GROUP_SLUGS = new Set([
  'feed',
  'discover',
  'joins',
  'create',
  'notifications',
  'search',
  'your_groups',
  'members',
  'categories',
  'manage',
  'admin',
  'pending',
  'posts',
  'media',
  'files',
  'events',
  'about',
  'buy_sell_discussion'
]);

const RESTRICTION_PATTERNS = [
  /geçici olarak engellend/i,
  /bu özelliği geçici olarak kullanamazsınız/i,
  /çok hızlı gidiyorsunuz/i,
  /hesabınız kısıtlandı/i,
  /hesabın kısıtlandı/i,
  /şüpheli etkinlik/i,
  /topluluk standartlarımıza aykırı/i,
  /spam olarak/i,
  /gönderi paylaşman engellendi/i,
  /gönderi paylaşamazsın/i,
  /kimliğini doğrula/i,
  /oturumun süresi doldu/i,
  /temporarily blocked/i,
  /can't use this feature right now/i,
  /you'?re going too fast/i,
  /you are going too fast/i,
  /account restricted/i,
  /suspicious activity/i,
  /goes against our community standards/i,
  /marked as spam/i,
  /confirm your identity/i,
  /limit how often you can post/i
];

function randomInt(min, max) {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

async function humanPause(page, minMs, maxMs) {
  const ms = randomInt(minMs, maxMs);
  await page.waitForTimeout(ms);
}

export function isValidGroupUrl(url) {
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/groups\/([^/?#]+)/i);
    if (!match) return false;
    const slug = match[1].toLowerCase();
    return (
      (parsed.hostname.includes('facebook.com') || parsed.hostname.includes('fb.com')) &&
      !RESERVED_GROUP_SLUGS.has(slug)
    );
  } catch {
    return false;
  }
}

async function detectFacebookRestriction(page) {
  const url = page.url().toLowerCase();
  if (
    url.includes('/checkpoint') ||
    url.includes('/disabled') ||
    url.includes('/locked') ||
    url.includes('account_status') ||
    url.includes('two_step_verification')
  ) {
    return {
      restricted: true,
      reason: `Güvenlik / kısıtlama ekranı algılandı (${page.url()})`
    };
  }

  const textSample = await page
    .evaluate(() => {
      const dialogTexts = Array.from(document.querySelectorAll('div[role="dialog"], div[role="alert"]'))
        .map((el) => el.innerText || '')
        .join('\n');
      const bodyTop = (document.body?.innerText || '').slice(0, 3500);
      return `${dialogTexts}\n${bodyTop}`;
    })
    .catch(() => '');

  for (const re of RESTRICTION_PATTERNS) {
    const match = textSample.match(re);
    if (match) {
      return {
        restricted: true,
        reason: `Facebook kısıtlama/spam uyarısı algılandı: "${match[0]}"`
      };
    }
  }

  return { restricted: false };
}

function reorderImagesForGroup(imagePaths, groupIndex) {
  if (imagePaths.length <= 2) return [...imagePaths];
  const [cover, ...rest] = imagePaths;
  // Rotate and lightly shuffle secondary photos differently for each group
  const shift = groupIndex % rest.length;
  const rotated = [...rest.slice(shift), ...rest.slice(0, shift)];
  if (groupIndex % 2 === 1 && rotated.length >= 2) {
    const swapped = [...rotated];
    [swapped[0], swapped[swapped.length - 1]] = [swapped[swapped.length - 1], swapped[0]];
    return [cover, ...swapped];
  }
  return [cover, ...rotated];
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

async function createUniqueGroupImages(context, imagePaths, groupIndex) {
  const ordered = reorderImagesForGroup(imagePaths, groupIndex);
  const tempDir = path.join(UPLOADS_DIR, `.fb-tmp-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`);
  fs.mkdirSync(tempDir, { recursive: true });

  const outPaths = [];
  let helperPage = null;

  try {
    helperPage = await context.newPage();

    for (let idx = 0; idx < ordered.length; idx++) {
      const srcPath = ordered[idx];
      const outPath = path.join(tempDir, `grp${groupIndex + 1}-img${idx + 1}-${crypto.randomUUID().slice(0, 6)}.jpg`);

      try {
        const rawBuf = fs.readFileSync(srcPath);
        const mime = getMimeType(srcPath);
        const dataUrl = `data:${mime};base64,${rawBuf.toString('base64')}`;

        // Imperceptible 1-3px crop + tiny brightness nudge + varied JPEG quality
        // Changes both exact file hash (SHA256/MD5) and perceptual hash (PDQ/dHash)
        const cropLeft = randomInt(1, 3);
        const cropTop = randomInt(1, 3);
        const cropRight = randomInt(1, 3);
        const cropBottom = randomInt(1, 3);
        const brightness = (0.988 + Math.random() * 0.024).toFixed(3); // 0.988 .. 1.012
        const quality = Number((0.9 + Math.random() * 0.045).toFixed(3)); // 0.900 .. 0.945

        const processedBase64 = await helperPage.evaluate(
          async ({ src, cl, ct, cr, cb, br, q }) => {
            const img = new Image();
            await new Promise((resolve, reject) => {
              img.onload = resolve;
              img.onerror = reject;
              img.src = src;
            });

            const canCrop = img.naturalWidth > 120 && img.naturalHeight > 120;
            const sx = canCrop ? cl : 0;
            const sy = canCrop ? ct : 0;
            const sw = canCrop ? img.naturalWidth - cl - cr : img.naturalWidth;
            const sh = canCrop ? img.naturalHeight - ct - cb : img.naturalHeight;

            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, sw);
            canvas.height = Math.max(1, sh);
            const ctx = canvas.getContext('2d');
            ctx.filter = `brightness(${br})`;
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

            const outUrl = canvas.toDataURL('image/jpeg', q);
            return outUrl.split(',')[1] || '';
          },
          {
            src: dataUrl,
            cl: cropLeft,
            ct: cropTop,
            cr: cropRight,
            cb: cropBottom,
            br: brightness,
            q: quality
          }
        );

        if (processedBase64) {
          fs.writeFileSync(outPath, Buffer.from(processedBase64, 'base64'));
          outPaths.push(outPath);
          continue;
        }
      } catch {
        // Fallback: copy with unique trailing harmless bytes so file hash still differs
      }

      const fallbackExt = path.extname(srcPath) || '.jpg';
      const fallbackPath = path.join(tempDir, `grp${groupIndex + 1}-raw${idx + 1}${fallbackExt}`);
      const original = fs.readFileSync(srcPath);
      const salt = Buffer.from(`\n<!-- eo:${crypto.randomUUID()} -->`);
      fs.writeFileSync(fallbackPath, Buffer.concat([original, salt]));
      outPaths.push(fallbackPath);
    }
  } finally {
    if (helperPage) {
      await helperPage.close().catch(() => {});
    }
  }

  return {
    paths: outPaths,
    cleanup: () => {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // best-effort temp cleanup
      }
    }
  };
}

async function extractGroupsFromPage(page) {
  return page.evaluate((reservedList) => {
    const reserved = new Set(reservedList);
    const ignoreNames = new Set([
      'grubu gör',
      'gruba git',
      'view group',
      'see group',
      'daha fazla',
      'more',
      'katıl',
      'join',
      'ziyaret et',
      'visit',
      'tümünü gör',
      'see all',
      'hepsini gör',
      'bildirimler',
      'notifications'
    ]);

    const found = new Map();

    const collectFromRoot = (root) => {
      if (!root) return;
      const anchors = root.querySelectorAll('a[href*="/groups/"]');
      for (const a of anchors) {
        const href = a.getAttribute('href') || '';
        let parsed;
        try {
          parsed = new URL(href, 'https://www.facebook.com');
        } catch {
          continue;
        }
        const match = parsed.pathname.match(/^\/groups\/([^/?#]+)\/?$/i);
        if (!match) continue;

        const slug = match[1];
        const lowerSlug = slug.toLowerCase();
        if (reserved.has(lowerSlug)) continue;

        const rawText = (a.innerText || a.getAttribute('aria-label') || '')
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean);

        const candidateName =
          rawText.find((line) => {
            const lower = line.toLocaleLowerCase('tr-TR');
            if (line.length < 2) return false;
            if (ignoreNames.has(lower)) return false;
            if (/^(son etkinlik|last active|üyeler|members|\d+\s*(üye|member|yeni|new|gönderi|post))/i.test(lower)) {
              return false;
            }
            return true;
          }) || '';

        const normUrl = `https://www.facebook.com/groups/${slug}/`;
        const key = lowerSlug;

        const existing = found.get(key);
        if (!existing) {
          if (candidateName) {
            found.set(key, { name: candidateName, url: normUrl, slug });
          }
        } else if (candidateName && candidateName.length > existing.name.length && candidateName.length <= 120) {
          if (!candidateName.includes('·')) {
            existing.name = candidateName;
          }
        }
      }
    };

    const main = document.querySelector('[role="main"]');
    collectFromRoot(main);

    if (found.size < 2) {
      collectFromRoot(document.body);
    }

    return Array.from(found.values());
  }, Array.from(RESERVED_GROUP_SLUGS));
}

export async function syncFacebookJoinedGroups() {
  return withBrowserPage(async (page, keepOpen) => {
    await page.goto('https://www.facebook.com/groups/joins/?nav_source=tab', {
      waitUntil: 'domcontentloaded',
      timeout: 45000
    });
    await page.waitForTimeout(2800);

    const authCheck = await detectAuthOrCaptcha(page);
    if (authCheck.blocked) {
      keepOpen();
      return {
        ok: false,
        needsLogin: true,
        groups: [],
        message:
          'EmlakOtomat Chrome penceresinde Facebook oturumu açık değil. Açılan Chrome penceresinden Facebook hesabınıza bir kez giriş yapın, ardından tekrar "Gruplarımı Getir" butonuna tıklayın.'
      };
    }

    let previousCount = 0;
    let stableRounds = 0;
    let groups = await extractGroupsFromPage(page);

    for (let round = 0; round < 14; round++) {
      await page.evaluate(() => {
        window.scrollBy(0, 1200);
        const scrollables = Array.from(document.querySelectorAll('[role="main"] div, [role="navigation"] div')).filter(
          (el) => {
            const style = window.getComputedStyle(el);
            return (
              (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
              el.scrollHeight > el.clientHeight + 100
            );
          }
        );
        for (const el of scrollables) {
          el.scrollTop = el.scrollHeight;
        }
      });
      await page.waitForTimeout(900);

      groups = await extractGroupsFromPage(page);
      if (groups.length > previousCount) {
        previousCount = groups.length;
        stableRounds = 0;
      } else {
        stableRounds++;
        if (stableRounds >= 2) break;
      }
    }

    if (groups.length === 0) {
      await page.goto('https://www.facebook.com/groups/feed/', {
        waitUntil: 'domcontentloaded',
        timeout: 45000
      });
      await page.waitForTimeout(2500);
      groups = await extractGroupsFromPage(page);
    }

    if (groups.length === 0) {
      keepOpen();
      return {
        ok: false,
        needsLogin: false,
        groups: [],
        message:
          'Üye olduğunuz Facebook grubu algılanamadı. Açık Chrome penceresinde doğru Facebook hesabıyla giriş yaptığınızdan ve grupların göründüğünden emin olun.'
      };
    }

    return {
      ok: true,
      needsLogin: false,
      groups,
      message: `${groups.length} Facebook grubu başarıyla çekildi!`
    };
  });
}

async function ensureDiscussionTabIfBuySell(page, log, groupName) {
  const discussionTab = page
    .locator('a[role="tab"], div[role="tab"], a[href*="/groups/"]')
    .filter({ hasText: /^(tartışma|discussion)$/i })
    .first();

  try {
    if ((await discussionTab.count()) > 0 && (await discussionTab.isVisible({ timeout: 1500 }))) {
      const selected = await discussionTab.getAttribute('aria-selected');
      if (selected !== 'true') {
        log('info', `"${groupName}": Tartışma sekmesine geçiliyor...`);
        await discussionTab.click({ timeout: 4000 });
        await humanPause(page, 1400, 2200);
      }
    }
  } catch {
    // Non-fatal
  }
}

async function simulateNaturalGroupArrival(page) {
  await humanPause(page, 2200, 4200);
  const scrollDist = randomInt(140, 320);
  await page.evaluate((y) => window.scrollBy({ top: y, behavior: 'smooth' }), scrollDist).catch(() => {});
  await humanPause(page, 700, 1500);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' })).catch(() => {});
  await humanPause(page, 700, 1400);
}

async function openComposer(page) {
  const candidates = [
    page.getByRole('button', { name: /bir şeyler yaz|tartışma başlat|gönderi oluştur|write something|start discussion|create a post|напишите что-нибудь/i }).first(),
    page.locator('div[role="button"]').filter({ hasText: /bir şeyler yaz|tartışma başlat|write something|start discussion|напишите что-нибудь/i }).first(),
    page.locator('div[role="button"]').filter({ hasText: /fotoğraf\/video|photo\/video|фото\/видео/i }).first(),
    page.getByText(/bir şeyler yaz\.\.\.|write something\.\.\.|herkese açık bir gönderi oluştur/i).first()
  ];

  for (const loc of candidates) {
    try {
      if ((await loc.count()) > 0 && (await loc.isVisible({ timeout: 2200 }))) {
        await loc.scrollIntoViewIfNeeded().catch(() => {});
        await humanPause(page, 350, 850);
        await loc.click({ timeout: 5000 });
        return true;
      }
    } catch {
      // try next selector
    }
  }

  // Language-independent structural fallback:
  // In Facebook groups, the composer pill is a wide rounded div[role="button"] near the top of [role="main"]
  // sitting next to the logged-in user's profile avatar inside the same card.
  const structuralHit = await page
    .evaluate(() => {
      const main = document.querySelector('[role="main"]') || document.body;
      const buttons = Array.from(main.querySelectorAll('div[role="button"]'));
      for (const btn of buttons) {
        const r = btn.getBoundingClientRect();
        if (r.width < 220 || r.height < 30 || r.height > 72) continue;
        if (r.top < 80 || r.top > 780) continue;
        const container = btn.parentElement?.parentElement;
        if (!container) continue;
        const hasAvatar = Boolean(container.querySelector('svg image, img[height="40"], img[width="40"], a[href*="/user/"], a[href*="/profile.php"]'));
        const txt = (btn.innerText || '').trim();
        if (hasAvatar && txt.length >= 3 && txt.length <= 80) {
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

async function findFacebookPostButton(dialog) {
  // 1. Turkish-safe normalized label search inside composer dialog (TR + EN + RU)
  const labelHit = await dialog
    .evaluate((dlg) => {
      const norm = (s) =>
        String(s || '')
          .toLocaleLowerCase('tr-TR')
          .replace(/\u0307/g, '')
          .replace(/\s+/g, ' ')
          .trim();
      const targetLabels = new Set(['paylaş', 'gönderi paylaş', 'gönder', 'post', 'publish', 'опубликовать']);
      const candidates = dlg.querySelectorAll('div[role="button"], button');
      for (const el of candidates) {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        const raw = (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
        if (targetLabels.has(norm(raw))) {
          return {
            x: r.left + r.width / 2,
            y: r.top + r.height / 2,
            disabled: el.getAttribute('aria-disabled') === 'true' || Boolean(el.disabled),
            via: 'label',
            text: raw
          };
        }
      }

      // 2. Language-independent structural fallback: bottom-most wide submit button inside composer dialog
      const dr = dlg.getBoundingClientRect();
      let best = null;
      for (const el of candidates) {
        const r = el.getBoundingClientRect();
        if (r.width < 180 || r.height < 28 || r.height > 58) continue;
        if (r.top < dr.bottom - 110 || r.bottom > dr.bottom + 4) continue;
        const raw = (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
        if (!raw || raw.length > 32) continue;
        if (!best || r.bottom > best.bottom) {
          best = {
            x: r.left + r.width / 2,
            y: r.top + r.height / 2,
            bottom: r.bottom,
            disabled: el.getAttribute('aria-disabled') === 'true' || Boolean(el.disabled),
            via: 'bottom-structural',
            text: raw
          };
        }
      }
      return best;
    })
    .catch(() => null);

  return labelHit;
}

async function findComposerDialog(page) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const dialogs = page.locator('div[role="dialog"]');
    const count = await dialogs.count();
    for (let i = count - 1; i >= 0; i--) {
      const dlg = dialogs.nth(i);
      if (!(await dlg.isVisible().catch(() => false))) continue;
      const hasTextbox = (await dlg.locator('div[role="textbox"][contenteditable="true"]').count()) > 0;
      const hasPostBtn =
        (await dlg.getByRole('button', { name: /^(paylaş|gönderi paylaş|post|gönder|publish)$/i }).count()) > 0;
      if (hasTextbox || hasPostBtn) {
        return dlg;
      }
    }
    await page.waitForTimeout(350);
  }
  return null;
}

async function uploadImagesToDialog(page, dialog, imagePaths, log, groupName) {
  if (!imagePaths.length) return { uploaded: false, count: 0 };

  log('info', `"${groupName}": ${imagePaths.length} fotoğraf ekleniyor...`);
  let attached = false;

  const directInput = dialog.locator('input[type="file"][accept*="image"], input[type="file"]').first();
  if ((await directInput.count()) > 0) {
    try {
      await directInput.setInputFiles(imagePaths);
      attached = true;
    } catch {
      attached = false;
    }
  }

  if (!attached) {
    const photoBtn = dialog
      .locator('[aria-label*="Fotoğraf"], [aria-label*="Photo"], div[role="button"]:has-text("Fotoğraf"), div[role="button"]:has-text("Photo")')
      .first();

    if ((await photoBtn.count()) > 0) {
      try {
        const chooserPromise = page.waitForEvent('filechooser', { timeout: 3000 }).catch(() => null);
        await photoBtn.click({ timeout: 4000 });
        const chooser = await chooserPromise;
        if (chooser) {
          await chooser.setFiles(imagePaths);
          attached = true;
        } else {
          await page.waitForTimeout(800);
          const revealedInput = dialog.locator('input[type="file"]').first();
          if ((await revealedInput.count()) > 0) {
            await revealedInput.setInputFiles(imagePaths);
            attached = true;
          }
        }
      } catch {
        // handled below
      }
    }
  }

  if (!attached) {
    log('warn', `"${groupName}": Fotoğraf yükleme alanı bulunamadı, yalnızca metinle devam ediliyor.`);
    return { uploaded: false, count: 0 };
  }

  const deadline = Date.now() + 30000;
  let previewCount = 0;

  while (Date.now() < deadline) {
    const status = await dialog
      .evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('div[role="dialog"] img')).filter((img) => {
          const src = img.getAttribute('src') || '';
          const rect = img.getBoundingClientRect();
          return (
            rect.width >= 48 &&
            rect.height >= 48 &&
            (src.startsWith('blob:') || src.includes('scontent') || src.includes('fbcdn'))
          );
        });
        const busy =
          document.querySelectorAll('div[role="dialog"] [role="progressbar"], div[role="dialog"] [aria-label*="Yükleniyor"], div[role="dialog"] [aria-label*="Uploading"]')
            .length > 0;
        return { imgCount: imgs.length, busy };
      })
      .catch(() => ({ imgCount: 0, busy: false }));

    previewCount = status.imgCount;
    if (previewCount > 0 && !status.busy) {
      await humanPause(page, 1200, 2200);
      break;
    }
    await page.waitForTimeout(800);
  }

  log('info', `"${groupName}": Fotoğraflar işlendi (${imagePaths.length} dosya eklendi).`);
  return { uploaded: true, count: imagePaths.length };
}

async function typeMultilineHumanLike(page, textbox, text) {
  await textbox.waitFor({ state: 'visible', timeout: 8000 });
  await humanPause(page, 400, 900);
  await textbox.click();
  await humanPause(page, 350, 750);

  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 0) {
      await page.keyboard.insertText(line);
      await humanPause(page, 55, 165);
    }
    if (i < lines.length - 1) {
      await page.keyboard.press('Shift+Enter');
      await humanPause(page, line.length === 0 ? 150 : 40, line.length === 0 ? 320 : 110);
    }
  }
  await humanPause(page, 700, 1400);
}

export async function publishToFacebookGroups(listing, caption, imagePaths, settings, autoSubmit, log, options = {}) {
  const allSavedGroups = settings.facebookGroups || [];
  const requestedIds = Array.isArray(options.facebookGroupIds) ? options.facebookGroupIds : null;

  let activeGroups;
  if (requestedIds && requestedIds.length > 0) {
    const idOrder = new Map(requestedIds.map((id, idx) => [id, idx]));
    activeGroups = allSavedGroups
      .filter((g) => idOrder.has(g.id) && g.url && isValidGroupUrl(g.url) && !g.url.includes('ornek-'))
      .sort((a, b) => idOrder.get(a.id) - idOrder.get(b.id));
  } else {
    activeGroups = allSavedGroups.filter(
      (g) => g.enabled && g.url && isValidGroupUrl(g.url) && !g.url.includes('ornek-')
    );
  }

  if (activeGroups.length === 0) {
    throw new Error(
      'Paylaşım yapılacak Facebook grubu seçilmedi. Önce "Gruplarımı Getir" ile gruplarınızı çekin ve en az 1 grup seçin.'
    );
  }

  const profileId = options.facebookSafetyProfile || settings.facebookSafetyProfile || 'safe';
  const profile = getSafetyProfile(profileId);
  const maxDailyPosts = Number(settings.facebookMaxDailyPosts) || profile.maxPerDay;
  const duplicateCooldownHours = Number(settings.facebookDuplicateCooldownHours ?? 24);
  const uniqueImageHash =
    typeof options.facebookUniqueImageHash === 'boolean'
      ? options.facebookUniqueImageHash
      : settings.facebookUniqueImageHash !== false;

  const validImages = (imagePaths || []).filter((p) => fs.existsSync(p)).slice(0, 10);
  const varyText = options.varyFacebookText !== false;
  const customGroupCaptions = options.facebookGroupCaptions || {};

  const initialStats = getFacebookSafetyStats(settings);
  log(
    'info',
    `🛡️ Güvenlik Profili: ${profile.label} | Son 24 saat: ${initialStats.last24hCount}/${maxDailyPosts} grup, Son 1 saat: ${initialStats.lastHourCount}/${profile.maxPerHour} grup`
  );

  let postedCount = 0;
  let skippedCount = 0;
  let reviewCount = 0;
  let failedCount = 0;
  let circuitBrokenReason = null;

  for (let i = 0; i < activeGroups.length; i++) {
    const group = activeGroups[i];

    // 1. Check daily & hourly safety quotas before opening next group
    const stats = getFacebookSafetyStats(settings);
    if (stats.last24hCount >= maxDailyPosts) {
      log(
        'warn',
        `🛡️ Günlük güvenlik kotasına ulaşıldı (${stats.last24hCount}/${maxDailyPosts} grup). Hesabınızı korumak için kalan ${activeGroups.length - i} grup durduruldu.`
      );
      break;
    }
    if (profile.id !== 'fast' && stats.lastHourCount >= profile.maxPerHour) {
      log(
        'warn',
        `🛡️ Saatlik güvenlik kotasına ulaşıldı (${stats.lastHourCount}/${profile.maxPerHour} grup). Hesabınızı korumak için kalan ${activeGroups.length - i} grup durduruldu.`
      );
      break;
    }

    // 2. Duplicate protection (same listing -> same group within cooldown hours)
    if (duplicateCooldownHours > 0) {
      const dup = findRecentDuplicateGroupPost(listing.id, group.url, duplicateCooldownHours);
      if (dup) {
        skippedCount++;
        log(
          'warn',
          `[${i + 1}/${activeGroups.length}] "${group.name}" atlandı — bu ilan son ${duplicateCooldownHours} saat içinde bu grupta zaten paylaşıldı.`
        );
        continue;
      }
    }

    // 3. Prepare per-group text (combinatorial zero-AI variation or explicit custom text)
    let groupCaption = caption;
    let variationLabel = 'Standart Metin';

    if (typeof customGroupCaptions[group.id] === 'string' && customGroupCaptions[group.id].trim()) {
      groupCaption = customGroupCaptions[group.id].trim();
      variationLabel = 'Özel / Önizlenen Varyasyon';
    } else if (varyText) {
      const generated = generateFacebookGroupCaption(listing, settings, i, {
        groupSeed: group.id || group.url || group.name
      });
      groupCaption = generated.text;
      variationLabel = generated.styleLabel;
    }

    log('info', `[${i + 1}/${activeGroups.length}] "${group.name}" grubu açılıyor... (Metin: ${variationLabel})`);

    const groupResult = await withBrowserPage(async (page, keepOpen) => {
      let imageVariantBundle = null;
      try {
        await page.goto(group.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await simulateNaturalGroupArrival(page);

        const authCheck = await detectAuthOrCaptcha(page);
        if (authCheck.blocked) {
          keepOpen();
          return { status: 'needs_login', message: authCheck.reason };
        }

        const preRestrict = await detectFacebookRestriction(page);
        if (preRestrict.restricted) {
          const snap = await captureDebugSnapshot(page, 'fb-restricted-pre', { groupName: group.name, reason: preRestrict.reason });
          keepOpen();
          return { status: 'circuit_break', message: `${preRestrict.reason}${snap ? ` (Teşhis: ${snap})` : ''}` };
        }

        await ensureDiscussionTabIfBuySell(page, log, group.name);

        const opened = await openComposer(page);
        if (!opened) {
          const snap = await captureDebugSnapshot(page, 'fb-no-composer', { groupName: group.name, url: group.url });
          keepOpen();
          return {
            status: 'error',
            message: `"${group.name}" grubunda paylaşım kutusu bulunamadı. Gruba üye olduğunuzdan ve paylaşım izniniz olduğundan emin olun.${snap ? ` (Teşhis: ${snap})` : ''}`
          };
        }

        const dialog = await findComposerDialog(page);
        if (!dialog) {
          const snap = await captureDebugSnapshot(page, 'fb-no-dialog', { groupName: group.name });
          keepOpen();
          return {
            status: 'error',
            message: `"${group.name}" grubunda gönderi penceresi açılamadı. Chrome sekmesini kontrol edin.${snap ? ` (Teşhis: ${snap})` : ''}`
          };
        }
        await humanPause(page, 800, 1500);

        // Prepare unique image hashes + per-group photo order before uploading
        let imagesForThisGroup = validImages;
        if (validImages.length > 0 && uniqueImageHash) {
          imageVariantBundle = await createUniqueGroupImages(page.context(), validImages, i);
          imagesForThisGroup = imageVariantBundle.paths;
          log('info', `"${group.name}": ${imagesForThisGroup.length} görsel benzersiz dosya hash'i ve sıralama ile hazırlandı.`);
        }

        log('info', `"${group.name}": metin insan hızında yazılıyor (${groupCaption.length} karakter)...`);
        const textbox = dialog.locator('div[role="textbox"][contenteditable="true"]').first();
        await typeMultilineHumanLike(page, textbox, groupCaption);

        if (imagesForThisGroup.length > 0) {
          await uploadImagesToDialog(page, dialog, imagesForThisGroup, log, group.name);
        }

        if (!autoSubmit) {
          keepOpen();
          return {
            status: 'ready_for_review',
            message: `"${group.name}" grubunda gönderi hazırlandı (${variationLabel})! Açık Chrome sekmesinden kontrol edip Paylaş'a basabilirsiniz.`
          };
        }

        log('info', `"${group.name}": Paylaş butonu kontrol ediliyor...`);
        try {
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

          if (!postBtnHit) {
            const snap = await captureDebugSnapshot(page, 'fb-no-post-btn', { groupName: group.name });
            keepOpen();
            return {
              status: 'ready_for_review',
              message: `"${group.name}" grubunda metin ve görseller hazırlandı ancak Paylaş butonu bulunamadı. Chrome sekmesinden onaylayın.${snap ? ` (Teşhis: ${snap})` : ''}`
            };
          }

          if (postBtnHit.disabled) {
            const snap = await captureDebugSnapshot(page, 'fb-post-btn-disabled', { groupName: group.name });
            keepOpen();
            return {
              status: 'ready_for_review',
              message: `"${group.name}" grubunda Paylaş butonu aktif olmadı (görsel yükleniyor olabilir). Chrome sekmesinden tamamlayın.${snap ? ` (Teşhis: ${snap})` : ''}`
            };
          }

          // Natural review pause before hitting Paylaş
          await humanPause(page, 1800, 3600);
          await page.mouse.move(postBtnHit.x, postBtnHit.y, { steps: 5 });
          await humanPause(page, 200, 450);
          await page.mouse.click(postBtnHit.x, postBtnHit.y);

          const closed = await dialog
            .waitFor({ state: 'hidden', timeout: 22000 })
            .then(() => true)
            .catch(() => false);

          await humanPause(page, 1800, 2800);

          // Circuit breaker check immediately after posting
          const postRestrict = await detectFacebookRestriction(page);
          if (postRestrict.restricted) {
            const snap = await captureDebugSnapshot(page, 'fb-restricted-post', { groupName: group.name, reason: postRestrict.reason });
            keepOpen();
            return { status: 'circuit_break', message: `${postRestrict.reason}${snap ? ` (Teşhis: ${snap})` : ''}` };
          }

          const bodySnippet = await page
            .evaluate(() => (document.body?.innerText || '').slice(0, 4000).toLocaleLowerCase('tr-TR'))
            .catch(() => '');

          const pendingApproval =
            bodySnippet.includes('onay için gönderildi') ||
            bodySnippet.includes('yönetici onay') ||
            bodySnippet.includes('pending approval') ||
            bodySnippet.includes('submitted for approval');

          if (closed || pendingApproval) {
            return {
              status: 'published',
              message: pendingApproval
                ? `"${group.name}" grubunda gönderi yönetici onayına gönderildi! (${variationLabel})`
                : `"${group.name}" grubunda otomatik paylaşıldı! (${variationLabel})`
            };
          }

          const snap = await captureDebugSnapshot(page, 'fb-post-unconfirmed', { groupName: group.name });
          keepOpen();
          return {
            status: 'ready_for_review',
            message: `"${group.name}" grubunda Paylaş tıklandı ancak pencere kapanmadı. Chrome sekmesinden doğrulayın.${snap ? ` (Teşhis: ${snap})` : ''}`
          };
        } catch {
          const snap = await captureDebugSnapshot(page, 'fb-post-exception', { groupName: group.name });
          keepOpen();
          return {
            status: 'ready_for_review',
            message: `"${group.name}" grubunda metin ve görseller hazırlandı ancak Paylaş butonu doğrulanamadı. Chrome sekmesinden onaylayın.${snap ? ` (Teşhis: ${snap})` : ''}`
          };
        }
      } finally {
        imageVariantBundle?.cleanup();
      }
    });

    if (groupResult.status === 'needs_login') {
      log('warn', groupResult.message);
      return {
        status: 'needs_login',
        summary: groupResult.message,
        externalUrl: group.url
      };
    }

    if (groupResult.status === 'circuit_break') {
      circuitBrokenReason = groupResult.message;
      const remaining = activeGroups.length - i - 1;
      log(
        'error',
        `🛑 ACİL FREN DEVREDE: ${groupResult.message} — Hesap güvenliği için kalan ${remaining} grup durduruldu!`
      );
      break;
    }

    if (groupResult.status === 'published') {
      postedCount++;
      recordFacebookGroupPost({
        listingId: listing.id,
        listingTitle: listing.title,
        groupId: group.id,
        groupUrl: group.url,
        groupName: group.name,
        status: 'published'
      });
      log('success', groupResult.message);
    } else if (groupResult.status === 'ready_for_review') {
      reviewCount++;
      log('warn', groupResult.message);
    } else {
      failedCount++;
      log('error', groupResult.message);
    }

    // 4. Smart anti-ban delay & periodic batch break before next group
    if (i < activeGroups.length - 1) {
      const completedSoFar = postedCount + reviewCount;
      let waitSec;
      let isBatchBreak = false;

      if (
        profile.batchBreakEvery > 0 &&
        completedSoFar > 0 &&
        completedSoFar % profile.batchBreakEvery === 0
      ) {
        waitSec = randomInt(profile.batchBreakMinSec, profile.batchBreakMaxSec);
        isBatchBreak = true;
      } else if (profile.id === 'fast') {
        const base = Math.max(5, Number(settings.groupDelaySeconds) || 15);
        waitSec = randomInt(base, base + 10);
      } else {
        waitSec = randomInt(profile.minDelaySec, profile.maxDelaySec);
      }

      if (isBatchBreak) {
        log(
          'info',
          `☕ Güvenlik molası (${completedSoFar} grup tamamlandı): Hesap güvenliği için sonraki gruptan önce ${waitSec} sn bekleniyor...`
        );
      } else {
        log(
          'info',
          `🛡️ Spam koruması (${profile.shortLabel}): Sonraki gruptan önce ${waitSec} sn bekleniyor...`
        );
      }
      await new Promise((r) => setTimeout(r, waitSec * 1000));
    }
  }

  if (circuitBrokenReason) {
    return {
      status: 'error',
      summary: `Acil Fren durdurdu (${postedCount} paylaşıldı): ${circuitBrokenReason}`,
      externalUrl: activeGroups[0].url
    };
  }

  if (postedCount === activeGroups.length) {
    return {
      status: 'published',
      summary: `${postedCount}/${activeGroups.length} Facebook grubunda güvenle paylaşıldı`,
      externalUrl: activeGroups[0].url
    };
  }
  if (postedCount > 0 || reviewCount > 0 || skippedCount > 0) {
    const parts = [
      postedCount ? `${postedCount} paylaşıldı` : null,
      skippedCount ? `${skippedCount} atlandı (24s koruma)` : null,
      reviewCount ? `${reviewCount} onay bekliyor` : null,
      failedCount ? `${failedCount} hata` : null
    ].filter(Boolean);
    return {
      status: postedCount > 0 && failedCount === 0 && reviewCount === 0 ? 'published' : 'ready_for_review',
      summary: parts.join(', '),
      externalUrl: activeGroups[0].url
    };
  }
  return {
    status: 'error',
    summary: `Hiçbir grupta paylaşım tamamlanamadı (${failedCount} hata)`,
    externalUrl: activeGroups[0].url
  };
}
