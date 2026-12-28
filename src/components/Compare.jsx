import { useEffect, useRef, useState } from 'react';

/** Drag to compare the locked photo with the unlocked one. */
export default function Compare({ before, after }) {
  const [x, setX] = useState(55);
  const box = useRef(null);
  const sweep = useRef(0);
  // The first time it is seen, the handle moves once by itself to show that it can be dragged.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      const start = performance.now();
      const move = (now) => {
        const t = Math.min(1, (now - start) / 2600);
        setX(55 + 33 * Math.sin(t * 2 * Math.PI) * (1 - t * 0.4));
        if (t < 1) sweep.current = requestAnimationFrame(move);
      };
      sweep.current = requestAnimationFrame(move);
    }, { threshold: 0.6 });
    seen.observe(box.current);
    return () => { seen.disconnect(); cancelAnimationFrame(sweep.current); };
  }, []);
  const take = () => cancelAnimationFrame(sweep.current);
  return (
    <div ref={box} className="compare" onPointerDown={take} onKeyDown={take} style={{ '--x': `${x}%` }}>
      <img src={before} alt="Gallery photo with a watermark across it" />
      <img src={after} alt="The same photo without a watermark" className="after" />
      <span className="compare-label">After payment</span>
      <span className="compare-label right">Before payment</span>
      <span className="compare-line" aria-hidden="true" />
      <input type="range" min="0" max="100" value={x} onChange={(e) => setX(Number(e.target.value))} aria-label="Compare the photo before and after payment" />
    </div>
  );
}
