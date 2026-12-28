// Draws the app icon as PNG files for the home-screen install. No image library needed.
//   node scripts/make-icons.mjs
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const GREEN = [0x0b, 0x6b, 0x4f];
const WHITE = [0xff, 0xff, 0xff];

/** Coverage (0 or 1) of the white radar mark at a point in the 32-unit design space. */
function mark(x, y) {
  const cx = 18, cy = 22;
  const d = Math.hypot(x - cx, y - cy);
  if (d <= 2.6) return 1;
  // Two arcs sweeping from the left of the centre up to the top.
  const angle = Math.atan2(cy - y, x - cx) * (180 / Math.PI);
  if (angle >= 95 && angle <= 180 && (Math.abs(d - 11.5) <= 1.2 || Math.abs(d - 6) <= 1.2)) return 1;
  // The sweep line from the centre to the top right.
  const ax = 25 - cx, ay = 8 - cy;
  const t = Math.max(0, Math.min(1, ((x - cx) * ax + (y - cy) * ay) / (ax * ax + ay * ay)));
  return Math.hypot(x - (cx + t * ax), y - (cy + t * ay)) <= 1.2 ? 1 : 0;
}

/** rounded: corner radius in design units (0 for a full-bleed square). inset: how much the mark is shrunk for maskable icons. */
function draw(size, { rounded, inset }) {
  const SS = 4;
  const pixels = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let bg = 0, fg = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const x = ((px + (sx + 0.5) / SS) / size) * 32, y = ((py + (sy + 0.5) / SS) / size) * 32;
        const qx = Math.max(rounded - x, x - (32 - rounded), 0), qy = Math.max(rounded - y, y - (32 - rounded), 0);
        if (Math.hypot(qx, qy) > rounded) continue;
        bg++;
        fg += mark(16 + (x - 16) / inset, 16 + (y - 16) / inset);
      }
      const total = SS * SS, i = (py * size + px) * 4, mix = bg ? fg / bg : 0;
      for (let c = 0; c < 3; c++) pixels[i + c] = Math.round(GREEN[c] + (WHITE[c] - GREEN[c]) * mix);
      pixels[i + 3] = Math.round((bg / total) * 255);
    }
  }
  return pixels;
}

function png(size, pixels) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8 bits per channel, RGBA
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const FILES = [
  ["public/icon-192.png", 192, { rounded: 8, inset: 1 }],
  ["public/icon-512.png", 512, { rounded: 8, inset: 1 }],
  // Maskable icons are cropped to a circle or squircle by the phone, so the mark sits inside the safe zone.
  ["public/icon-maskable-512.png", 512, { rounded: 0, inset: 0.7 }],
  // iOS adds its own rounding and does not support transparency.
  ["public/apple-touch-icon.png", 180, { rounded: 0, inset: 0.85 }],
];
for (const [file, size, options] of FILES) {
  writeFileSync(file, png(size, draw(size, options)));
  console.log(file, size);
}
