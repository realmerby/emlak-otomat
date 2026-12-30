import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { withBrowserPage, detectAuthOrCaptcha, captureDebugSnapshot } from './browserSession.js';
import { UPLOADS_DIR } from '../store.js';

const IG_MAX_CAPTION_LEN = 2200;

const IG_RESTRICTION_PATTERNS = [
  /hesabını askıya aldık/i,
  /hesabın askıya alındı/i,
  /şüpheli giriş/i,
  /işlem engellendi/i,
  /topluluğumuzu korumak için/i,
  /belirli hareketleri kısıtlıyoruz/i,
  /gönderin paylaşılamadı/i,
  /gönderiniz paylaşılamadı/i,
  /bir sorun oluştu.*tekrar dene/i,
  /action blocked/i,
  /we limit how often/i,
  /we restrict certain activity/i,
  /your account has been suspended/i,
  /suspicious login/i,
  /could not share/i,
  /try again later/i
];

function randomInt(min, max) {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

async function humanPause(page, minMs, maxMs) {
  await page.waitForTimeout(randomInt(minMs, maxMs));
}

async function detectInstagramAuthOrRestriction(page) {
  const baseCheck = await detectAuthOrCaptcha(page);
  if (baseCheck.blocked) {
    return { state: 'needs_login', reason: baseCheck.reason };
  }

  const url = page.url().toLowerCase();
  if (url.includes('/accounts/login') || url.includes('/accounts/emailsignup')) {
    return {
      state: 'needs_login',
      reason:
        'Instagram oturumu açık değil. Entegrasyonlar sekmesinden "Instagram Oturumunu Aç (Chrome)" ile bir kez giriş yapın.'
    };
  }
  if (url.includes('/challenge') || url.includes('/suspended') || url.includes('/consent')) {
    return {
      state: 'restricted',
      reason: `Instagram güvenlik/doğrulama ekranı algılandı (${page.url()}). Lütfen açık Chrome penceresinden kontrol edin.`
    };
  }

  const check = await page
    .evaluate(() => {
      const hasUserInput = Boolean(document.querySelector('input[name="username"]'));
      const dialogText = Array.from(document.querySelectorAll('div[role="dialog"], div[role="alert"]'))
        .map((el) => el.innerText || '')
        .join('\n');
      const bodyTop = (document.body?.innerText || '').slice(0, 3000);
      return { hasUserInput, text: `${dialogText}\n${bodyTop}` };
    })
    .catch(() => ({ hasUserInput: false, text: '' }));

  if (check.hasUserInput) {
    return {
      state: 'needs_login',
      reason:
        'Instagram giriş ekranı algılandı. Lütfen açık Chrome penceresinden Instagram hesabınıza giriş yapın.'
    };
  }

  for (const re of IG_RESTRICTION_PATTERNS) {
    const match = check.text.match(re);
    if (match) {
      return {
        state: 'restricted',
        reason: `Instagram uyarısı/kısıtlaması algılandı: "${match[0]}"`
      };
    }
  }

  return { state: 'ok' };
}

async function dismissInstagramPopups(page) {
  // 1. Cookie banner if shown
  const cookieBtns = [
    page.getByRole('button', { name: /^(tüm çerezlere izin ver|allow all cookies|isteğe bağlı çerezleri reddet|decline optional cookies)$/i }).first()
  ];
  for (const btn of cookieBtns) {
    try {
      if ((await btn.count()) > 0 && (await btn.isVisible({ timeout: 1200 }))) {
        await btn.click({ timeout: 3000 });
        await humanPause(page, 600, 1100);
        break;
      }
    } catch {
      // ignore
    }
  }

  // 2. "Bildirimleri Aç" / "Giriş Bilgilerini Kaydet" ("Şimdi Değil" / "Not Now")
  for (let attempt = 0; attempt < 2; attempt++) {
    const dismissed = await page
      .evaluate(() => {
        const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
        for (const dlg of dialogs) {
          const text = (dlg.innerText || '').toLocaleLowerCase('tr-TR');
          const isBenign =
            text.includes('bildirim') ||
            text.includes('notification') ||
            text.includes('giriş bilgilerin') ||
            text.includes('save your login') ||
            text.includes('bilgileri kaydet');
          if (!isBenign) continue;
          const buttons = Array.from(dlg.querySelectorAll('button, div[role="button"]'));
          const notNow = buttons.find((b) =>
            /^(şimdi değil|not now)$/i.test((b.textContent || '').replace(/\s+/g, ' ').trim())
          );
          if (notNow) {
            notNow.click();
            return true;
          }
        }
        return false;
      })
      .catch(() => false);

    if (!dismissed) break;
    await humanPause(page, 700, 1200);
  }
}

async function prepareInstagramImages(context, imagePaths) {
  const tempDir = path.join(UPLOADS_DIR, `.ig-tmp-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`);
  const outPaths = [];
  let createdTemp = false;
  let helperPage = null;

  try {
    for (let i = 0; i < imagePaths.length; i++) {
      const srcPath = imagePaths[i];
      const ext = path.extname(srcPath).toLowerCase();

      // Instagram Web accepts JPEG & PNG directly; convert WEBP or other formats to JPEG cleanly
      if (ext === '.jpg' || ext === '.jpeg' || ext === '.png') {
        outPaths.push(srcPath);
        continue;
      }

      if (!createdTemp) {
        fs.mkdirSync(tempDir, { recursive: true });
        createdTemp = true;
      }
      if (!helperPage) {
        helperPage = await context.newPage();
      }

      const outPath = path.join(tempDir, `ig-img-${i + 1}-${crypto.randomUUID().slice(0, 6)}.jpg`);
      try {
        const rawBuf = fs.readFileSync(srcPath);
        const mime = ext === '.webp' ? 'image/webp' : 'image/jpeg';
        const dataUrl = `data:${mime};base64,${rawBuf.toString('base64')}`;

        const convertedB64 = await helperPage.evaluate(async (src) => {
          const img = new Image();
          await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = src;
          });
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 1080;
          canvas.height = img.naturalHeight || 1080;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          return canvas.toDataURL('image/jpeg', 0.93).split(',')[1] || '';
        }, dataUrl);

        if (convertedB64) {
          fs.writeFileSync(outPath, Buffer.from(convertedB64, 'base64'));
          outPaths.push(outPath);
          continue;
        }
      } catch {
        // fallback to original path
      }
      outPaths.push(srcPath);
    }
  } finally {
    if (helperPage) {
      await helperPage.close().catch(() => {});
    }
  }

  return {
    paths: outPaths,
    cleanup: () => {
      if (!createdTemp) return;
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  };
}

