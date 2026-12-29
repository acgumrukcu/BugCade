import { describe, expect, it } from 'vitest';
import { SAMPLES } from '../data/sampleScan';
import { CHECK_COUNT, STAGE_IDS, type Creature, type Finding, type Scan } from '../data/scan';
import type { Solid } from './levels';
import { Game, MAX_HP, NO_INPUT, STEP, type Input } from './engine';

const run = (g: Game, seconds: number, input: Partial<Input> = {}) => {
  for (let t = 0; t < seconds; t += STEP) g.step({ ...NO_INPUT, ...input });
};
const ready = () => {
  const g = new Game(sampleScan);
  run(g, 2.4);
  return g;
};

/** Oyunu gerçek tuşlarla oynayan basit bot: hedefe yürür, tarar, vurur. */
function botInput(g: Game, tick: number, footing: number): Input {
  const p = g.p;
  const target = g.enemies.filter((e) => e.finding).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
  let goal = target?.x ?? g.level.bossTriggerX + 4;
  let goalY = target && !target.boss ? target.floor : 0;
  // Tek zıplamayla yetişilmeyen hedefe önce hedefe en yakın basamaktan çıkılır.
  if (goalY > footing + 2.7 && Math.abs(goal - p.x) < 14) {
    const mid = (s: Solid) => s.x + s.w / 2;
    const step = g.level.solids.filter((s) => s.y + s.h > footing + 0.5 && s.y + s.h <= footing + 2.7).sort((a, b) => Math.abs(mid(a) - goal) - Math.abs(mid(b) - goal))[0];
    if (step) [goal, goalY] = [mid(step), step.y + step.h];
  }
  const dx = goal - p.x;
  const dir = Math.sign(dx) || 1;
  const threat = g.enemies.find((e) => !e.hidden && Math.abs(e.x - p.x) < 2.6 && Math.abs(e.y - p.y) < 2.4);
  const far = Math.abs(dx) > 1.6;
  const floorAt = (x: number) => g.level.solids.some((s) => x > s.x && x < s.x + s.w && s.y + s.h <= p.y + 0.1 && s.y + s.h > p.y - 5);
  const wall = g.level.solids.some((s) => !s.oneWay && p.x + dir * 1.2 > s.x && p.x + dir * 1.2 < s.x + s.w && s.y + s.h > p.y + 0.1 && s.y < p.y + 1);
  const wantUp = goalY > p.y + 0.5 && Math.abs(dx) < 9;
  const shot = g.shots.some((s) => Math.abs(s.x - p.x) < 2.5 && s.y < 1.5);
  const jump = p.grounded ? tick % 4 === 0 && (wall || !floorAt(p.x + dir * 0.9) || wantUp || shot) : p.vy > 0 || (!!g.skill.glide && !floorAt(p.x)) || (wantUp && p.airJumps > 0 && tick % 2 === 0);
  let faceDir = far ? dir : 0;
  if (threat && Math.sign(threat.x - p.x) !== p.dir) faceDir = Math.sign(threat.x - p.x);
  return {
    left: faceDir < 0, right: faceDir > 0, down: goalY < p.y - 1 && Math.abs(dx) < 3 && tick % 40 < 4, jump,
    attack: !!threat && tick % 20 < 2,
    scan: !!target?.hidden && Math.abs(dx) < 6 && tick % 80 === 0,
  };
}

const sampleScan = SAMPLES.sovalye;

