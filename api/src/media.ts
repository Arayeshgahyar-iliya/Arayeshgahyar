import type { Env } from './types';
import { validateFileMagicBytes } from './storage';

const CHUNK_BYTE_SIZE = 192 * 1024;

export const ALLOWED_MEDIA_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_MEDIA_BYTES = 5 * 1024 * 1024;

export const MEDIA_ENTITY_TYPES = [
  'salon_logo',
  'salon_cover',
  'salon_gallery',
  'barber_avatar',
  'product_cover',
  'product_gallery',
  'service_image',
  'user_avatar',
] as const;

export type MediaEntityType = (typeof MEDIA_ENTITY_TYPES)[number];

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function extractImageDimensions(
  bytes: Uint8Array,
  mimeType: string
): { width: number; height: number } | null {
  if (!validateFileMagicBytes(bytes, mimeType)) return null;

  try {
    if (mimeType === 'image/png') {
      if (bytes.length < 24) return null;
      const ihdr =
        bytes[12] === 0x49 &&
        bytes[13] === 0x48 &&
        bytes[14] === 0x44 &&
        bytes[15] === 0x52;
      if (!ihdr) return null;
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const width = view.getUint32(16, false);
      const height = view.getUint32(20, false);
      if (width < 1 || height < 1 || width > 12000 || height > 12000) return null;
      return { width, height };
    }

    if (mimeType === 'image/jpeg') {
      let offset = 2;
      while (offset + 4 < bytes.length) {
        if (bytes[offset] !== 0xff) {
          offset += 1;
          continue;
        }
        const marker = bytes[offset + 1];
        if (marker === 0xff) {
          offset += 1;
          continue;
        }
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          offset += 2;
          continue;
        }
        if (marker === 0xd9 || marker === 0xda) break;
        if (offset + 3 >= bytes.length) break;
        const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
        if (segLen < 2) break;
        const isSof =
          marker >= 0xc0 &&
          marker <= 0xcf &&
          marker !== 0xc4 &&
          marker !== 0xc8 &&
          marker !== 0xcc;
        if (isSof && offset + 8 < bytes.length) {
          const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
          const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
          if (width < 1 || height < 1 || width > 12000 || height > 12000) return null;
          return { width, height };
        }
        offset += 2 + segLen;
      }
      return null;
    }

    if (mimeType === 'image/webp') {
      if (bytes.length < 30) return null;
      const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
      if (chunk === 'VP8 ') {
        if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
        const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
        const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
        if (width < 1 || height < 1) return null;
        return { width, height };
      }
      if (chunk === 'VP8L') {
        if (bytes[20] !== 0x2f) return null;
        const b1 = bytes[21];
        const b2 = bytes[22];
        const b3 = bytes[23];
        const b4 = bytes[24];
        const width = 1 + (((b2 & 0x3f) << 8) | b1);
        const height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
        if (width < 1 || height < 1) return null;
        return { width, height };
      }
      if (chunk === 'VP8X') {
        const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
        const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
        if (width < 1 || height < 1) return null;
        return { width, height };
      }
      return null;
    }
  } catch {
    return null;
  }

  return null;
}

export async function storePublicMediaAsset(
  env: Env,
  params: {
    mediaId: string;
    storageKey: string;
    entityType: MediaEntityType;
    entityId: string;
    mimeType: string;
    sizeBytes: number;
    width: number;
    height: number;
    sha256: string;
    originalFilename: string;
    altText: string;
    sortOrder: number;
    uploadedBy: string | null;
    bytes: Uint8Array;
  }
): Promise<'r2' | 'd1'> {
  if (env.R2) {
    await env.R2.put(params.storageKey, params.bytes, {
      httpMetadata: { contentType: params.mimeType },
    });
    await env.DB.prepare(
      `INSERT INTO media_assets (
        id, storage_key, storage_provider, entity_type, entity_id, mime_type,
        size_bytes, width, height, sha256, original_filename, alt_text, sort_order, uploaded_by
      ) VALUES (?, ?, 'r2', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        params.mediaId,
        params.storageKey,
        params.entityType,
        params.entityId,
        params.mimeType,
        params.sizeBytes,
        params.width,
        params.height,
        params.sha256,
        params.originalFilename,
        params.altText,
        params.sortOrder,
        params.uploadedBy
      )
      .run();
    return 'r2';
  }

  const stmts = [
    env.DB.prepare(
      `INSERT INTO media_assets (
        id, storage_key, storage_provider, entity_type, entity_id, mime_type,
        size_bytes, width, height, sha256, original_filename, alt_text, sort_order, uploaded_by
      ) VALUES (?, ?, 'd1', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      params.mediaId,
      params.storageKey,
      params.entityType,
      params.entityId,
      params.mimeType,
      params.sizeBytes,
      params.width,
      params.height,
      params.sha256,
      params.originalFilename,
      params.altText,
      params.sortOrder,
      params.uploadedBy
    ),
  ];

  let chunkIndex = 0;
  for (let offset = 0; offset < params.bytes.length; offset += CHUNK_BYTE_SIZE) {
    const slice = params.bytes.subarray(offset, Math.min(offset + CHUNK_BYTE_SIZE, params.bytes.length));
    stmts.push(
      env.DB.prepare(
        `INSERT INTO media_chunks (media_id, chunk_index, data_b64) VALUES (?, ?, ?)`
      ).bind(params.mediaId, chunkIndex, uint8ToBase64(slice))
    );
    chunkIndex += 1;
  }

  await env.DB.batch(stmts);
  return 'd1';
}

export async function readPublicMediaAssetBytes(
  env: Env,
  media: { id: string; storage_key: string; storage_provider: string }
): Promise<Uint8Array | null> {
  if (media.storage_provider === 'r2') {
    if (!env.R2) return null;
    const obj = await env.R2.get(media.storage_key);
    if (!obj) return null;
    return new Uint8Array(await obj.arrayBuffer());
  }

  const chunks = await env.DB.prepare(
    `SELECT data_b64 FROM media_chunks WHERE media_id = ? ORDER BY chunk_index ASC`
  )
    .bind(media.id)
    .all<{ data_b64: string }>();

  if (!chunks.results || chunks.results.length === 0) {
    if (env.R2) {
      const obj = await env.R2.get(media.storage_key);
      if (obj) return new Uint8Array(await obj.arrayBuffer());
    }
    return null;
  }

  const decoded = chunks.results.map((c) => base64ToUint8(c.data_b64));
  const totalLen = decoded.reduce((sum, arr) => sum + arr.length, 0);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const part of decoded) {
    merged.set(part, offset);
    offset += part.length;
  }
  return merged;
}

