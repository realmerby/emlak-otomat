import fs from 'node:fs';
import { withBrowserPage, detectAuthOrCaptcha } from './browserSession.js';

function isValidGroupUrl(url) {
  try {
    const parsed = new URL(url);
    return (
      (parsed.hostname.includes('facebook.com') || parsed.hostname.includes('fb.com')) &&
      parsed.pathname.includes('/groups/')
    );
  } catch {
    return false;
  }
}

async function openComposer(page) {
  const candidates = [
    page.getByRole('button', { name: /bir şeyler yaz|gönderi oluştur|write something|create a post/i }).first(),
    page.locator('div[role="button"]').filter({ hasText: /bir şeyler yaz|write something/i }).first(),
    page.locator('div[role="button"]').filter({ hasText: /fotoğraf\/video|photo\/video/i }).first(),
    page.getByText(/bir şeyler yaz\.\.\.|write something\.\.\./i).first()
  ];

  for (const loc of candidates) {
    try {
      if ((await loc.count()) > 0 && (await loc.isVisible({ timeout: 2500 }))) {
        await loc.click({ timeout: 5000 });
        return true;
      }
    } catch {
      // try next selector
    }
  }
  return false;
}

export async function publishToFacebookGroups(listing, caption, imagePaths, settings, autoSubmit, log) {
  const activeGroups = (settings.facebookGroups || []).filter(
    (g) => g.enabled && g.url && isValidGroupUrl(g.url) && !g.url.includes('ornek-')
  );

  if (activeGroups.length === 0) {
    throw new Error(
      'Aktif ve geçerli Facebook grup URL\'si bulunamadı. Entegrasyonlar sayfasından en az 1 gerçek grup linki ekleyip aktif edin.'
    );
  }

  const validImages = (imagePaths || []).filter((p) => fs.existsSync(p)).slice(0, 10);
  const delaySec = Math.max(5, Number(settings.groupDelaySeconds) || 15);

  let postedCount = 0;
  let reviewCount = 0;
  let failedCount = 0;

  for (let i = 0; i < activeGroups.length; i++) {
    const group = activeGroups[i];
    log('info', `[${i + 1}/${activeGroups.length}] "${group.name}" grubu açılıyor...`);

    const groupResult = await withBrowserPage(async (page, keepOpen) => {
      await page.goto(group.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForTimeout(2500);

      const authCheck = await detectAuthOrCaptcha(page);
      if (authCheck.blocked) {
        keepOpen();
        return { status: 'needs_login', message: authCheck.reason };
      }

      const opened = await openComposer(page);
      if (!opened) {
        keepOpen();
        return {
          status: 'error',
          message: `"${group.name}" grubunda paylaşım kutusu bulunamadı. Gruba üye olduğunuzdan ve paylaşım izniniz olduğundan emin olun.`
        };
      }

      const dialog = page.locator('div[role="dialog"]').last();
      await dialog.waitFor({ state: 'visible', timeout: 10000 });
      await page.waitForTimeout(1000);

      if (validImages.length > 0) {
        log('info', `"${group.name}": ${validImages.length} fotoğraf ekleniyor...`);
        const fileInput = dialog.locator('input[type="file"]').first();
        if ((await fileInput.count()) > 0) {
          await fileInput.setInputFiles(validImages);
          await page.waitForTimeout(2500);
        } else {
          // Try clicking the Photo/Video icon inside the dialog to reveal file input
          const photoBtn = dialog.locator('[aria-label*="Fotoğraf"], [aria-label*="Photo"]').first();
          if ((await photoBtn.count()) > 0) {
            await photoBtn.click().catch(() => {});
            await page.waitForTimeout(800);
            const fallbackInput = dialog.locator('input[type="file"]').first();
            if ((await fallbackInput.count()) > 0) {
              await fallbackInput.setInputFiles(validImages);
              await page.waitForTimeout(2500);
            }
          }
        }
      }

      log('info', `"${group.name}": ilan açıklaması yazılıyor...`);
      const textbox = dialog.locator('div[role="textbox"][contenteditable="true"]').first();
      await textbox.waitFor({ state: 'visible', timeout: 8000 });
      await textbox.click();
      await page.keyboard.insertText(caption);
      await page.waitForTimeout(1000);

      if (!autoSubmit) {
        keepOpen();
        return {
          status: 'ready_for_review',
          message: `"${group.name}" grubunda gönderi hazırlandı! Açık Chrome sekmesinden kontrol edip Paylaş'a basabilirsiniz.`
        };
      }

      log('info', `"${group.name}": Paylaş butonu aranıyor...`);
      const postBtn = dialog
        .getByRole('button', { name: /^(paylaş|post|gönder|publish)$/i })
        .first();

      try {
        await postBtn.waitFor({ state: 'visible', timeout: 8000 });
        const disabled = await postBtn.getAttribute('aria-disabled');
        if (disabled === 'true') {
          keepOpen();
          return {
            status: 'ready_for_review',
            message: `"${group.name}" grubunda Paylaş butonu henüz aktif değil (fotoğraf yükleniyor olabilir). Chrome sekmesinden tamamlayın.`
          };
        }
        await postBtn.click();
        await dialog.waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {});
        await page.waitForTimeout(1500);
        return {
          status: 'published',
          message: `"${group.name}" grubunda otomatik paylaşıldı!`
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
      log('info', `Facebook spam koruması için sonraki gruptan önce ${delaySec} sn bekleniyor...`);
      await new Promise((r) => setTimeout(r, delaySec * 1000));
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
