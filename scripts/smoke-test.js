import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/index.js';
import {
  getSettings,
  updateSettings,
  recordFacebookPost,
  recordFacebookGroupPost,
  findRecentDuplicateMarketplacePost,
  findRecentDuplicateGroupPost,
  buildListingFingerprint,
  loadState,
  saveState
} from '../server/store.js';
import {
  generateFacebookGroupCaption,
  generateMarketplaceCaption,
  generateFacebookFeedCaption,
  stripMarketplaceSpamTriggers
} from '../src/utils/captionGenerator.js';
import {
  validateMarketplacePreFlight,
  resolveMarketplaceUrl,
  mapTransactionPatterns
} from '../server/connectors/facebookMarketplace.js';
import { normTr } from '../server/connectors/facebookCommon.js';
import '../server/connectors/facebookFeed.js';
import '../server/connectors/facebookGroups.js';
import '../server/connectors/evler101.js';
import path from 'node:path';
import { UPLOADS_DIR } from '../server/store.js';

// Minimal 1x1 valid PNG buffer
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

async function run() {
  const originalSettings = JSON.parse(JSON.stringify(getSettings()));
  const app = createApp();
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  let createdListingId = null;

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200, 'Health endpoint 200 dönmeli');
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    console.log('✓ /api/health OK');

    // 2. Settings update
    const putRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agencyName: 'Smoke Test Emlak' })
    });
    assert.equal(putRes.status, 200);
    const updatedSettings = await putRes.json();
    assert.equal(updatedSettings.agencyName, 'Smoke Test Emlak');
    console.log('✓ PUT /api/settings OK');

    // 3. Multipart listing upload (1 raw photo + 1 branded social card)
    const fd = new FormData();
    fd.append('images', new Blob([TINY_PNG], { type: 'image/png' }), 'test-ev.png');
    fd.append('images', new Blob([TINY_PNG], { type: 'image/png' }), 'social-card.png');
    fd.append(
      'payload',
      JSON.stringify({
        title: 'Smoke Test Girne 3+1 Deniz Manzaralı Daire',
        transactionType: 'Satılık',
        propertyType: 'Daire',
        price: 155000,
        currency: '£',
        rooms: '3+1',
        areaSqm: 140,
        city: 'Girne',
        district: 'Alsancak',
        titleDeed: 'Eşdeğer Koçan',
        furnished: 'Tam Eşyalı',
        features: ['Deniz Manzaralı', 'Yüzme Havuzlu'],
        description: 'Otomatik smoke test ilanı.',
        captions: {
          instagram: 'Instagram test caption',
          facebook: 'Facebook test caption',
          marketplace: 'Marketplace custom caption',
          feed: 'Feed custom caption',
          evler101: '101evler test caption'
        },
        coverIndex: 0,
        socialCardIndex: 1
      })
    );

    const createRes = await fetch(`${baseUrl}/api/listings`, {
      method: 'POST',
      body: fd
    });
    assert.equal(createRes.status, 201, 'İlan oluşturma 201 dönmeli');
    const listing = await createRes.json();
    createdListingId = listing.id;
    assert.equal(listing.images.length, 2);
    assert.equal(listing.images[1].isSocialCard, true);
    assert.equal(listing.captions.marketplace, 'Marketplace custom caption');
    assert.equal(listing.captions.feed, 'Feed custom caption');
    console.log('✓ POST /api/listings (multipart + raw/socialCard) OK:', createdListingId);

    // 4. Verify XML feed includes listing and EXCLUDES branded social card
    const xmlRes = await fetch(`${baseUrl}/api/feeds/101evler.xml`);
    assert.equal(xmlRes.status, 200);
    const xml = await xmlRes.text();
    assert.ok(xml.includes(createdListingId), 'XML feed ilan ID içermeli');
    assert.ok(xml.includes('Smoke Test Girne 3+1'), 'XML feed ilan başlığı içermeli');
    assert.ok(xml.includes(listing.images[0].filename), 'XML feed orijinal görseli içermeli');
    assert.ok(!xml.includes(listing.images[1].filename), 'XML feed sosyal medya kapak kartını içermemeli');
    const contentType = xmlRes.headers.get('content-type') || '';
    assert.ok(contentType.includes('application/xml'), `Content-Type application/xml olmalı (gelen: ${contentType})`);
    console.log('✓ GET /api/feeds/101evler.xml OK (kapak kartı hariç)');

    // 5. Verify zero-AI combinatorial Facebook group text variations (10 distinct groups)
    const variants = Array.from({ length: 10 }, (_, idx) =>
      generateFacebookGroupCaption(listing, updatedSettings, idx, { groupSeed: `grp-smoke-${idx}` })
    );
    const uniqueTexts = new Set(variants.map((v) => v.text));
    assert.equal(uniqueTexts.size, 10, '10 farklı grup için 10 benzersiz metin üretilmeli');
    console.log(`✓ Zero-AI kombinasyonlu metin varyasyonları OK (10/10 benzersiz)`);

    // 5b. Verify Marketplace clean caption strips URLs & phone numbers
    const dirtyListing = {
      ...listing,
      description: 'Harika ev! Detay: https://101evler.com/12345 veya wa.me/905331234567 arayın: +90 533 123 45 67'
    };
    const mpCaption = generateMarketplaceCaption(dirtyListing, updatedSettings);
    assert.ok(!mpCaption.includes('http'), 'Marketplace açıklaması URL içermemeli');
    assert.ok(!mpCaption.includes('wa.me'), 'Marketplace açıklaması wa.me içermemeli');
    assert.ok(!mpCaption.includes('533 123 45 67'), 'Marketplace açıklaması telefon numarası içermemeli');
    assert.ok(mpCaption.includes('GBP (£)'), 'Marketplace açıklaması para birimini açıkça belirtmeli');
    const feedCaption = generateFacebookFeedCaption(listing, updatedSettings);
    assert.ok(feedCaption.includes('Yeni Portföy'), 'Feed açıklaması üretilmeli');
    console.log('✓ Marketplace & Feed caption üreticileri OK (link/telefon temiz)');

    // 5c. Verify Turkish normalization, Marketplace routing & custom sanitizer
    assert.equal(normTr('Kiralık'), 'kiralik', 'normTr Türkçe ı karakterini sadeleştirmeli');
    assert.ok(
      mapTransactionPatterns('Kiralık').includes('for rent'),
      'Kiralık işlem tipi for rent eşleşmeli'
    );
    assert.equal(
      resolveMarketplaceUrl({ mainCategory: 'Ticari Emlak', propertyType: 'İş Yeri' }).mode,
      'item',
      'Ticari emlak item formuna yönlenmeli'
    );
    const customSanitized = stripMarketplaceSpamTriggers(
      'Özel metin https://example.com/ev ara: +90 533 987 65 43'
    );
    assert.ok(!customSanitized.includes('http'), 'Özel Marketplace metninden URL silinmeli');
    assert.ok(!customSanitized.includes('987 65 43'), 'Özel Marketplace metninden telefon silinmeli');
    console.log('✓ Türkçe normalizasyon, Marketplace yönlendirme ve özel metin temizleyici OK');

    // 5d. Verify Marketplace pre-flight anti-ban guard
    const badPriceCheck = validateMarketplacePreFlight({ price: 50 }, []);
    assert.equal(badPriceCheck.ok, false, 'Sahte/düşük fiyat reddedilmeli');
    assert.equal(badPriceCheck.errors.length, 2, 'Hem düşük fiyat hem eksik fotoğraf yakalanmalı');
    const realImgPath = path.join(UPLOADS_DIR, path.basename(listing.images[0].filename));
    const goodCheck = validateMarketplacePreFlight(listing, [realImgPath]);
    assert.equal(goodCheck.ok, true, 'Geçerli fiyat ve görsel onaylanmalı');
    console.log('✓ Marketplace pre-flight anti-ban kontrolleri OK');

    // 5e. Verify Facebook unified anti-ban safety stats endpoint & fingerprint dedupe (Marketplace + Groups)
    const prevHistoryLen = loadState().facebookPostHistory.length;
    recordFacebookPost({
      channel: 'marketplace',
      listingId: 'lst-other-id',
      listingTitle: listing.title,
      listingFingerprint: buildListingFingerprint(listing),
      targetId: 'marketplace',
      targetUrl: 'https://www.facebook.com/marketplace/',
      targetName: 'Facebook Marketplace',
      status: 'published'
    });
    const dupFound = findRecentDuplicateMarketplacePost(listing, 72);
    assert.ok(dupFound, 'Farklı listing ID olsa bile fingerprint ile Marketplace duplicate yakalanmalı');

    const testGroupUrl = 'https://www.facebook.com/groups/smoke-dedupe-group/';
    recordFacebookGroupPost({
      listingId: 'lst-other-group-id',
      listingTitle: listing.title,
      listingFingerprint: buildListingFingerprint(listing),
      groupId: 'grp-smoke-dedupe',
      groupUrl: testGroupUrl,
      groupName: 'Smoke Dedupe Grubu',
      status: 'published'
    });
    const groupDupFound = findRecentDuplicateGroupPost(listing, testGroupUrl, 24);
    assert.ok(groupDupFound, 'Farklı listing ID olsa bile fingerprint ile grup duplicate yakalanmalı');

    const safetyRes = await fetch(`${baseUrl}/api/integrations/facebook/safety-stats`);
    assert.equal(safetyRes.status, 200, 'Safety stats 200 dönmeli');
    const safetyStats = await safetyRes.json();
    assert.equal(typeof safetyStats.last24hCount, 'number');
    assert.equal(typeof safetyStats.maxDailyPosts, 'number');
    assert.equal(typeof safetyStats.marketplaceMaxDailyPosts, 'number');
    assert.equal(safetyStats.marketplaceDuplicateCooldownHours, 72);
    assert.equal(typeof safetyStats.feedMaxDailyPosts, 'number');
    assert.ok(safetyStats.byChannel?.marketplace?.last24h >= 1, 'Marketplace sayacı artmış olmalı');
    // Restore temporary history record
    loadState().facebookPostHistory.splice(0, loadState().facebookPostHistory.length - prevHistoryLen);
    saveState();
    console.log('✓ GET /api/integrations/facebook/safety-stats & fingerprint duplicate kilidi OK');

    // 6. Trigger publish job in simulation mode across all 6 active channels
    const channels = [
      '101evler_xml',
      '101evler_browser',
      'instagram',
      'facebook_feed',
      'facebook_marketplace',
      'facebook_groups'
    ];
    const pubRes = await fetch(`${baseUrl}/api/listings/${createdListingId}/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channels,
        mode: 'simulation',
        autoSubmit: true,
        varyFacebookText: true,
        facebookSafetyProfile: 'safe',
        facebookUniqueImageHash: true
      })
    });
    assert.equal(pubRes.status, 202);
    const createdJob = await pubRes.json();
    assert.ok(createdJob.id);

    // 6. Poll until job completes
    let job = createdJob;
    for (let i = 0; i < 40 && job.status === 'running'; i++) {
      await new Promise((r) => setTimeout(r, 350));
      const jRes = await fetch(`${baseUrl}/api/jobs/${createdJob.id}`);
      assert.equal(jRes.status, 200);
      job = await jRes.json();
    }

    assert.equal(job.status, 'completed', `Yayın görevi completed olmalı (mevcut: ${job.status})`);
    for (const ch of channels) {
      const st = job.results?.[ch]?.status;
      assert.ok(
        st === 'published' || st === 'simulated',
        `Kanal ${ch} başarılı olmalı (mevcut: ${st})`
      );
    }
    console.log('✓ POST /api/listings/:id/publish (6 kanal simülasyon) OK');

    // 7. Static SPA serving check
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('EmlakOtomat'), 'SPA index.html servis edilmeli');
    console.log('✓ Static SPA serving OK');
  } finally {
    // Clean up temporary listing and restore original settings
    if (createdListingId) {
      await fetch(`${baseUrl}/api/listings/${createdListingId}`, { method: 'DELETE' }).catch(() => {});
    }
    updateSettings(originalSettings);
    await new Promise((resolve) => server.close(resolve));
  }

  console.log('\nTüm smoke testler başarıyla geçti!');
}

run().catch((err) => {
  console.error('SMOKE TEST HATASI:', err);
  process.exit(1);
});
