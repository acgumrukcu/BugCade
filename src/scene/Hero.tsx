import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, Material } from 'three';
import type { CharacterId } from '../data/characters';
import { HEROES } from './models';
import { voxGeo, voxMat } from './voxel';

export interface Pose {
  move: 'dur' | 'kos' | 'hava' | 'vur' | 'yarali' | 'sevin';
  /** Harekete göre ilerleme: koşuda yol, vuruşta 0-1. */
  t: number;
  squash: number;
  /** Sevinirken zıplama yüksekliği. */
  hop?: number;
}

export function Hero({ id, pose, material = voxMat }: { id: CharacterId; pose: () => Pose; material?: Material }) {
  const model = HEROES[id];
  const root = useRef<Group>(null!);
  const head = useRef<Group>(null!);
  const armR = useRef<Group>(null!);
  const armL = useRef<Group>(null!);
  const legR = useRef<Group>(null!);
  const legL = useRef<Group>(null!);

  useFrame(({ clock }) => {
    const { move, t, squash, hop = 0.5 } = pose();
    const breathe = Math.sin(clock.elapsedTime * 3);
    let [ar, al, lr, ll, lean, bob, tilt] = [-0.5 + breathe * 0.05, -0.15, 0, 0, 0, breathe * 0.02, 0];
    if (move === 'kos') {
      const s = Math.sin(t * 1.5);
      [ar, al, lr, ll] = [-0.6 - s * 0.6, s * 0.7, s * 1, -s * 1];
      lean = 0.18;
      bob = Math.abs(Math.cos(t * 1.5)) * 0.12;
    } else if (move === 'hava') {
      [ar, al, lr, ll, lean] = [-1.5, -1, -0.8, 0.5, 0.08];
    } else if (move === 'vur') {
      const k = 1 - (1 - t) ** 3;
      ar = -2.9 + k * 3.1;
      [al, lr, ll, lean] = [0.7, -0.5, 0.5, 0.1 + k * 0.25];
    } else if (move === 'yarali') {
      [ar, al, lr, ll, lean, tilt] = [-2.2, -2.2, -0.6, 0.3, -0.5, 0.2];
    } else if (move === 'sevin') {
      bob = Math.abs(Math.sin(t * 6)) * hop;
      [ar, al] = [-2.9 + Math.sin(t * 12) * 0.15, -2.6];
    }
    armR.current.rotation.x = ar;
    armL.current.rotation.x = al;
    legR.current.rotation.x = lr;
    legL.current.rotation.x = ll;
    root.current.rotation.x = lean;
    root.current.position.y = bob;
    root.current.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
    head.current.rotation.z = tilt;
  });

  const part = (key: 'body' | 'head' | 'armR' | 'armL' | 'leg') => (
    <mesh geometry={voxGeo(model[key])} material={material} castShadow />
  );
  return (
    <group ref={root}>
      <group ref={legR} position={[-0.2, 0.5, 0]}>{part('leg')}</group>
      <group ref={legL} position={[0.2, 0.5, 0]}>{part('leg')}</group>
      <group position={[0, 0.5, 0]}>{part('body')}</group>
      <group ref={head} position={[0, 1.12, 0]}>{part('head')}</group>
      <group ref={armR} position={[-0.52, 0.98, 0]}>{part('armR')}</group>
      <group ref={armL} position={[0.52, 0.98, 0]}>{part('armL')}</group>
    </group>
  );
}
