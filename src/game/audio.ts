/**
 * Bütün sesler kodla üretilir: dış dosya ve lisans derdi yok.
 * Örnekler WAV'a çevrilip Howler ile çalınır.
 */
import { Howl, Howler } from 'howler';
import type { StageId } from '../data/scan';

const RATE = 22050;
type Wave = 'square' | 'tri' | 'noise' | 'pulse';

function wave(kind: Wave, phase: number): number {
  const f = phase % 1;
  if (kind === 'square') return f < 0.5 ? 1 : -1;
  if (kind === 'pulse') return f < 0.25 ? 1 : -1;
  if (kind === 'tri') return 4 * Math.abs(f - 0.5) - 1;
  return Math.random() * 2 - 1;
}

/** from→to frekans kayması olan, sönümlenen tek nota ekler. */
function tone(buf: Float32Array, at: number, len: number, from: number, to: number, kind: Wave, vol: number, decay = 3) {
  const start = Math.floor(at * RATE);
  const n = Math.min(Math.floor(len * RATE), buf.length - start);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const k = i / n;
    phase += (from + (to - from) * k) / RATE;
    buf[start + i] += wave(kind, phase) * vol * Math.exp(-decay * k) * Math.min(1, (n - i) / 80);
  }
}

function toWav(buf: Float32Array): string {
  const bytes = new Uint8Array(44 + buf.length);
  const view = new DataView(bytes.buffer);
  const text = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + buf.length, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, buf.length, true);
  for (let i = 0; i < buf.length; i++) bytes[44 + i] = 128 + Math.max(-1, Math.min(1, buf[i])) * 127;
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

type Note = [at: number, len: number, from: number, to: number, kind: Wave, vol: number, decay?: number];
const SFX: Record<string, Note[]> = {
  jump: [[0, 0.16, 260, 620, 'square', 0.3]],
  land: [[0, 0.07, 120, 60, 'noise', 0.2]],
  slash: [[0, 0.12, 900, 200, 'noise', 0.35], [0, 0.1, 700, 180, 'pulse', 0.15]],
  hit: [[0, 0.12, 320, 90, 'square', 0.5], [0, 0.08, 1, 1, 'noise', 0.4]],
  pop: [[0, 0.3, 500, 60, 'square', 0.4], [0.02, 0.25, 1, 1, 'noise', 0.35]],
  break: [[0, 0.18, 1, 1, 'noise', 0.4, 6], [0.02, 0.14, 1400, 700, 'tri', 0.3]],
  clink: [[0, 0.14, 1900, 1850, 'pulse', 0.3, 6]],
  coin: [[0, 0.06, 988, 988, 'square', 0.25, 1], [0.06, 0.2, 1319, 1319, 'square', 0.25]],
  scan: [[0, 0.5, 300, 1500, 'tri', 0.5, 2], [0.08, 0.5, 300, 1500, 'tri', 0.25, 2]],
  ping: [[0, 0.1, 1175, 1175, 'tri', 0.35]],
  reveal: [[0, 0.1, 440, 440, 'square', 0.35, 1], [0.1, 0.1, 622, 622, 'square', 0.35, 1], [0.2, 0.3, 880, 880, 'square', 0.35]],
  hurt: [[0, 0.28, 420, 90, 'square', 0.45, 2]],
  dead: [0, 1, 2, 3, 4].map((i): Note => [i * 0.16, 0.2, 440 / 1.18 ** i, 400 / 1.18 ** i, 'square', 0.4, 1.5]),
  gate: [[0, 0.7, 70, 160, 'square', 0.35, 0.6], [0.7, 0.3, 523, 523, 'square', 0.3]],
  warn: [0, 1, 2, 3].map((i): Note => [i * 0.45, 0.4, 330, 620, 'square', 0.35, 0.5]),
  stomp: [[0, 0.4, 110, 30, 'square', 0.6, 4], [0, 0.3, 1, 1, 'noise', 0.5, 5]],
  charge: [[0, 0.3, 120, 380, 'pulse', 0.35, 1]],
  throw: [[0, 0.16, 500, 900, 'tri', 0.5]],
  start: [[0, 0.09, 587, 587, 'square', 0.35, 1], [0.09, 0.4, 1175, 1175, 'square', 0.35]],
  move: [[0, 0.06, 660, 660, 'square', 0.25, 1]],
  found: [294, 370, 440, 587, 740, 880].map((f, i): Note => [i * 0.08, i === 5 ? 0.6 : 0.12, f, f, 'square', 0.35, 1.5]),
  win: [294, 311, 370, 392, 440, 587, 622, 740, 880].map((f, i): Note => [i * 0.13, i === 8 ? 1 : 0.16, f, f, 'square', 0.32, 1.2]),
};

