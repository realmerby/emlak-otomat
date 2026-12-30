import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { UPLOADS_DIR } from '../store.js';

export const RESTRICTION_PATTERNS = [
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
  /marketplace.{0,40}erişim.{0,30}askıya/i,
  /marketplace.{0,40}kullanamazsın/i,
  /ticaret ilkeler/i,
  /ilanın onaylanmadı/i,
  /ilanınız onaylanmadı/i,
  /temporarily blocked/i,
  /can't use this feature right now/i,
  /you'?re going too fast/i,
  /you are going too fast/i,
  /account restricted/i,
  /suspicious activity/i,
  /goes against our community standards/i,
  /marked as spam/i,
  /confirm your identity/i,
  /limit how often you can post/i,
  /commerce polic/i,
  /lost access to marketplace/i,
  /can't access marketplace/i,
  /listing wasn'?t approved/i
];

export function normTr(value) {
  return String(value || '')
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
}

export function randomInt(min, max) {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

export async function humanPause(page, minMs, maxMs) {
  const ms = randomInt(minMs, maxMs);
  await page.waitForTimeout(ms);
}

export async function detectFacebookRestriction(page) {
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

export function reorderImagesBySeed(imagePaths, seedIndex = 0) {
  if (imagePaths.length <= 2) return [...imagePaths];
  const [cover, ...rest] = imagePaths;
  const shift = seedIndex % rest.length;
  const rotated = [...rest.slice(shift), ...rest.slice(0, shift)];
  if (seedIndex % 2 === 1 && rotated.length >= 2) {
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

export async function createUniqueFacebookImages(context, imagePaths, seedIndex = 0, { reorder = true } = {}) {
  const ordered = reorder ? reorderImagesBySeed(imagePaths, seedIndex) : [...imagePaths];
  const tempDir = path.join(UPLOADS_DIR, `.fb-tmp-${Date.now()}-${crypto.randomUUID().slice(0, 6)}`);
  fs.mkdirSync(tempDir, { recursive: true });

  const outPaths = [];
  let helperPage = null;

  try {
    helperPage = await context.newPage();

    for (let idx = 0; idx < ordered.length; idx++) {
      const srcPath = ordered[idx];
      const outPath = path.join(tempDir, `fb${seedIndex + 1}-img${idx + 1}-${crypto.randomUUID().slice(0, 6)}.jpg`);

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
        const brightness = (0.988 + Math.random() * 0.024).toFixed(3);
        const quality = Number((0.9 + Math.random() * 0.045).toFixed(3));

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
      const fallbackPath = path.join(tempDir, `fb${seedIndex + 1}-raw${idx + 1}${fallbackExt}`);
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

export async function simulateNaturalArrival(page) {
  await humanPause(page, 2200, 4000);
  const scrollDist = randomInt(140, 320);
  await page.evaluate((y) => window.scrollBy({ top: y, behavior: 'smooth' }), scrollDist).catch(() => {});
  await humanPause(page, 700, 1400);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' })).catch(() => {});
  await humanPause(page, 650, 1300);
}

export async function findComposerDialog(page) {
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

export async function findFacebookPostButton(dialog) {
  return dialog
    .evaluate((dlg) => {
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
      const targetLabels = new Set(['paylas', 'gonderi paylas', 'gonder', 'post', 'publish', 'опубликовать']);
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

      // Language-independent structural fallback: bottom-most wide submit button inside composer dialog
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
}

export async function uploadImagesToScope(page, scope, imagePaths, log, contextLabel, { isDialog = true } = {}) {
  if (!imagePaths.length) return { uploaded: false, count: 0 };

  log('info', `"${contextLabel}": ${imagePaths.length} fotoğraf ekleniyor...`);
  let attached = false;

  const directInput = scope.locator('input[type="file"][accept*="image"], input[type="file"]').first();
  if ((await directInput.count()) > 0) {
    try {
      await directInput.setInputFiles(imagePaths);
      attached = true;
    } catch {
      attached = false;
    }
  }

  if (!attached) {
    const photoBtn = scope
      .locator(
        '[aria-label*="Fotoğraf"], [aria-label*="Photo"], [aria-label*="Фото"], div[role="button"]:has-text("Fotoğraf"), div[role="button"]:has-text("Photo"), div[role="button"]:has-text("Fotoğraf ekle"), div[role="button"]:has-text("Add photos")'
      )
      .first();

    if ((await photoBtn.count()) > 0) {
      try {
        const chooserPromise = page.waitForEvent('filechooser', { timeout: 3500 }).catch(() => null);
        await photoBtn.click({ timeout: 4500 });
        const chooser = await chooserPromise;
        if (chooser) {
          await chooser.setFiles(imagePaths);
          attached = true;
        } else {
          await page.waitForTimeout(800);
          const revealedInput = scope.locator('input[type="file"]').first();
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
    log('warn', `"${contextLabel}": Fotoğraf yükleme alanı bulunamadı.`);
    return { uploaded: false, count: 0 };
  }

  const deadline = Date.now() + 30000;
  let previewCount = 0;

  while (Date.now() < deadline) {
    const status = await page
      .evaluate((useDialogOnly) => {
        const rootSelector = useDialogOnly ? 'div[role="dialog"]' : 'body';
        const imgs = Array.from(document.querySelectorAll(`${rootSelector} img`)).filter((img) => {
          const src = img.getAttribute('src') || '';
          const rect = img.getBoundingClientRect();
          return (
            rect.width >= 48 &&
            rect.height >= 48 &&
            (src.startsWith('blob:') || src.includes('scontent') || src.includes('fbcdn'))
          );
        });
        const busy =
          document.querySelectorAll(
            `${rootSelector} [role="progressbar"], ${rootSelector} [aria-label*="Yükleniyor"], ${rootSelector} [aria-label*="Uploading"]`
          ).length > 0;
        return { imgCount: imgs.length, busy };
      }, isDialog)
      .catch(() => ({ imgCount: 0, busy: false }));

    previewCount = status.imgCount;
    if (previewCount > 0 && !status.busy) {
      await humanPause(page, 1200, 2200);
      break;
    }
    await page.waitForTimeout(800);
  }

  log('info', `"${contextLabel}": Fotoğraflar işlendi (${imagePaths.length} dosya eklendi).`);
  return { uploaded: true, count: imagePaths.length };
}

export async function typeMultilineHumanLike(page, textbox, text) {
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

export async function typeSlowHumanLike(page, locator, text) {
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  await humanPause(page, 250, 550);
  await locator.click({ timeout: 5000 });
  await humanPause(page, 200, 450);

  // Select all & clear before typing
  await page.keyboard.press('Control+A').catch(() => {});
  await page.keyboard.press('Backspace').catch(() => {});
  await humanPause(page, 150, 300);

  const str = String(text ?? '');
  for (const ch of str) {
    await page.keyboard.type(ch, { delay: randomInt(40, 105) });
  }
  await humanPause(page, 450, 950);
}
