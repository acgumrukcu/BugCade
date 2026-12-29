import { create } from 'zustand';
import type { CharacterId } from '../data/characters';
import { SAMPLES } from '../data/sampleScan';
import type { Finding, Scan, Watch } from '../data/scan';
import { sound } from './audio';
import { Game, MAX_HP } from './engine';
import { markSeen } from './scanApi';

export type Screen = 'title' | 'select' | 'target' | 'nobet' | 'play' | 'pause' | 'continue' | 'gameover' | 'report';

export interface Hud {
  hp: number;
  score: number;
  multiplier: number;
  signal: number;
  signalDir: -1 | 0 | 1;
  searching: boolean;
  bossHp: number;
  hint: string;
}

interface State {
  screen: Screen;
  hero: CharacterId;
  scan: Scan;
  /** Bu oturumda her site ve avcı için son tam tarama; rapordaki OWASP kapsamı bunlardan çıkar. */
  seen: Scan[];
  /** false: rapor, oynanmadan açıldı. */
  played: boolean;
  credits: number;
  best: number;
  muted: boolean;
  runId: number;
  banner: 'start' | 'boss' | null;
  splash: Finding | null;
  found: string[];
  hud: Hud;
  isRecord: boolean;
  /** Nöbetteki siteler; motor yoksa null. */
  watches: Watch[] | null;
  setWatches: (watches: Watch[] | null) => void;
  go: (screen: Screen) => void;
  pick: (hero: CharacterId) => void;
  startRun: () => void;
  /** Verilen taramanın bulgularıyla yeni oyun kurar. */
  enter: (scan: Scan) => void;
  skipToReport: (scan: Scan) => void;
  setHud: (hud: Hud) => void;
  setBanner: (banner: State['banner']) => void;
  setSplash: (finding: Finding | null) => void;
  useCredit: () => void;
  finish: () => void;
  toggleMute: () => void;
}

/** Nöbetin bulduğu ve henüz savuşturulmamış açıklar, her avcı için bir baskın. */
export const raidsOf = (watches: Watch[] | null): Scan[] =>
  (watches ?? []).flatMap((w) => w.results.filter((r) => r.fresh.length).map((r): Scan => ({
    stage: r.stage, target: w.host, real: true, raid: true, scannedAt: r.at, findings: r.fresh, checks: [],
  })));

/** Baskın yalnızca yeni açıkları taşıdığı için tam tarama sayılmaz. */
const remember = (seen: Scan[], scan: Scan) =>
  scan.raid ? seen : [...seen.filter((s) => s.target !== scan.target || s.stage !== scan.stage), scan];

const BEST_KEY = 'bugcade.best';
const readBest = () => {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};

const emptyHud: Hud = {
  hp: MAX_HP, score: 0, multiplier: 1, signal: 0, signalDir: 0, searching: true, bossHp: 0, hint: '',
};

/** Etkin oyun. Her karede değiştiği için React durumunun dışında tutulur. */
export let game = new Game(SAMPLES.sovalye);

export const useStore = create<State>((set, get) => ({
  screen: 'title',
  hero: 'sovalye',
  scan: SAMPLES.sovalye,
  seen: [],
  played: false,
  credits: 3,
  best: readBest(),
  muted: false,
  runId: 0,
  banner: null,
  splash: null,
  found: [],
  hud: emptyHud,
  isRecord: false,
  watches: null,
  setWatches: (watches) => {
    const before = new Set(raidsOf(get().watches).flatMap((r) => r.findings.map((f) => r.target + r.stage + f.id)));
    const news = raidsOf(watches).some((r) => r.findings.some((f) => !before.has(r.target + r.stage + f.id)));
    if (news && get().screen !== 'play') sound.play('warn');
    set({ watches });
  },
  go: (screen) => set({ screen }),
  pick: (hero) => {
    if (hero === get().hero) return;
    sound.play('move');
    set({ hero });
  },
  startRun: () => {
    game = new Game(get().scan);
    sound.track(get().scan.stage);
    set((s) => ({
      screen: 'play', credits: 3, runId: s.runId + 1, banner: 'start', splash: null, found: [], hud: emptyHud, isRecord: false,
    }));
  },
  enter: (scan) => {
    set((s) => ({ scan, hero: scan.stage, seen: remember(s.seen, scan) }));
    get().startRun();
  },
  skipToReport: (scan) => set((s) => ({ scan, hero: scan.stage, seen: remember(s.seen, scan), screen: 'report', played: false, isRecord: false })),
  setHud: (hud) => set({ hud }),
  setBanner: (banner) => set({ banner }),
  setSplash: (splash) => set((s) => ({ splash, found: splash ? [...s.found, splash.id] : s.found })),
  useCredit: () => {
    game.revive();
    set((s) => ({ credits: s.credits - 1, screen: 'play' }));
  },
  finish: () => {
    const { scan } = get();
    // Baskın savuşturuldu: açıklar artık yeni sayılmaz.
    if (scan.raid && scan.real) markSeen(scan.target, scan.stage).then(get().setWatches, () => {});
    const isRecord = game.score > get().best;
    if (isRecord) {
      try {
        localStorage.setItem(BEST_KEY, String(game.score));
      } catch {
        // Depolama kapalıysa rekor yalnızca bu oturumda kalır.
      }
    }
    set((s) => ({ screen: 'report', played: true, isRecord, best: Math.max(s.best, game.score) }));
  },
  toggleMute: () => {
    const muted = !get().muted;
    sound.mute(muted);
    set({ muted });
  },
}));
