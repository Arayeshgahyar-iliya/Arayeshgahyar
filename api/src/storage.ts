import type { Env } from './types';

// 192 KiB raw binary -> ~256 KiB Base64 text per chunk (safely under D1 statement/param limits)
const CHUNK_BYTE_SIZE = 192 * 1024;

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

export function validateFileMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.length < 4) return false;
  switch (mimeType) {
    case 'image/jpeg':
      return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/png':
      return (
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      );
    case 'image/webp':
      return (
        bytes.length >= 12 &&
        bytes[0] === 0x52 && // R
        bytes[1] === 0x49 && // I
        bytes[2] === 0x46 && // F
        bytes[3] === 0x46 && // F
        bytes[8] === 0x57 && // W
        bytes[9] === 0x45 && // E
        bytes[10] === 0x42 && // B
        bytes[11] === 0x50 // P
      );
    case 'application/pdf':
      return (
        bytes.length >= 5 &&
        bytes[0] === 0x25 && // %
        bytes[1] === 0x50 && // P
        bytes[2] === 0x44 && // D
        bytes[3] === 0x46 && // F
        bytes[4] === 0x2d // -
      );
    default:
      return false;
  }
}

export interface StorePartnerDocParams {
  docId: string;
  applicationId: string;
  docType: string;
  storageKey: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string | null;
  bytes: Uint8Array;
}

export async function storePrivateDocument(
  env: Env,
  params: StorePartnerDocParams
): Promise<'r2' | 'd1'> {
  if (env.R2) {
    await env.R2.put(params.storageKey, params.bytes, {
      httpMetadata: { contentType: params.mimeType },
    });
    await env.DB.prepare(
      `INSERT INTO partner_documents (
        id, application_id, doc_type, storage_key, storage_provider, original_filename, mime_type, size_bytes, sha256, uploaded_by
      ) VALUES (?, ?, ?, ?, 'r2', ?, ?, ?, ?, ?)`
    )
      .bind(
        params.docId,
        params.applicationId,
        params.docType,
        params.storageKey,
        params.originalFilename,
        params.mimeType,
        params.sizeBytes,
        params.sha256,
        params.uploadedBy
      )
      .run();
    return 'r2';
  }

  const stmts = [
    env.DB.prepare(
      `INSERT INTO partner_documents (
        id, application_id, doc_type, storage_key, storage_provider, original_filename, mime_type, size_bytes, sha256, uploaded_by
      ) VALUES (?, ?, ?, ?, 'd1', ?, ?, ?, ?, ?)`
    ).bind(
      params.docId,
      params.applicationId,
      params.docType,
      params.storageKey,
      params.originalFilename,
      params.mimeType,
      params.sizeBytes,
      params.sha256,
      params.uploadedBy
    ),
  ];

  let chunkIndex = 0;
  for (let offset = 0; offset < params.bytes.length; offset += CHUNK_BYTE_SIZE) {
    const slice = params.bytes.subarray(offset, Math.min(offset + CHUNK_BYTE_SIZE, params.bytes.length));
    const dataB64 = uint8ToBase64(slice);
    stmts.push(
      env.DB.prepare(
        `INSERT INTO partner_document_chunks (document_id, chunk_index, data_b64) VALUES (?, ?, ?)`
      ).bind(params.docId, chunkIndex, dataB64)
    );
    chunkIndex += 1;
  }

  await env.DB.batch(stmts);
  return 'd1';
}

export async function readPrivateDocument(
  env: Env,
  doc: { id: string; storage_key: string; storage_provider?: string | null }
): Promise<Uint8Array | null> {
  if (doc.storage_provider === 'r2') {
    if (!env.R2) return null;
    const obj = await env.R2.get(doc.storage_key);
    if (!obj) return null;
    return new Uint8Array(await obj.arrayBuffer());
  }

  const chunks = await env.DB.prepare(
    `SELECT data_b64 FROM partner_document_chunks WHERE document_id = ? ORDER BY chunk_index ASC`
  )
    .bind(doc.id)
    .all<{ data_b64: string }>();

  if (!chunks.results || chunks.results.length === 0) {
    // Fallback if a legacy record exists in R2
    if (env.R2) {
      const obj = await env.R2.get(doc.storage_key);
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