async function findCreateModal(page) {
  const dialogs = page.locator('div[role="dialog"]');
  const count = await dialogs.count();
  for (let i = count - 1; i >= 0; i--) {
    const dlg = dialogs.nth(i);
    if (!(await dlg.isVisible().catch(() => false))) continue;
    const text = ((await dlg.innerText().catch(() => '')) || '').toLocaleLowerCase('tr-TR');
    const hasFile = (await dlg.locator('input[type="file"]').count()) > 0;
    const isCreateModal =
      hasFile ||
      text.includes('yeni gönderi') ||
      text.includes('create new post') ||
      text.includes('bilgisayardan seç') ||
      text.includes('select from computer') ||
      text.includes('buraya sürükle') ||
      text.includes('drag photos') ||
      text.includes('kırp') ||
      text.includes('crop');
    if (isCreateModal) {
      return dlg;
    }
  }
  return null;
}

async function expandLeftNavigationDrawer(page) {
  // Instagram 2026 desktop web uses a collapsible hover-drawer on the left edge.
  // Hovering the left rail expands it and reveals "Yeni oluştur -> Gönderi" (or "Create new -> Post").
  try {
    const homeLink = page
      .locator('a[href="/"], svg[aria-label="Ana Sayfa"], svg[aria-label="Home"]')
      .first();
    if ((await homeLink.count()) > 0 && (await homeLink.isVisible({ timeout: 2000 }).catch(() => false))) {
      const box = await homeLink.boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
        await humanPause(page, 650, 1000);
        return;
      }
    }
    await page.mouse.move(36, 320, { steps: 6 });
    await humanPause(page, 650, 1000);
  } catch {
    // non-fatal
  }
}

