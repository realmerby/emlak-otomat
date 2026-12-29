import fs from 'node:fs';
import path from 'node:path';
import { withBrowserPage, detectAuthOrCaptcha, captureDebugSnapshot } from './browserSession.js';

function normalizeTr(value) {
  return String(value || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function resolveAdim2Url(listing, configuredUrl) {
  const base = 'https://www.101evler.com/hesabim/ilan-ver/adim2';
  const cat = normalizeTr(listing.mainCategory);
  const pt = normalizeTr(listing.propertyType);

  let categoryId = '1'; // Konut
  if (cat.includes('arsa') || pt.includes('arsa') || pt.includes('arazi') || pt.includes('tarla')) {
    categoryId = '2';
  } else if (
    cat.includes('ticari') ||
    pt.includes('is yeri') ||
    pt.includes('ticari') ||
    pt.includes('dukkan') ||
    pt.includes('ofis') ||
    pt.includes('depo') ||
    pt.includes('otel')
  ) {
    categoryId = '3';
  }

  const trimmed = String(configuredUrl || '').trim();
  if (trimmed && /\/hesabim\/ilan-ver\/adim2\/\d+/i.test(trimmed)) {
    return trimmed;
  }
  return `${base}/${categoryId}`;
}

function mapCurrencyValue(currency) {
  const c = String(currency || '').toUpperCase().trim();
  if (c === '£' || c === 'GBP') return '1';
  if (c === '₺' || c === 'TRY' || c === 'TL') return '2';
  if (c === '€' || c === 'EUR') return '3';
  if (c === '$' || c === 'USD') return '4';
  return '1';
}

function mapPropertySubType(propertyType) {
  const pt = normalizeTr(propertyType);
  if (pt === 'villa') return '1';
  if (pt === 'daire') return '2';
  if (pt.includes('ikiz') || pt.includes('townhouse')) return '3';
  if (pt.includes('mustakil')) return '4';
  if (pt.includes('penthouse')) return '10';
  if (pt.includes('bungalow')) return '11';
  if (pt.includes('devremulk')) return '15';
  if (pt.includes('komple bina')) return '16';
  if (pt.includes('metruk')) return '17';
  if (pt.includes('residence')) return '20';
  if (pt.includes('yarim insaat')) return '21';
  return null;
}

function mapTitleDeed(titleDeed) {
  const td = normalizeTr(titleDeed);
  if (td.includes('esdeger')) return '2';
  if (td.includes('turk')) return '1';
  if (td.includes('sehit')) return '5';
  if (td.includes('tahsis')) return '6';
  if (td.includes('sosyal konut')) return '4';
  if (td.includes('yabanci')) return '3';
  if (td.includes('mucahit')) return '7';
  if (td.includes('leasehold')) return '8';
  return null;
}

function mapCity(city) {
  const c = normalizeTr(city);
  if (c.includes('lefkosa')) return '1';
  if (c.includes('girne')) return '2';
  if (c.includes('gazimagusa') || c.includes('magusa')) return '3';
  if (c.includes('guzelyurt')) return '4';
  if (c.includes('iskele')) return '5';
  if (c.includes('lefke')) return '6';
  return null;
}

function mapRoomType(rooms) {
  const r = normalizeTr(rooms);
  const directMap = {
    studyo: '1',
    '1+0': '1',
    '1+1': '2',
    '2+1': '3',
    '2+2': '4',
    '3+1': '5',
    '3+2': '6',
    '4+1': '7',
    '4+2': '8',
    '5': '9',
    '5+1': '10',
    '5+2': '11',
    '5+3': '12',
    '5+4': '13',
    '6+1': '14',
    '6+2': '15',
    '6+3': '16',
    '6+4': '17',
    '7+1': '18',
    '7+2': '19'
  };
  return directMap[r] || null;
}

function mapFurnish(furnished) {
  const f = normalizeTr(furnished);
  if (f.includes('esyasiz')) return '1';
  if (f.includes('yari')) return '2';
  if (f.includes('tam') || f.includes('ful')) return '5';
  if (f.includes('beyaz')) return '4';
  if (f.includes('esyali')) return '3';
  return null;
}

function mapPriceFreq(freq) {
  const f = normalizeTr(freq);
  const m = {
    '1 ay': '1',
    '3 ay': '8',
    '6 ay': '5',
    '1 yil': '3',
    gunluk: '4',
    '3 gunluk': '6',
    '5 gunluk': '7',
    haftalik: '2'
  };
  return m[f] || null;
}

function mapPayInterval(interval) {
  const p = normalizeTr(interval);
  const m = {
    'aylik odemeli': '5',
    '3 aylik pesin': '6',
    '6 aylik pesin': '7',
    '12 aylik pesin': '8'
  };
  return m[p] || null;
}

function mapBuildingAge(age) {
  const a = normalizeTr(age);
  const m = {
    'proje asamasinda': '12',
    '0': '10',
    '1': '1',
    '2': '2',
    '3': '3',
    '4': '4',
    '5': '11',
    '6 - 10': '5',
    '11 - 15': '6',
    '16 - 20': '7',
    '21 - 25': '8',
    '26+': '9'
  };
  return m[a] || null;
}

function mapFloor(floor) {
  const f = String(floor || '').trim();
  if (!f) return null;
  if (f.startsWith('-1')) return '-1';
  if (f.startsWith('0')) return '0';
  if (f === '15+') return '15';
  return /^\d+$/.test(f) ? f : null;
}

const FEATURE_SELECTOR_MAP = {
  // Dış Özellikler
  barbeku: '#barbeku',
  'kapali otopark': '#closed_park',
  bahce: '#garden',
  bahceli: '#garden',
  jenerator: '#generator',
  asansor: '#lift',
  asansorlu: '#lift',
  otopark: '#park',
  'ozel otopark': '#park',
  'ozel havuz': '#private_pool',
  'ortak havuz': '#public_pool',
  'guvenlik kamerasi': '#security_cam',
  'solar elektrik uretimi': '#solar_electric',
  'su kuyusu': '#su_kuyusu',
  teras: '#terrace',
  'genis teras': '#terrace',
  // İç Özellikler
  balkon: '#balcony',
  'yangin alarmi': '#fire_alarm',
  somine: '#fireplace',
  'camasir odasi': '#laundry',
  'ebeveyn wc': '#master_bath',
  'giyinme odasi': '#master_cabinnet',
  kiler: '#pantry',
  'celik kapi': '#steel_door',
  // Konum Özellikleri
  'sehir manzarasi': '#city_view',
  'dogu cepheli': '#east_face',
  'sehir ici': '#in_city',
  'merkezi konum': '#in_city',
  'dag manzarasi': '#mountain_view',
  'doga / yesillik manzarali': '#nature_view',
  'kuzey cepheli': '#north_face',
  'denize sifir': '#sea_front',
  'deniz manzarasi': '#sea_view',
  'deniz manzarali': '#sea_view',
  'guney cepheli': '#south_face',
  'bati cepheli': '#west_face'
};

async function triggerChange(page, selector) {
  await page.evaluate((sel) => {
    const node = document.querySelector(sel);
    if (!node) return;
    node.dispatchEvent(new Event('change', { bubbles: true }));
    if (window.jQuery) window.jQuery(node).trigger('change');
  }, selector);
}

async function selectByValueOrText(page, selector, preferredValue, fallbackText) {
  const el = page.locator(selector).first();
  if ((await el.count()) === 0) return false;

  const fireChange = async () => {
    await el
      .evaluate((node) => {
        node.dispatchEvent(new Event('change', { bubbles: true }));
        if (window.jQuery) window.jQuery(node).trigger('change');
      })
      .catch(() => {});
  };

  if (preferredValue !== null && preferredValue !== undefined && preferredValue !== '') {
    try {
      await el.selectOption(String(preferredValue), { timeout: 3000 });
      await fireChange();
      return true;
    } catch {
      // fall through to text match
    }
  }

  if (fallbackText) {
    const matchedValue = await el
      .evaluate((select, text) => {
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
        if (!select || !select.options) return null;
        const target = norm(text);
        if (!target) return null;
        const exact = Array.from(select.options).find((o) => o.value && norm(o.textContent) === target);
        if (exact) return exact.value;
        const partial = Array.from(select.options).find(
          (o) => o.value && (norm(o.textContent).includes(target) || target.includes(norm(o.textContent)))
        );
        return partial ? partial.value : null;
      }, fallbackText)
      .catch(() => null);

    if (matchedValue) {
      await el.selectOption(matchedValue, { timeout: 3000 });
      await fireChange();
      return true;
    }
  }

  return false;
}

async function fillInputWithFallback(page, selector, value) {
  const el = page.locator(selector).first();
  if ((await el.count()) === 0) return false;
  if (!(await el.isVisible().catch(() => false))) return false;
  await el.fill(String(value));
  return true;
}

async function setWysihtml5(page, textareaSelector, rawText) {
  const text = String(rawText || '').trim();
  if (!text) return false;
  const html = escapeHtml(text).replace(/\r?\n/g, '<br>');

  return page.evaluate(
    ({ sel, val, plain }) => {
      const ta = document.querySelector(sel);
      if (!ta) return false;
      ta.value = val;
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
      if (window.jQuery) {
        const wysi = window.jQuery(ta).data('wysihtml5');
        if (wysi?.editor && typeof wysi.editor.setValue === 'function') {
          wysi.editor.setValue(val, true);
          return true;
        }
      }
      const iframe = ta.parentElement?.querySelector('iframe.wysihtml5-sandbox');
      if (iframe?.contentDocument?.body) {
        iframe.contentDocument.body.innerHTML = val || plain;
        return true;
      }
      return true;
    },
    { sel: textareaSelector, val: html, plain: text }
  );
}

export async function publishTo101EvlerBrowser(listing, caption, imagePaths, settings, autoSubmit, log) {
  const targetUrl = resolveAdim2Url(listing, settings.evler101PostUrl);
  const validImages = (imagePaths || []).filter((p) => fs.existsSync(p));

  log('info', `101evler Adım 2 (Detaylar) sayfası açılıyor: ${targetUrl}`);

  return withBrowserPage(async (page, keepOpen) => {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(2000);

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

    const formReady = await page
      .locator('#propertyPrice, #propertyName_TR, input[name*="price" i], input[name*="propertyName" i]')
      .first()
      .waitFor({ state: 'visible', timeout: 10000 })
      .then(() => true)
      .catch(() => false);

    if (!formReady) {
      const snap = await captureDebugSnapshot(page, '101evler-form-not-ready');
      keepOpen();
      const msg = '101evler Adım 2 formu algılanamadı. Lütfen açık Chrome sekmesinde giriş yaptığınızdan emin olun.';
      log('warn', `${msg}${snap ? ` (Teşhis: ${snap})` : ''}`);
      return {
        status: 'needs_login',
        summary: msg,
        externalUrl: page.url()
      };
    }

    const filled = [];
    const skipped = [];

    // 1. Transaction type radio (Satılık / Kiralık / Günlük Kiralık)
    const txRadioSel =
      listing.transactionType === 'Günlük Kiralık'
        ? '#optionDailyRent'
        : listing.transactionType === 'Kiralık'
        ? '#optionRent'
        : '#optionSale';

    if ((await page.locator(txRadioSel).count()) > 0) {
      await page.locator(txRadioSel).check({ force: true }).catch(() => {});
      await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        if (window.jQuery) window.jQuery(el).trigger('change').trigger('click');
      }, txRadioSel);
      await page.waitForTimeout(300);
      filled.push(`İşlem Tipi (${listing.transactionType})`);
    } else {
      skipped.push('İşlem Tipi');
    }

    // 2. Property subtype (#ptype)
    const ptypeVal = mapPropertySubType(listing.propertyType);
    if (await selectByValueOrText(page, '#ptype, select[name="ptype"], select[name*="property_type" i]', ptypeVal, listing.propertyType)) {
      await page.waitForTimeout(300);
      filled.push(`Emlak Tipi (${listing.propertyType})`);
    } else {
      skipped.push('Emlak Tipi');
    }

    // 3. Price (#propertyPrice) & Currency (#currency)
    if (listing.price) {
      if (await fillInputWithFallback(page, '#propertyPrice, input[name*="price" i]', Math.round(Number(listing.price)))) {
        filled.push(`Fiyat (${listing.price})`);
      } else {
        skipped.push('Fiyat');
      }
    } else {
      skipped.push('Fiyat');
    }
    if (await selectByValueOrText(page, '#currency, select[name="currency"]', mapCurrencyValue(listing.currency), listing.currency)) {
      filled.push(`Para Birimi (${listing.currency})`);
    }

    // 4. Site fee (#siteFee & #siteFeeCurrency)
    if (Number(listing.siteFee) > 0 && (await page.locator('#siteFee').isVisible().catch(() => false))) {
      await page.locator('#siteFee').fill(String(Math.round(Number(listing.siteFee))));
      await selectByValueOrText(
        page,
        '#siteFeeCurrency',
        mapCurrencyValue(listing.siteFeeCurrency || listing.currency),
        listing.siteFeeCurrency
      );
      filled.push(`Aidat (${listing.siteFee})`);
    }

    // 5. Rental options (#pricefreq & #payinterval)
    if (listing.priceFreq && (await page.locator('#pricefreq').isVisible().catch(() => false))) {
      if (await selectByValueOrText(page, '#pricefreq', mapPriceFreq(listing.priceFreq), listing.priceFreq)) {
        filled.push(`Min. Kiralama (${listing.priceFreq})`);
      }
    }
    if (listing.payInterval && (await page.locator('#payinterval').isVisible().catch(() => false))) {
      if (await selectByValueOrText(page, '#payinterval', mapPayInterval(listing.payInterval), listing.payInterval)) {
        filled.push(`Ödeme Aralığı (${listing.payInterval})`);
      }
    }

    // 6. Title deed (#title-type)
    if (listing.titleDeed) {
      if (await selectByValueOrText(page, '#title-type', mapTitleDeed(listing.titleDeed), listing.titleDeed)) {
        filled.push(`Koçan (${listing.titleDeed})`);
      } else {
        skipped.push('Koçan');
      }
    }

    // 7. Reference No (#refno)
    if (listing.refNo && (await page.locator('#refno').count()) > 0) {
      await page.locator('#refno').fill(String(listing.refNo));
      filled.push(`Ref No (${listing.refNo})`);
    }

    // 8. Swap (#swap)
    if ((await page.locator('#swap').count()) > 0) {
      await selectByValueOrText(page, '#swap', listing.swap === 'Evet' ? '1' : '0', listing.swap);
      filled.push(`Takas (${listing.swap || 'Hayır'})`);
    }

    // 9. Property status (#propertyStatus)
    const statusCode = ['P', 'U', 'S', 'D'].includes(listing.propertyStatus) ? listing.propertyStatus : 'P';
    if (await selectByValueOrText(page, '#propertyStatus', statusCode, null)) {
      filled.push(`Statü (${statusCode})`);
    }

    // 10. Site / Project inside (#isInSiteProjectYes / No)
    const residenceSel = listing.inResidence === 'Evet' ? '#isInSiteProjectYes' : '#isInSiteProjectNo';
    if ((await page.locator(residenceSel).count()) > 0 && (await page.locator(residenceSel).isVisible().catch(() => false))) {
      await page.locator(residenceSel).check({ force: true }).catch(() => {});
      filled.push(`Site İçinde (${listing.inResidence || 'Hayır'})`);
    }

    // 11. City (#city) -> wait AJAX #district
    if (await selectByValueOrText(page, '#city', mapCity(listing.city), listing.city)) {
      filled.push(`Şehir (${listing.city})`);
      log('info', `"${listing.city}" seçildi, bölge listesi (#district) yükleniyor...`);
      await page
        .waitForFunction(
          () => {
            const d = document.querySelector('#district');
            return d && d.options && d.options.length > 1;
          },
          { timeout: 6000 }
        )
        .catch(() => {});
      await page.waitForTimeout(400);

      if (listing.district) {
        if (await selectByValueOrText(page, '#district', null, listing.district)) {
          filled.push(`Bölge (${listing.district})`);
        } else {
          skipped.push(`Bölge (${listing.district} eşleşmedi)`);
        }
      }
    } else {
      skipped.push(`Şehir (${listing.city})`);
    }

    // 12. Map visibility checkbox (#location_visible)
    if ((await page.locator('#location_visible').count()) > 0) {
      if (listing.locationVisible === false) {
        await page.locator('#location_visible').uncheck({ force: true }).catch(() => {});
      } else {
        await page.locator('#location_visible').check({ force: true }).catch(() => {});
      }
    }

    // 13. Rooms (#proomtype)
    if ((await page.locator('#proomtype').count()) > 0 && (await page.locator('#proomtype').isVisible().catch(() => false))) {
      if (await selectByValueOrText(page, '#proomtype', mapRoomType(listing.rooms), listing.rooms)) {
        filled.push(`Oda (${listing.rooms})`);
      } else {
        skipped.push(`Oda (${listing.rooms})`);
      }
    }

    // 14. Area m² (#m2detay / #m2) & Land size (#house_land_size)
    if (listing.areaSqm) {
      const m2Detay = page.locator('#m2detay');
      const m2Land = page.locator('#m2');
      if ((await m2Detay.count()) > 0 && (await m2Detay.isVisible().catch(() => false))) {
        await m2Detay.fill(String(Math.round(Number(listing.areaSqm))));
        filled.push(`Alan (${listing.areaSqm} m²)`);
      } else if ((await m2Land.count()) > 0 && (await m2Land.isVisible().catch(() => false))) {
        await m2Land.fill(String(Math.round(Number(listing.areaSqm))));
        filled.push(`Alan (${listing.areaSqm} m²)`);
      } else {
        skipped.push('Alan (m²)');
      }
    }
    if (Number(listing.landSizeSqm) > 0 && (await page.locator('#house_land_size').isVisible().catch(() => false))) {
      await page.locator('#house_land_size').fill(String(Math.round(Number(listing.landSizeSqm))));
      filled.push(`Arsa (${listing.landSizeSqm} m²)`);
    }

    // 15. Bath, Floor, Total Floors, Building Age, Furnish
    if (listing.bathrooms && (await page.locator('#bath').isVisible().catch(() => false))) {
      const bathVal = listing.bathrooms === '8+' ? '8' : listing.bathrooms;
      if (await selectByValueOrText(page, '#bath', bathVal, listing.bathrooms)) {
        filled.push(`Banyo (${listing.bathrooms})`);
      }
    }
    if (listing.floor && (await page.locator('#floor').isVisible().catch(() => false))) {
      if (await selectByValueOrText(page, '#floor', mapFloor(listing.floor), listing.floor)) {
        filled.push(`Bulunduğu Kat (${listing.floor})`);
      }
    }
    if (listing.totalFloors && (await page.locator('#apartmentfloor').isVisible().catch(() => false))) {
      if (await selectByValueOrText(page, '#apartmentfloor', mapFloor(listing.totalFloors), listing.totalFloors)) {
        filled.push(`Kat Sayısı (${listing.totalFloors})`);
      }
    }
    if (listing.buildingAge && (await page.locator('#propertyage').isVisible().catch(() => false))) {
      if (await selectByValueOrText(page, '#propertyage', mapBuildingAge(listing.buildingAge), listing.buildingAge)) {
        filled.push(`Bina Yaşı (${listing.buildingAge})`);
      }
    }
    if (listing.furnished && (await page.locator('#pfurnish').isVisible().catch(() => false))) {
      if (await selectByValueOrText(page, '#pfurnish', mapFurnish(listing.furnished), listing.furnished)) {
        filled.push(`Eşya (${listing.furnished})`);
      } else {
        skipped.push('Eşya Durumu');
      }
    }

    // 16. Turkish Title & Description
    if (listing.title) {
      if (await fillInputWithFallback(page, '#propertyName_TR, input[name*="propertyName" i], input[name*="title_tr" i]', listing.title)) {
        filled.push('Başlık (TR)');
      } else {
        skipped.push('Başlık (TR)');
      }
    } else {
      skipped.push('Başlık (TR)');
    }

    if (await setWysihtml5(page, '#desc-tr', caption || listing.description)) {
      filled.push('Açıklama (TR)');
    } else {
      skipped.push('Açıklama (TR)');
    }

    // 17. Optional English tab (#tab_2)
    if (listing.titleEn || listing.descriptionEn) {
      await page.locator('a[href="#tab_2"]').click().catch(() => {});
      await page.waitForTimeout(300);
      if (listing.titleEn) {
        await page.locator('#propertyName_EN').fill(String(listing.titleEn)).catch(() => {});
        filled.push('Başlık (EN)');
      }
      if (listing.descriptionEn) {
        await setWysihtml5(page, '#desc-en', listing.descriptionEn).catch(() => {});
        filled.push('Açıklama (EN)');
      }
      await page.locator('a[href="#tab_1"]').click().catch(() => {});
      await page.waitForTimeout(200);
    }

    // 18. All 30 feature checkboxes
    const isVilla = normalizeTr(listing.propertyType).includes('villa');
    const targetFeatureSelectors = new Set();
    for (const rawFeat of listing.features || []) {
      const nf = normalizeTr(rawFeat);
      if (nf === 'yuzme havuzlu') {
        targetFeatureSelectors.add(isVilla ? '#private_pool' : '#public_pool');
      } else if (FEATURE_SELECTOR_MAP[nf]) {
        targetFeatureSelectors.add(FEATURE_SELECTOR_MAP[nf]);
      }
    }

    let checkedFeatures = 0;
    for (const sel of targetFeatureSelectors) {
      const box = page.locator(sel).first();
      if ((await box.count()) > 0) {
        await box.check({ force: true }).catch(() => {});
        checkedFeatures++;
      }
    }
    if (checkedFeatures > 0) {
      filled.push(`Özellikler (${checkedFeatures})`);
    }

    // 19. Video & 360° Tour
    if (listing.youtubeUrl && (await page.locator('#youtube_url').count()) > 0) {
      await page.locator('#youtube_url').fill(String(listing.youtubeUrl)).catch(() => {});
      filled.push('YouTube');
    }
    if (listing.vimeoUrl && (await page.locator('#vimeo_url').count()) > 0) {
      await page.locator('a[href="#media_vimeo"]').click().catch(() => {});
      await page.waitForTimeout(200);
      await page.locator('#vimeo_url').fill(String(listing.vimeoUrl)).catch(() => {});
      filled.push('Vimeo');
    }
    if (listing.tour360 && (await page.locator('#tour_360').count()) > 0) {
      await page.locator('a[href="#media_360"]').click().catch(() => {});
      await page.waitForTimeout(200);
      await page.locator('#tour_360').fill(String(listing.tour360)).catch(() => {});
      filled.push('360° Tur');
    }

    log('success', `Doldurulan alanlar (${filled.length}): ${filled.join(', ')}`);
    if (skipped.length > 0) {
      log('warn', `Eşleşmeyen / atlanan alanlar: ${skipped.join(', ')}`);
    }

    if (!autoSubmit) {
      await page.locator('#b-submit').scrollIntoViewIfNeeded().catch(() => {});
      keepOpen();
      return {
        status: 'ready_for_review',
        summary: `101evler Adım 2 (Detaylar) dolduruldu (${filled.length} alan). Kontrol edip "Kaydet ve Sonraki" butonuna basın.`,
        externalUrl: page.url()
      };
    }

    const submitBtn = page.locator('button#b-submit').first();
    if ((await submitBtn.count()) === 0) {
      const snap = await captureDebugSnapshot(page, '101evler-no-submit-btn');
      keepOpen();
      return {
        status: 'ready_for_review',
        summary: `Adım 2 dolduruldu (${filled.length} alan) ancak "Kaydet ve Sonraki" butonu bulunamadı.${snap ? ` (Teşhis: ${snap})` : ''}`,
        externalUrl: page.url()
      };
    }

    log('info', '"Kaydet ve Sonraki" (#b-submit) tıklanıyor...');
    await submitBtn.click();

    const movedToStep3 = await page
      .waitForURL(/adim3/i, { timeout: 15000 })
      .then(() => true)
      .catch(() => false);

    if (!movedToStep3) {
      const validationHint = await page
        .evaluate(() => {
          const errs = Array.from(
            document.querySelectorAll('.has-error, .help-block, .error, .alert-danger, .text-danger')
          )
            .filter((el) => el.getBoundingClientRect().height > 0)
            .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
            .filter(Boolean);
          return errs.slice(0, 3).join(' | ');
        })
        .catch(() => '');

      const snap = await captureDebugSnapshot(page, '101evler-step2-validation', { validationHint });
      keepOpen();
      const msg = validationHint
        ? `Adım 2 kaydedilemedi (eksik/hatalı alan): ${validationHint}`
        : 'Adım 2 gönderildi ancak Adım 3 (Fotoğraflar) sayfasına geçiş doğrulanamadı. Chrome sekmesini kontrol edin.';
      log('warn', `${msg}${snap ? ` (Teşhis: ${snap})` : ''}`);
      return {
        status: 'ready_for_review',
        summary: msg,
        externalUrl: page.url()
      };
    }

    log('success', `Adım 3 (Fotoğraflar) sayfasına geçildi: ${page.url()}`);
    await page.waitForTimeout(2000);

    // Filter photos for 101evler (JPEG or PNG recommended, warn for others)
    const uploadableImages = validImages.filter((p) => {
      const ext = path.extname(p).toLowerCase();
      return ['.jpg', '.jpeg', '.png'].includes(ext);
    });
    const skippedFormatCount = validImages.length - uploadableImages.length;
    if (skippedFormatCount > 0) {
      log(
        'warn',
        `101evler yalnızca JPEG/PNG kabul ediyor; ${skippedFormatCount} farklı formatta (ör. WEBP) görsel atlandı.`
      );
    }

    if (uploadableImages.length > 0) {
      let uploadedTriggered = false;

      // Primary: direct hidden Dropzone input (input.dz-hidden-input)
      const dzInput = page.locator('input.dz-hidden-input, input[type="file"]').first();
      if ((await dzInput.count()) > 0) {
        log('info', `Adım 3: ${uploadableImages.length} fotoğraf Dropzone alanına (input.dz-hidden-input) gönderiliyor...`);
        try {
          await dzInput.setInputFiles(uploadableImages);
          uploadedTriggered = true;
        } catch {
          uploadedTriggered = false;
        }
      }

      // Fallback: click #mydropzone and catch filechooser
      if (!uploadedTriggered) {
        const dz = page
          .locator('#mydropzone, .dropzone, [class*="dropzone"]')
          .first()
          .or(page.getByText(/resimleri yüklemek için buraya tıklayın/i).first());
        if ((await dz.count()) > 0) {
          log('info', `Adım 3: #mydropzone tıklanıp ${uploadableImages.length} fotoğraf seçiliyor...`);
          try {
            const [chooser] = await Promise.all([
              page.waitForEvent('filechooser', { timeout: 6000 }),
              dz.click()
            ]);
            await chooser.setFiles(uploadableImages);
            uploadedTriggered = true;
          } catch {
            // handled below
          }
        }
      }

      if (uploadedTriggered) {
        // Wait for Dropzone queue, #gallery1 ul li, and X / 40 counter to finish updating
        const deadline = Date.now() + 25000;
        let lastStatus = { count: 0, galleryCount: 0, busy: false, rejected: [] };

        while (Date.now() < deadline) {
          lastStatus = await page
            .evaluate(() => {
              const text = document.body?.innerText || '';
              const m = text.match(/(\d+)\s*\/\s*40/);
              const count = m ? Number(m[1]) : 0;
              const galleryCount = document.querySelectorAll('#gallery1 ul li').length;
              let busy = false;
              const rejected = [];
              if (window.Dropzone && Array.isArray(window.Dropzone.instances)) {
                for (const d of window.Dropzone.instances) {
                  if (
                    (typeof d.getUploadingFiles === 'function' && d.getUploadingFiles().length > 0) ||
                    (typeof d.getQueuedFiles === 'function' && d.getQueuedFiles().length > 0)
                  ) {
                    busy = true;
                  }
                  if (typeof d.getRejectedFiles === 'function') {
                    for (const rf of d.getRejectedFiles()) {
                      rejected.push(rf.name || 'dosya');
                    }
                  }
                }
              }
              return { count, galleryCount, busy, rejected };
            })
            .catch(() => ({ count: 0, galleryCount: 0, busy: false, rejected: [] }));

          const uploadedTotal = Math.max(lastStatus.count, lastStatus.galleryCount);
          if (!lastStatus.busy && uploadedTotal >= uploadableImages.length) {
            break;
          }
          if (!lastStatus.busy && lastStatus.rejected.length > 0 && uploadedTotal + lastStatus.rejected.length >= uploadableImages.length) {
            break;
          }
          await page.waitForTimeout(1000);
        }

        if (lastStatus.rejected.length > 0) {
          log('warn', `Dropzone tarafından reddedilen dosyalar: ${lastStatus.rejected.join(', ')}`);
        }

        await page.waitForTimeout(1500);
        const total = Math.max(lastStatus.count, lastStatus.galleryCount);
        log('success', `Fotoğraflar işlendi (${total} / 40, galeri: ${lastStatus.galleryCount}).`);
      } else {
        log('warn', 'Adım 3 sayfasında fotoğraf yükleme alanı (#mydropzone) bulunamadı.');
      }
    } else {
      log('info', 'Yüklenecek JPEG/PNG fotoğraf yok, sonraki adıma geçmeyi deniyorum...');
    }

    // Strict payment guard — never click purchase/doping payment buttons
    const PAYMENT_BLOCK_RE = /(öde|satın al|sepet|doping al|kredi kart|ödeme|checkout|\bpay\b)/i;
    const ADVANCE_RE =
      /^(kaydet ve sonraki|sonraki|devam et|atla|doping istemiyorum|hayır.*devam|geç|ileri)\s*[>»]?$/i;
    const FINAL_CONFIRM_RE = /(ilanı yayınla|onayla ve yayınla|yayınla|tamamla|bitir|kaydet ve bitir)/i;

    async function clickSafeMatchingButton(regex) {
      const candidates = page.locator('button, a.btn, input[type="submit"], a[class*="btn"]');
      const count = await candidates.count();
      for (let i = 0; i < count; i++) {
        const el = candidates.nth(i);
        if (!(await el.isVisible().catch(() => false))) continue;
        const label = await el
          .evaluate((node) => (node.value || node.textContent || '').replace(/\s+/g, ' ').trim())
          .catch(() => '');
        if (!label) continue;
        const lowerLabel = label.toLocaleLowerCase('tr-TR').replace(/\u0307/g, '');
        if (PAYMENT_BLOCK_RE.test(lowerLabel)) continue;
        if (regex.test(lowerLabel)) {
          await el.scrollIntoViewIfNeeded().catch(() => {});
          await el.click().catch(() => {});
          return label;
        }
      }
      return null;
    }

    // Advance from Adım 3 (Fotoğraflar) using button#btn_detail ("Kaydet ve Sonraki")
    let step3Clicked = null;
    const btnDetail = page.locator('button#btn_detail, .next_btn').first();
    if ((await btnDetail.count()) > 0 && (await btnDetail.isVisible().catch(() => false))) {
      await page
        .waitForFunction(
          () => {
            const btn = document.querySelector('#btn_detail') || document.querySelector('.next_btn');
            return btn && !btn.disabled;
          },
          { timeout: 10000 }
        )
        .catch(() => {});
      const label = ((await btnDetail.textContent()) || 'Kaydet ve Sonraki').replace(/\s+/g, ' ').trim();
      if (!PAYMENT_BLOCK_RE.test(label)) {
        await btnDetail.scrollIntoViewIfNeeded().catch(() => {});
        await btnDetail.click().catch(() => {});
        step3Clicked = label;
      }
    }
    if (!step3Clicked) {
      step3Clicked = await clickSafeMatchingButton(/kaydet ve sonraki/i);
    }

    if (!step3Clicked) {
      const snap = await captureDebugSnapshot(page, '101evler-step3-no-next');
      keepOpen();
      return {
        status: 'ready_for_review',
        summary: `Adım 2 kaydedildi ve ${uploadableImages.length} fotoğraf Adım 3'e gönderildi. "Kaydet ve Sonraki" butonuna basıp tamamlayın.${snap ? ` (Teşhis: ${snap})` : ''}`,
        externalUrl: page.url()
      };
    }

    log('info', `Adım 3: "${step3Clicked}" tıklandı, sonraki aşamaya geçiliyor...`);
    await page.waitForTimeout(3000);

    // Progress safely through adim-vitrin (Doping) -> sosyal-medya -> son-adim (Onay)
    for (let stepIdx = 0; stepIdx < 3; stepIdx++) {
      const stepInfo = await page
        .evaluate(() => {
          const activeTab = document.querySelector('.active a, .nav-tabs .active, .wizard .active');
          const activeText = (activeTab?.textContent || '').replace(/\s+/g, ' ').trim();
          const url = location.href;
          return { activeText, url };
        })
        .catch(() => ({ activeText: '', url: page.url() }));

      const combined = `${stepInfo.url} ${stepInfo.activeText}`.toLowerCase();

      if (/son-adim|onay/i.test(combined)) {
        log('info', 'Onay adımına (/son-adim/) ulaşıldı...');
        const confirmLabel = await clickSafeMatchingButton(FINAL_CONFIRM_RE);
        if (confirmLabel) {
          log('info', `Onay butonu tıklandı: "${confirmLabel}"`);
          await page.waitForTimeout(2500);
        }
        keepOpen();
        log('success', '101evler ilanı onay aşamasına başarıyla ulaştı!');
        return {
          status: 'published',
          summary: `101evler'de tamamlandı (${filled.length} alan, ${uploadableImages.length} fotoğraf)`,
          externalUrl: page.url()
        };
      }

      const stageName = /adim-vitrin|doping/i.test(combined)
        ? 'Doping İşlemleri'
        : /sosyal-medya|sosyal/i.test(combined)
        ? 'Sosyal Medya'
        : `Adım (${stepInfo.activeText || stepIdx + 4})`;

      let nextLabel = null;
      const stepNextBtn = page.locator('button#btn_detail, .next_btn').first();
      if ((await stepNextBtn.count()) > 0 && (await stepNextBtn.isVisible().catch(() => false))) {
        const candidateText = ((await stepNextBtn.textContent()) || '').replace(/\s+/g, ' ').trim();
        if (candidateText && !PAYMENT_BLOCK_RE.test(candidateText)) {
          await stepNextBtn.scrollIntoViewIfNeeded().catch(() => {});
          await stepNextBtn.click().catch(() => {});
          nextLabel = candidateText;
        }
      }
      if (!nextLabel) {
        nextLabel = await clickSafeMatchingButton(ADVANCE_RE);
      }

      if (nextLabel) {
        log('info', `${stageName}: "${nextLabel}" ile ücretsiz geçiliyor...`);
        await page.waitForTimeout(3000);
        continue;
      }

      // Check if an explicit non-payment publish button is already on this page
      const directConfirm = await clickSafeMatchingButton(FINAL_CONFIRM_RE);
      if (directConfirm) {
        log('info', `${stageName}: "${directConfirm}" tıklandı.`);
        await page.waitForTimeout(2500);
        keepOpen();
        return {
          status: 'published',
          summary: `101evler'de tamamlandı (${filled.length} alan, ${uploadableImages.length} fotoğraf)`,
          externalUrl: page.url()
        };
      }

      // Fallback: jump directly to the Onay tab link (/hesabim/ilan-ver/son-adim/) to skip optional extras
      const onayTabLink = page.locator('a[href*="/hesabim/ilan-ver/son-adim/"]').first();
      if ((await onayTabLink.count()) > 0 && (await onayTabLink.isVisible().catch(() => false))) {
        log('info', `${stageName}: Opsiyonel adım atlanıp doğrudan "Onay" sekmesine geçiliyor...`);
        await onayTabLink.click().catch(() => {});
        await page.waitForTimeout(3000);
        continue;
      }

      const snap = await captureDebugSnapshot(page, '101evler-stage-pause', { stageName });
      keepOpen();
      const pauseMsg = `${stageName} ekranında güvenli geçiş butonu bulunamadı (ücretli doping/satın alma butonlarına güvenlik gereği tıklanmadı). Açık Chrome sekmesinden tamamlayın.`;
      log('warn', `${pauseMsg}${snap ? ` (Teşhis: ${snap})` : ''}`);
      return {
        status: 'ready_for_review',
        summary: pauseMsg,
        externalUrl: page.url()
      };
    }

    keepOpen();
    return {
      status: 'ready_for_review',
      summary: `Adım 2 ve ${uploadableImages.length} fotoğraf işlendi; son kontrol için Chrome sekmesi açık bırakıldı.`,
      externalUrl: page.url()
    };
  });
}
