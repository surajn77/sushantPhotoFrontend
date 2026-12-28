import { useEffect } from 'react';

/**
 * Runs on every page. Hides the whole page the moment a screenshot is likely: the window loses focus (snipping tools do this),
 * the tab is hidden, or a screenshot, save or print key is pressed.
 * After a screenshot key it stays hidden until a click, tap or Enter, because a snipping tool can stay open for a long time.
 * On phones, three fingers on the screen also hide it: many Android phones take a screenshot with a three-finger swipe.
 * In an unpaid gallery on a phone it then stays hidden until a tap, also after the visitor opens the phone's menu or another app.
 * Browsers give no way to block a phone's own screenshot buttons, so the watermark on unpaid photos is the last line of defence.
 */
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

export function useShield() {
  useEffect(() => {
    const root = document.documentElement;
    let timer;
    let waiting = false; // a screenshot key was pressed: only the visitor can bring the page back
    const hide = () => { clearTimeout(timer); root.classList.add('shielded'); };
    const show = () => { clearTimeout(timer); timer = setTimeout(() => { if (!waiting && document.hasFocus() && !document.hidden) root.classList.remove('shielded'); }, 700); };
    const leave = () => { if (matchMedia('(pointer: coarse)').matches && document.querySelector('.guarded')) waiting = true; hide(); };
    const resume = () => { waiting = false; show(); };
    const onKey = (e) => {
      if (e.key === 'Enter' && waiting) { e.preventDefault(); if (e.type === 'keydown') resume(); return; }
      const combo = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (e.key === 'PrintScreen' || (e.key === 'Meta' && !isMac) || (combo && ['p', 's'].includes(key)) || (combo && e.shiftKey)) {
        waiting = true;
        hide();
        if (combo && ['p', 's'].includes(key)) e.preventDefault();
        if (e.key === 'PrintScreen') navigator.clipboard?.writeText('Screenshots are turned off on this website.').catch(() => {});
      }
    };
    const onVisibility = () => (document.hidden ? leave() : show());
    // Two fingers stay free for zooming. In an unpaid gallery the page comes back with a tap, elsewhere when the last finger is lifted.
    const onTouch = (e) => { if (e.touches.length >= 3) leave(); };
    const onTouchEnd = (e) => { if (!e.touches.length && root.classList.contains('shielded')) show(); };
    const stop = (e) => { if (e.target.closest?.('.guarded')) e.preventDefault(); };
    // The click that brings the page back must not press a button the visitor cannot see.
    const swallow = (e) => { if (e.isTrusted && root.classList.contains('shielded')) { e.preventDefault(); e.stopPropagation(); } };
    const listeners = [
      [window, 'click', swallow, true],
      [window, 'blur', leave], [window, 'focus', show], [window, 'pointerdown', resume], [window, 'keydown', onKey, true], [window, 'keyup', onKey, true],
      [window, 'beforeprint', hide], [window, 'afterprint', show], [document, 'visibilitychange', onVisibility],
      [window, 'touchstart', onTouch, { capture: true, passive: true }], [window, 'touchend', onTouchEnd, true], [window, 'touchcancel', onTouchEnd, true],
      [document, 'contextmenu', stop], [document, 'dragstart', stop],
    ];
    listeners.forEach(([t, n, f, c]) => t.addEventListener(n, f, c));
    return () => {
      clearTimeout(timer);
      root.classList.remove('shielded');
      listeners.forEach(([t, n, f, c]) => t.removeEventListener(n, f, c));
    };
  }, []);
}
