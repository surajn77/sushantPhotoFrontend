export default function Loading({ page }) {
  return <p className={`loading ${page ? 'notice' : ''}`} role="status">Loading</p>;
}
