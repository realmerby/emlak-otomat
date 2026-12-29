import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/index.js';
import { getSettings, updateSettings } from '../server/store.js';
import { generateFacebookGroupCaption } from '../src/utils/captionGenerator.js';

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

    // 3. Multipart listing upload
    const fd = new FormData();
    fd.append('images', new Blob([TINY_PNG], { type: 'image/png' }), 'test-ev.png');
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
          evler101: '101evler test caption'
        },
        coverIndex: 0
      })
    );

    const createRes = await fetch(`${baseUrl}/api/listings`, {
      method: 'POST',
      body: fd
    });
    assert.equal(createRes.status, 201, 'İlan oluşturma 201 dönmeli');
    const listing = await createRes.json();
    createdListingId = listing.id;
    assert.equal(listing.images.length, 1);
    console.log('✓ POST /api/listings (multipart) OK:', createdListingId);

    // 4. Verify XML feed includes listing
    const xmlRes = await fetch(`${baseUrl}/api/feeds/101evler.xml`);
    assert.equal(xmlRes.status, 200);
    const xml = await xmlRes.text();
    assert.ok(xml.includes(createdListingId), 'XML feed ilan ID içermeli');
    assert.ok(xml.includes('Smoke Test Girne 3+1'), 'XML feed ilan başlığı içermeli');
    const contentType = xmlRes.headers.get('content-type') || '';
    assert.ok(contentType.includes('application/xml'), `Content-Type application/xml olmalı (gelen: ${contentType})`);
    console.log('✓ GET /api/feeds/101evler.xml OK');

    // 5. Verify zero-AI combinatorial Facebook group text variations (10 distinct groups)
    const variants = Array.from({ length: 10 }, (_, idx) =>
      generateFacebookGroupCaption(listing, updatedSettings, idx, { groupSeed: `grp-smoke-${idx}` })
    );
    const uniqueTexts = new Set(variants.map((v) => v.text));
    assert.equal(uniqueTexts.size, 10, '10 farklı grup için 10 benzersiz metin üretilmeli');
    console.log(`✓ Zero-AI kombinasyonlu metin varyasyonları OK (10/10 benzersiz)`);

    // 5b. Verify Facebook anti-ban safety stats endpoint
    const safetyRes = await fetch(`${baseUrl}/api/integrations/facebook/safety-stats`);
    assert.equal(safetyRes.status, 200, 'Safety stats 200 dönmeli');
    const safetyStats = await safetyRes.json();
    assert.equal(typeof safetyStats.last24hCount, 'number');
    assert.equal(typeof safetyStats.maxDailyPosts, 'number');
    console.log('✓ GET /api/integrations/facebook/safety-stats OK');

    // 6. Trigger publish job in simulation mode across all 5 channels
    const channels = ['101evler_xml', '101evler_browser', 'instagram', 'facebook_page', 'facebook_groups'];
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
    console.log('✓ POST /api/listings/:id/publish (5 kanal simülasyon) OK');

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
