import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useMemo, useRef } from 'react';
import { type Group, MathUtils, MeshLambertMaterial, type PerspectiveCamera, RepeatWrapping } from 'three';
import { CHARACTERS, type Character } from '../data/characters';
import { raidsOf, useStore } from '../game/store';
import type { Creature } from '../data/scan';
import { Embers } from './Embers';
import { themeOf } from './themes';
import { Hero, type Pose } from './Hero';
import { CLOUD, CRITTERS, CYPRESS, letterVox, TOWER, TULIP, WALL } from './models';
import { C } from './palette';
import { tileBlue, tileWhite } from './textures';
import { tinted, voxGeo, voxMat, type Vox } from './voxel';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const WORD = [...'BUGCADE'].map((ch, i) => letterVox(ch, i < 3 ? C.coral : C.gold, C.navy));
const PLINTH: Vox[] = [[0, 0.5, 0, 18.6, 1, 2, C.cobalt], [0, 1.1, 0, 19, 0.2, 2.3, C.white]];
const PEDESTAL: Vox[] = [[0, -0.2, 0, 2.2, 0.4, 2.2, C.white], [0, -0.55, 0, 1.8, 0.4, 1.8, C.cobalt], [0, 0.01, 0, 2.3, 0.08, 2.3, C.gold]];

function Logo() {
  const letters = useRef<(Group | null)[]>([]);
  useEffect(() => {
    if (calm) return;
    const tween = gsap.from(letters.current.map((g) => g!.position), { y: 14, duration: 0.7, ease: 'bounce.out', stagger: 0.09 });
    return () => { tween.revert(); };
  }, []);
  return <><mesh geometry={voxGeo(PLINTH)} material={voxMat} castShadow receiveShadow />{WORD.map((v, i) => (
    <group key={i} ref={(g) => { letters.current[i] = g; }} position={[(i - 3) * 2.5, 1.2, 0]}>
      <mesh geometry={voxGeo(v)} material={voxMat} castShadow receiveShadow />
    </group>
  ))}</>;
}

/** Yazının önünde böcek ve onu kovalayan şövalye. */
function Chase() {
  const bug = useRef<Group>(null!);
  const knight = useRef<Group>(null!);
  const x = useRef(0);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * (calm ? 0 : 0.42);
    const at = Math.sin(t) * 7.4;
    const dir = Math.cos(t) >= 0 ? 1 : -1;
    bug.current.position.set(Math.sin(t + 0.42) * 7.4, 0, 2.4);
    bug.current.rotation.y = Math.cos(t + 0.42) >= 0 ? 1.1 : -1.1;
    knight.current.position.set(at, 0, 2.4);
    knight.current.rotation.y += (dir * 1.05 - knight.current.rotation.y) * 0.15;
    x.current = at;
  });
  const pose = (): Pose => ({ move: calm ? 'dur' : 'kos', t: x.current, squash: 0 });
  return (
    <>
      <group ref={knight}><Hero id="sovalye" pose={pose} /></group>
      <group ref={bug}>
        <mesh geometry={voxGeo(CRITTERS.bocek.body)} material={voxMat} castShadow />
        <mesh geometry={voxGeo(CRITTERS.bocek.feet)} material={voxMat} castShadow />
      </group>
    </>
  );
}

/** Nöbetin bulduğu yaratıklar harflere yüklenir, şövalye önlerini keser. */
function Siege({ kinds }: { kinds: Creature[] }) {
  const mob = useRef<(Group | null)[]>([]);
  useFrame(({ clock }) => {
    const t = calm ? 0 : clock.elapsedTime;
    mob.current.forEach((g, i) => {
      if (!g) return;
      const rush = Math.max(0, Math.sin(t * 1.6 + i * 1.9));
      g.position.set(1.2 + i * 2.1 - rush * 1.3, Math.abs(Math.sin(t * 7 + i)) * 0.35, 2.4 + (i % 2) * 0.9);
      g.rotation.y = -1;
    });
  });
  const pose = (): Pose => ({ move: calm ? 'dur' : 'vur', t: (performance.now() / 650) % 1, squash: 0 });
  return (
    <>
      <group position={[-1.6, 0, 2.6]} rotation={[0, 1, 0]} scale={1.2}><Hero id="sovalye" pose={pose} /></group>
      {kinds.map((k, i) => (
        <group key={i} ref={(g) => { mob.current[i] = g; }} scale={k === 'sertifika' ? 0.7 : 1.2}>
          <mesh geometry={voxGeo(CRITTERS[k].body)} material={voxMat} castShadow />
          <mesh geometry={voxGeo(CRITTERS[k].feet)} material={voxMat} castShadow />
        </group>
      ))}
    </>
  );
}