describe('oyun kuralları', () => {
  it('açık taranmadan vurulamaz, tarayınca ortaya çıkar', () => {
    const g = ready();
    const e = g.enemies.find((x) => x.kind === 'kaplumbaga')!;
    g.p.x = e.x - 1.5;
    run(g, 0.3, { attack: true });
    expect(e.hidden).toBe(true);
    expect(e.hp).toBe(e.maxHp);
    run(g, 0.7, { scan: true });
    expect(e.hidden).toBe(false);
  });

  it('çukura düşmek bir can götürür ve güvenli zemine döndürür', () => {
    const g = ready();
    g.p.x = 27.5;
    g.p.y = -1;
    run(g, 1);
    expect(g.p.hp).toBe(MAX_HP - 1);
    expect(g.p.y).toBeGreaterThanOrEqual(0);
  });

  it('dört açık bulunmadan kapı açılmaz', () => {
    const g = ready();
    g.enemies = g.enemies.filter((e) => e.finding);
    g.p.x = g.level.gateX - 2;
    run(g, 1, { right: true });
    expect(g.p.x).toBeLessThan(g.level.gateX);
    g.enemies = [];
    run(g, 1, { right: true });
    expect(g.p.x).toBeGreaterThan(g.level.gateX);
  });

  const play = (scan: Scan) => {
    const g = new Game(scan);
    let continues = 0;
    let footing = 0;
    for (let tick = 0; tick < 60 * 600 && g.phase !== 'won'; tick++) {
      if (g.p.grounded) footing = g.p.y;
      g.step(botInput(g, tick, footing));
      if (g.events.some((e) => e.type === 'down')) {
        continues++;
        g.revive();
      }
      g.events = [];
    }
    console.log(`bot: ${g.found.length}/${scan.findings.length} açık, ${Math.round(g.time)} sn, ${g.hitsTaken} darbe, ${continues} devam, konum ${g.p.x.toFixed(1)},${g.p.y.toFixed(1)}`);
    return g;
  };

  it.each(STAGE_IDS)('%s: örnek bölüm yalnızca tuşlarla bitirilebilir', (stage) => {
    const g = play(SAMPLES[stage]);
    expect(g.phase).toBe('won');
    expect(g.found).toHaveLength(5);
  });

  it.each(STAGE_IDS)('%s: baskın, tek yeni açıkla da bitirilebilir', (stage) => {
    const { findings } = SAMPLES[stage];
    for (const n of [1, 3]) expect(play({ ...SAMPLES[stage], raid: true, findings: findings.slice(-n) }).phase).toBe('won');
  });

  // Gerçek taramada hangi bulguların geleceği bilinemez: her sayı ve her boss türü bitirilebilmeli.
  const kinds: Record<string, Creature[]> = {
    sovalye: ['kaplumbaga', 'kilit', 'zincir', 'hirsiz', 'sertifika'],
    kalkan: ['yilan', 'kurabiye', 'hayalet', 'hirsiz', 'papagan', 'truva'],
    kapi: ['yengec', 'fici', 'marti', 'korsan', 'ahtapot'],
    ulak: ['zarf', 'guvercin', 'pul', 'maskeli'],
    hazine: ['taklit', 'yarasa', 'orumcek', 'mumya', 'kostebek'],
    antikaci: ['disli', 'guguk', 'robot', 'fare'],
    tercuman: ['tablet', 'sfenks', 'cekirge', 'cin'],
    simyaci: ['balcik', 'sise', 'sinek', 'kazan', 'homunkulus'],
  };
  const cases = STAGE_IDS.flatMap((stage) => Array.from({ length: Math.max(12, CHECK_COUNT[stage]) + 1 }, (_, n) => [stage, n] as const));
  it.each(cases)('%s: %i bulgulu tarama bitirilebilir', (stage, n) => {
    const findings = Array.from({ length: n }, (_, i): Finding => ({
      ...sampleScan.findings[0], id: `f${i}`, creature: kinds[stage][(i + n) % kinds[stage].length], severity: i ? 'dusuk' : 'kritik',
    }));
    const g = play({ ...sampleScan, stage, findings });
    expect(g.phase).toBe('won');
    expect(new Set(g.found).size).toBe(n);
  });

  it('yalnızca Kapı Avcısı havada ikinci kez zıplar', () => {
    const peak = (stage: 'kapi' | 'sovalye') => {
      const g = new Game(SAMPLES[stage]);
      run(g, 2.4);
      let top = 0;
      for (let t = 0; t < 70; t++) {
        g.step({ ...NO_INPUT, jump: t < 20 || (t > 22 && t < 45) });
        top = Math.max(top, g.p.y);
      }
      return top;
    };
    expect(peak('sovalye')).toBeCloseTo(3, 0);
    expect(peak('kapi')).toBeGreaterThan(5);
  });

  it('yalnızca Ulak zıpla basılıyken süzülür', () => {
    const airtime = (stage: 'ulak' | 'sovalye') => {
      const g = new Game(SAMPLES[stage]);
      run(g, 2.4);
      let ticks = 0;
      do {
        g.step({ ...NO_INPUT, jump: true });
        ticks++;
      } while (!g.p.grounded);
      return ticks * STEP;
    };
    expect(airtime('sovalye')).toBeLessThan(0.8);
    expect(airtime('ulak')).toBeGreaterThan(1.05);
  });

  it('Antikacı’nın taraması yaratığı dondurur, atışı yok eder', () => {
    const g = new Game(SAMPLES.antikaci);
    run(g, 2.4);
    const e = g.enemies.find((x) => x.finding)!;
    e.hidden = false;
    g.enemies = [e];
    g.p.x = e.x - 5;
    g.shots.push({ x: g.p.x + 4, y: 2, vx: 0, vy: 0, gravity: 0, life: 9, look: 'dalga' });
    run(g, 0.6, { scan: true });
    expect(g.shots).toHaveLength(0);
    const at = e.x;
    run(g, 0.8);
    expect(e.x).toBe(at);
  });

  it('Tercüman uzağa vurur, dalga duvarda söner; Simyacı arkasına da vurur', () => {
    const hitAt = (stage: 'tercuman' | 'simyaci' | 'sovalye', dx: number) => {
      const g = new Game(SAMPLES[stage]);
      run(g, 2.4);
      const e = g.enemies.find((x) => x.finding)!;
      Object.assign(e, { hidden: false, stun: 99, floor: 0, y: 0, x: 3 + dx, x0: -9, x1: 99 });
      g.enemies = [e];
      g.vases = [];
      g.p.x = 3;
      run(g, 0.6, { attack: true });
      return e.hp < e.maxHp;
    };
    expect([hitAt('tercuman', 4), hitAt('sovalye', 4), hitAt('tercuman', 11)]).toEqual([true, false, false]);
    expect([hitAt('simyaci', -1.8), hitAt('sovalye', -1.8)]).toEqual([true, false]);
  });

  it('kalkan önden gelen atışı durdurur, şövalye durduramaz', () => {
    const hitsWith = (stage: 'kalkan' | 'sovalye') => {
      const g = new Game(SAMPLES[stage]);
      run(g, 2.4);
      g.enemies = [];
      g.p.x = g.level.arena.x0 + 1;
      g.shots.push({ x: g.p.x + 2, y: 0.8, vx: -9, vy: 0, gravity: 0, life: 1, look: 'muhur' });
      run(g, 0.5);
      return g.hitsTaken;
    };
    expect([hitsWith('kalkan'), hitsWith('sovalye')]).toEqual([0, 1]);
  });
});
