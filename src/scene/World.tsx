import { useFrame } from '@react-three/fiber';
import { memo, useMemo, useRef } from 'react';
import { BoxGeometry, type Group, type Material, MeshLambertMaterial } from 'three';
import type { Level, Solid } from '../game/levels';
import { game } from '../game/store';
import { C } from './palette';
import { themeOf, type Theme } from './themes';
import { tinted, voxGeo, voxMat, type Vox } from './voxel';

const DEPTH = 4;

/** Çini deseni kutunun boyuna göre uzamasın diye UV'ler dünya ölçüsüne çevrilir. */
function tiledBox(w: number, h: number, d: number) {
  const g = new BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = sizes[Math.floor(i / 4)];
    uv.setXY(i, (uv.getX(i) * u) / 2, (uv.getY(i) * v) / 2);
  }
  return g;
}

interface Mats { ground: Material; block: Material; trim: Material }

function Block({ s, mats }: { s: Solid; mats: Mats }) {
  const depth = s.look === 'platform' ? 2.6 : DEPTH;
  const geo = useMemo(() => tiledBox(s.w, s.h, depth), [s, depth]);
  return (
    <group position={[s.x + s.w / 2, s.y + s.h / 2, 0]}>
      <mesh geometry={geo} material={s.look === 'zemin' ? mats.ground : mats.block} receiveShadow castShadow={s.look !== 'zemin'} />
      <mesh position={[0, s.h / 2 - 0.08, 0]} material={mats.trim} receiveShadow>
        <boxGeometry args={[s.w + 0.12, 0.2, depth + 0.16]} />
      </mesh>
    </group>
  );
}

const GATE: Vox[] = [
  ...[-1.5, -0.75, 0, 0.75, 1.5].map((z): Vox => [0, 3.5, z, 0.3, 7, 0.24, C.steelDark]),
  ...[1, 3, 5].map((y): Vox => [0, y, 0, 0.36, 0.24, 3.6, C.gold]),
  [0, 3, 1.9, 0.5, 1.1, 0.3, C.coral],
];
const arch = (color: string): Vox[] => [
  [0, 10.6, 0, 1.6, 7.2, 4.2, color],
  [0, 7.1, 0, 1.8, 0.4, 4.4, C.gold],
  [0, 3.6, -2.4, 1.6, 7.2, 0.8, color],
];

/** Deterministik serpiştirme: her açılışta aynı manzara. */
const rnd = (i: number) => Math.abs(Math.sin(i * 127.1) * 43758.5) % 1;
const row = (every: number) => Array.from({ length: Math.ceil(200 / every) }, (_, i) => i);

function Decor({ parts, position, scale = 1, material = voxMat }: { parts: Vox[]; position: [number, number, number]; scale?: number; material?: Material }) {
  return <mesh geometry={voxGeo(parts)} material={material} position={position} scale={scale} />;
}

const Scenery = memo(({ level, theme }: { level: Level; theme: Theme }) => {
  const mats = useMemo(() => ({
    ground: new MeshLambertMaterial({ map: theme.ground }),
    block: new MeshLambertMaterial({ map: theme.block }),
    trim: new MeshLambertMaterial({ color: theme.trim }),
  }), [theme]);
  const archParts = useMemo(() => arch(theme.arch), [theme]);
  const onGround = (x: number) => level.solids.some((s) => s.look === 'zemin' && x > s.x + 1 && x < s.x + s.w - 1)
    && !level.solids.some((s) => s.look === 'blok' && x > s.x - 0.8 && x < s.x + s.w + 0.8);
  const trees = row(4.9).map((i) => ({ x: i * 4.9 + rnd(i) * 3, s: 0.9 + rnd(i + 50) * 0.6 })).filter((t) => onGround(t.x));
  const flowers = row(2).map((i) => i * 2 + rnd(i + 9) * 1.6).filter(onGround);
  const far = tinted(theme.far);
  return (
    <>
      {level.solids.map((s, i) => <Block key={i} s={s} mats={mats} />)}
      {trees.map((t, i) => <Decor key={i} parts={theme.tree} position={[t.x, 0, -1.5]} scale={t.s * 0.8} />)}
      {flowers.map((x, i) => <Decor key={i} parts={theme.flower} position={[x, 0.02, i % 3 ? -1.1 : 1.7]} scale={0.7 + rnd(i) * 0.3} />)}
      {row(theme.near.every).map((i) => <Decor key={i} parts={theme.near.parts} material={far} position={[i * theme.near.every - 8, theme.near.y, -16]} />)}
      {row(theme.tall.every).map((i) => (
        <Decor key={i} parts={theme.tall.parts} material={far} position={[i * theme.tall.every - 4, theme.tall.y, -20 - rnd(i) * 8]} scale={0.9 + rnd(i + 3) * 0.5} />
      ))}
      <mesh position={[66, -5, 0]}><boxGeometry args={[240, 1, 60]} /><meshLambertMaterial color={theme.water} /></mesh>
      <Decor parts={archParts} position={[level.gateX + 0.5, 0, 0]} />
    </>
  );
});

export function World() {
  const gate = useRef<Group>(null!);
  const clouds = useRef<Group>(null!);
  const { level } = game;
  const theme = themeOf(game.scan);
  useFrame(({ clock }) => {
    gate.current.position.y = game.gateY;
    clouds.current.position.x = Math.sin(clock.elapsedTime * 0.03) * 12;
  });
  return (
    <>
      <Scenery level={level} theme={theme} />
      <group ref={gate} position={[level.gateX + 0.5, 0, 0]}><mesh geometry={voxGeo(GATE)} material={voxMat} castShadow /></group>
      <group ref={clouds}>
        {row(14).map((i) => <Decor key={i} parts={theme.above} material={tinted(theme.cloud)} position={[i * 14 - 20, 11 + rnd(i) * 9, -34]} scale={1 + rnd(i + 7)} />)}
      </group>
    </>
  );
}