/** Seçili karakter öne çıkar, sevinir ve büyür. */
function Pedestal({ c, i }: { c: Character; i: number }) {
  const root = useRef<Group>(null!);
  const at = useStore((s) => CHARACTERS.findIndex((x) => x.id === s.hero));
  const n = CHARACTERS.length;
  // Seçili avcı ortadadır, diğerleri iki yanında halka gibi döner.
  const off = ((i - at + n + n / 2) % n) - n / 2;
  const picked = off === 0;
  const since = useRef(0);
  useEffect(() => { since.current = performance.now(); }, [picked]);
  useFrame((_, dt) => {
    const g = root.current;
    const to = picked ? { y: 1.1, z: 2.2, s: 1.32 } : { y: 0.7, z: -0.4, s: 1.05 };
    const x = off * 4.2;
    // Halkanın bir ucundan öbürüne geçen avcı ekranı boydan boya kaymaz.
    if (Math.abs(g.position.x - x) > 9) g.position.x = x;
    g.position.set(MathUtils.damp(g.position.x, x, 9, dt), MathUtils.damp(g.position.y, to.y, 10, dt), MathUtils.damp(g.position.z, to.z, 10, dt));
    g.scale.setScalar(MathUtils.damp(g.scale.x, to.s, 10, dt));
  });
  const pose = (): Pose => {
    const t = (performance.now() - since.current) / 1000;
    return { move: picked && !calm && t < 0.9 ? 'sevin' : 'dur', t, squash: 0 };
  };
  return (
    <group ref={root} position={[off * 4.2, 0.7, 0]} onClick={() => useStore.getState().pick(c.id)}>
      <mesh geometry={voxGeo(PEDESTAL)} material={voxMat} castShadow receiveShadow />
      <group position={[0, 0.05, 0]} rotation={[0, Math.max(-1, Math.min(1, -off)) * 0.35, 0]}><Hero id={c.id} pose={pose} /></group>
    </group>
  );
}

/** Başlık ve karakter seçimi aynı avluyu paylaşır. */
export function Lobby() {
  const select = useStore((s) => s.screen !== 'title' && s.screen !== 'nobet');
  const watches = useStore((s) => s.watches);
  const horde = useMemo(() => raidsOf(watches).flatMap((r) => r.findings.map((f) => f.creature)).slice(0, 4), [watches]);
  const { far, cloud } = themeOf({ stage: 'sovalye', raid: horde.length > 0 });
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const aspect = useThree((s) => s.size.width / s.size.height);
  const floorMat = useMemo(() => {
    const map = tileWhite.clone();
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(40, 12);
    return new MeshLambertMaterial({ map });
  }, []);
  const wallMat = useMemo(() => {
    const map = tileBlue.clone();
    map.repeat.set(40, 0.8);
    return new MeshLambertMaterial({ map });
  }, []);

  useEffect(() => {
    camera.fov = 32;
    camera.updateProjectionMatrix();
    camera.position.set(0, 4.6, 24);
  }, [camera]);
  useFrame(({ clock }, dt) => {
    const wide = MathUtils.clamp(1.55 / aspect, 1, 3.2);
    const sway = calm ? 0 : Math.sin(clock.elapsedTime * 0.3) * 1.2;
    const goal = select ? [0, 3.4, 16.5 * Math.min(wide, 1.7)] : [sway, 3.6, 21.5 * wide];
    camera.position.x = MathUtils.damp(camera.position.x, goal[0], 4, dt);
    camera.position.y = MathUtils.damp(camera.position.y, goal[1], 4, dt);
    camera.position.z = MathUtils.damp(camera.position.z, goal[2], 4, dt);
    camera.lookAt(0, select ? (aspect < 1 ? -2.3 : 1) : 1.6, 0);
  });

  return (
    <>
      <directionalLight
        position={[-8, 14, 14]} intensity={2.4} color="#fff4dc" castShadow shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-16} shadow-camera-right={16} shadow-camera-top={14} shadow-camera-bottom={-10} shadow-normalBias={0.05}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 2]} material={floorMat} receiveShadow><planeGeometry args={[80, 24]} /></mesh>
      <mesh position={[0, -0.02, -6]} material={wallMat}><boxGeometry args={[80, 1.6, 1]} /></mesh>
      {[-14, -9.5, 9.5, 14, -19, 19].map((x) => <mesh key={x} geometry={voxGeo(CYPRESS)} material={voxMat} position={[x, 0, -3]} scale={1.5} castShadow />)}
      {[-11, -8, 8, 11, -12.4, 12.4].map((x) => <mesh key={x} geometry={voxGeo(TULIP)} material={voxMat} position={[x, 0, 3.4]} castShadow />)}
      {[-24, -8, 8, 24].map((x) => <mesh key={x} geometry={voxGeo(WALL)} material={tinted(far)} position={[x, 0, -14]} />)}
      {[-17, 1, 19].map((x) => <mesh key={x} geometry={voxGeo(TOWER)} material={tinted(far)} position={[x, 0, -19]} />)}
      {[-18, -4, 13, 25].map((x, i) => <mesh key={x} geometry={voxGeo(CLOUD)} material={tinted(cloud)} position={[x, 13 + (i % 2) * 4, -30]} scale={1.4} />)}
      {select ? CHARACTERS.map((c, i) => <Pedestal key={c.id} c={c} i={i} />) : <><Logo />{horde.length ? <><Siege kinds={horde} /><Embers /></> : <Chase />}</>}
    </>
  );
}
