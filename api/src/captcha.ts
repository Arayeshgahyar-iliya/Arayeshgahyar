// Pure-TypeScript cryptographic alphanumeric CAPTCHA generator outputting rasterized PNG images.
// Runs natively in both Cloudflare Workers and Node.js without native/canvas dependencies.

type Point = [number, number];
type Stroke = Point[];

const LETTERS_POOL = 'ABCDEFGHJKLMNPQRSTUVWXYZabdefghmnqrt';
const DIGITS_POOL = '23456789';

function cryptoRandomInt(maxExclusive: number): number {
  const maxValid = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < maxValid) return buf[0] % maxExclusive;
  }
}

function cryptoRandomFloat(min: number, max: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return min + (buf[0] / 0x1_0000_0000) * (max - min);
}

/**
 * Generates a cryptographically random 6-character alphanumeric code with guaranteed mix of
 * letters and numbers (no visually confusing 0/O or 1/I/l glyphs).
 */
export function generateHardCaptchaCode(length = 6): string {
  const chars: string[] = [];
  const letterCount = Math.max(3, length - 2);
  for (let i = 0; i < letterCount; i++) {
    chars.push(LETTERS_POOL[cryptoRandomInt(LETTERS_POOL.length)]);
  }
  for (let i = letterCount; i < length; i++) {
    chars.push(DIGITS_POOL[cryptoRandomInt(DIGITS_POOL.length)]);
  }
  // Cryptographic Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = cryptoRandomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

const GLYPHS: Record<string, Stroke[]> = {
  A: [
    [[0.1, 0.96], [0.5, 0.04], [0.9, 0.96]],
    [[0.24, 0.62], [0.76, 0.62]],
  ],
  B: [
    [[0.18, 0.05], [0.18, 0.95]],
    [[0.18, 0.05], [0.68, 0.05], [0.82, 0.18], [0.82, 0.36], [0.66, 0.48], [0.18, 0.48]],
    [[0.18, 0.48], [0.72, 0.48], [0.86, 0.62], [0.86, 0.82], [0.7, 0.95], [0.18, 0.95]],
  ],
  C: [
    [[0.84, 0.2], [0.66, 0.05], [0.36, 0.05], [0.18, 0.24], [0.15, 0.5], [0.18, 0.78], [0.36, 0.95], [0.68, 0.95], [0.85, 0.8]],
  ],
  D: [
    [[0.18, 0.05], [0.18, 0.95]],
    [[0.18, 0.05], [0.6, 0.05], [0.84, 0.24], [0.86, 0.5], [0.84, 0.76], [0.6, 0.95], [0.18, 0.95]],
  ],
  E: [
    [[0.82, 0.06], [0.2, 0.06], [0.2, 0.94], [0.84, 0.94]],
    [[0.2, 0.5], [0.72, 0.5]],
  ],
  F: [
    [[0.82, 0.06], [0.2, 0.06], [0.2, 0.95]],
    [[0.2, 0.5], [0.72, 0.5]],
  ],
  G: [
    [[0.84, 0.22], [0.66, 0.06], [0.36, 0.06], [0.18, 0.24], [0.16, 0.52], [0.18, 0.8], [0.38, 0.95], [0.72, 0.95], [0.86, 0.78], [0.86, 0.54], [0.54, 0.54]],
  ],
  H: [
    [[0.2, 0.05], [0.2, 0.95]],
    [[0.8, 0.05], [0.8, 0.95]],
    [[0.2, 0.5], [0.8, 0.5]],
  ],
  J: [
    [[0.76, 0.06], [0.76, 0.72], [0.64, 0.92], [0.4, 0.95], [0.2, 0.82]],
    [[0.44, 0.06], [0.88, 0.06]],
  ],
  K: [
    [[0.2, 0.05], [0.2, 0.95]],
    [[0.82, 0.06], [0.22, 0.52], [0.84, 0.95]],
  ],
  L: [
    [[0.22, 0.05], [0.22, 0.94], [0.82, 0.94]],
  ],
  M: [
    [[0.12, 0.95], [0.16, 0.06], [0.5, 0.56], [0.84, 0.06], [0.88, 0.95]],
  ],
  N: [
    [[0.18, 0.95], [0.18, 0.05], [0.82, 0.95], [0.82, 0.05]],
  ],
  P: [
    [[0.2, 0.95], [0.2, 0.05], [0.68, 0.05], [0.84, 0.18], [0.84, 0.38], [0.68, 0.52], [0.2, 0.52]],
  ],
  Q: [
    [[0.5, 0.05], [0.22, 0.18], [0.14, 0.5], [0.22, 0.82], [0.5, 0.95], [0.78, 0.82], [0.86, 0.5], [0.78, 0.18], [0.5, 0.05]],
    [[0.56, 0.66], [0.9, 0.98]],
  ],
  R: [
    [[0.2, 0.95], [0.2, 0.05], [0.68, 0.05], [0.84, 0.18], [0.84, 0.36], [0.68, 0.5], [0.2, 0.5]],
    [[0.5, 0.5], [0.86, 0.95]],
  ],
  S: [
    [[0.82, 0.18], [0.66, 0.05], [0.34, 0.05], [0.18, 0.18], [0.2, 0.36], [0.48, 0.48], [0.78, 0.6], [0.84, 0.8], [0.66, 0.95], [0.32, 0.95], [0.16, 0.8]],
  ],
  T: [
    [[0.12, 0.06], [0.88, 0.06]],
    [[0.5, 0.06], [0.5, 0.95]],
  ],
  U: [
    [[0.18, 0.06], [0.18, 0.72], [0.34, 0.94], [0.66, 0.94], [0.82, 0.72], [0.82, 0.06]],
  ],
  V: [
    [[0.14, 0.06], [0.5, 0.95], [0.86, 0.06]],
  ],
  W: [
    [[0.1, 0.06], [0.3, 0.95], [0.5, 0.38], [0.7, 0.95], [0.9, 0.06]],
  ],
  X: [
    [[0.16, 0.06], [0.84, 0.95]],
    [[0.84, 0.06], [0.16, 0.95]],
  ],
  Y: [
    [[0.16, 0.06], [0.5, 0.52], [0.84, 0.06]],
    [[0.5, 0.52], [0.5, 0.95]],
  ],
  Z: [
    [[0.16, 0.06], [0.84, 0.06], [0.16, 0.94], [0.84, 0.94]],
    [[0.36, 0.5], [0.64, 0.5]],
  ],
  a: [
    [[0.26, 0.38], [0.54, 0.3], [0.76, 0.42], [0.76, 0.94]],
    [[0.76, 0.58], [0.38, 0.56], [0.18, 0.72], [0.24, 0.92], [0.54, 0.95], [0.76, 0.8]],
  ],
  b: [
    [[0.22, 0.04], [0.22, 0.95]],
    [[0.22, 0.48], [0.58, 0.38], [0.8, 0.54], [0.8, 0.8], [0.58, 0.95], [0.22, 0.88]],
  ],
  d: [
    [[0.78, 0.04], [0.78, 0.95]],
    [[0.78, 0.48], [0.42, 0.38], [0.2, 0.54], [0.2, 0.8], [0.42, 0.95], [0.78, 0.88]],
  ],
  e: [
    [[0.2, 0.62], [0.82, 0.62], [0.76, 0.4], [0.48, 0.32], [0.22, 0.48], [0.18, 0.76], [0.42, 0.95], [0.78, 0.88]],
  ],
  f: [
    [[0.76, 0.14], [0.58, 0.04], [0.42, 0.16], [0.42, 0.95]],
    [[0.22, 0.44], [0.72, 0.44]],
  ],
  g: [
    [[0.76, 0.36], [0.42, 0.32], [0.2, 0.48], [0.22, 0.74], [0.5, 0.82], [0.76, 0.68]],
    [[0.76, 0.34], [0.76, 0.9], [0.56, 0.98], [0.26, 0.94]],
  ],
  h: [
    [[0.2, 0.04], [0.2, 0.95]],
    [[0.2, 0.52], [0.48, 0.36], [0.76, 0.46], [0.78, 0.95]],
  ],
  m: [
    [[0.12, 0.95], [0.14, 0.36], [0.36, 0.36], [0.5, 0.52], [0.5, 0.95]],
    [[0.5, 0.52], [0.68, 0.36], [0.86, 0.46], [0.88, 0.95]],
  ],
  n: [
    [[0.2, 0.95], [0.2, 0.34]],
    [[0.2, 0.5], [0.48, 0.34], [0.78, 0.46], [0.8, 0.95]],
  ],
  q: [
    [[0.74, 0.42], [0.44, 0.32], [0.2, 0.48], [0.22, 0.74], [0.48, 0.84], [0.74, 0.7]],
    [[0.74, 0.32], [0.74, 0.98], [0.9, 0.86]],
  ],
  r: [
    [[0.26, 0.95], [0.26, 0.34]],
    [[0.26, 0.56], [0.48, 0.36], [0.78, 0.4]],
  ],
  t: [
    [[0.44, 0.08], [0.44, 0.84], [0.6, 0.95], [0.78, 0.88]],
    [[0.22, 0.36], [0.72, 0.36]],
  ],
  '2': [
    [[0.2, 0.24], [0.38, 0.06], [0.68, 0.06], [0.84, 0.22], [0.8, 0.44], [0.18, 0.94], [0.86, 0.94]],
  ],
  '3': [
    [[0.2, 0.16], [0.42, 0.05], [0.72, 0.06], [0.84, 0.22], [0.76, 0.42], [0.46, 0.48]],
    [[0.46, 0.48], [0.78, 0.56], [0.86, 0.76], [0.7, 0.95], [0.36, 0.95], [0.18, 0.82]],
  ],
  '4': [
    [[0.68, 0.95], [0.68, 0.05], [0.14, 0.66], [0.88, 0.66]],
  ],
  '5': [
    [[0.82, 0.06], [0.24, 0.06], [0.2, 0.44], [0.62, 0.42], [0.84, 0.58], [0.82, 0.82], [0.58, 0.95], [0.22, 0.9]],
  ],
  '6': [
    [[0.74, 0.08], [0.42, 0.06], [0.2, 0.32], [0.16, 0.72], [0.34, 0.94], [0.68, 0.94], [0.84, 0.74], [0.74, 0.52], [0.42, 0.48], [0.18, 0.62]],
  ],
  '7': [
    [[0.16, 0.06], [0.86, 0.06], [0.38, 0.95]],
    [[0.36, 0.52], [0.74, 0.52]],
  ],
  '8': [
    [[0.5, 0.48], [0.24, 0.34], [0.24, 0.14], [0.5, 0.05], [0.76, 0.14], [0.76, 0.34], [0.5, 0.48]],
    [[0.5, 0.48], [0.18, 0.64], [0.18, 0.84], [0.5, 0.95], [0.82, 0.84], [0.82, 0.64], [0.5, 0.48]],
  ],
  '9': [
    [[0.82, 0.36], [0.62, 0.52], [0.3, 0.5], [0.16, 0.32], [0.24, 0.1], [0.56, 0.05], [0.82, 0.22], [0.84, 0.66], [0.64, 0.92], [0.28, 0.94]],
  ],
};

// Precompute CRC32 table for PNG chunk encoding
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

async function deflateZlib(raw: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream('deflate');
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(raw.byteLength);
  copy.set(raw);
  void writer.write(copy);
  void writer.close();
  const compressed = await new Response(stream.readable).arrayBuffer();
  return new Uint8Array(compressed);
}

function blendPixel(
  buf: Uint8Array,
  width: number,
  height: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  alpha: number
) {
  if (x < 0 || x >= width || y < 0 || y >= height || alpha <= 0) return;
  const idx = (y * width + x) * 3;
  const a = Math.min(1, Math.max(0, alpha));
  const inv = 1 - a;
  buf[idx] = Math.round(buf[idx] * inv + r * a);
  buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * a);
  buf[idx + 2] = Math.round(buf[idx + 2] * inv + b * a);
}

