/**
 * Oyun kuralları. React ve Three.js bilmez, sabit adımla ilerler;
 * bu yüzden tarayıcı olmadan test edilebilir (engine.test.ts).
 */
import { bossOf, SEVERITY, type Creature, type Finding, type Scan, type StageId } from '../data/scan';
import { LEVELS, type Level, type Solid } from './levels';

export const STEP = 1 / 60;
const GRAVITY = 48;
const JUMP = 17.5;
export const ATTACK_TIME = 0.28;
export const MAX_HP = 5;

export interface Input {
  left: boolean;
  right: boolean;
  down: boolean;
  jump: boolean;
  attack: boolean;
  scan: boolean;
}
export const NO_INPUT: Input = { left: false, right: false, down: false, jump: false, attack: false, scan: false };

/** Karakterlerin oynanış farkları. */
export interface Skill {
  run: number;
  jumps: number;
  /** Vuruşun önüne doğru uzandığı mesafe. */
  reach: number;
  /** Vururken ileri atılma hızı. */
  lunge: number;
  /** Önünden gelen atışları durdurur. */
  guards: boolean;
  /** Zıpla basılıyken düşme hızı; yoksa süzülemez. */
  glide?: number;
  /** Tarama dalgasının yarıçapı ve yeniden taramak için geçen süre. */
  scan: number;
  cooldown: number;
  /** Dalganın yaratıkları dondurduğu süre; atışları da yok eder. */
  freeze?: number;
  /** Vuruşla birlikte giden ses dalgasının menzili. */
  bolt?: number;
  /** Vuruş iki yanına birden değer. */
  around?: boolean;
}
export const SKILLS: Record<StageId, Skill> = {
  sovalye: { run: 8.5, jumps: 1, reach: 2.3, lunge: 0, guards: false, scan: 8, cooldown: 1.1 },
  kalkan: { run: 7.9, jumps: 1, reach: 1.9, lunge: 15, guards: true, scan: 8, cooldown: 1.1 },
  kapi: { run: 9, jumps: 2, reach: 3, lunge: 0, guards: false, scan: 8, cooldown: 1.1 },
  ulak: { run: 8.8, jumps: 1, reach: 2.4, lunge: 0, guards: false, glide: 4, scan: 8, cooldown: 1.1 },
  hazine: { run: 8.5, jumps: 1, reach: 2.2, lunge: 0, guards: false, scan: 13, cooldown: 0.7 },
  antikaci: { run: 7.9, jumps: 1, reach: 2.5, lunge: 0, guards: false, scan: 8, cooldown: 2.2, freeze: 1.7 },
  tercuman: { run: 8.3, jumps: 1, reach: 1.7, lunge: 0, guards: false, scan: 8, cooldown: 1.1, bolt: 9 },
  simyaci: { run: 8.5, jumps: 1, reach: 2.1, lunge: 0, guards: false, scan: 8, cooldown: 1.1, around: true },
};

/** Kırılan vazo, sandık ve kasanın parçaları. */
const DEBRIS: Record<StageId, string[]> = {
  sovalye: ['#f4f7f2', '#1b3fa0', '#1fa7a8'],
  kalkan: ['#a35f36', '#8a4b2a', '#f5b82e'],
  kapi: ['#b98046', '#7d4f28', '#e0c08a'],
  ulak: ['#c99a5b', '#f6efe0', '#d93a2b'],
  hazine: ['#c8643c', '#f5b82e', '#7be0d0'],
  antikaci: ['#6b3a22', '#c9962f', '#f3e6c0'],
  tercuman: ['#24479c', '#f6efe0', '#b23a48'],
  simyaci: ['#cfeee6', '#9be22d', '#8a5a34'],
};

/** Her yaratık dört temel davranıştan birini kullanır. */
type Behavior = 'hamle' | 'zipla' | 'dal' | 'kac';
const BEHAVIOR: Record<Creature, Behavior> = {
  kaplumbaga: 'hamle', sertifika: 'hamle', yilan: 'hamle', truva: 'hamle', yengec: 'hamle', ahtapot: 'hamle',
  zarf: 'hamle', mumya: 'hamle', taklit: 'hamle', robot: 'hamle', sfenks: 'hamle', sise: 'hamle', kazan: 'hamle',
  kilit: 'zipla', kurabiye: 'zipla', fici: 'zipla', pul: 'zipla', orumcek: 'zipla', disli: 'zipla', tablet: 'zipla', balcik: 'zipla',
  zincir: 'dal', hayalet: 'dal', papagan: 'dal', marti: 'dal', guvercin: 'dal', yarasa: 'dal', guguk: 'dal', cekirge: 'dal', sinek: 'dal',
  hirsiz: 'kac', korsan: 'kac', maskeli: 'kac', kostebek: 'kac', fare: 'kac', cin: 'kac', homunkulus: 'kac',
};

