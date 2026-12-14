const AUTHORIZED_EXACT_HOSTS = new Set([
  'worldwin447.com',
  'www.worldwin447.com',
  'worldwin447.pk',
  'www.worldwin447.pk',
  'localhost',
  '127.0.0.1',
  'adiibhatt777-beep.github.io',
]);

const AUTHORIZED_SUFFIXES = [
  '.ai.studio',
  '.run.app',
  '.web.app',
  '.firebaseapp.com',
  '.netlify.app',
  '.netlify.live',
  '.github.io',
];

const BUNDLED_APP_PROTOCOLS = new Set(['file:', 'capacitor:', 'ionic:', 'app:']);

export function isAuthorizedRuntimeHost(): boolean {
  if (typeof window === 'undefined') return true;
  if (BUNDLED_APP_PROTOCOLS.has(window.location.protocol)) return true;
  const host = window.location.hostname.toLowerCase();
  if (!host) return false;
  if (AUTHORIZED_EXACT_HOSTS.has(host)) return true;
  return AUTHORIZED_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export function installAntiCloneGuards(): () => void {
  if (typeof window === 'undefined' || import.meta.env.DEV) {
    return () => {};
  }

  const isEditableTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  };

  const handleContextMenu = (e: MouseEvent) => {
    if (!isEditableTarget(e.target)) {
      e.preventDefault();
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const key = e.key.toUpperCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;
    if (
      key === 'F12' ||
      (ctrlOrMeta && e.shiftKey && (key === 'I' || key === 'J' || key === 'C' || key === 'K')) ||
      (ctrlOrMeta && (key === 'U' || key === 'S'))
    ) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleDragStart = (e: DragEvent) => {
    if (!isEditableTarget(e.target)) {
      e.preventDefault();
    }
  };

  window.addEventListener('contextmenu', handleContextMenu);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('dragstart', handleDragStart);

  return () => {
    window.removeEventListener('contextmenu', handleContextMenu);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('dragstart', handleDragStart);
  };
}