export async function storeBrandingAsset(
  env: Env,
  params: {
    assetId: string;
    assetRole: string;
    storageKey: string;
    mimeType: string;
    sizeBytes: number;
    width: number;
    height: number;
    sha256: string;
    originalFilename: string;
    createdBy: string | null;
    bytes: Uint8Array;
  }
): Promise<'r2' | 'd1'> {
  if (env.R2) {
    await env.R2.put(params.storageKey, params.bytes, {
      httpMetadata: { contentType: params.mimeType },
    });
    await env.DB.prepare(
      `INSERT INTO site_branding_assets (
        id, asset_role, storage_key, storage_provider, mime_type, original_filename,
        size_bytes, sha256, width, height, created_by
      ) VALUES (?, ?, ?, 'r2', ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        params.assetId,
        params.assetRole,
        params.storageKey,
        params.mimeType,
        params.originalFilename,
        params.sizeBytes,
        params.sha256,
        params.width,
        params.height,
        params.createdBy
      )
      .run();
    return 'r2';
  }

  const stmts = [
    env.DB.prepare(
      `INSERT INTO site_branding_assets (
        id, asset_role, storage_key, storage_provider, mime_type, original_filename,
        size_bytes, sha256, width, height, created_by
      ) VALUES (?, ?, ?, 'd1', ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      params.assetId,
      params.assetRole,
      params.storageKey,
      params.mimeType,
      params.originalFilename,
      params.sizeBytes,
      params.sha256,
      params.width,
      params.height,
      params.createdBy
    ),
  ];

  let chunkIndex = 0;
  for (let offset = 0; offset < params.bytes.length; offset += CHUNK_BYTE_SIZE) {
    const slice = params.bytes.subarray(offset, Math.min(offset + CHUNK_BYTE_SIZE, params.bytes.length));
    stmts.push(
      env.DB.prepare(
        `INSERT INTO site_branding_chunks (asset_id, chunk_index, data_base64) VALUES (?, ?, ?)`
      ).bind(params.assetId, chunkIndex, uint8ToBase64(slice))
    );
    chunkIndex += 1;
  }

  await env.DB.batch(stmts);
  return 'd1';
}

export async function readBrandingAssetBytes(
  env: Env,
  asset: { id: string; storage_key: string; storage_provider: string }
): Promise<Uint8Array | null> {
  if (asset.storage_provider === 'r2') {
    if (!env.R2) return null;
    const obj = await env.R2.get(asset.storage_key);
    if (!obj) return null;
    return new Uint8Array(await obj.arrayBuffer());
  }

  const chunks = await env.DB.prepare(
    `SELECT data_base64 FROM site_branding_chunks WHERE asset_id = ? ORDER BY chunk_index ASC`
  )
    .bind(asset.id)
    .all<{ data_base64: string }>();

  if (!chunks.results || chunks.results.length === 0) {
    if (env.R2) {
      const obj = await env.R2.get(asset.storage_key);
      if (obj) return new Uint8Array(await obj.arrayBuffer());
    }
    return null;
  }

  const decoded = chunks.results.map((c) => base64ToUint8(c.data_base64));
  const totalLen = decoded.reduce((sum, arr) => sum + arr.length, 0);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const part of decoded) {
    merged.set(part, offset);
    offset += part.length;
  }
  return merged;
}