export type EnemyKind = 'bocek' | 'guve' | Creature;
export interface Enemy {
  id: number;
  kind: EnemyKind;
  finding?: Finding;
  /** Taramadaki en ağır bulgu; türü ne olursa olsun boss gibi davranır. */
  boss: boolean;
  /** Gizliyken vazo kılığındadır ve zarar vermez. */
  hidden: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  dir: 1 | -1;
  floor: number;
  x0: number;
  x1: number;
  t: number;
  state: string;
  stateT: number;
  stun: number;
  flash: number;
  lastHit: number;
}
export interface Vase { id: number; x: number; y: number; broken: boolean; clink: number }
export interface Coin { id: number; x: number; y: number; taken: boolean }
export interface Shot { x: number; y: number; vx: number; vy: number; gravity: number; life: number; look: 'muhur' | 'dalga' }
/** Tercüman'ın ses dalgası. */
export interface Bolt { x: number; y: number; dir: 1 | -1; life: number }
export interface Particle { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; color: string }
export interface Popup { id: number; x: number; y: number; t: number; text: string }

export type GameEvent =
  | { type: 'sfx'; name: string }
  | { type: 'found'; finding: Finding }
  | { type: 'bossWarning' }
  | { type: 'down' }
  | { type: 'win' };

const overlap = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) =>
  Math.abs(ax - bx) * 2 < aw + bw && ay < by + bh && by < ay + ah;

const SIZE: Record<EnemyKind, [number, number]> = {
  bocek: [1, 0.8], guve: [1, 0.8],
  kaplumbaga: [1.6, 1.3], kilit: [1.2, 1.4], zincir: [1.4, 1], hirsiz: [1, 1.4], sertifika: [1.3, 1.6],
  yilan: [1.6, 1.2], kurabiye: [1.2, 1.4], hayalet: [1.2, 1.4], papagan: [1.2, 1.2], truva: [1.7, 1.7],
  yengec: [1.6, 1.1], fici: [1.2, 1.4], marti: [1.3, 1], korsan: [1, 1.6], ahtapot: [1.6, 1.5],
  zarf: [1.5, 1.2], guvercin: [1.2, 1.1], pul: [1.2, 1.3], maskeli: [1, 1.6],
  yarasa: [1.2, 1], mumya: [1.1, 1.7], orumcek: [1.5, 1], taklit: [1.5, 1.4], kostebek: [1.2, 1.2],
  robot: [1.3, 1.7], guguk: [1.2, 1.2], disli: [1.3, 1.4], fare: [1.2, 1],
  tablet: [1.2, 1.5], sfenks: [1.6, 1.5], cekirge: [1.3, 1], cin: [1.1, 1.6],
  balcik: [1.4, 1.1], sise: [1.1, 1.5], kazan: [1.6, 1.4], sinek: [1.2, 1], homunkulus: [1, 1.4],
};
const hpOf = (kind: EnemyKind) => (kind === 'bocek' || kind === 'guve' ? 1 : BEHAVIOR[kind] === 'kac' ? 2 : 3);
const BOSS_HP = 10;
const BOLT_SPEED = 20;
const BOSS_SIZE: [number, number] = [2, 2.4];

export class Game {
  time = 0;
  phase: 'intro' | 'play' | 'down' | 'won' = 'intro';
  phaseT = 0;
  score = 0;
  combo = 0;
  comboT = 0;
  hitsTaken = 0;
  hitstop = 0;
  shake = 0;
  found: string[] = [];
  hint = '';
  gateOpen = false;
  gateY = 0;
  bossOn = false;
  bossIntro = 0;
  scanWave = { t: 99, x: 0, y: 0 };
  readonly level: Level;
  readonly skill: Skill;
  p = {
    x: 0, y: 0, vx: 0, vy: 0, w: 0.9, h: 1.7, dir: 1 as 1 | -1, hp: MAX_HP,
    grounded: true, coyote: 0, buffer: 0, attackT: 99, attackId: 0, scanT: 99, invuln: 0, hurtT: 99, dropT: 0, landT: 99, airJumps: 0,
  };
  enemies: Enemy[] = [];
  vases: Vase[];
  coins: Coin[];
  shots: Shot[] = [];
  bolts: Bolt[] = [];
  particles: Particle[] = [];
  popups: Popup[] = [];
  events: GameEvent[] = [];
  private prev: Input = NO_INPUT;
  private safe = { x: 0, y: 0 };
  private nextId = 1;
  private pingT = 0;
  private acc = 0;
  private gate: Solid;

