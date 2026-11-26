export type IconName =
  | 'logoMark'
  | 'search'
  | 'play'
  | 'pause'
  | 'reset'
  | 'portraitFrame'
  | 'fitFrame'
  | 'fullscreen'
  | 'exitFullscreen'
  | 'signal'
  | 'folderCode';

const ICON_PATHS: Record<IconName, string> = {
  logoMark:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M8 10h2.5M9.25 8.75v2.5M15 11.25h.01M17 9.5h.01M7 15.5h10"/>',
  search:
    '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  play:
    '<polygon points="7 5 19 12 7 19 7 5"/>',
  pause:
    '<rect x="6.5" y="5" width="3.75" height="14" rx="1"/><rect x="13.75" y="5" width="3.75" height="14" rx="1"/>',
  reset:
    '<path d="M4 12a8 8 0 1 0 2.34-5.66"/><path d="M4 4.5v4.5h4.5"/>',
  portraitFrame:
    '<rect x="7" y="3.5" width="10" height="17" rx="2"/><path d="M10.5 6.5h3"/>',
  fitFrame:
    '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M8 9.5l-2 2.5 2 2.5M16 9.5l2 2.5-2 2.5"/>',
  fullscreen:
    '<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>',
  exitFullscreen:
    '<path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M15 4v3.5A1.5 1.5 0 0 0 16.5 9H20M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20M20 15h-3.5A1.5 1.5 0 0 0 15 16.5V20"/>',
  signal:
    '<circle cx="12" cy="12" r="2.25"/><path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7M5.5 18.5a9.2 9.2 0 0 1 0-13M18.5 5.5a9.2 9.2 0 0 1 0 13"/>',
  folderCode:
    '<path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4.2l1.8 2h8A1.5 1.5 0 0 1 20.5 9v8.5A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5V7Z"/><path d="M10.5 11.5L8.75 13.25 10.5 15M13.5 11.5l1.75 1.75L13.5 15"/>'
};

export interface IconOptions {
  size?: number;
  className?: string;
  label?: string;
}

export function createIcon(name: IconName, options: IconOptions = {}): SVGSVGElement {
  const size = options.size ?? 16;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.classList.add('hub-icon');
  if (options.className) {
    svg.classList.add(options.className);
  }

  if (options.label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', options.label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }

  svg.innerHTML = ICON_PATHS[name];
  return svg;
}
