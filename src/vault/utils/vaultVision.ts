import type { VisionScanOutput } from '../../../netlify/functions/_lib/vaultVisionServer';
import type { VaultScanResult } from '../types/vault';
import { normalizeVisionPayload } from './vaultParser';

export interface VaultScanProgress {
  stage: 'preparing' | 'scanning';
  message: string;
}

const MAX_DIMENSION_PX = 2560;
const MAX_RAW_BYTES_FOR_DIRECT_UPLOAD = 2_400_000;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      if (idx === -1) reject(new Error('Failed to encode screenshot.'));
      else resolve(result.slice(idx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read screenshot.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Preserves lossless PNG / original crisp pixels for standard screenshots (< 2.4 MB)
 * so tiny 6px digits (0 vs 8) never get blurred by JPEG re-compression; only downscales
 * oversized 4K captures to max 2560px high-quality JPEG.
 */
async function prepareImageForVision(
  blob: Blob,
): Promise<{ imageBase64: string; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' }> {
  const type = blob.type.toLowerCase();
  if (
    blob.size <= MAX_RAW_BYTES_FOR_DIRECT_UPLOAD &&
    (type === 'image/png' || type === 'image/jpeg' || type === 'image/webp')
  ) {
    const imageBase64 = await blobToBase64(blob);
    return { imageBase64, mimeType: type };
  }

  const img = await loadImageElement(blob);
  const scale =
    img.naturalWidth > MAX_DIMENSION_PX ? MAX_DIMENSION_PX / img.naturalWidth : 1;
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image canvas.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Failed to encode screenshot.');
  }
  return {
    imageBase64: dataUrl.slice(commaIdx + 1),
    mimeType: 'image/jpeg',
  };
}

/**
 * Sends a pasted Star Citizen screenshot to `/api/vault-scan` (Gemini 3.5 Flash-Lite
 * with automatic escalation to Gemini 3.5 Flash on Levski / checksum mismatches).
 */
export async function scanVaultScreenshotWithVision(
  imageBlob: Blob,
  knownFingerprints: Set<string>,
  onProgress?: (u: VaultScanProgress) => void,
): Promise<VaultScanResult> {
  onProgress?.({ stage: 'preparing', message: 'Preparing screenshot...' });
  const { imageBase64, mimeType } = await prepareImageForVision(imageBlob);

  onProgress?.({
    stage: 'scanning',
    message: 'Analyzing terminal with Gemini Vision (Flash-Lite → Flash auto-verify)...',
  });

  const res = await fetch('/api/vault-scan', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType }),
  });

  const body = (await res.json().catch(() => ({}))) as Partial<VisionScanOutput> & {
    error?: string;
  };

  if (!res.ok) {
    throw new Error(body.error || `Screenshot scan failed (HTTP ${res.status}).`);
  }

  if (!body.payload) {
    throw new Error('Vision scanner returned an empty response.');
  }

  return normalizeVisionPayload(body.payload, {
    knownFingerprints,
    modelUsed: body.modelUsed || 'gemini-3.5-flash-lite',
    escalated: Boolean(body.escalated),
    elapsedMs: Number(body.elapsedMs) || 0,
  });
}
