import { formatPrice } from './captionGenerator.js';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

export async function createBrandedSocialCard(imageFileOrUrl, listing = {}, settings = {}) {
  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Background fill
  ctx.fillStyle = '#090f17';
  ctx.fillRect(0, 0, size, size);

  let objectUrl = null;
  try {
    const src =
      typeof imageFileOrUrl === 'string'
        ? imageFileOrUrl
        : (objectUrl = URL.createObjectURL(imageFileOrUrl));

    const img = await loadImage(src);

    // Center-crop cover draw
    const scale = Math.max(size / img.width, size / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = (size - drawW) / 2;
    const dy = (size - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);
  } catch {
    // Fallback gradient if image couldn't be drawn
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(1, '#064e3b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }

  // Top & bottom subtle dark scrims for crisp readability
  const topGrad = ctx.createLinearGradient(0, 0, 0, 220);
  topGrad.addColorStop(0, 'rgba(6, 10, 16, 0.72)');
  topGrad.addColorStop(1, 'rgba(6, 10, 16, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, size, 220);

  const bottomGrad = ctx.createLinearGradient(0, 560, 0, size);
  bottomGrad.addColorStop(0, 'rgba(6, 10, 16, 0)');
  bottomGrad.addColorStop(0.5, 'rgba(6, 10, 16, 0.76)');
  bottomGrad.addColorStop(1, 'rgba(6, 10, 16, 0.96)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, 560, size, 520);

  // Subtle emerald border accent
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, size - 36, size - 36);

  // Transaction pill (SATILIK / KİRALIK)
  const isSale = listing.transactionType !== 'Kiralık';
  const badgeText = isSale ? 'SATILIK' : 'KİRALIK';
  ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
  const badgeW = ctx.measureText(badgeText).width + 58;
  drawRoundedRect(ctx, 48, 48, badgeW, 60, 30);
  ctx.fillStyle = isSale ? '#10b981' : '#f59e0b';
  ctx.fill();
  ctx.fillStyle = '#04120c';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, 77, 79);

  // Property type pill (top right)
  const typeText = String(listing.propertyType || 'Daire').toUpperCase();
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  const typeW = ctx.measureText(typeText).width + 48;
  drawRoundedRect(ctx, size - typeW - 48, 52, typeW, 52, 26);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(typeText, size - typeW - 24, 79);

  // Price tag
  const priceText = formatPrice(listing.price, listing.currency);
  ctx.font = '800 66px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#34d399';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(priceText, 54, 800);

  // Title (clamped nicely to 1 line)
  const titleText = listing.title?.trim() || `${listing.city || 'Girne'} ${badgeText} ${listing.propertyType || ''}`;
  ctx.font = '700 36px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#ffffff';
  const maxTitleW = size - 108;
  let displayTitle = titleText;
  while (ctx.measureText(displayTitle).width > maxTitleW && displayTitle.length > 6) {
    displayTitle = displayTitle.slice(0, -1);
  }
  if (displayTitle !== titleText) displayTitle += '…';
  ctx.fillText(displayTitle, 54, 862);

  // Specs row
  const specItems = [
    listing.rooms || null,
    listing.areaSqm ? `${listing.areaSqm} m²` : null,
    [listing.district, listing.city].filter(Boolean).join(', ') || null
  ].filter(Boolean);

  let sx = 54;
  ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'middle';
  for (const item of specItems) {
    const w = ctx.measureText(item).width + 36;
    drawRoundedRect(ctx, sx, 892, w, 48, 12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(item, sx + 18, 916);
    sx += w + 14;
    if (sx > size - 200) break;
  }

  // Footer divider
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(54, 968);
  ctx.lineTo(size - 54, 968);
  ctx.stroke();

  // Agency name + phone
  ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textBaseline = 'middle';
  ctx.fillText(settings.agencyName || 'EmlakOtomat', 54, 1004);

  if (settings.phone) {
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillStyle = '#34d399';
    const phoneW = ctx.measureText(settings.phone).width;
    ctx.fillText(settings.phone, size - phoneW - 54, 1004);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('Sosyal medya kartı oluşturulamadı.'));
        const file = new File([blob], `emlak-kart-${Date.now()}.jpg`, { type: 'image/jpeg' });
        resolve({
          file,
          dataUrl: canvas.toDataURL('image/jpeg', 0.85)
        });
      },
      'image/jpeg',
      0.92
    );
  });
}
