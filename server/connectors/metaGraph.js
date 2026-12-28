import fs from 'node:fs';
import path from 'node:path';

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';

function isLocalUrl(url) {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1' ||
      parsed.hostname.endsWith('.local')
    );
  } catch {
    return true;
  }
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

async function graphRequest(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const msg = data?.error?.message || `Meta Graph API HTTP ${res.status}`;
    const code = data?.error?.code ? ` (Kod: ${data.error.code})` : '';
    throw new Error(`${msg}${code}`);
  }
  return data;
}

export async function testMetaConnection(settings) {
  const token = settings.metaAccessToken?.trim();
  if (!token) {
    return {
      ok: false,
      message: 'Meta Access Token girilmemiş.',
      details: {}
    };
  }

  const details = {};
  try {
    const me = await graphRequest(
      `${GRAPH_BASE}/me?fields=id,name&access_token=${encodeURIComponent(token)}`
    );
    details.user = me;

    if (settings.facebookPageId?.trim()) {
      const page = await graphRequest(
        `${GRAPH_BASE}/${encodeURIComponent(settings.facebookPageId.trim())}?fields=id,name,category&access_token=${encodeURIComponent(token)}`
      );
      details.facebookPage = page;
    }

    if (settings.instagramAccountId?.trim()) {
      const ig = await graphRequest(
        `${GRAPH_BASE}/${encodeURIComponent(settings.instagramAccountId.trim())}?fields=id,username,media_count&access_token=${encodeURIComponent(token)}`
      );
      details.instagramAccount = ig;
    }

    return {
      ok: true,
      message: 'Meta Graph API bağlantısı doğrulandı!',
      details
    };
  } catch (err) {
    return {
      ok: false,
      message: `Bağlantı başarısız: ${err.message}`,
      details
    };
  }
}