interface Track {
  bpm: number;
  /** Kök nota ve dizi (yarım ses adımlarıyla). */
  root: number;
  scale: number[];
  lead: string[];
  bass: number[];
  /** Trampetin vurduğu sekizlikler. */
  snare: number[];
  wave: Wave;
}

/** Sekizer ölçülük döngüler. Rakamlar dizideki basamak, nokta es demek. */
const TRACKS: Record<StageId, Track> = {
  // Hicaz
  sovalye: {
    bpm: 136, root: 293.7, scale: [0, 1, 4, 5, 7, 8, 10], wave: 'pulse', snare: [4], bass: [0, 3, 0, 4, 0, 3, 1, 0],
    lead: ['4.454.32', '3.212.1.', '0.123.45', '4.....4.', '7.654.56', '5.432.34', '3.210.12', '0.....0.'],
  },
  // Sur nöbeti: minör marş
  kalkan: {
    bpm: 118, root: 220, scale: [0, 2, 3, 5, 7, 8, 11], wave: 'square', snare: [2, 6, 7], bass: [0, 0, 3, 4, 0, 5, 4, 0],
    lead: ['0.002.4.', '4.324...', '3.335.7.', '7.654...', '7.774.2.', '5.543...', '4.326.1.', '0...0...'],
  },
  // Denizci havası: doryen
  kapi: {
    bpm: 152, root: 261.6, scale: [0, 2, 3, 5, 7, 9, 10], wave: 'tri', snare: [3, 6], bass: [0, 0, 6, 6, 0, 0, 4, 0],
    lead: ['4.44444.', '4.024...', '3.33333.', '3.613...', '4.444567', '7.654.3.', '2.432.1.', '0..0....'],
  },
  // Hafif ve havada: lidyen
  ulak: {
    bpm: 144, root: 349.2, scale: [0, 2, 4, 6, 7, 9, 11], wave: 'square', snare: [6], bass: [0, 1, 0, 4, 5, 1, 4, 0],
    lead: ['0.2.4.7.', '8.7.5...', '4.2.4.6.', '7.......', '9.7.5.7.', '8.6.4...', '5.4.3.1.', '0.....0.'],
  },
  // Mağara yankısı: ağır frigyen
  hazine: {
    bpm: 104, root: 196, scale: [0, 1, 3, 5, 7, 8, 10], wave: 'tri', snare: [4], bass: [0, 0, 1, 0, 5, 5, 1, 0],
    lead: ['0...4.5.', '4...1...', '3.3.4.3.', '1.0.....', '7...6.5.', '4.5.4...', '3.1.3.1.', '0.......'],
  },
  // Saat tıkırtısı: armonik minör
  antikaci: {
    bpm: 128, root: 246.9, scale: [0, 2, 3, 5, 7, 8, 11], wave: 'pulse', snare: [1, 3, 5, 7], bass: [0, 4, 0, 4, 3, 0, 4, 0],
    lead: ['0.4.0.4.', '2.4.6.4.', '7.4.7.4.', '6.4.2...', '3.5.7.5.', '4.2.0.2.', '1.6.4.6.', '7...0...'],
  },
  // Soru ve cevap: çift harmonik
  tercuman: {
    bpm: 122, root: 220, scale: [0, 1, 4, 5, 7, 8, 11], wave: 'square', snare: [3, 6], bass: [0, 0, 4, 0, 3, 3, 1, 0],
    lead: ['0.12.1..', '4.56.5..', '2.34.3..', '1.21.0..', '7.65.6..', '5.43.4..', '3.21.2..', '1..0....'],
  },
  // Fokurtu: tam ton dizisi, kök hep kayar
  simyaci: {
    bpm: 140, root: 233.1, scale: [0, 2, 4, 6, 8, 10, 11], wave: 'pulse', snare: [2, 5], bass: [0, 0, 1, 1, 2, 2, 1, 0],
    lead: ['0.3.1.4.', '2...5...', '1.4.2.5.', '3...6...', '7.5.6.4.', '5.3.4.2.', '3.1.2.1.', '0..6.0..'],
  },
};

