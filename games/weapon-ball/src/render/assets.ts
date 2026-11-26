export class AvatarCache {
  private readonly images = new Map<string, HTMLImageElement>();
  private readonly failed = new Set<string>();

  preload(url: string | undefined): void {
    if (!url || this.images.has(url) || this.failed.has(url)) {
      return;
    }
    if (typeof Image === 'undefined') {
      return;
    }
    const img = new Image();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      this.images.set(url, img);
    };
    img.onerror = () => {
      this.failed.add(url);
    };
    img.src = url;
    // Also store immediately if decoded synchronously (e.g. cached data URLs)
    if (img.complete && img.naturalWidth > 0) {
      this.images.set(url, img);
    }
  }

  get(url: string | undefined): HTMLImageElement | null {
    if (!url || this.failed.has(url)) {
      return null;
    }
    const existing = this.images.get(url);
    if (existing) {
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    this.preload(url);
    return null;
  }

  clear(): void {
    this.images.clear();
    this.failed.clear();
  }
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a license-safe procedural SVG data URL emblem for optional avatar testing.
 */
export function createProceduralEmblemDataUrl(label: string, color: string): string {
  const clean = label.trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const monogram = escapeXml((clean.slice(0, 2) || 'WB').padEnd(1, ' '));
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#FF4D2E';

  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">',
    '<defs>',
    '<radialGradient id="bg" cx="35%" cy="30%" r="75%">',
    `<stop offset="0%" stop-color="${safeColor}" stop-opacity="0.95"/>`,
    '<stop offset="100%" stop-color="#14161B"/>',
    '</radialGradient>',
    '</defs>',
    '<rect width="128" height="128" fill="#0D0E11"/>',
    '<circle cx="64" cy="64" r="60" fill="url(#bg)"/>',
    '<polygon points="64,14 106,38 106,90 64,114 22,90 22,38" fill="none" stroke="#F3F4F6" stroke-opacity="0.32" stroke-width="3"/>',
    '<circle cx="64" cy="64" r="40" fill="#0D0E11" fill-opacity="0.58" stroke="#F3F4F6" stroke-opacity="0.45" stroke-width="2.5"/>',
    `<text x="64" y="75" text-anchor="middle" font-family="sans-serif" font-weight="800" font-size="34" fill="#F3F4F6" letter-spacing="1">${monogram}</text>`,
    '</svg>'
  ].join('');

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