async function waitForContainerReady(containerId, token, log) {
  for (let attempt = 1; attempt <= 12; attempt++) {
    const data = await graphRequest(
      `${GRAPH_BASE}/${encodeURIComponent(containerId)}?fields=status_code,status&access_token=${encodeURIComponent(token)}`
    );
    if (data.status_code === 'FINISHED' || !data.status_code) {
      return;
    }
    if (data.status_code === 'ERROR' || data.status_code === 'EXPIRED') {
      throw new Error(`Instagram medya işleme hatası: ${data.status || data.status_code}`);
    }
    log('info', `Instagram medyası işleniyor (${attempt}/12)...`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

export async function publishToInstagram(listing, caption, imageUrls, settings, log) {
  const token = settings.metaAccessToken?.trim();
  const igId = settings.instagramAccountId?.trim();

  if (!token || !igId) {
    throw new Error(
      'Instagram canlı paylaşım için Entegrasyonlar sayfasından Meta Access Token ve Instagram Business ID girilmelidir.'
    );
  }

  if (!imageUrls.length) {
    throw new Error('Instagram paylaşımı için en az 1 fotoğraf gereklidir.');
  }

  const localDetected = imageUrls.some((url) => isLocalUrl(url));
  if (localDetected) {
    throw new Error(
      `Instagram Graph API fotoğrafları herkese açık bir HTTPS adresinden çeker. Şu anki Public Base URL yerel görünüyor (${settings.publicBaseUrl}). Cloudflare Tunnel / ngrok veya canlı sunucu URL'si girip tekrar deneyin.`
    );
  }

  const selectedUrls = imageUrls.slice(0, 10);
  log('info', `Instagram Graph API v21.0 bağlantısı kuruluyor (${selectedUrls.length} görsel)...`);

  let creationId;
  if (selectedUrls.length === 1) {
    log('info', 'Tekli fotoğraf container oluşturuluyor...');
    const params = new URLSearchParams({
      image_url: selectedUrls[0],
      caption,
      access_token: token
    });
    const res = await graphRequest(`${GRAPH_BASE}/${encodeURIComponent(igId)}/media`, {
      method: 'POST',
      body: params
    });
    creationId = res.id;
  } else {
    const childIds = [];
    for (let i = 0; i < selectedUrls.length; i++) {
      log('info', `Carousel öğesi yükleniyor (${i + 1}/${selectedUrls.length})...`);
      const params = new URLSearchParams({
        image_url: selectedUrls[i],
        is_carousel_item: 'true',
        access_token: token
      });
      const res = await graphRequest(`${GRAPH_BASE}/${encodeURIComponent(igId)}/media`, {
        method: 'POST',
        body: params
      });
      childIds.push(res.id);
    }

    log('info', 'Carousel ana gönderi paketi oluşturuluyor...');
    const parentParams = new URLSearchParams({
      media_type: 'CAROUSEL',
      children: childIds.join(','),
      caption,
      access_token: token
    });
    const parentRes = await graphRequest(`${GRAPH_BASE}/${encodeURIComponent(igId)}/media`, {
      method: 'POST',
      body: parentParams
    });
    creationId = parentRes.id;
  }

  await waitForContainerReady(creationId, token, log);

  log('info', 'Gönderi Instagram hesabında yayınlanıyor...');
  const publishParams = new URLSearchParams({
    creation_id: creationId,
    access_token: token
  });
  const publishRes = await graphRequest(`${GRAPH_BASE}/${encodeURIComponent(igId)}/media_publish`, {
    method: 'POST',
    body: publishParams
  });

  let externalUrl = null;
  try {
    const mediaInfo = await graphRequest(
      `${GRAPH_BASE}/${encodeURIComponent(publishRes.id)}?fields=permalink&access_token=${encodeURIComponent(token)}`
    );
    externalUrl = mediaInfo.permalink || null;
  } catch {
    // permalink fetch is optional
  }

  log('success', `Instagram gönderisi yayınlandı! Medya ID: ${publishRes.id}`);
  return {
    status: 'published',
    summary: `Instagram'da yayınlandı (${selectedUrls.length} görsel)`,
    externalUrl
  };
}

export async function publishToFacebookPage(listing, caption, imageFiles, settings, log) {
  const token = settings.metaAccessToken?.trim();
  const pageId = settings.facebookPageId?.trim();

  if (!token || !pageId) {
    throw new Error(
      'Facebook Sayfası canlı paylaşım için Entegrasyonlar sayfasından Meta Access Token ve Facebook Page ID girilmelidir.'
    );
  }

  const uploadedMediaIds = [];
  const filesToUpload = imageFiles.slice(0, 10);

  for (let i = 0; i < filesToUpload.length; i++) {
    const filePath = filesToUpload[i];
    if (!fs.existsSync(filePath)) continue;

    log('info', `Facebook Sayfasına fotoğraf yükleniyor (${i + 1}/${filesToUpload.length})...`);
    const buffer = fs.readFileSync(filePath);
    const blob = new Blob([buffer], { type: getMimeType(filePath) });
    const form = new FormData();
    form.append('source', blob, path.basename(filePath));
    form.append('published', 'false');
    form.append('access_token', token);

    const res = await graphRequest(`${GRAPH_BASE}/${encodeURIComponent(pageId)}/photos`, {
      method: 'POST',
      body: form
    });
    if (res.id) {
      uploadedMediaIds.push({ media_fbid: res.id });
    }
  }

  log('info', 'Facebook Sayfa gönderisi oluşturuluyor...');
  const params = new URLSearchParams({
    message: caption,
    access_token: token
  });
  if (uploadedMediaIds.length > 0) {
    params.set('attached_media', JSON.stringify(uploadedMediaIds));
  }

  const postRes = await graphRequest(`${GRAPH_BASE}/${encodeURIComponent(pageId)}/feed`, {
    method: 'POST',
    body: params
  });

  const externalUrl = postRes.id ? `https://www.facebook.com/${postRes.id.replace('_', '/posts/')}` : null;
  log('success', `Facebook Sayfasında yayınlandı! Post ID: ${postRes.id}`);

  return {
    status: 'published',
    summary: `Facebook Sayfasında yayınlandı (${uploadedMediaIds.length} görsel)`,
    externalUrl
  };
}