  constructor(public scan: Scan) {
    const level = (this.level = LEVELS[scan.stage]);
    this.skill = SKILLS[scan.stage];
    this.p.x = this.safe.x = level.start;
    this.gate = { x: level.gateX, y: 0, w: 1, h: 14, look: 'blok' };
    const boss = bossOf(scan);
    const waiting = scan.findings.filter((f) => f !== boss);
    const slots = level.slots.slice(0, waiting.length);
    const free = (x: number, y: number) => !slots.some((s) => Math.abs(s.x - x) < 1.2 && Math.abs(s.y - y) < 1);
    this.vases = level.vases.filter(([x, y]) => free(x, y)).map(([x, y]) => ({ id: this.nextId++, x, y, broken: false, clink: 0 }));
    this.coins = level.coins.map(([x, y]) => {
      // Vazonun tam üstüne gelen para biraz yükselir, iç içe geçmez.
      const onVase = this.vases.some((v) => Math.abs(v.x - x) < 0.5 && y > v.y && y - v.y < 1.5);
      return { id: this.nextId++, x, y: onVase ? y + 0.7 : y, taken: false };
    });
    for (const m of level.minions) {
      this.enemies.push(this.make(m.kind, m.x, m.y, m.x0, m.x1));
      // Baskında böcekler ikişer gelir.
      if (scan.raid && m.x > level.start + 6) this.enemies.push(this.make(m.kind, (m.x + m.x1) / 2, m.y, m.x0, m.x1));
    }
    // Önce yerine yakışan yaratıklar yerleşir, kalanlar boş yerleri doldurur.
    const placed = slots.map((s) => {
      const i = waiting.findIndex((f) => f.creature === s.creature);
      return i < 0 ? undefined : waiting.splice(i, 1)[0];
    });
    slots.forEach((s, i) => {
      const finding = placed[i] ?? waiting.shift()!;
      const e = this.make(finding.creature, s.x, s.y, s.x0, s.x1);
      e.finding = finding;
      e.hidden = true;
      this.enemies.push(e);
    });
  }

  private make(kind: EnemyKind, x: number, y: number, x0: number, x1: number, boss = false): Enemy {
    const [w, h] = boss ? BOSS_SIZE : SIZE[kind];
    const hp = boss ? BOSS_HP : hpOf(kind);
    return {
      id: this.nextId++, kind, boss, hidden: false, x, y, vx: 0, vy: 0, w, h, hp, maxHp: hp, dir: -1,
      floor: y, x0, x1, t: this.nextId * 1.7, state: 'idle', stateT: 0, stun: 0, flash: 0, lastHit: -1,
    };
  }

  get boss() {
    return this.enemies.find((e) => e.boss);
  }
  get hiddenLeft() {
    return this.enemies.filter((e) => e.finding && !e.boss).length;
  }
  get multiplier() {
    return Math.min(5, 1 + Math.floor(this.combo / 3));
  }

  /** En yakın gizli açığın gücü (0-5) ve yönü. */
  signal(): { level: number; dir: -1 | 0 | 1 } {
    let best: Enemy | undefined;
    let bestD = Infinity;
    for (const e of this.enemies) {
      if (!e.finding || e.boss) continue;
      const d = Math.hypot(e.x - this.p.x, e.y - this.p.y);
      if (d < bestD) [best, bestD] = [e, d];
    }
    if (!best) return { level: 0, dir: 0 };
    const level = bestD < 5 ? 5 : bestD < 9 ? 4 : bestD < 15 ? 3 : bestD < 24 ? 2 : 1;
    const dx = best.x - this.p.x;
    return { level, dir: Math.abs(dx) < 1.5 ? 0 : dx > 0 ? 1 : -1 };
  }

