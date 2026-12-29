import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Color, DoubleSide, type Group, type InstancedMesh, type Mesh, MeshBasicMaterial, Object3D, RingGeometry, type Sprite, SpriteMaterial,
} from 'three';
import { ATTACK_TIME, type Enemy } from '../game/engine';
import { game, useStore } from '../game/store';
import { Hero, type Pose } from './Hero';
import { COIN, CRITTERS, SHOCK, SOUND, STAMP } from './models';
import { C } from './palette';
import { label } from './textures';
import { THEMES } from './themes';
import { flashMat, voxGeo, voxMat } from './voxel';

/** Yüzü hem yöne hem biraz kameraya dönük dursun. */
const FACE = 1.05;

function heroPose(): Pose {
  const p = game.p;
  const squash = p.landT < 0.12 ? 0.22 * (1 - p.landT / 0.12) : p.grounded ? 0 : -0.08;
  if (useStore.getState().splash) return { move: 'sevin', t: performance.now() / 1000, squash: 0, hop: 0.12 };
  if (game.phase === 'won') return { move: 'sevin', t: game.phaseT, squash: 0 };
  if (game.phase === 'down' || p.hurtT < 0.3) return { move: 'yarali', t: 0, squash: 0 };
  if (p.attackT < ATTACK_TIME) return { move: 'vur', t: p.attackT / ATTACK_TIME, squash };
  if (!p.grounded) return { move: 'hava', t: 0, squash };
  if (Math.abs(p.vx) > 0.8) return { move: 'kos', t: p.x, squash };
  return { move: 'dur', t: 0, squash };
}

const slashGeo = new RingGeometry(1, 2.1, 14, 1, -1.1, 2.4);
/** Simyacı'nın iki yanına sıçrayan iksiri. */
const splashGeo = new RingGeometry(1.2, 2.1, 9, 1);

export function Player() {
  const root = useRef<Group>(null!);
  const slash = useRef<Mesh>(null!);
  const { around } = game.skill;
  const mat = useMemo(() => new MeshBasicMaterial({ color: around ? '#c4f56a' : '#ffffff', transparent: true, side: DoubleSide }), [around]);
  useFrame(() => {
    const p = game.p;
    const splash = !!useStore.getState().splash;
    root.current.position.set(p.x, p.y, 0.3);
    const goal = splash ? p.dir * 0.35 : game.phase === 'won' ? 0 : p.dir * FACE;
    root.current.rotation.y += (goal - root.current.rotation.y) * 0.35;
    root.current.rotation.z = game.phase === 'down' ? Math.min(1.5, game.phaseT * 4) : 0;
    root.current.visible = splash || p.invuln <= 0 || game.phase !== 'play' || Math.floor(p.invuln * 14) % 2 === 0;
    const k = p.attackT / ATTACK_TIME;
    slash.current.visible = !splash && k > 0.15 && k < 0.95;
    slash.current.position.set(p.x + p.dir * 0.1, p.y + 0.9, 1);
    slash.current.scale.set(p.dir * (game.skill.reach / 2.3) * (around ? 0.4 + k : 1), around ? 0.3 + k * 0.3 : 1, 1);
    slash.current.rotation.z = around ? 0 : p.dir * (1.1 - k * 1.5);
    mat.opacity = 0.85 * (1 - k);
  });
  return (
    <>
      <group ref={root}><Hero id={game.scan.stage} pose={heroPose} /></group>
      <mesh ref={slash} geometry={around ? splashGeo : slashGeo} material={mat} />
    </>
  );
}

/** Boss olan her yaratık, modeli ne boyda olursa olsun aynı iriliğe gelir. */
function scaleOf(e: Enemy) {
  if (!e.boss) return e.kind === 'sertifika' ? 0.58 : 1;
  const geo = voxGeo(CRITTERS[e.kind].body);
  geo.computeBoundingBox();
  return Math.min(2.3, 2.8 / geo.boundingBox!.max.y);
}

