import { useState } from 'react';

export default function CopyLink({ path, label = 'Copy link', className = 'text-button' }) {
  const [state, setState] = useState('');
  const full = window.location.origin + path;
  async function copy() {
    try {
      await navigator.clipboard.writeText(full);
      setState('Link copied');
      setTimeout(() => setState(''), 2000);
    } catch {
      window.prompt('Copy this link', full);
    }
  }
  return <button type="button" className={className} onClick={copy} aria-live="polite">{state || label}</button>;
}
