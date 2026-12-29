import fs from 'node:fs';
import { withBrowserPage, detectAuthOrCaptcha } from './browserSession.js';
import { generateFacebookGroupCaption } from '../../src/utils/captionGenerator.js';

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

        // Pick the cleanest primary name line (skip meta lines like "Son etkinlik", "Last active", button labels)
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
          // Prefer fuller group title over short/truncated label if reasonable
          if (!candidateName.includes('·')) {
            existing.name = candidateName;
          }
        }
      }
    };

    const main = document.querySelector('[role="main"]');
    collectFromRoot(main);

    // Fallback: also inspect sidebar / full document if main yielded few items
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

    // Scroll to load all joined groups (Facebook lazy-loads long group lists)
    let previousCount = 0;
    let stableRounds = 0;
    let groups = await extractGroupsFromPage(page);

    for (let round = 0; round < 14; round++) {
      await page.evaluate(() => {
        window.scrollBy(0, 1200);
        // Also scroll any inner scrollable groups container if present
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

    // Secondary fallback: try /groups/feed/ left navigation if joins page returned 0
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
  // In Buy & Sell groups, Facebook may default to "Satın Al ve Sat" / "Buy and Sell".
  // Switching to "Tartışma" / "Discussion" ensures standard Photo + Text posting works cleanly.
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
        await page.waitForTimeout(1600);
      }
    }
  } catch {
    // Non-fatal; proceed with composer detection
  }
}

async function openComposer(page) {
  const candidates = [
    page.getByRole('button', { name: /bir şeyler yaz|tartışma başlat|gönderi oluştur|write something|start discussion|create a post/i }).first(),
    page.locator('div[role="button"]').filter({ hasText: /bir şeyler yaz|tartışma başlat|write something|start discussion/i }).first(),
    page.locator('div[role="button"]').filter({ hasText: /fotoğraf\/video|photo\/video/i }).first(),
    page.getByText(/bir şeyler yaz\.\.\.|write something\.\.\.|herkese açık bir gönderi oluştur/i).first()
  ];

  for (const loc of candidates) {
    try {
      if ((await loc.count()) > 0 && (await loc.isVisible({ timeout: 2200 }))) {
        await loc.scrollIntoViewIfNeeded().catch(() => {});
        await loc.click({ timeout: 5000 });
        return true;
      }
    } catch {
      // try next selector
    }
  }
  return false;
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

async function uploadImagesToDialog(page, dialog, validImages, log, groupName) {
  if (!validImages.length) return { uploaded: false, count: 0 };

  log('info', `"${groupName}": ${validImages.length} fotoğraf ekleniyor...`);
  let attached = false;

  // 1. Direct file input already present inside the dialog
  const directInput = dialog.locator('input[type="file"][accept*="image"], input[type="file"]').first();
  if ((await directInput.count()) > 0) {
    try {
      await directInput.setInputFiles(validImages);
      attached = true;
    } catch {
      attached = false;
    }
  }

  // 2. Reveal photo uploader via Photo/Video icon inside the composer dialog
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
          await chooser.setFiles(validImages);
          attached = true;
        } else {
          await page.waitForTimeout(800);
          const revealedInput = dialog.locator('input[type="file"]').first();
          if ((await revealedInput.count()) > 0) {
            await revealedInput.setInputFiles(validImages);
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

  // 3. Wait intelligently for previews to appear and upload progress bars to finish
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
      // Give Facebook a short moment to finalize upload state
      await page.waitForTimeout(1200);
      break;
    }
    await page.waitForTimeout(800);
  }

  log('info', `"${groupName}": Fotoğraflar işlendi (${validImages.length} dosya eklendi).`);
  return { uploaded: true, count: validImages.length };
}

