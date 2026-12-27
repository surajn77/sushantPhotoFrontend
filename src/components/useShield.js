import { useEffect } from 'react';

/**
 * Hides photos the moment a screenshot is likely: the window loses focus (snipping tools do this),
 * the tab is hidden, or a screenshot, save or print key is pressed.
 * Browsers give no way to block a phone's own screenshot buttons, so the watermark is the last line of defence.
 */
export function useShield(active) {
  useEffect(() => {
    if (!active) return undefined;
    const root = document.documentElement;
    let timer;
    const hide = () => { clearTimeout(timer); root.classList.add('shielded'); };
    const show = () => { clearTimeout(timer); timer = setTimeout(() => { if (document.hasFocus() && !document.hidden) root.classList.remove('shielded'); }, 700); };
    const onKey = (e) => {
      const combo = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (e.key === 'PrintScreen' || e.key === 'Meta' || (combo && ['p', 's'].includes(key)) || (combo && e.shiftKey)) {
        hide();
        if (combo && ['p', 's'].includes(key)) e.preventDefault();
        if (e.key === 'PrintScreen') navigator.clipboard?.writeText('Screenshots are turned off for this gallery.').catch(() => {});
        show();
      }
    };
    const onVisibility = () => (document.hidden ? hide() : show());
    const stop = (e) => { if (e.target.closest?.('.guarded')) e.preventDefault(); };
    const listeners = [
      [window, 'blur', hide], [window, 'focus', show], [window, 'pointerdown', show], [window, 'keydown', onKey, true], [window, 'keyup', onKey, true],
      [window, 'beforeprint', hide], [window, 'afterprint', show], [document, 'visibilitychange', onVisibility],
      [document, 'contextmenu', stop], [document, 'dragstart', stop],
    ];
    listeners.forEach(([t, n, f, c]) => t.addEventListener(n, f, c));
    return () => {
      clearTimeout(timer);
      root.classList.remove('shielded');
      listeners.forEach(([t, n, f, c]) => t.removeEventListener(n, f, c));
    };
  }, [active]);
}
