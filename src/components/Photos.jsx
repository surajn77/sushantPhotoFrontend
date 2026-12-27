import { useEffect, useRef, useState } from 'react';

const Hidden = () => <p className="shield-note">Photos are hidden. Click here to keep viewing.</p>;

/** Rows of uncropped photos: each grows in proportion to its shape. */
export function PhotoRows({ photos, onOpen, locked }) {
  return (
    <div className={`rows ${locked ? 'guarded' : ''}`}>
      {photos.map((p, i) => (
        <button key={p.id} type="button" className="rows-item" style={{ '--r': p.width / p.height }} onClick={() => onOpen(i)} aria-label={`Open photo ${i + 1} of ${photos.length}`}>
          <span className="frame"><img src={p.src} alt="" width={p.width} height={p.height} loading="lazy" draggable={!locked} /></span>
        </button>
      ))}
      {locked && <Hidden />}
    </div>
  );
}

export function Lightbox({ photos, index, setIndex, locked, action }) {
  const dialog = useRef(null);
  const [touch, setTouch] = useState(null);
  const open = index !== null;
  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
    if (!open && dialog.current.open) dialog.current.close();
  }, [open]);
  const step = (n) => setIndex((index + n + photos.length) % photos.length);
  const photo = open ? photos[index] : null;
  return (
    <dialog
      ref={dialog} className={`lightbox ${locked ? 'guarded' : ''}`} aria-label="Photo viewer" onClose={() => setIndex(null)}
      onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }}
      onTouchStart={(e) => setTouch(e.touches[0].clientX)}
      onTouchEnd={(e) => { const d = e.changedTouches[0].clientX - touch; if (Math.abs(d) > 50) step(d < 0 ? 1 : -1); }}
    >
      {photo && (
        <>
          <img key={photo.id} src={photo.src} alt={`Photo ${index + 1} of ${photos.length}`} draggable={!locked} />
          <div className="lightbox-bar">
            <button type="button" onClick={() => step(-1)}>Previous</button>
            <span>{index + 1} of {photos.length}</span>
            <button type="button" onClick={() => step(1)}>Next</button>
            {action?.(photo)}
            <button type="button" onClick={() => setIndex(null)}>Close</button>
          </div>
          {locked && <Hidden />}
        </>
      )}
    </dialog>
  );
}
