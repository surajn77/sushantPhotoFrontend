/** A heading whose words rise into place one after the other. See motion.css. */
export default function Words({ text }) {
  const words = text.split(/\s+/).filter(Boolean);
  return <span className="words">{words.map((w, i) => <span key={i}><span style={{ '--i': i }}>{w}</span>{i < words.length - 1 && ' '}</span>)}</span>;
}
