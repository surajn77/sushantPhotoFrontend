import { url } from '../api.js';

/** The studio's logo, or its name while there is no logo. */
export default function Brand({ name, logo, plate }) {
  if (!logo) return name;
  return <img className={`logo ${plate ? `on-${plate}` : ''}`} src={url(logo)} alt={name} />;
}
