export const DEFAULT_AVATAR_URL = '/src/assets/images/casino_avatar_vip_1795894786405.jpg';

export const PRESET_AVATARS: { id: string; label: string; url: string }[] = [
  { id: 'vip', label: 'Royal VIP', url: '/src/assets/images/casino_avatar_vip_1795894786405.jpg' },
  { id: 'dragon', label: 'Dragon', url: '/src/assets/images/game_tiger_dragon_hd_1796036657419.jpg' },
  { id: 'aviator', label: 'Aviator', url: '/src/assets/images/game_aviator_hd_1796036657640.jpg' },
  { id: 'andar', label: 'Ace Club', url: '/src/assets/images/game_andar_bahar_hd_1796036659743.jpg' },
  { id: 'roulette', label: 'Wheel', url: '/src/assets/images/game_car_roulette_hd_1796036659058.jpg' },
  { id: 'mines', label: 'Emerald', url: '/src/assets/images/game_mines_1795894785820.jpg' },
];

const SAFE_AVATAR_DATA_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

export function sanitizeAvatarUrl(url?: string | null): string {
  if (!url) return DEFAULT_AVATAR_URL;
  const trimmed = url.trim();
  if (!trimmed) return DEFAULT_AVATAR_URL;
  if (trimmed.startsWith('/src/assets/images/') && !trimmed.includes('..') && trimmed.length <= 300) {
    return trimmed;
  }
  if (SAFE_AVATAR_DATA_RE.test(trimmed) && trimmed.length <= 40000) {
    return trimmed;
  }
  if (trimmed.length <= 500) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') {
        return trimmed;
      }
    } catch {
      // Invalid URL -> fallback
    }
  }
  return DEFAULT_AVATAR_URL;
}

export async function compressAvatarImageFile(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Only PNG, JPEG, or WebP profile photos are supported.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Profile photo must be under 5 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load the selected image.'));
      el.src = objectUrl;
    });

    const side = Math.min(img.width, img.height);
    const sx = Math.max(0, Math.floor((img.width - side) / 2));
    const sy = Math.max(0, Math.floor((img.height - side) / 2));
    const targetSize = 160;

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processor unavailable.');

    ctx.fillStyle = '#0B2019';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

    for (const quality of [0.86, 0.74, 0.6, 0.48]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= 36000) {
        return dataUrl;
      }
    }

    throw new Error('Image is too detailed; please choose a smaller photo.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
