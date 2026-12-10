// Shrew Train — inline SVG icons (no emoji, no icon font).

const PATHS = {
  shrew: '<g stroke="none"><path d="M7 15.7C4.6 14.2 2.1 15.1 2 17.1c-.1 1.2 1.1 1.8 2 1.2" fill="none" stroke="#d39b92" stroke-width="1.1"/><path d="M6.1 15.8c-1.8-1.2-1.6-4.2-.3-6.2 1.6-2.6 5.3-3.6 8.1-2.4 2.5 1 2.7 3.3 4.6 4.6l3.5 2.4c-1.1 1.8-3.9 1.8-5.9 2.8-3.2 1.4-7.5 1.3-10-1.2Z" fill="#b68161"/><path d="M6.9 15.8c2.2 1 4.1-.7 6.6-.7 2.8.2 5.1-.1 7.8-.7-2.4 2.7-11.5 4.9-14.4 1.4Z" fill="#f4d5a7"/><circle cx="11.3" cy="8.2" r="2.75" fill="#845448"/><circle cx="11.15" cy="7.95" r="1.75" fill="#d99992"/><ellipse cx="17.4" cy="13.3" rx="1.4" ry=".75" fill="#d88f82"/><circle cx="16.4" cy="11.2" r="1.38" fill="#2d2023"/><circle cx="16.8" cy="10.75" r=".46" fill="#fff0cf"/><ellipse cx="21.7" cy="14.2" rx="1.28" ry=".98" fill="#ea9aa0"/><path d="M18.9 13.9q1.4-.9 3.4-.8m-3.4 1.4q1.6 0 3 1" fill="none" stroke="#f7dfb9" stroke-width=".38"/></g>',
  daily: '<rect x="3.5" y="5" width="17" height="15.5" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h3v3H8z" fill="currentColor"/>',
  forest: '<path d="M12 3l-5.5 7h3.2L6 16h12l-3.7-6h3.2z"/><path d="M12 16v5"/>',
  hint: '<path d="M9 17.5h6M10 20.5h4"/><path d="M12 3.5a6 6 0 0 0-3.6 10.8c.6.5.9 1.1.9 1.8h5.4c0-.7.3-1.3.9-1.8A6 6 0 0 0 12 3.5z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .8c0 1.7-2.5 2.1-2.5 3.8"/><circle cx="12" cy="17.2" r="0.8" fill="currentColor"/>',
  palette: '<path fill="currentColor" fill-rule="evenodd" stroke="none" d="M20.8 5.8c2.1 2.6.9 6.5-1.5 9.4-3.3 4-8.8 6.8-13 5.2-3.9-1.5-5.4-5.2-4-9C3.6 7.8 7.1 4.7 11 3.7c4-1.1 7.8-.6 9.8 2.1Zm-5 7.5c-1-.6-2.8.2-3.6 1.5-.7 1.1-.5 2.2.5 2.5 1 .3 2.5-.4 3.3-1.5.8-1.1.7-2-.2-2.5Z"/><g stroke="none"><circle cx="6.1" cy="13.6" r="1.45" fill="#526e60"/><circle cx="8.3" cy="8.7" r="1.45" fill="#946062"/><circle cx="12.9" cy="6.3" r="1.45" fill="#92704e"/><circle cx="17.7" cy="7.5" r="1.45" fill="#61647c"/></g>',
  sound: '<path d="M4 9.5v5h3.5L12.5 19V5L7.5 9.5z"/><path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5v5h3.5L12.5 19V5L7.5 9.5z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>',
  fullscreen: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  fullscreenExit: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  undo: '<path d="M8.5 5L4 9.5 8.5 14"/><path d="M4 9.5h10a5.5 5.5 0 0 1 0 11H9"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M3.5 3.5v5h5"/>',
  next: '<path d="M5 5.5l6.5 6.5L5 18.5M12.5 5.5L19 12l-6.5 6.5"/>',
  share: '<path d="M12 15V3.5M7.5 8L12 3.5 16.5 8"/><path d="M5 13v7h14v-7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  left: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  sparkle: '<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>',
  moon: '<path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2z"/>',
  play: '<polygon points="7,5 19,12 7,19" fill="currentColor" stroke="none"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 5.5V22M8 7h8M8 11h6"/>',
};

export function icon(name, cls = '') {
  const body = PATHS[name] || '';
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
  });
}
