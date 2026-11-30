import QRCode from 'qrcode';

const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

export function isSafeHttpImageUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.length === 0 || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeRasterDataUrl(value?: string | null): boolean {
  if (!value) return false;
  return SAFE_DATA_IMAGE_RE.test(value.trim());
}

export function sanitizeQrImageUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  return isSafeHttpImageUrl(trimmed) ? trimmed : '';
}

export function sanitizeQrCodeData(value?: string | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.toLowerCase().startsWith('data:')) {
    return isSafeRasterDataUrl(trimmed) && trimmed.length <= 60000 ? trimmed : '';
  }
  if (/^(javascript|vbscript|file):/i.test(trimmed)) {
    return '';
  }
  return trimmed.slice(0, 1000);
}

export async function resolveQrRenderSrc(params: {
  qrCodeData?: string;
  qrImageUrl?: string;
  fallbackPayload?: string;
}): Promise<string> {
  const safeUrl = sanitizeQrImageUrl(params.qrImageUrl);
  if (safeUrl) return safeUrl;

  const safeData = sanitizeQrCodeData(params.qrCodeData);
  if (safeData && isSafeRasterDataUrl(safeData)) {
    return safeData;
  }

  const payload = safeData || (params.fallbackPayload || '').trim();
  if (!payload) return '';

  return QRCode.toDataURL(payload, {
    width: 280,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#111827',
      light: '#FFFFFF',
    },
  });
}

export async function compressQrImageFile(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Only PNG, JPEG, or WebP QR images are supported.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('QR image file must be under 5MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read uploaded QR image.'));
      el.src = objectUrl;
    });

    const maxSide = 320;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const targetW = Math.max(64, Math.round(img.width * scale));
    const targetH = Math.max(64, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Try crisp PNG first if small enough, otherwise high-quality JPEG
    const pngUrl = canvas.toDataURL('image/png');
    if (pngUrl.length <= 55000) return pngUrl;

    for (const quality of [0.85, 0.72, 0.58]) {
      const jpgUrl = canvas.toDataURL('image/jpeg', quality);
      if (jpgUrl.length <= 55000) return jpgUrl;
    }

    throw new Error('QR image is too complex; try a cleaner square QR screenshot.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
