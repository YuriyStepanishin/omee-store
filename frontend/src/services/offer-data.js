import 'server-only';
import { getPool } from '../../../backend/src/config/db.js';
import { getOffer } from '../../../backend/src/services/offer.js';

export async function publishedOffer(version) {
  if (!process.env.DATABASE_URL) return null;
  if (version !== undefined && (typeof version !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(version))) return null;
  return getOffer(getPool(), version ? 'offer_version_'+version : 'offer_current');
}
