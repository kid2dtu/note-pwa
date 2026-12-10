import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const crc = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crc, 0);
  return Buffer.concat([length, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function inRoundedRect(x, y, rx, ry, rw, rh, radius) {
  if (x < rx || x >= rx + rw || y < ry || y >= ry + rh) return false;
  const dx = Math.max(rx + radius - x, 0, x - (rx + rw - 1 - radius));
  const dy = Math.max(ry + radius - y, 0, y - (ry + rh - 1 - radius));
  return dx * dx + dy * dy <= radius * radius;
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = size;

  const setPixel = (x, y, r, g, b, a = 255) => {
    const idx = (y * size + x) * 4;
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = a;
  };

  // Safe area padding for maskable & clean icon look
  const cardMargin = Math.round(s * 0.17);
  const cardSize = s - cardMargin * 2;
  const cardRadius = Math.round(s * 0.08);
  const headerH = Math.round(cardSize * 0.27);
  const lineThick = Math.max(2, Math.round(s * 0.025));

  const col1X = cardMargin + Math.round(cardSize * 0.36);
  const col2X = cardMargin + Math.round(cardSize * 0.68);
  const row1Y = cardMargin + headerH;
  const row2Y = cardMargin + headerH + Math.round((cardSize - headerH) * 0.33);
  const row3Y = cardMargin + headerH + Math.round((cardSize - headerH) * 0.66);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Subtle teal vertical gradient background (#0f766e -> #115e59)
      const t = y / (size - 1);
      const bgR = Math.round(15 + (17 - 15) * t);
      const bgG = Math.round(118 + (94 - 118) * t);
      const bgB = Math.round(110 + (89 - 110) * t);
      setPixel(x, y, bgR, bgG, bgB, 255);

      // White rounded table card
      if (inRoundedRect(x, y, cardMargin, cardMargin, cardSize, cardSize, cardRadius)) {
        // Header strip inside card
        if (y < row1Y) {
          setPixel(x, y, 204, 251, 241, 255); // teal-100
        } else if (x < col1X) {
          setPixel(x, y, 240, 253, 250, 255); // teal-50 (sticky first column)
        } else {
          setPixel(x, y, 255, 255, 255, 255); // white cells
        }

        // Grid lines
        const onVertical =
          Math.abs(x - col1X) < lineThick / 2 || Math.abs(x - col2X) < lineThick / 2;
        const onHorizontal =
          Math.abs(y - row1Y) < lineThick / 2 ||
          Math.abs(y - row2Y) < lineThick / 2 ||
          Math.abs(y - row3Y) < lineThick / 2;

        if (onVertical || onHorizontal) {
          setPixel(x, y, 15, 118, 110, 255);
        }

        // Accent dot in top-left corner cell
        const dotCx = cardMargin + Math.round((col1X - cardMargin) * 0.5);
        const dotCy = cardMargin + Math.round(headerH * 0.5);
        const dotR = Math.max(3, Math.round(s * 0.032));
        if ((x - dotCx) ** 2 + (y - dotCy) ** 2 <= dotR * dotR) {
          setPixel(x, y, 15, 118, 110, 255);
        }

        // Small accent bar representing a filled note in middle cell
        const barX = col1X + Math.round(cardSize * 0.06);
        const barY = row1Y + Math.round((row2Y - row1Y) * 0.42);
        const barW = Math.round((col2X - col1X) * 0.62);
        const barH = Math.max(3, Math.round(s * 0.026));
        if (inRoundedRect(x, y, barX, barY, barW, barH, Math.max(1, Math.floor(barH / 2)))) {
          setPixel(x, y, 20, 184, 166, 255); // teal-500
        }

        const bar2X = col2X + Math.round(cardSize * 0.06);
        const bar2Y = row2Y + Math.round((row3Y - row2Y) * 0.42);
        const bar2W = Math.round((cardMargin + cardSize - col2X) * 0.58);
        if (inRoundedRect(x, y, bar2X, bar2Y, bar2W, barH, Math.max(1, Math.floor(barH / 2)))) {
          setPixel(x, y, 20, 184, 166, 255);
        }
      }
    }
  }

  return encodePNG(size, size, rgba);
}

fs.mkdirSync(PUBLIC_DIR, { recursive: true });

const targets = [
  { name: 'pwa-192x192.png', size: 192 },
  { name: 'pwa-512x512.png', size: 512 },
  { name: 'apple-touch-icon.png', size: 180 },
];

for (const target of targets) {
  const png = renderIcon(target.size);
  fs.writeFileSync(path.join(PUBLIC_DIR, target.name), png);
  console.log(`Generated public/${target.name} (${target.size}x${target.size}, ${png.length} bytes)`);
}
