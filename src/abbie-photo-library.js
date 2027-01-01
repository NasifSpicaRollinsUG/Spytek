import { Pool } from 'pg';
import { createHash, randomUUID } from 'node:crypto';

const MAX_PHOTO_BYTES = 6 * 1024 * 1024;
let pool;
let ready;

async function database() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not configured.');
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  if (!ready) ready = pool.query(`
    CREATE TABLE IF NOT EXISTS public.spi_tech_abbie_photos (
      id text PRIMARY KEY,
      category text NOT NULL CHECK (category IN ('master','gallery')),
      mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
      image_bytes bytea NOT NULL,
      sha256 text NOT NULL,
      byte_length integer NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS spi_tech_abbie_photos_category_created_idx
      ON public.spi_tech_abbie_photos(category, created_at DESC);
  `).catch((error) => { ready = null; throw error; });
  await ready;
  return pool;
}

function verifyPhoto(photo) {
  if (!photo) return null;
  const actual = createHash('sha256').update(photo.bytes).digest('hex');
  if (actual !== photo.sha256) throw new Error('Stored Abbie photo checksum mismatch; refusing to send altered image bytes.');
  return photo;
}

export async function registerAbbiePhoto({ bytes, mimeType, category = 'gallery' } = {}) {
  const data = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes || []);
  if (!data.length || data.length > MAX_PHOTO_BYTES) throw new Error('Photo must be between 1 byte and 6 MB.');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) throw new Error('Only JPEG, PNG and WebP photos are supported.');
  if (!['master', 'gallery'].includes(category)) throw new Error('Photo category must be master or gallery.');
  const db = await database();
  const id = randomUUID().slice(0, 8);
  const sha256 = createHash('sha256').update(data).digest('hex');
  if (category === 'master') {
    const existing = await db.query("SELECT id FROM public.spi_tech_abbie_photos WHERE category = 'master' LIMIT 1");
    if (existing.rowCount) return { saved: false, reason: 'master_exists', id: existing.rows[0].id };
  }
  await db.query(
    'INSERT INTO public.spi_tech_abbie_photos (id, category, mime_type, image_bytes, sha256, byte_length) VALUES ($1,$2,$3,$4,$5,$6)',
    [id, category, mimeType, data, sha256, data.length]
  );
  return { saved: true, id, category, sha256, byteLength: data.length };
}

export async function getAbbieMasterPhoto() {
  const db = await database();
  const result = await db.query("SELECT id, mime_type AS \"mimeType\", image_bytes AS bytes, sha256, byte_length AS \"byteLength\" FROM public.spi_tech_abbie_photos WHERE category = 'master' ORDER BY created_at ASC LIMIT 1");
  return verifyPhoto(result.rows[0] || null);
}

export async function listAbbiePhotos() {
  const db = await database();
  const result = await db.query('SELECT id, category, mime_type AS \"mimeType\", sha256, byte_length AS \"byteLength\", created_at AS \"createdAt\" FROM public.spi_tech_abbie_photos ORDER BY created_at ASC');
  return result.rows;
}

export async function removeAbbieGalleryPhoto(id) {
  const db = await database();
  const result = await db.query("DELETE FROM public.spi_tech_abbie_photos WHERE id = $1 AND category = 'gallery' RETURNING id", [String(id || '').trim()]);
  return result.rowCount > 0;
}

export async function getAbbiePhotoForSelfPost() {
  const db = await database();
  const gallery = await db.query("SELECT id, mime_type AS \"mimeType\", image_bytes AS bytes, sha256, byte_length AS \"byteLength\" FROM public.spi_tech_abbie_photos WHERE category = 'gallery' ORDER BY random() LIMIT 1");
  if (gallery.rows[0]) return verifyPhoto(gallery.rows[0]);
  return getAbbieMasterPhoto();
}
