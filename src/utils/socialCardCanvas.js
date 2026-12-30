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

  // Obsidian backdrop
  ctx.fillStyle = '#141314';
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
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#141314');
    grad.addColorStop(1, '#1f2b22');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }

  // Editorial scrims for crisp contrast
  const topGrad = ctx.createLinearGradient(0, 0, 0, 210);
  topGrad.addColorStop(0, 'rgba(20, 19, 20, 0.56)');
  topGrad.addColorStop(1, 'rgba(20, 19, 20, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, size, 210);

  const bottomGrad = ctx.createLinearGradient(0, 500, 0, size);
  bottomGrad.addColorStop(0, 'rgba(20, 19, 20, 0)');
  bottomGrad.addColorStop(0.46, 'rgba(20, 19, 20, 0.74)');
  bottomGrad.addColorStop(1, 'rgba(20, 19, 20, 0.95)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, 500, size, 580);

  // Subtle warm-cream hairline frame
  ctx.strokeStyle = 'rgba(255, 244, 204, 0.45)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 28, 28, size - 56, size - 56, 18);
  ctx.stroke();

  // Transaction pill (SATILIK / KİRALIK)
  const isSale = listing.transactionType === 'Satılık' || !listing.transactionType;
  const badgeText = String(listing.transactionType || 'SATILIK').toUpperCase();
  ctx.font = '600 22px "IBM Plex Sans", -apple-system, sans-serif';
  const badgeW = ctx.measureText(badgeText).width + 52;
  drawRoundedRect(ctx, 56, 56, badgeW, 50, 25);
  ctx.fillStyle = isSale ? '#15803d' : '#141314';
  ctx.fill();
  if (!isSale) {
    ctx.strokeStyle = 'rgba(255, 244, 204, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = '#fcfcfd';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, 82, 82);

  // Property type pill (top right)
  const typeText = String(listing.propertyType || 'Daire').toUpperCase();
  ctx.font = '600 20px "IBM Plex Mono", monospace';
  const typeW = ctx.measureText(typeText).width + 44;
  drawRoundedRect(ctx, size - typeW - 56, 56, typeW, 50, 25);
  ctx.fillStyle = '#fff4cc';
  ctx.fill();
  ctx.fillStyle = '#141314';
  ctx.fillText(typeText, size - typeW - 34, 82);

  // Price tag (warm butter-cream)
  const priceText = formatPrice(listing.price, listing.currency);
  ctx.font = '600 66px "IBM Plex Sans", -apple-system, sans-serif';
  ctx.fillStyle = '#fff4cc';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(priceText, 56, 792);

  // Title (single clean line)
  const titleText =
    listing.title?.trim() || `${listing.city || 'Girne'} ${badgeText} ${listing.propertyType || ''}`;
  ctx.font = '500 34px "IBM Plex Sans", -apple-system, sans-serif';
  ctx.fillStyle = '#fcfcfd';
  const maxTitleW = size - 112;
  let displayTitle = titleText;
  while (ctx.measureText(displayTitle).width > maxTitleW && displayTitle.length > 6) {
    displayTitle = displayTitle.slice(0, -1);
  }
  if (displayTitle !== titleText) displayTitle += '…';
  ctx.fillText(displayTitle, 56, 850);

  // Clean monospace specs line
  const specItems = [
    listing.rooms || null,
    listing.areaSqm ? `${listing.areaSqm} m²` : null,
    [listing.district, listing.city].filter(Boolean).join(', ') || null
  ].filter(Boolean);

  if (specItems.length > 0) {
    ctx.font = '500 22px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(255, 244, 204, 0.88)';
    ctx.textBaseline = 'middle';
    ctx.fillText(specItems.join('  ·  '), 56, 902);
  }

  // Footer hairline divider
  ctx.strokeStyle = 'rgba(255, 244, 204, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(56, 954);
  ctx.lineTo(size - 56, 954);
  ctx.stroke();

  // Agency name + phone
  ctx.font = '600 24px "IBM Plex Sans", -apple-system, sans-serif';
  ctx.fillStyle = '#fcfcfd';
  ctx.textBaseline = 'middle';
  ctx.fillText(settings.agencyName || 'EmlakOtomat', 56, 996);

  if (settings.phone) {
    ctx.font = '500 22px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#86efac';
    const phoneW = ctx.measureText(settings.phone).width;
    ctx.fillText(settings.phone, size - phoneW - 56, 996);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('Sosyal medya kartı oluşturulamadı.'));
        const file = new File([blob], `emlak-kart-${Date.now()}.jpg`, { type: 'image/jpeg' });
        resolve({
          file,
          dataUrl: canvas.toDataURL('image/jpeg', 0.86)
        });
      },
      'image/jpeg',
      0.92
    );
  });
}