async function clickSidebarCreateTrigger(page) {
  // Keep cursor on the left drawer while searching so it stays expanded
  await expandLeftNavigationDrawer(page);

  // 1. New Instagram hover-drawer UI: "Yeni oluştur" -> "Gönderi" (TR) / "Create new" -> "Post" (EN) / RU
  // Restrict to left sidebar (x < 320) OR compact bottom nav bar (y > window.innerHeight - 90).
  const directMatch = await page.evaluate(() => {
    const norm = (s) =>
      String(s || '')
        .toLocaleLowerCase('tr-TR')
        .replace(/\u0307/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    const targetLabels = new Set([
      'gönderi',
      'post',
      'yeni gönderi',
      'new post',
      'oluştur',
      'create',
      'создать',
      'публикация',
      'новая публикация'
    ]);

    const isInNavRegion = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const inLeftRail = r.left >= 0 && r.left < 300;
      const inBottomBar = r.top > window.innerHeight - 95;
      return inLeftRail || inBottomBar;
    };

    const getClickable = (el) =>
      el.closest('a, button, [role="button"], [role="link"], [role="menuitem"]') || el;

    // Priority A: Matching SVG aria-label in nav region
    const svgs = Array.from(document.querySelectorAll('svg[aria-label]')).filter(isInNavRegion);
    for (const svg of svgs) {
      const rawLabel = (svg.getAttribute('aria-label') || '').trim();
      if (targetLabels.has(norm(rawLabel))) {
        const target = getClickable(svg);
        const r = target.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: rawLabel };
        }
      }
    }

    // Priority B: Visible sidebar item whose normalized text matches
    const clickables = Array.from(
      document.querySelectorAll('a, button, div[role="button"], div[role="link"], span')
    ).filter(isInNavRegion);

    for (const el of clickables) {
      const raw = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!targetLabels.has(norm(raw))) continue;
      const target = getClickable(el);
      const r = target.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.width < 320 && r.height < 80) {
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: raw };
      }
    }

    return null;
  });

  if (directMatch) {
    await page.mouse.move(directMatch.x, directMatch.y, { steps: 5 });
    await humanPause(page, 250, 500);
    await page.mouse.click(directMatch.x, directMatch.y);
    return directMatch.label;
  }

  return null;
}

async function openInstagramCreateDialog(page, log) {
  let clickedLabel = await clickSidebarCreateTrigger(page);

  if (!clickedLabel) {
    // Secondary fallback: try hovering lower on the left rail (where "Yeni oluştur / Gönderi" sits)
    await page.mouse.move(36, 520, { steps: 6 }).catch(() => {});
    await humanPause(page, 700, 1100);
    clickedLabel = await clickSidebarCreateTrigger(page);
  }

  if (!clickedLabel) {
    const debugLabels = await page
      .evaluate(() => {
        const items = [];
        for (const el of document.querySelectorAll('svg[aria-label], a, div[role="button"]')) {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0 || r.left >= 300) continue;
          const lbl = (el.getAttribute('aria-label') || el.innerText || '').replace(/\s+/g, ' ').trim();
          if (lbl && lbl.length <= 32) items.push(lbl);
        }
        return Array.from(new Set(items)).slice(0, 15);
      })
      .catch(() => []);
    if (debugLabels.length > 0) {
      log('info', `Sol menüde algılanan öğeler: ${debugLabels.join(', ')}`);
    }
    return null;
  }

  log('info', `Sol menüden "${clickedLabel}" tıklandı, gönderi penceresi bekleniyor...`);
  await humanPause(page, 1000, 1700);

  // Check if Create modal opened directly (e.g. clicking "Gönderi" directly opens the modal!)
  let modal = await findCreateModal(page);
  if (modal) return modal;

  // If clicked "Oluştur" / "Create" in classic UI, a submenu ("Gönderi" / "Post") may appear
  log('info', 'Alt menüden "Gönderi" seçeneği aranıyor...');
  const submenuCandidates = [
    page.locator('a, div[role="button"], div[role="menuitem"], span').filter({ hasText: /^(gönderi|post)$/i }).first(),
    page.locator('svg[aria-label="Gönderi"], svg[aria-label="Post"]').first()
  ];

  for (const sub of submenuCandidates) {
    try {
      if ((await sub.count()) > 0 && (await sub.isVisible({ timeout: 2500 }))) {
        await humanPause(page, 300, 650);
        await sub.click({ timeout: 4000 });
        break;
      }
    } catch {
      // try next
    }
  }

  const deadline = Date.now() + 9000;
  while (Date.now() < deadline) {
    modal = await findCreateModal(page);
    if (modal) return modal;
    await page.waitForTimeout(400);
  }
  return null;
}

