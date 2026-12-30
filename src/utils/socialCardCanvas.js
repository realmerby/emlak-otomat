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

  // Matte obsidian backdrop
  ctx.fillStyle = '#141413';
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
    grad.addColorStop(0, '#1c1b19');
    grad.addColorStop(1, '#2b2620');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }

  // Editorial warm-obsidian scrims for crisp contrast
  const topGrad = ctx.createLinearGradient(0, 0, 0, 210);
  topGrad.addColorStop(0, 'rgba(20, 20, 19, 0.56)');
  topGrad.addColorStop(1, 'rgba(20, 20, 19, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, size, 210);

  const bottomGrad = ctx.createLinearGradient(0, 520, 0, size);
  bottomGrad.addColorStop(0, 'rgba(20, 20, 19, 0)');
  bottomGrad.addColorStop(0.48, 'rgba(20, 20, 19, 0.72)');
  bottomGrad.addColorStop(1, 'rgba(20, 20, 19, 0.94)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, 520, size, 560);

  // Thin architectural champagne-gold hairline frame
  ctx.strokeStyle = 'rgba(212, 175, 106, 0.52)';
  ctx.lineWidth = 2;
  ctx.strokeRect(26, 26, size - 52, size - 52);

  // Transaction pill (SATILIK / KİRALIK)
  const isSale = listing.transactionType === 'Satılık' || !listing.transactionType;
  const badgeText = String(listing.transactionType || 'SATILIK').toUpperCase();
  ctx.font = '600 22px "Inter", -apple-system, sans-serif';
  const badgeW = ctx.measureText(badgeText).width + 48;
  drawRoundedRect(ctx, 56, 56, badgeW, 50, 6);
  ctx.fillStyle = isSale ? '#141413' : '#8c6239';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#f7f6f3';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, 80, 82);

  // Property type pill (top right)
  const typeText = String(listing.propertyType || 'Daire').toUpperCase();
  ctx.font = '500 20px "Inter", -apple-system, sans-serif';
  const typeW = ctx.measureText(typeText).width + 42;
  drawRoundedRect(ctx, size - typeW - 56, 56, typeW, 50, 6);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.fillStyle = '#141413';
  ctx.fillText(typeText, size - typeW - 35, 82);

  // Price tag (champagne gold)
  const priceText = formatPrice(listing.price, listing.currency);
  ctx.font = '700 64px "Inter", -apple-system, sans-serif';
  ctx.fillStyle = '#d4af6a';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(priceText, 56, 792);

  // Title (single clean line)
  const titleText =
    listing.title?.trim() || `${listing.city || 'Girne'} ${badgeText} ${listing.propertyType || ''}`;
  ctx.font = '600 33px "Inter", -apple-system, sans-serif';
  ctx.fillStyle = '#ffffff';
  const maxTitleW = size - 112;
  let displayTitle = titleText;
  while (ctx.measureText(displayTitle).width > maxTitleW && displayTitle.length > 6) {
    displayTitle = displayTitle.slice(0, -1);
  }
  if (displayTitle !== titleText) displayTitle += '…';
  ctx.fillText(displayTitle, 56, 850);

  // Clean architectural specs line
  const specItems = [
    listing.rooms || null,
    listing.areaSqm ? `${listing.areaSqm} m²` : null,
    [listing.district, listing.city].filter(Boolean).join(', ') || null
  ].filter(Boolean);

  if (specItems.length > 0) {
    ctx.font = '500 23px "Inter", -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(247, 246, 243, 0.82)';
    ctx.textBaseline = 'middle';
    ctx.fillText(specItems.join('   ·   '), 56, 902);
  }

  // Footer hairline divider
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(56, 954);
  ctx.lineTo(size - 56, 954);
  ctx.stroke();

  // Agency name + phone
  ctx.font = '600 24px "Inter", -apple-system, sans-serif';
  ctx.fillStyle = '#f7f6f3';
  ctx.textBaseline = 'middle';
  ctx.fillText(settings.agencyName || 'EmlakOtomat', 56, 996);

  if (settings.phone) {
    ctx.font = '500 23px "JetBrains Mono", monospace';
    ctx.fillStyle = '#d4af6a';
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
