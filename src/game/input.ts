import { NO_INPUT, type Input } from './engine';

const KEYS: Record<string, keyof Input> = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowDown: 'down', KeyS: 'down',
  ArrowUp: 'jump', KeyW: 'jump', Space: 'jump',
  KeyJ: 'attack', KeyX: 'attack',
  KeyK: 'scan', KeyC: 'scan',
};

/** Telefon ve tablette ipuçları tuş yerine ekrandaki düğmeleri anlatır. */
export const TOUCH = matchMedia('(pointer: coarse)').matches;

const held: Input = { ...NO_INPUT };
/** İki kare arasında basılıp bırakılan tuşlar kaybolmasın diye tutulur. */
const tapped: Input = { ...NO_INPUT };

export function press(action: keyof Input, down: boolean) {
  held[action] = down;
  if (down) tapped[action] = true;
}

export function releaseAll() {
  Object.assign(held, NO_INPUT);
  Object.assign(tapped, NO_INPUT);
}

/** Tuş oyuna aitse true döner. */
export function handleKey(e: KeyboardEvent, down: boolean): boolean {
  const action = KEYS[e.code];
  if (!action) return false;
  if (!e.repeat) press(action, down);
  return true;
}

function gamepad(): Gamepad | null | undefined {
  try {
    return navigator.getGamepads?.().find((g) => g?.connected);
  } catch {
    // Gömülü sayfalarda oyun kolu izni kapalı olabilir.
    return undefined;
  }
}

export function sampleInput(): Input {
  const pad = gamepad();
  const on = (b: number) => !!pad?.buttons[b]?.pressed;
  const axis = pad?.axes[0] ?? 0;
  const out: Input = {
    left: held.left || tapped.left || on(14) || axis < -0.4,
    right: held.right || tapped.right || on(15) || axis > 0.4,
    down: held.down || tapped.down || on(13),
    jump: held.jump || tapped.jump || on(0),
    attack: held.attack || tapped.attack || on(2),
    scan: held.scan || tapped.scan || on(1) || on(3),
  };
  Object.assign(tapped, NO_INPUT);
  return out;
}