function EnemyView({ e }: { e: Enemy }) {
  const root = useRef<Group>(null!);
  const jar = useRef<Mesh>(null!);
  const critter = useRef<Group>(null!);
  const body = useRef<Mesh>(null!);
  const feet = useRef<Mesh>(null!);
  const wingR = useRef<Group>(null!);
  const wingL = useRef<Group>(null!);
  const model = CRITTERS[e.kind];
  const size = scaleOf(e);

  useFrame(() => {
    const p = game.p;
    root.current.position.set(e.x, e.y, 0.3);
    jar.current.visible = e.hidden;
    critter.current.visible = !e.hidden;
    if (e.hidden) {
      // Yaklaşınca belli belirsiz titrer: dikkatli oyuncuya ipucu.
      const near = Math.abs(p.x - e.x) < 5 && Math.sin(e.t * 2.2) > 0.6;
      jar.current.rotation.z = near ? Math.sin(e.t * 50) * 0.08 : 0;
      return;
    }
    const boss = e.boss;
    const warn = e.state === 'hazir' || (e.state === 'zipla' && e.stateT < 0.4);
    const dizzy = e.stun > 0 || e.state === 'sersem';
    critter.current.rotation.y = e.dir * (boss ? 0.55 : FACE);
    critter.current.rotation.z = dizzy ? Math.sin(e.t * 14) * 0.12 : 0;
    critter.current.position.x = warn ? Math.sin(e.t * 70) * 0.08 : 0;
    const pulse = warn ? 0.16 : Math.sin(e.t * (boss ? 5 : 9)) * 0.05;
    critter.current.scale.set(size * (1 + pulse), size * (1 - pulse), size * (1 + pulse));
    body.current.material = e.flash > 0.08 ? flashMat : voxMat;
    feet.current.position.z = dizzy ? 0 : Math.sin(e.t * 14) * 0.08;
    if (model.wings) {
      const flap = Math.sin(e.t * 26) * 0.8;
      wingR.current.rotation.z = flap;
      wingL.current.rotation.z = -flap;
    }
  });

  return (
    <group ref={root}>
      <mesh ref={jar} geometry={voxGeo(THEMES[game.scan.stage].disguise)} material={voxMat} castShadow />
      <group ref={critter}>
        <mesh ref={body} geometry={voxGeo(model.body)} material={voxMat} castShadow />
        <mesh ref={feet} geometry={voxGeo(model.feet)} material={voxMat} castShadow />
        {model.wings && (
          <>
            <group ref={wingR} position={[0.12, 0.55, 0]}><mesh geometry={voxGeo(model.wings)} material={voxMat} /></group>
            <group ref={wingL} position={[-0.12, 0.55, 0]}><mesh geometry={voxGeo(model.wings)} material={voxMat} position={[-1, 0, 0]} /></group>
          </>
        )}
      </group>
    </group>
  );
}

export function Enemies() {
  const [list, setList] = useState(game.enemies);
  useFrame(() => {
    // Dizi her adımda yenilenir; React yalnızca sayı değişince çizer.
    if (game.enemies.length !== list.length) setList(game.enemies);
  });
  return list.map((e) => <EnemyView key={e.id} e={e} />);
}

/** Bulgu ekranında şövalyenin yanında sersemlemiş duran yakalanan açık. */
export function Captive() {
  const finding = useStore((s) => s.splash);
  const root = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!root.current) return;
    const t = clock.elapsedTime;
    const { p } = game;
    root.current.position.set(p.x + p.dir * 2.3, p.y, 0.3);
    root.current.rotation.set(0, -p.dir * 0.4 + Math.sin(t * 2) * 0.2, Math.sin(t * 9) * 0.1);
  });
  if (!finding) return null;
  const model = CRITTERS[finding.creature];
  return (
    <group ref={root} scale={finding.creature === 'sertifika' ? 0.85 : 1.15}>
      <mesh geometry={voxGeo(model.body)} material={voxMat} castShadow />
      <mesh geometry={voxGeo(model.feet)} material={voxMat} castShadow />
    </group>
  );
}

const dummy = new Object3D();
const tint = new Color();

