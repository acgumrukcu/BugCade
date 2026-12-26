import { CanvasTexture, ClampToEdgeWrapping, NearestFilter, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { C } from './palette';

function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new CanvasTexture(cv);
  t.magFilter = t.minFilter = NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Dört yönlü simetrik 32x32 çini; iki birimlik alanı kaplar. */
function tile(bg: string, petal: string, dot: string, leaf: string, grout: string): Texture {
  const t = paint(32, 32, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, 32, 32);
    const put = (x: number, y: number, c: string) => {
      g.fillStyle = c;
      for (const [a, b] of [[x, y], [y, x]]) {
        for (const px of [15 - a, 16 + a]) for (const py of [15 - b, 16 + b]) g.fillRect(px, py, 1, 1);
      }
    };
    // Sekiz yapraklı çiçek
    for (let i = 3; i < 9; i++) for (let j = 0; j <= (i < 7 ? 2 : 8 - i); j++) put(i, j, petal);
    for (let i = 3; i < 7; i++) for (let j = i - 1; j <= i; j++) put(i, j, petal);
    for (let i = 0; i < 3; i++) for (let j = 0; j <= i; j++) put(i, j, dot);
    // Köşelerde kıvrık yaprak
    for (let i = 10; i < 15; i++) put(i, i, leaf);
    for (let i = 11; i < 14; i++) put(i, 25 - i > i ? i : 24 - i, leaf);
    put(12, 13, leaf);
    put(11, 0, dot);
    put(12, 0, dot);
    g.fillStyle = grout;
    g.fillRect(0, 0, 32, 1);
    g.fillRect(0, 0, 1, 32);
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

export const tileWhite = tile(C.white, C.cobalt, C.coral, C.turq, '#c3d3d6');
export const tileBlue = tile(C.cobalt, C.white, C.coral, C.turq, C.navy);

function repeat(draw: (x: number, y: number) => string): Texture {
  const t = paint(32, 32, (g) => {
    for (let x = 0; x < 32; x++) for (let y = 0; y < 32; y++) {
      g.fillStyle = draw(x, y);
      g.fillRect(x, y, 1, 1);
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Basamaklı baklava motifli kilim. */
const kilim = (bands: string[], edge: string, notch: string) =>
  repeat((x, y) => {
    const [a, b] = [Math.abs(x - 15.5) | 0, Math.abs(y - 15.5) | 0];
    if (b >= 14) return (x >> 1) % 2 ? edge : notch;
    const d = (a >> 1) + (b >> 1);
    return bands[Math.min(bands.length - 1, d >> 1)];
  });
export const kilimRed = kilim([C.gold, '#1f6b45', '#f3e3c3', '#7a1f2b', '#a83232'], '#f3e3c3', '#1f6b45');
export const kilimGreen = kilim(['#f3e3c3', '#a83232', C.gold, '#184f38', '#1f6b45'], C.gold, '#a83232');

const noise = (x: number, y: number) => Math.abs(Math.sin(x * 12.9 + y * 78.2) * 43758.5) % 1;
/** Rıhtım taşı: kaydırmalı bloklar. */
export const quayStone = repeat((x, y) => {
  const row = y >> 3;
  const sx = (x + (row % 2) * 8) % 32;
  if (y % 8 === 0 || sx % 16 === 0) return '#2c3a66';
  if (y % 8 === 1) return '#8b9cc9';
  return ['#6073a6', '#6a7eb2', '#566897'][Math.floor(noise(sx >> 4, row) * 3)];
});
/** Çivili güverte tahtası. */
export const deckWood = repeat((x, y) => {
  if (y % 8 === 0) return '#4a2d1a';
  if ((x === 2 || x === 29) && y % 8 === 4) return '#e0c08a';
  if ((x + (y >> 3) * 11) % 32 === 0) return '#4a2d1a';
  return noise(x >> 2, y >> 1) > 0.75 ? '#8d5c34' : '#a26c3f';
});

/** Zarf desenli gök kaldırımı. */
export const envelopeTile = repeat((x, y) => {
  const [a, b] = [x % 16, y % 16];
  if (a === 0 || b === 0) return '#8d76bf';
  if (a < 3 || a > 13 || b < 4 || b > 12) return (x >> 4) + (y >> 4) === 1 ? '#c3b0e6' : '#b6a1de';
  const fold = Math.abs(b - 4 - (a < 8 ? a - 3 : 13 - a)) < 1;
  return b === 4 || b === 12 || a === 3 || a === 13 || fold ? '#7a62ad' : '#f6efe0';
});
/** Uçak postası şeridi. */
export const airmail = repeat((x, y) => {
  if (y % 16 < 11 && y % 16 > 1) return x % 16 === 0 ? '#e2d6bd' : '#f6efe0';
  const s = ((x + y) >> 2) % 8;
  return s < 2 ? C.coral : s > 3 && s < 6 ? C.cobalt : '#f6efe0';
});
/** Altın damarlı mağara taşı. */
export const caveRock = repeat((x, y) => {
  const row = Math.floor(y / 11);
  const sx = (x + row * 9) % 32;
  if (y % 11 === 0 || sx % 13 === 0) return '#173b3a';
  if (Math.abs(((x * 2 + y) % 32) - 9) < 1 && noise(x >> 3, y >> 3) > 0.45) return C.gold;
  return ['#2f6660', '#37736b', '#295a55'][Math.floor(noise(x >> 2, y >> 2) * 3)];
});
/** Oyma işaretli tapınak taşı. */
export const glyphStone = repeat((x, y) => {
  const [a, b] = [x % 16, y % 16];
  if (a === 0 || b === 0) return '#5b4526';
  if (a === 1 || b === 15) return '#d6b778';
  const [u, v] = [Math.abs(a - 8), Math.abs(b - 8)];
  const glyph = (x >> 4) === (y >> 4) ? u + v === 4 || u + v === 0 : (u === 3 && v < 4) || (v === 3 && u < 4 && a > 7) || (u === 0 && v < 2);
  return glyph ? '#7a5c30' : noise(x >> 1, y >> 1) > 0.8 ? '#b08f52' : '#bd9c5e';
});
/** Balıksırtı ahşap parke. */
export const parquet = repeat((x, y) => {
  const flip = (x >> 4) % 2 === 1;
  const d = (flip ? x + y : y - x + 64) % 8;
  if (d === 0 || x % 16 === 0) return '#3e2416';
  return ['#7c4a2a', '#8a5530', '#6f4126', '#94603a'][((flip ? x + y : y - x + 64) >> 3) % 4];
});
/** Perçinli pirinç levha. */
export const brassPlate = repeat((x, y) => {
  const [a, b] = [x % 16, y % 16];
  if (a === 0 || b === 0) return '#6e4c14';
  if ((a === 3 || a === 13) && (b === 3 || b === 13)) return '#fff0b8';
  if (a === 1 || b === 15) return '#e8c46a';
  return (a + b) % 16 === 5 ? '#dcb350' : '#c9962f';
});

const cache = new Map<string, { map: Texture; ratio: number }>();
/** Sahnedeki piksel yazılar (puanlar, "Önce tara!"). */
export function label(text: string) {
  const hit = cache.get(text);
  if (hit) return hit;
  const font = '20px "Jersey 10"';
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = font;
  const w = Math.ceil(probe.measureText(text).width) + 6;
  const map = paint(w, 24, (g) => {
    g.font = font;
    g.textBaseline = 'middle';
    g.fillStyle = C.navy;
    for (const dx of [-1, 0, 1, 2]) for (const dy of [-1, 0, 1, 2]) g.fillText(text, 3 + dx, 12 + dy);
    g.fillStyle = text.startsWith('+') ? C.gold : C.white;
    g.fillText(text, 3, 12);
  });
  map.wrapS = map.wrapT = ClampToEdgeWrapping;
  const out = { map, ratio: w / 24 };
  cache.set(text, out);
  return out;
}