function compose({ bpm, root, scale, lead, bass, snare, wave: voice }: Track): string {
  const eighth = 30 / bpm;
  const note = (deg: number, base: number) => base * 2 ** ((scale[((deg % 7) + 7) % 7] + 12 * Math.floor(deg / 7)) / 12);
  const buf = new Float32Array(Math.floor(64 * eighth * RATE));
  for (let bar = 0; bar < 8; bar++) {
    for (let i = 0; i < 8; i++) {
      const at = (bar * 8 + i) * eighth;
      const c = lead[bar][i];
      if (c !== '.') tone(buf, at, eighth * 1.6, note(+c, root), note(+c, root), voice, voice === 'tri' ? 0.34 : 0.17, 2);
      const b = note(bass[bar], root / 4) * (i % 2 ? 2 : 1);
      tone(buf, at, eighth * 0.95, b, b, 'tri', 0.34, 1);
      const arp = note(bass[bar] + [0, 2, 4, 2][i % 4], root * 2);
      tone(buf, at + eighth / 2, eighth * 0.5, arp, arp, 'square', 0.04, 3);
      if (i % 2) tone(buf, at, 0.04, 1, 1, 'noise', 0.1, 5);
      if (i === 0 || i === 3) tone(buf, at, 0.12, 150, 45, 'tri', 0.5, 4);
      if (snare.includes(i)) tone(buf, at, 0.1, 1, 1, 'noise', 0.2, 5);
    }
  }
  return toWav(buf);
}

const sfx = new Map<string, Howl>();
const songs = new Map<StageId, Howl>();
let wanted: StageId = 'sovalye';
let music: Howl | undefined;

export const sound = {
  /** Tarayıcılar sesi ancak bir tuş ya da tıklamadan sonra çalar. */
  unlock() {
    if (music) return;
    for (const [name, notes] of Object.entries(SFX)) {
      const len = Math.max(...notes.map((n) => n[0] + n[1]));
      const buf = new Float32Array(Math.ceil((len + 0.01) * RATE));
      for (const n of notes) tone(buf, ...n);
      sfx.set(name, new Howl({ src: [toWav(buf)], format: ['wav'], volume: 0.4 }));
    }
    this.track(wanted, true);
  },
  /** Bölümün müziğine geçer. İlk tuştan önce yalnızca hatırlar. */
  track(id: StageId, first = false) {
    const same = id === wanted;
    wanted = id;
    if (!music && !first) return;
    if (music && same) return;
    music?.stop();
    if (!songs.has(id)) songs.set(id, new Howl({ src: [compose(TRACKS[id])], format: ['wav'], loop: true, volume: 0.3 }));
    music = songs.get(id)!;
    music.play();
  },
  play(name: string) {
    sfx.get(name)?.play();
  },
  /** Boss sahnesinde müzik hızlanır, duraklatınca kısılır. */
  mood(kind: 'normal' | 'boss' | 'quiet') {
    if (!music) return;
    music.rate(kind === 'boss' ? 1.22 : 1);
    music.volume(kind === 'quiet' ? 0.1 : 0.3);
  },
  mute(on: boolean) {
    Howler.mute(on);
  },
};