const NEXT_LABELS = ['ileri', 'sonraki', 'devam', 'devam et', 'next', 'continue', 'далее'];
const SHARE_LABELS = ['paylaş', 'gönderiyi paylaş', 'share', 'post', 'поделиться', 'опубликовать'];

async function dismissIntermediateInfoModal(page) {
  // Occasionally Instagram pops up a tip dialog ("Tamam" / "OK") right after media selection
  const clicked = await page
    .evaluate(() => {
      const norm = (s) =>
        String(s || '')
          .toLocaleLowerCase('tr-TR')
          .replace(/\u0307/g, '')
          .replace(/\s+/g, ' ')
          .trim();
      const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
      for (const dlg of dialogs) {
        const text = norm(dlg.innerText || '');
        if (
          text.includes('reels olarak paylaş') ||
          text.includes('shared as reels') ||
          text.includes('artık gönderi')
        ) {
          const btns = Array.from(dlg.querySelectorAll('button, div[role="button"]'));
          const ok = btns.find((b) => ['tamam', 'ok', 'anladım', 'got it'].includes(norm(b.textContent)));
          if (ok) {
            ok.click();
            return true;
          }
        }
      }
      return false;
    })
    .catch(() => false);
  if (clicked) {
    await humanPause(page, 600, 1000);
  }
}

async function findVisibleDialogAction(page, targetLabels, allowTopRightFallback = false) {
  return page
    .evaluate(
      ({ labels, useTopRight }) => {
        const norm = (s) =>
          String(s || '')
            .toLocaleLowerCase('tr-TR')
            .replace(/\u0307/g, '')
            .replace(/\s+/g, ' ')
            .trim();

        const labelSet = new Set(labels);

        const scanRoot = (root) => {
          const candidates = root.querySelectorAll(
            'button, div[role="button"], span[role="button"], [tabindex="0"], a'
          );
          for (const el of candidates) {
            const r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0 || r.width > 300 || r.height > 80) continue;
            const raw = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
            const low = norm(raw);
            if (labelSet.has(low)) {
              return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: raw, via: 'label' };
            }
          }
          return null;
        };

        // 1. Search newest/topmost visible dialogs first by known text labels
        const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]')).filter((dlg) => {
          const dr = dlg.getBoundingClientRect();
          return dr.width > 200 && dr.height > 200;
        });

        for (let d = dialogs.length - 1; d >= 0; d--) {
          const hit = scanRoot(dialogs[d]);
          if (hit) return hit;
        }

        // 2. Fallback: scan document for known text labels
        const docHit = scanRoot(document);
        if (docHit) return docHit;

        // 3. Language-independent structural fallback:
        // In Instagram's Create modal, "Next" / "Share" is ALWAYS the rightmost text button in the dialog header band
        if (useTopRight && dialogs.length > 0) {
          const topDlg = dialogs[dialogs.length - 1];
          const dr = topDlg.getBoundingClientRect();
          const headerBandBottom = dr.top + 72;
          const rightZoneLeft = dr.left + dr.width * 0.62;
          const ignoreWords = new Set(['kapat', 'close', 'geri', 'back', 'iptal', 'cancel', '×', 'x']);

          let best = null;
          const headerBtns = topDlg.querySelectorAll('button, div[role="button"], [tabindex="0"]');
          for (const el of headerBtns) {
            const r = el.getBoundingClientRect();
            if (r.width < 24 || r.height < 16 || r.width > 220 || r.height > 56) continue;
            if (r.top < dr.top - 4 || r.bottom > headerBandBottom) continue;
            if (r.left < rightZoneLeft) continue;
            const raw = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
            if (!raw || raw.length < 2 || raw.length > 24) continue;
            if (ignoreWords.has(norm(raw))) continue;
            if (!best || r.right > best.right) {
              best = { x: r.left + r.width / 2, y: r.top + r.height / 2, text: raw, right: r.right, via: 'top-right-structural' };
            }
          }
          if (best) return best;
        }

        return null;
      },
      { labels: targetLabels, useTopRight: Boolean(allowTopRightFallback) }
    )
    .catch(() => null);
}

async function clickDialogActionButton(page, targetLabels, allowTopRightFallback = true) {
  const found = await findVisibleDialogAction(page, targetLabels, allowTopRightFallback);
  if (!found) return null;
  await page.mouse.move(found.x, found.y, { steps: 5 });
  await humanPause(page, 280, 620);
  await page.mouse.click(found.x, found.y);
  return found.via === 'top-right-structural' ? `${found.text} (yapısal yedek)` : found.text;
}

