import { useState } from 'react';

/** Drag to compare the locked photo with the unlocked one. */
export default function Compare({ before, after }) {
  const [x, setX] = useState(55);
  return (
    <div className="compare" style={{ '--x': `${x}%` }}>
      <img src={before} alt="Gallery photo with a watermark across it" />
      <img src={after} alt="The same photo without a watermark" className="after" />
      <span className="compare-label">After payment</span>
      <span className="compare-label right">Before payment</span>
      <span className="compare-line" aria-hidden="true" />
      <input type="range" min="0" max="100" value={x} onChange={(e) => setX(Number(e.target.value))} aria-label="Compare the photo before and after payment" />
    </div>
  );
}