function drawCapsuleSegment(
  buf: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  r: number,
  g: number,
  b: number,
  alpha = 1
) {
  const minX = Math.max(0, Math.floor(Math.min(x0, x1) - radius - 2));
  const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1) + radius + 2));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1) - radius - 2));
  const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1) + radius + 2));
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lenSq = dx * dx + dy * dy;

  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      let t = 0;
      if (lenSq > 0.0001) {
        t = ((px - x0) * dx + (py - y0) * dy) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
      }
      const cx = x0 + t * dx;
      const cy = y0 + t * dy;
      const dist = Math.hypot(px - cx, py - cy);
      if (dist <= radius + 1) {
        const cov = dist <= radius - 0.5 ? 1 : Math.max(0, 1 - (dist - (radius - 0.5)) / 1.5);
        blendPixel(buf, width, height, px, py, r, g, b, cov * alpha);
      }
    }
  }
}

export async function renderCaptchaPngDataUrl(code: string): Promise<string> {
  const width = 236;
  const height = 72;
  const rgb = new Uint8Array(width * height * 3);

  // Dark textured background matching theme (#051820 -> #0c2a35)
  const bgPhase = cryptoRandomFloat(0, Math.PI * 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const wave = Math.sin(x * 0.06 + bgPhase) * Math.cos(y * 0.09 - bgPhase);
      const noise = (cryptoRandomInt(11) - 5);
      const idx = (y * width + x) * 3;
      rgb[idx] = Math.max(0, Math.min(255, Math.round(6 + (x / width) * 6 + wave * 3 + noise)));
      rgb[idx + 1] = Math.max(0, Math.min(255, Math.round(24 + (y / height) * 14 + wave * 5 + noise)));
      rgb[idx + 2] = Math.max(0, Math.min(255, Math.round(33 + (x / width) * 15 + wave * 6 + noise)));
    }
  }

  // Background interference curves
  for (let c = 0; c < 6; c++) {
    const startY = cryptoRandomFloat(6, height - 6);
    const amp = cryptoRandomFloat(6, 16);
    const freq = cryptoRandomFloat(0.025, 0.06);
    const phase = cryptoRandomFloat(0, Math.PI * 2);
    const isCyan = c % 2 === 0;
    const col: [number, number, number] = isCyan ? [25, 230, 230] : [54, 120, 142];
    const alpha = isCyan ? 0.25 : 0.42;
    let prevX = 0;
    let prevY = startY + Math.sin(phase) * amp;
    for (let x = 10; x <= width; x += 10) {
      const ny = startY + Math.sin(x * freq + phase) * amp;
      drawCapsuleSegment(rgb, width, height, prevX, prevY, x, ny, 0.9, col[0], col[1], col[2], alpha);
      prevX = x;
      prevY = ny;
    }
  }

  // Faint decoy strokes behind glyphs
  for (let d = 0; d < 9; d++) {
    const x0 = cryptoRandomFloat(8, width - 8);
    const y0 = cryptoRandomFloat(8, height - 8);
    const x1 = x0 + cryptoRandomFloat(-28, 28);
    const y1 = y0 + cryptoRandomFloat(-22, 22);
    drawCapsuleSegment(rgb, width, height, x0, y0, x1, y1, 0.85, 38, 108, 125, 0.35);
  }

  // Render warped characters onto separate layer then wave-warp into final buffer
  const glyphCount = code.length;
  const leftMargin = 18;
  const usableWidth = width - leftMargin * 2;
  const stepX = usableWidth / glyphCount;
  const wavePhaseX = cryptoRandomFloat(0, Math.PI * 2);
  const wavePhaseY = cryptoRandomFloat(0, Math.PI * 2);
  const waveFreqX = cryptoRandomFloat(0.06, 0.11);
  const waveFreqY = cryptoRandomFloat(0.05, 0.09);

  for (let idx = 0; idx < glyphCount; idx++) {
    const ch = code[idx];
    const strokes = GLYPHS[ch] ?? GLYPHS[ch.toUpperCase()] ?? GLYPHS['X'];
    const cx = leftMargin + stepX * (idx + 0.5) + cryptoRandomFloat(-4, 4);
    const cy = height / 2 + cryptoRandomFloat(-6, 6);
    const charW = cryptoRandomFloat(19, 25);
    const charH = cryptoRandomFloat(30, 38);
    const angle = cryptoRandomFloat(-0.38, 0.38); // +-22 deg
    const shearX = cryptoRandomFloat(-0.22, 0.22);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const radius = cryptoRandomFloat(1.55, 2.05);

    const palette: [number, number, number] =
      idx % 3 === 0
        ? [25, 230, 230]
        : idx % 3 === 1
          ? [236, 248, 250]
          : [130, 242, 245];

    const transformPt = ([nx, ny]: Point): Point => {
      const lx = (nx - 0.5) * charW + (ny - 0.5) * charH * shearX;
      const ly = (ny - 0.5) * charH;
      const rx = cx + lx * cosA - ly * sinA;
      const ry = cy + lx * sinA + ly * cosA;
      const wx = rx + Math.sin(ry * waveFreqX + wavePhaseX) * 2.2;
      const wy = ry + Math.cos(rx * waveFreqY + wavePhaseY) * 2.0;
      return [wx, wy];
    };

    for (const stroke of strokes) {
      for (let s = 0; s < stroke.length - 1; s++) {
        const [x0, y0] = transformPt(stroke[s]);
        const [x1, y1] = transformPt(stroke[s + 1]);
        drawCapsuleSegment(rgb, width, height, x0, y0, x1, y1, radius, palette[0], palette[1], palette[2], 0.96);
      }
    }
  }

  // Foreground cross-cut lines & speckles to break segmentation
  for (let l = 0; l < 3; l++) {
    const x0 = cryptoRandomFloat(6, 36);
    const y0 = cryptoRandomFloat(10, height - 10);
    const x1 = cryptoRandomFloat(width - 36, width - 6);
    const y1 = cryptoRandomFloat(10, height - 10);
    drawCapsuleSegment(rgb, width, height, x0, y0, x1, y1, 0.75, 16, 175, 185, 0.42);
  }
  for (let p = 0; p < 75; p++) {
    const px = cryptoRandomInt(width);
    const py = cryptoRandomInt(height);
    const bright = p % 3 === 0;
    blendPixel(
      rgb,
      width,
      height,
      px,
      py,
      bright ? 150 : 12,
      bright ? 235 : 65,
      bright ? 238 : 80,
      0.55
    );
  }

  // Encode RGB scanlines with PNG filter byte = 0 (None)
  const stride = 1 + width * 3;
  const rawScanlines = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const dstOff = y * stride;
    rawScanlines[dstOff] = 0;
    rawScanlines.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), dstOff + 1);
  }

  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB color type
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // interlace

  const idatData = await deflateZlib(rawScanlines);

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = makePngChunk('IHDR', ihdrData);
  const idat = makePngChunk('IDAT', idatData);
  const iend = makePngChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(sig.length + ihdr.length + idat.length + iend.length);
  let pos = 0;
  for (const part of [sig, ihdr, idat, iend]) {
    png.set(part, pos);
    pos += part.length;
  }

  let bin = '';
  for (let i = 0; i < png.length; i++) {
    bin += String.fromCharCode(png[i]);
  }
  return `data:image/png;base64,${btoa(bin)}`;
}