async function listVisibleDialogButtons(page) {
  return page
    .evaluate(() => {
      const labels = [];
      const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
      for (const dlg of dialogs) {
        const dr = dlg.getBoundingClientRect();
        if (dr.width <= 0 || dr.height <= 0) continue;
        for (const el of dlg.querySelectorAll('button, div[role="button"], [tabindex="0"], h1, h2')) {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
          if (t && t.length <= 40) labels.push(t);
        }
      }
      return Array.from(new Set(labels)).slice(0, 18);
    })
    .catch(() => []);
}

async function uploadInstagramMedia(page, imagePaths, log) {
  log('info', `Instagram: ${imagePaths.length} fotoğraf ${imagePaths.length > 1 ? '(Carousel)' : '(Tekli)'} yükleniyor...`);
  let uploaded = false;

  // Primary: hidden file input inside Create dialog (or global create form)
  const fileInput = page
    .locator('div[role="dialog"] input[type="file"], form input[type="file"][accept*="image"], input[type="file"][multiple]')
    .first();

  if ((await fileInput.count()) > 0) {
    try {
      await fileInput.setInputFiles(imagePaths);
      uploaded = true;
    } catch {
      uploaded = false;
    }
  }

  // Fallback: click "Bilgisayardan seç" / "Select from computer" and intercept filechooser
  if (!uploaded) {
    const selectBtn = page
      .locator('div[role="dialog"]')
      .getByRole('button', { name: /bilgisayardan seç|select from computer/i })
      .first();
    if ((await selectBtn.count()) > 0 && (await selectBtn.isVisible({ timeout: 3000 }).catch(() => false))) {
      try {
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser', { timeout: 6000 }),
          selectBtn.click({ timeout: 5000 })
        ]);
        await chooser.setFiles(imagePaths);
        uploaded = true;
      } catch {
        uploaded = false;
      }
    }
  }

  if (!uploaded) return false;

  // Wait for Crop step ("İleri" / "Sonraki" / "Next") or Caption step to appear across active dialogs
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    await dismissIntermediateInfoModal(page);

    const nextBtn = await findVisibleDialogAction(page, NEXT_LABELS, true);
    if (nextBtn) {
      log('info', `Fotoğraflar yüklendi, sonraki adım hazır ("${nextBtn.text}").`);
      await humanPause(page, 900, 1500);
      return true;
    }

    const hasCaptionBox = await page
      .locator('div[role="dialog"] div[role="textbox"][contenteditable="true"], div[role="dialog"] textarea')
      .first()
      .isVisible()
      .catch(() => false);
    if (hasCaptionBox) {
      await humanPause(page, 700, 1200);
      return true;
    }

    await page.waitForTimeout(500);
  }

  const visibleButtons = await listVisibleDialogButtons(page);
  if (visibleButtons.length > 0) {
    log('info', `Pencerede görünen başlık/butonlar: ${visibleButtons.join(', ')}`);
  }
  return false;
}

async function fillInstagramCaption(page, caption) {
  const safeCaption = String(caption || '').trim().slice(0, IG_MAX_CAPTION_LEN);
  if (!safeCaption) return true;

  const editable = page
    .locator(
      'div[role="dialog"] div[role="textbox"][contenteditable="true"], div[role="dialog"] [aria-label*="Açıklama yaz" i][contenteditable="true"], div[role="dialog"] [aria-label*="Write a caption" i][contenteditable="true"]'
    )
    .first();

  if ((await editable.count()) > 0 && (await editable.isVisible({ timeout: 6000 }).catch(() => false))) {
    await humanPause(page, 450, 900);
    await editable.click();
    await humanPause(page, 300, 650);

    const lines = safeCaption.replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.length > 0) {
        await page.keyboard.insertText(line);
        await humanPause(page, 45, 135);
      }
      if (i < lines.length - 1) {
        await page.keyboard.press('Shift+Enter');
        await humanPause(page, line.length === 0 ? 120 : 35, line.length === 0 ? 240 : 95);
      }
    }
    await humanPause(page, 600, 1100);
    return true;
  }

  const textarea = page
    .locator('div[role="dialog"] textarea[aria-label*="Açıklama" i], div[role="dialog"] textarea[aria-label*="caption" i], div[role="dialog"] textarea')
    .first();
  if ((await textarea.count()) > 0 && (await textarea.isVisible({ timeout: 4000 }).catch(() => false))) {
    await textarea.click();
    await textarea.fill(safeCaption);
    await humanPause(page, 600, 1100);
    return true;
  }

  return false;
}