  advance(dt: number, input: Input) {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.step(input);
    }
  }

  step(input: Input) {
    this.shake = Math.max(0, this.shake - STEP * 2.2);
    if (this.hitstop > 0) {
      this.hitstop -= STEP;
      return;
    }
    this.phaseT += STEP;
    if (this.phase === 'intro' && this.phaseT > 2.2) this.setPhase('play');
    const active = this.phase === 'play' && this.bossIntro <= 0;
    const now = active ? input : NO_INPUT;
    if (this.phase === 'play') this.time += STEP;

    this.stepPlayer(now);
    this.stepScan(now);
    this.stepBossGate();
    if (this.phase !== 'won') {
      for (const e of this.enemies) this.stepEnemy(e);
      this.stepShots();
      this.stepBolts();
    }
    if (active) this.collide();
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.stepEffects();
    if (this.phase === 'down' && this.phaseT > 1.3 && this.phaseT - STEP <= 1.3) this.events.push({ type: 'down' });
    if (this.phase === 'won' && this.phaseT > 2.6 && this.phaseT - STEP <= 2.6) this.events.push({ type: 'win' });
    this.hint = this.computeHint();
    this.prev = now;
  }

  /** Devam ekranından sonra son güvenli noktada canlan. */
  revive() {
    this.p.hp = MAX_HP;
    this.p.invuln = 2.5;
    this.p.hurtT = 99;
    this.combo = 0;
    this.shots = [];
    this.bolts = [];
    this.toSafe();
    this.setPhase('play');
  }

  private setPhase(phase: Game['phase']) {
    this.phase = phase;
    this.phaseT = 0;
  }
  private sfx(name: string) {
    this.events.push({ type: 'sfx', name });
  }
  private toSafe() {
    this.p.x = this.safe.x;
    this.p.y = this.safe.y;
    this.p.vx = this.p.vy = 0;
  }

  private solids(): Solid[] {
    const closed = !this.gateOpen || this.bossOn;
    return closed ? [...this.level.solids, this.gate] : this.level.solids;
  }

  private stepPlayer(i: Input) {
    const p = this.p;
    const pressed = (k: keyof Input) => i[k] && !this.prev[k];
    p.attackT += STEP;
    p.scanT += STEP;
    p.hurtT += STEP;
    p.landT += STEP;
    p.invuln = Math.max(0, p.invuln - STEP);
    p.dropT = Math.max(0, p.dropT - STEP);
    p.coyote = p.grounded ? 0.09 : p.coyote - STEP;
    p.buffer = pressed('jump') ? 0.12 : p.buffer - STEP;

    const want = (i.right ? 1 : 0) - (i.left ? 1 : 0);
    if (p.hurtT > 0.25) {
      const accel = p.grounded ? 80 : 55;
      const target = want * this.skill.run;
      p.vx += Math.sign(target - p.vx) * Math.min(Math.abs(target - p.vx), accel * STEP);
      if (want && p.attackT > ATTACK_TIME) p.dir = want as 1 | -1;
    }
    if (i.down) p.dropT = 0.18;
    if (p.grounded) p.airJumps = this.skill.jumps - 1;
    if (p.buffer > 0 && p.coyote > 0) {
      p.vy = JUMP;
      p.buffer = p.coyote = 0;
      p.grounded = false;
      this.sfx('jump');
      this.dust(p.x, p.y, 4);
    } else if (!p.grounded && p.airJumps > 0 && pressed('jump') && p.hurtT > 0.25) {
      p.airJumps--;
      p.vy = JUMP * 0.9;
      p.buffer = 0;
      this.sfx('jump');
      this.dust(p.x, p.y, 6);
    }
    if (!i.jump && p.vy > 7 && p.hurtT > 0.4) p.vy = 7;
    if (pressed('attack') && p.attackT > ATTACK_TIME) {
      p.attackT = 0;
      p.attackId++;
      if (this.skill.lunge) p.vx = p.dir * this.skill.lunge;
      this.sfx('slash');
      const { bolt } = this.skill;
      if (bolt) this.bolts.push({ x: p.x + p.dir * 0.6, y: p.y + 0.5, dir: p.dir, life: bolt / BOLT_SPEED });
    }

    const { glide } = this.skill;
    p.vy = Math.max(glide && i.jump && p.hurtT > 0.25 ? -glide : -26, p.vy - GRAVITY * STEP);
    const solids = this.solids();
    const half = p.w / 2;
    p.x += p.vx * STEP;
    for (const s of solids) {
      if (s.oneWay || !overlap(p.x, p.y + 0.02, p.w, p.h - 0.04, s.x + s.w / 2, s.y, s.w, s.h)) continue;
      p.x = p.x < s.x + s.w / 2 ? s.x - half : s.x + s.w + half;
      p.vx = 0;
    }
    const oldY = p.y;
    const wasGrounded = p.grounded;
    const fall = p.vy;
    p.y += p.vy * STEP;
    p.grounded = false;
    for (const s of solids) {
      if (p.x + half <= s.x || p.x - half >= s.x + s.w) continue;
      const top = s.y + s.h;
      if (p.vy <= 0 && oldY >= top - 0.05 && p.y <= top && !(s.oneWay && p.dropT > 0)) {
        p.y = top;
        p.vy = 0;
        p.grounded = true;
        if (!s.oneWay && p.x - 1 > s.x && p.x + 1 < s.x + s.w && this.phase === 'play') this.safe = { x: p.x, y: top };
      } else if (!s.oneWay && p.vy > 0 && p.y + p.h > s.y && oldY + p.h <= s.y + 0.05) {
        p.y = s.y - p.h;
        p.vy = 0;
      }
    }
    if (p.grounded && !wasGrounded && fall < -8) {
      p.landT = 0;
      this.sfx('land');
      this.dust(p.x, p.y, 5);
    }
    if (p.y < -7 && this.phase !== 'won') {
      if (this.phase === 'play') {
        p.invuln = 0;
        this.hurt(0);
      }
      this.toSafe();
    }
  }

  private stepScan(i: Input) {
    const p = this.p;
    if (i.scan && !this.prev.scan && p.scanT > this.skill.cooldown) {
      p.scanT = 0;
      this.scanWave = { t: 0, x: p.x, y: p.y + 1 };
      this.sfx('scan');
    }
    const w = this.scanWave;
    if (w.t > 0.6) return;
    w.t += STEP;
    const r = (Math.min(w.t, 0.5) / 0.5) * this.skill.scan;
    const { freeze = 0 } = this.skill;
    if (freeze) this.shots = this.shots.filter((s) => Math.hypot(s.x - w.x, s.y - w.y) > r);
    for (const e of this.enemies) {
      if (Math.hypot(e.x - w.x, e.y + e.h / 2 - w.y) > r) continue;
      if (e.hidden) {
        e.hidden = false;
        e.stun = Math.max(0.7, freeze);
        e.vy = 9;
        e.state = 'reveal';
        e.dir = this.p.x > e.x ? 1 : -1;
        this.sfx('reveal');
        this.shake = Math.max(this.shake, 0.4);
        this.burst(e.x, e.y + 0.7, 14, DEBRIS[this.scan.stage]);
        this.popup(e.x, e.y + 2.4, 'Buldum!');
      } else if (!e.finding) {
        e.stun = Math.max(e.stun, 1.2, freeze);
      } else if (freeze && !e.boss) e.stun = Math.max(e.stun, freeze);
    }
  }

  private stepBossGate() {
    if (!this.gateOpen && this.hiddenLeft === 0) {
      this.gateOpen = true;
      this.sfx('gate');
      this.shake = 0.6;
    }
    const target = this.gateOpen && !this.bossOn ? 7 : 0;
    this.gateY += Math.sign(target - this.gateY) * Math.min(Math.abs(target - this.gateY), 14 * STEP);
    if (this.gateOpen && !this.bossOn && this.p.x > this.level.bossTriggerX && this.phase === 'play') {
      const finding = bossOf(this.scan);
      // Taramada hiç açık yoksa boss da yoktur: kale sağlamdır.
      if (!finding) return this.setPhase('won');
      this.bossOn = true;
      this.bossIntro = 2.4;
      this.safe = { x: this.level.bossTriggerX, y: 0 };
      this.events.push({ type: 'bossWarning' });
      const b = this.make(finding.creature, (this.level.arena.x0 + this.level.arena.x1) / 2 + 4, 16, this.level.arena.x0 + 1.3, this.level.arena.x1 - 1.3, true);
      b.floor = 0;
      b.state = 'drop';
      b.finding = finding;
      this.enemies.push(b);
    }
    this.bossIntro = Math.max(0, this.bossIntro - STEP);
  }

  private stepEnemy(e: Enemy) {
    const p = this.p;
    e.t += STEP;
    e.stateT += STEP;
    e.flash = Math.max(0, e.flash - STEP);
    if (e.hidden) return;
    if (e.boss) return this.stepBoss(e);

    const act = e.kind === 'bocek' || e.kind === 'guve' ? e.kind : BEHAVIOR[e.kind];
    const flying = act === 'guve' || act === 'dal';
    if (e.stun > 0) {
      e.stun -= STEP;
      if (!flying) this.fall(e);
      else if (e.state === 'reveal') e.y = Math.min(e.y + 1.6 * STEP, e.floor + 1.2);
      return;
    }
    if (e.state === 'reveal') e.state = 'idle';
    const toward = p.x > e.x ? 1 : -1;
    switch (act) {
      case 'bocek':
        e.x += e.dir * 2.2 * STEP;
        break;
      case 'guve':
        e.x += e.dir * 2.8 * STEP;
        e.y = e.floor + Math.sin(e.t * 3) * 0.9;
        break;
      case 'hamle':
        // Ağır ağır yürür, ara sıra kabuğuyla hamle yapar.
        if (e.state === 'idle') {
          e.dir = toward;
          e.x += e.dir * 1.6 * STEP;
          if (e.stateT > 2 && Math.abs(p.x - e.x) < 7) this.enter(e, 'hazir');
        } else if (e.state === 'hazir') {
          if (e.stateT > 0.45) this.enter(e, 'hamle');
        } else {
          e.x += e.dir * 9 * STEP;
          if (e.stateT > 0.6) this.enter(e, 'idle');
        }
        break;
      case 'zipla':
        if (e.y <= e.floor && e.stateT > 0.8) {
          e.dir = toward;
          e.vy = 13;
          e.vx = e.dir * 3;
          e.stateT = 0;
        }
        if (e.y > e.floor || e.vy > 0) e.x += e.vx * STEP;
        this.fall(e);
        break;
      case 'dal': {
        // Süzülür, sonra oyuncuya dalar.
        if (e.state === 'idle') {
          e.x += Math.cos(e.t * 1.3) * 3.4 * STEP;
          e.y += (e.floor + 2.2 + Math.sin(e.t * 2.4) * 0.5 - e.y) * 3 * STEP;
          e.dir = toward;
          if (e.stateT > 1.8 && Math.abs(p.x - e.x) < 9) {
            const d = Math.hypot(p.x - e.x, p.y + 0.6 - e.y) || 1;
            e.vx = ((p.x - e.x) / d) * 10;
            e.vy = ((p.y + 0.6 - e.y) / d) * 10;
            this.enter(e, 'hazir');
          }
        } else if (e.state === 'hazir') {
          if (e.stateT > 0.4) this.enter(e, 'hamle');
        } else {
          e.x += e.vx * STEP;
          e.y = Math.max(0.2, e.y + e.vy * STEP);
          if (e.stateT > 0.65) this.enter(e, 'idle');
        }
        break;
      }
      case 'kac': {
        // Kaçar; köşeye sıkışınca üstünden atlar.
        const near = Math.abs(p.x - e.x) < 8;
        if (e.state === 'atla') {
          e.x += e.vx * STEP;
          this.fall(e);
          if (e.y <= e.floor && e.stateT > 0.2) {
            // İnince soluklanır: yakalamak için fırsat.
            e.stun = 0.5;
            this.enter(e, 'idle');
          }
          break;
        }
        if (near) {
          e.dir = -toward as 1 | -1;
          e.x += e.dir * 6.6 * STEP;
          const cornered = (e.dir < 0 && e.x < e.x0 + 0.6) || (e.dir > 0 && e.x > e.x1 - 0.6);
          if (cornered && e.stateT > 0.9) {
            e.vx = toward * 10;
            e.vy = 19;
            this.enter(e, 'atla');
          }
        }
        this.fall(e);
        break;
      }
    }
    if (e.x < e.x0) [e.x, e.dir] = [e.x0, 1];
    if (e.x > e.x1) [e.x, e.dir] = [e.x1, -1];
  }

  private enter(e: Enemy, state: string) {
    e.state = state;
    e.stateT = 0;
  }
  private fall(e: Enemy) {
    e.vy -= GRAVITY * STEP;
    e.y += e.vy * STEP;
    if (e.y <= e.floor) {
      e.y = e.floor;
      e.vy = 0;
    }
  }

  private stepBoss(b: Enemy) {
    const p = this.p;
    const angry = b.hp <= b.maxHp / 2;
    const toward = p.x > b.x ? 1 : -1;
    const land = () => {
      this.shake = 0.9;
      this.sfx('stomp');
      this.dust(b.x, 0, 14);
    };
    switch (b.state) {
      case 'drop':
        if (b.stateT < 1) return;
        this.fall(b);
        if (b.y <= 0) {
          land();
          this.enter(b, 'idle');
        }
        break;
      case 'idle':
        b.dir = toward;
        if (this.bossIntro <= 0 && b.stateT > (angry ? 0.7 : 1.1)) {
          const moves = ['hazir', 'muhur', 'zipla'];
          this.enter(b, moves[this.bossMove++ % moves.length]);
        }
        break;
      case 'hazir':
        if (b.stateT > (angry ? 0.45 : 0.65)) {
          this.enter(b, 'hamle');
          this.sfx('charge');
        }
        break;
      case 'hamle':
        b.x += b.dir * (angry ? 17 : 14) * STEP;
        if (b.x <= b.x0 || b.x >= b.x1) {
          this.shake = 0.7;
          this.sfx('stomp');
          this.enter(b, 'sersem');
        }
        break;
      case 'sersem':
        if (b.stateT > 1.2) this.enter(b, 'idle');
        break;
      case 'muhur': {
        b.dir = toward;
        const n = angry ? 4 : 3;
        for (let k = 0; k < n; k++) {
          const at = 0.35 + k * 0.28;
          if (b.stateT >= at && b.stateT - STEP < at) {
            const flight = 0.95;
            this.shots.push({
              x: b.x + b.dir * 1.2, y: 2.2, vx: (p.x - b.x) / flight + (k - 1) * 1.4, vy: 9.5, gravity: 24, life: 2, look: 'muhur',
            });
            this.sfx('throw');
          }
        }
        if (b.stateT > 0.35 + n * 0.28 + 0.4) this.enter(b, 'idle');
        break;
      }
      case 'zipla': {
        if (b.stateT < 0.4) break;
        if (b.stateT - STEP < 0.4) {
          b.vy = 21;
          this.leapX = p.x;
          this.sfx('charge');
        }
        b.x += Math.max(-13, Math.min(13, (this.leapX - b.x) * 4)) * STEP;
        this.fall(b);
        if (b.y <= 0 && b.stateT > 0.6) {
          land();
          for (const d of [-1, 1]) this.shots.push({ x: b.x + d, y: 0, vx: d * 9, vy: 0, gravity: 0, life: 1.6, look: 'dalga' });
          this.enter(b, 'sersem');
        }
        break;
      }
    }
    b.x = Math.max(b.x0, Math.min(b.x1, b.x));
  }
  private leapX = 0;
  private bossMove = 0;

  private stepShots() {
    const { x0, x1 } = this.level.arena;
    for (const s of this.shots) {
      s.life -= STEP;
      s.vy -= s.gravity * STEP;
      s.x += s.vx * STEP;
      s.y += s.vy * STEP;
      if ((s.look === 'muhur' && s.y < 0) || s.x < x0 || s.x > x1) {
        s.life = 0;
        this.burst(s.x, Math.max(0.2, s.y), 5, ['#d93a2b', '#f4f7f2']);
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0);
  }

  private stepBolts() {
    const solids = this.solids();
    for (const b of this.bolts) {
      b.life -= STEP;
      b.x += b.dir * BOLT_SPEED * STEP;
      if (solids.some((s) => !s.oneWay && overlap(b.x, b.y, 0.4, 0.6, s.x + s.w / 2, s.y, s.w, s.h))) b.life = 0;
    }
    this.bolts = this.bolts.filter((b) => b.life > 0);
  }

  private collide() {
    const p = this.p;
    const slash = p.attackT > 0.05 && p.attackT < 0.22;
    const { reach, around } = this.skill;
    const sx = around ? p.x : p.x + p.dir * (0.2 + reach / 2);
    const sw = around ? reach * 2 : reach;
    /** Ses dalgası ilk değdiği şeyde söner. */
    const hits = (x: number, y: number, w: number, h: number) => {
      if (slash && overlap(sx, p.y - 0.2, sw, 2.3, x, y, w, h)) return true;
      const bolt = this.bolts.find((b) => b.life > 0 && overlap(b.x, b.y - 0.3, 0.9, 1.4, x, y, w, h));
      if (bolt) bolt.life = 0;
      return !!bolt;
    };

    for (const v of this.vases) {
      v.clink = Math.max(0, v.clink - STEP);
      if (v.broken || !hits(v.x, v.y, 0.9, 1.1)) continue;
      v.broken = true;
      this.gain(200, v.x, v.y + 1.4);
      this.sfx('break');
      this.burst(v.x, v.y + 0.5, 12, DEBRIS[this.scan.stage]);
    }
    for (const c of this.coins) {
      if (c.taken || !overlap(p.x, p.y, p.w + 0.5, p.h, c.x, c.y - 0.4, 0.8, 0.8)) continue;
      c.taken = true;
      this.score += 50;
      this.sfx('coin');
      this.burst(c.x, c.y, 4, ['#f5b82e']);
    }
    for (const e of this.enemies) {
      if (hits(e.x, e.y, e.w + 0.2, e.h) && e.lastHit !== p.attackId) {
        e.lastHit = p.attackId;
        if (e.hidden) {
          this.popup(e.x, e.y + 2, 'Önce tara!');
          this.sfx('clink');
          continue;
        }
        if (e.state === 'drop') continue;
        this.strike(e);
        if (this.phase !== 'play') return;
        continue;
      }
      if (e.hidden || e.stun > 0 || e.hp <= 0 || !overlap(p.x, p.y, p.w * 0.8, p.h, e.x, e.y, e.w * 0.85, e.h * 0.9)) continue;
      const stomp = p.vy < -2 && p.y > e.y + e.h * 0.45;
      if (stomp && e.flash <= 0) {
        p.vy = 13;
        p.invuln = Math.max(p.invuln, 0.25);
        this.strike(e);
        if (this.phase !== 'play') return;
      } else if (this.skill.guards && p.attackT < ATTACK_TIME && Math.sign(e.x - p.x) === p.dir) {
        // Kalkanla hamle sırasında önden temas zarar vermez.
        p.vx = Math.min(Math.abs(p.vx), 4) * -p.dir;
      } else if (p.invuln <= 0) this.hurt(p.x < e.x ? -1 : 1);
    }
    for (const s of this.shots) {
      if (p.invuln <= 0 && overlap(p.x, p.y, p.w * 0.7, p.h, s.x, s.y, 0.8, 0.8)) {
        s.life = 0;
        if (this.skill.guards && Math.sign(s.x - p.x) === p.dir) {
          this.sfx('clink');
          this.burst(p.x + p.dir * 0.8, p.y + 1, 8, ['#f5b82e', '#ffffff']);
          this.popup(p.x, p.y + 2.2, 'Kalkan!');
          p.vx = -p.dir * 5;
          continue;
        }
        this.hurt(Math.sign(s.vx) || 1);
      }
    }
  }

  private strike(e: Enemy) {
    e.hp--;
    e.flash = 0.18;
    this.combo++;
    this.comboT = 3.5;
    this.hitstop = 0.06;
    this.shake = Math.max(this.shake, 0.3);
    this.sfx('hit');
    this.burst(e.x, e.y + e.h / 2, 7, ['#ffffff', '#f5b82e']);
    if (!e.boss) {
      e.stun = Math.max(e.stun, 0.25);
      e.x = Math.max(e.x0, Math.min(e.x1, e.x + (this.skill.around && e.x < this.p.x ? -1 : this.skill.around ? 1 : this.p.dir) * 0.5));
    }
    if (e.hp > 0) return;
    this.sfx('pop');
    this.burst(e.x, e.y + e.h / 2, e.finding ? 40 : 14, ['#d93a2b', '#f5b82e', '#f4f7f2', '#1fa7a8']);
    if (!e.finding) return this.gain(300, e.x, e.y + 1.4);

    this.found.push(e.finding.id);
    // Bulgu sayısı siteye göre değişir; her yakalanan açık bir can verir.
    this.p.hp = Math.min(MAX_HP, this.p.hp + 1);
    this.gain(SEVERITY[e.finding.severity].points, e.x, e.y + 2);
    this.hitstop = 0.25;
    this.shake = 1;
    this.events.push({ type: 'found', finding: e.finding });
    if (e.boss) {
      this.shots = [];
      this.score += this.timeBonus();
      this.setPhase('won');
    }
  }

  timeBonus() {
    return Math.max(0, Math.round(240 - this.time)) * 20;
  }

  private hurt(push: number) {
    const p = this.p;
    if (this.phase !== 'play') return;
    p.hp--;
    this.hitsTaken++;
    this.combo = 0;
    p.invuln = 1.4;
    p.hurtT = 0;
    p.vx = push * 9;
    p.vy = 9;
    this.shake = 0.7;
    this.hitstop = 0.08;
    this.sfx('hurt');
    this.burst(p.x, p.y + 1, 8, ['#d93a2b']);
    if (p.hp <= 0) {
      this.sfx('dead');
      this.setPhase('down');
    }
  }

  private gain(points: number, x: number, y: number) {
    const n = points * this.multiplier;
    this.score += n;
    this.popup(x, y, `+${n}`);
  }
  private popup(x: number, y: number, text: string) {
    this.popups.push({ id: this.nextId++, x, y, t: 0, text });
  }
  private burst(x: number, y: number, n: number, colors: string[]) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const v = 3 + Math.random() * 9;
      const max = 0.4 + Math.random() * 0.5;
      this.particles.push({
        x, y, z: 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 4, vz: Math.random() * 5, life: max, max,
        size: 0.12 + Math.random() * 0.2, color: colors[k % colors.length],
      });
    }
    if (this.particles.length > 240) this.particles.splice(0, this.particles.length - 240);
  }
  private dust(x: number, y: number, n: number) {
    this.burst(x, y + 0.1, n, ['#dfe9e4']);
  }

  /** Bulgu ekranında oyun donar ama parçalar düşmeye devam eder. */
  settle(dt: number) {
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.stepParticles(dt);
  }

  private stepParticles(dt: number) {
    for (const q of this.particles) {
      q.life -= dt;
      q.vy -= 28 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    for (const q of this.popups) q.t += dt;
    this.popups = this.popups.filter((q) => q.t < 1);
  }

  private stepEffects() {
    this.stepParticles(STEP);
    this.comboT -= STEP;
    if (this.comboT <= 0) this.combo = 0;

    const s = this.signal();
    this.pingT -= STEP;
    if (this.phase === 'play' && s.level >= 3 && this.pingT <= 0 && this.enemies.some((e) => e.hidden)) {
      this.pingT = [0, 0, 0, 1.6, 0.9, 0.45][s.level];
      this.sfx('ping');
    }
  }

  private computeHint(): string {
    if (this.phase !== 'play') return '';
    const p = this.p;
    if (this.found.length === 0 && !this.gateOpen) {
      const first = this.enemies.find((e) => e.finding);
      if (first && !first.hidden) return 'vur';
      if (first && Math.abs(first.x - p.x) < 7) return 'tara';
      if (p.x < 8) return 'yuru';
    }
    if (!this.gateOpen && p.x > this.level.gateX - 6) return 'kapi';
    if (this.gateOpen && !this.bossOn && p.x < this.level.gateX) return this.scan.findings.length ? 'acildi' : 'temiz';
    return '';
  }
}