async function typeMultilineIntoFacebookBox(page, textbox, text) {
  await textbox.waitFor({ state: 'visible', timeout: 8000 });
  await textbox.click();
  await page.waitForTimeout(250);

  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 0) {
      await page.keyboard.insertText(line);
    }
    if (i < lines.length - 1) {
      await page.keyboard.press('Shift+Enter');
    }
  }
  await page.waitForTimeout(600);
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

  const validImages = (imagePaths || []).filter((p) => fs.existsSync(p)).slice(0, 10);
  const baseDelaySec = Math.max(5, Number(settings.groupDelaySeconds) || 15);
  const varyText = options.varyFacebookText !== false;
  const customGroupCaptions = options.facebookGroupCaptions || {};

  let postedCount = 0;
  let reviewCount = 0;
  let failedCount = 0;

  for (let i = 0; i < activeGroups.length; i++) {
    const group = activeGroups[i];

    // Prepare per-group text (zero-AI variation engine or explicit per-group text)
    let groupCaption = caption;
    let variationLabel = 'Standart Metin';

    if (typeof customGroupCaptions[group.id] === 'string' && customGroupCaptions[group.id].trim()) {
      groupCaption = customGroupCaptions[group.id].trim();
      variationLabel = 'Özel Grup Metni';
    } else if (varyText) {
      const generated = generateFacebookGroupCaption(listing, settings, i);
      groupCaption = generated.text;
      variationLabel = generated.styleLabel;
    }

    log('info', `[${i + 1}/${activeGroups.length}] "${group.name}" grubu açılıyor... (Metin: ${variationLabel})`);

    const groupResult = await withBrowserPage(async (page, keepOpen) => {
      await page.goto(group.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(2500);

      const authCheck = await detectAuthOrCaptcha(page);
      if (authCheck.blocked) {
        keepOpen();
        return { status: 'needs_login', message: authCheck.reason };
      }

      await ensureDiscussionTabIfBuySell(page, log, group.name);

      const opened = await openComposer(page);
      if (!opened) {
        keepOpen();
        return {
          status: 'error',
          message: `"${group.name}" grubunda paylaşım kutusu bulunamadı. Gruba üye olduğunuzdan ve paylaşım izniniz olduğundan emin olun.`
        };
      }

      const dialog = await findComposerDialog(page);
      if (!dialog) {
        keepOpen();
        return {
          status: 'error',
          message: `"${group.name}" grubunda gönderi penceresi açılamadı. Chrome sekmesini kontrol edin.`
        };
      }
      await page.waitForTimeout(800);

      // First type the caption, then attach photos (more reliable in Facebook's composer layout)
      log('info', `"${group.name}": "${variationLabel}" metni yazılıyor (${groupCaption.length} karakter)...`);
      const textbox = dialog.locator('div[role="textbox"][contenteditable="true"]').first();
      await typeMultilineIntoFacebookBox(page, textbox, groupCaption);

      if (validImages.length > 0) {
        await uploadImagesToDialog(page, dialog, validImages, log, group.name);
      }

      if (!autoSubmit) {
        keepOpen();
        return {
          status: 'ready_for_review',
          message: `"${group.name}" grubunda gönderi hazırlandı (${variationLabel})! Açık Chrome sekmesinden kontrol edip Paylaş'a basabilirsiniz.`
        };
      }

      log('info', `"${group.name}": Paylaş butonu kontrol ediliyor...`);
      const postBtn = dialog
        .getByRole('button', { name: /^(paylaş|gönderi paylaş|post|gönder|publish)$/i })
        .first();

      try {
        await postBtn.waitFor({ state: 'visible', timeout: 10000 });

        // Wait up to 15s for Paylaş button to become enabled after media upload
        const enableDeadline = Date.now() + 15000;
        let isDisabled = true;
        while (Date.now() < enableDeadline) {
          const ariaDisabled = await postBtn.getAttribute('aria-disabled');
          const domDisabled = await postBtn.isDisabled().catch(() => false);
          if (ariaDisabled !== 'true' && !domDisabled) {
            isDisabled = false;
            break;
          }
          await page.waitForTimeout(700);
        }

        if (isDisabled) {
          keepOpen();
          return {
            status: 'ready_for_review',
            message: `"${group.name}" grubunda Paylaş butonu aktif olmadı (görsel yükleniyor olabilir). Chrome sekmesinden tamamlayın.`
          };
        }

        await postBtn.click();

        // Wait for composer dialog to close or show admin-approval confirmation
        const closed = await dialog
          .waitFor({ state: 'hidden', timeout: 22000 })
          .then(() => true)
          .catch(() => false);

        await page.waitForTimeout(1800);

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

        keepOpen();
        return {
          status: 'ready_for_review',
          message: `"${group.name}" grubunda Paylaş tıklandı ancak pencere kapanmadı. Chrome sekmesinden doğrulayın.`
        };
      } catch {
        keepOpen();
        return {
          status: 'ready_for_review',
          message: `"${group.name}" grubunda metin ve görseller hazırlandı ancak Paylaş butonu doğrulanamadı. Chrome sekmesinden onaylayın.`
        };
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

    if (groupResult.status === 'published') {
      postedCount++;
      log('success', groupResult.message);
    } else if (groupResult.status === 'ready_for_review') {
      reviewCount++;
      log('warn', groupResult.message);
    } else {
      failedCount++;
      log('error', groupResult.message);
    }

    if (i < activeGroups.length - 1) {
      const jitter = Math.floor(Math.random() * 8);
      const waitSec = baseDelaySec + jitter;
      log('info', `Facebook spam koruması için sonraki gruptan önce ${waitSec} sn bekleniyor...`);
      await new Promise((r) => setTimeout(r, waitSec * 1000));
    }
  }

  if (postedCount === activeGroups.length) {
    return {
      status: 'published',
      summary: `${postedCount}/${activeGroups.length} Facebook grubunda otomatik paylaşıldı`,
      externalUrl: activeGroups[0].url
    };
  }
  if (postedCount > 0 || reviewCount > 0) {
    return {
      status: 'ready_for_review',
      summary: `${postedCount} paylaşıldı, ${reviewCount} onay bekliyor, ${failedCount} hata`,
      externalUrl: activeGroups[0].url
    };
  }
  return {
    status: 'error',
    summary: `Hiçbir grupta paylaşım tamamlanamadı (${failedCount} hata)`,
    externalUrl: activeGroups[0].url
  };
}