export function Props() {
  const vases = useRef<InstancedMesh>(null!);
  const coins = useRef<InstancedMesh>(null!);
  const stamps = useRef<InstancedMesh>(null!);
  const shocks = useRef<InstancedMesh>(null!);
  const waves = useRef<InstancedMesh>(null!);
  const bits = useRef<InstancedMesh>(null!);
  const bitMat = useMemo(() => new MeshBasicMaterial(), []);

  useEffect(() => {
    bits.current.setColorAt(0, tint.set('#fff'));
  }, []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const put = (mesh: InstancedMesh, i: number, x: number, y: number, z: number, scale: number, ry = 0, rz = 0) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, ry, rz);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    };
    game.vases.forEach((v, i) => put(vases.current, i, v.x, v.y, 0.3, v.broken ? 0 : 1));
    game.coins.forEach((c, i) => put(coins.current, i, c.x, c.y + Math.sin(t * 3 + c.x) * 0.08, 0.3, c.taken ? 0 : 1, t * 3 + c.x * 0.4));
    let a = 0;
    let b = 0;
    for (const s of game.shots) {
      if (s.look === 'muhur') put(stamps.current, a++, s.x, s.y + 0.4, 0.4, 1, 0, t * 9);
      else put(shocks.current, b++, s.x, 0, 0.3, 0.8 + Math.sin(t * 40) * 0.2);
    }
    stamps.current.count = a;
    shocks.current.count = b;
    game.bolts.forEach((s, i) => put(waves.current, i, s.x, s.y + 0.3, 0.5, 0.75 + (Math.floor(t * 20) % 2) * 0.15, s.dir > 0 ? 0 : Math.PI));
    waves.current.count = game.bolts.length;
    game.particles.forEach((q, i) => {
      put(bits.current, i, q.x, q.y, q.z, q.size * Math.min(1, (q.life / q.max) * 2), q.life * 9, q.life * 7);
      bits.current.setColorAt(i, tint.set(q.color));
    });
    bits.current.count = game.particles.length;
    for (const m of [vases, coins, stamps, shocks, waves, bits]) m.current.instanceMatrix.needsUpdate = true;
    if (bits.current.instanceColor) bits.current.instanceColor.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={vases} args={[voxGeo(THEMES[game.scan.stage].disguise), voxMat, Math.max(1, game.vases.length)]} castShadow frustumCulled={false} />
      <instancedMesh ref={coins} args={[voxGeo(COIN), voxMat, game.coins.length]} frustumCulled={false} />
      <instancedMesh ref={stamps} args={[voxGeo(STAMP), voxMat, 16]} castShadow frustumCulled={false} />
      <instancedMesh ref={shocks} args={[voxGeo(SHOCK), voxMat, 8]} frustumCulled={false} />
      <instancedMesh ref={waves} args={[voxGeo(SOUND), voxMat, 4]} frustumCulled={false} />
      <instancedMesh ref={bits} args={[undefined, bitMat, 260]} frustumCulled={false}><boxGeometry args={[1, 1, 1]} /></instancedMesh>
    </>
  );
}

const ringGeo = new RingGeometry(0.93, 1, 40);
const discGeo = new RingGeometry(0, 1, 40);

export function ScanWave() {
  const root = useRef<Group>(null!);
  const ring = useMemo(() => new MeshBasicMaterial({ color: C.white, transparent: true, depthTest: false }), []);
  const disc = useMemo(() => new MeshBasicMaterial({ color: C.turq, transparent: true, depthTest: false }), []);
  useFrame(() => {
    const { t, x, y } = game.scanWave;
    root.current.visible = t < 0.6;
    root.current.position.set(x, y, 1.4);
    root.current.scale.setScalar(Math.max(0.01, (Math.min(t, 0.5) / 0.5) * game.skill.scan));
    ring.opacity = 1 - t / 0.65;
    disc.opacity = 0.35 * (1 - t / 0.6);
  });
  return (
    <group ref={root}>
      <mesh geometry={discGeo} material={disc} renderOrder={5} />
      <mesh geometry={ringGeo} material={ring} renderOrder={6} />
    </group>
  );
}

const POOL = 8;
export function Popups() {
  const refs = useRef<(Sprite | null)[]>([]);
  const mats = useMemo(() => Array.from({ length: POOL }, () => new SpriteMaterial({ transparent: true, depthTest: false })), []);
  useFrame(() => {
    for (let i = 0; i < POOL; i++) {
      const s = refs.current[i];
      const q = game.popups[game.popups.length - 1 - i];
      if (!s) continue;
      s.visible = !!q;
      if (!q) continue;
      const { map, ratio } = label(q.text);
      if (mats[i].map !== map) {
        mats[i].map = map;
        mats[i].needsUpdate = true;
      }
      const pop = Math.min(1, q.t * 8);
      s.scale.set(ratio * 1.3 * pop, 1.3 * pop, 1);
      s.position.set(q.x, q.y + q.t * 1.6, 2);
    }
  });
  return mats.map((m, i) => <sprite key={i} ref={(s) => { refs.current[i] = s; }} material={m} renderOrder={10} visible={false} />);
}