export async function publishToInstagramBrowser(listing, caption, imagePaths, settings, autoSubmit, log) {
  const validImages = (imagePaths || []).filter((p) => fs.existsSync(p)).slice(0, 10);
  if (validImages.length === 0) {
    throw new Error('Instagram paylaşımı için en az 1 fotoğraf gereklidir.');
  }

  log('info', `Instagram (Chrome) açılıyor (${validImages.length} görsel)...`);

  return withBrowserPage(async (page, keepOpen) => {
    let mediaBundle = null;
    try {
      await page.goto('https://www.instagram.com/', {
        waitUntil: 'domcontentloaded',
        timeout: 45000
      });
      await humanPause(page, 2400, 3800);

      await dismissInstagramPopups(page);

      const authStatus = await detectInstagramAuthOrRestriction(page);
      if (authStatus.state === 'needs_login') {
        keepOpen();
        log('warn', authStatus.reason);
        return {
          status: 'needs_login',
          summary: authStatus.reason,
          externalUrl: page.url()
        };
      }
      if (authStatus.state === 'restricted') {
        const snap = await captureDebugSnapshot(page, 'instagram-restricted', { reason: authStatus.reason });
        keepOpen();
        log('error', `🛑 Instagram güvenlik durdurması: ${authStatus.reason}${snap ? ` (Teşhis: ${snap})` : ''}`);
        return {
          status: 'error',
          summary: authStatus.reason,
          externalUrl: page.url()
        };
      }

      log('info', '"Oluştur" (+) gönderi penceresi açılıyor...');
      const dialog = await openInstagramCreateDialog(page, log);
      if (!dialog) {
        const snap = await captureDebugSnapshot(page, 'instagram-no-create-modal');
        keepOpen();
        const msg =
          'Instagram "Oluştur" (+) penceresi açılamadı. Chrome sekmesinde hesabınıza giriş yapılı olduğundan emin olun.';
        log('warn', `${msg}${snap ? ` (Teşhis: ${snap})` : ''}`);
        return {
          status: 'ready_for_review',
          summary: msg,
          externalUrl: page.url()
        };
      }

      mediaBundle = await prepareInstagramImages(page.context(), validImages);
      const uploadedOk = await uploadInstagramMedia(page, mediaBundle.paths, log);
      if (!uploadedOk) {
        const snap = await captureDebugSnapshot(page, 'instagram-upload-unverified');
        keepOpen();
        const msg =
          'Instagram fotoğraf yükleme adımı doğrulanamadı. Açık Chrome sekmesinden fotoğrafları kontrol edin.';
        log('warn', `${msg}${snap ? ` (Teşhis: ${snap})` : ''}`);
        return {
          status: 'ready_for_review',
          summary: msg,
          externalUrl: page.url()
        };
      }

      // Advance through Crop -> Edit -> Caption steps dynamically until Caption box appears (max 3 clicks)
      for (let stepIdx = 0; stepIdx < 3; stepIdx++) {
        const captionReady = await page
          .locator('div[role="dialog"] div[role="textbox"][contenteditable="true"], div[role="dialog"] textarea')
          .first()
          .isVisible()
          .catch(() => false);
        if (captionReady) break;

        const nextClicked = await clickDialogActionButton(page, NEXT_LABELS);
        if (!nextClicked) {
          const visibleBtns = await listVisibleDialogButtons(page);
          if (visibleBtns.length > 0) {
            log('info', `Pencerede görünen başlık/butonlar: ${visibleBtns.join(', ')}`);
          }
          break;
        }
        log('info', `Adım ${stepIdx + 1} geçildi ("${nextClicked}").`);
        await humanPause(page, 1200, 2000);
      }

      // Step 3: Fill caption
      const textToWrite = caption || listing.description || listing.title || '';
      log('info', `Instagram açıklaması yazılıyor (${Math.min(textToWrite.length, IG_MAX_CAPTION_LEN)} karakter)...`);
      const captionFilled = await fillInstagramCaption(page, textToWrite);
      if (!captionFilled) {
        log('warn', 'Açıklama kutusu bulunamadı — Chrome sekmesinden kontrol edin.');
      }

      if (!autoSubmit) {
        keepOpen();
        const reviewMsg = `Instagram gönderisi hazırlandı (${mediaBundle.paths.length} görsel). Açık Chrome sekmesinden kontrol edip "Paylaş"a basabilirsiniz.`;
        log('warn', reviewMsg);
        return {
          status: 'ready_for_review',
          summary: reviewMsg,
          externalUrl: page.url()
        };
      }

      // Step 4: Share ("Paylaş" / "Share")
      await humanPause(page, 1600, 2800);
      const shareClicked = await clickDialogActionButton(page, SHARE_LABELS, true);
      if (!shareClicked) {
        const snap = await captureDebugSnapshot(page, 'instagram-no-share-btn');
        const visibleBtns = await listVisibleDialogButtons(page);
        if (visibleBtns.length > 0) {
          log('info', `Paylaş ekranında görünen butonlar: ${visibleBtns.join(', ')}`);
        }
        keepOpen();
        const msg = 'Instagram "Paylaş" butonu bulunamadı. Chrome sekmesinden onaylayıp paylaşabilirsiniz.';
        log('warn', `${msg}${snap ? ` (Teşhis: ${snap})` : ''}`);
        return { status: 'ready_for_review', summary: msg, externalUrl: page.url() };
      }

      log('info', `"${shareClicked}" tıklandı, Instagram yükleme onayı bekleniyor...`);

      // Wait up to 45s for Instagram's "Gönderin paylaşıldı" / "Your post has been shared" confirmation
      const shareDeadline = Date.now() + 45000;
      let sharedConfirmed = false;
      let shareError = null;

      while (Date.now() < shareDeadline) {
        const dialogState = await page
          .evaluate(() => {
            const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]')).filter((d) => {
              const r = d.getBoundingClientRect();
              return r.width > 0 && r.height > 0;
            });
            if (dialogs.length === 0) return { open: false, text: '' };
            const text = dialogs.map((d) => d.innerText || '').join('\n');
            return { open: true, text };
          })
          .catch(() => ({ open: false, text: '' }));

        if (!dialogState.open) {
          sharedConfirmed = true;
          break;
        }

        const dlgText = dialogState.text.toLocaleLowerCase('tr-TR');
        if (
          dlgText.includes('gönderin paylaşıldı') ||
          dlgText.includes('gönderiniz paylaşıldı') ||
          dlgText.includes('your post has been shared') ||
          dlgText.includes('post shared') ||
          dlgText.includes('reels videosu paylaşıldı')
        ) {
          sharedConfirmed = true;
          break;
        }

        for (const re of IG_RESTRICTION_PATTERNS) {
          const m = dlgText.match(re);
          if (m) {
            shareError = `Instagram paylaşım hatası/uyarısı: "${m[0]}"`;
            break;
          }
        }
        if (shareError) break;

        await page.waitForTimeout(1000);
      }

      if (shareError) {
        const snap = await captureDebugSnapshot(page, 'instagram-share-error', { shareError });
        keepOpen();
        log('error', `🛑 ${shareError}${snap ? ` (Teşhis: ${snap})` : ''}`);
        return {
          status: 'error',
          summary: shareError,
          externalUrl: page.url()
        };
      }

      if (sharedConfirmed) {
        await humanPause(page, 1400, 2200);
        log(
          'success',
          `Instagram'da otomatik paylaşıldı! (${mediaBundle.paths.length} görsel${mediaBundle.paths.length > 1 ? ' • Carousel' : ''})`
        );
        return {
          status: 'published',
          summary: `Instagram'da yayınlandı (${mediaBundle.paths.length} görsel)`,
          externalUrl: 'https://www.instagram.com/'
        };
      }

      const snap = await captureDebugSnapshot(page, 'instagram-share-timeout');
      keepOpen();
      const timeoutMsg =
        'Instagram "Paylaş" tıklandı ancak 45 sn içinde onay mesajı algılanamadı. Açık Chrome sekmesinden gönderiyi kontrol edin.';
      log('warn', `${timeoutMsg}${snap ? ` (Teşhis: ${snap})` : ''}`);
      return {
        status: 'ready_for_review',
        summary: timeoutMsg,
        externalUrl: page.url()
      };
    } finally {
      mediaBundle?.cleanup();
    }
  });
}
