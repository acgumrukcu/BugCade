import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { type DirectionalLight, MathUtils, Object3D, type PerspectiveCamera } from 'three';
import { sound } from '../game/audio';
import { releaseAll, sampleInput } from '../game/input';
import { game, useStore, type Hud } from '../game/store';
import { Captive, Enemies, Player, Popups, Props, ScanWave } from './Actors';
import { Embers } from './Embers';
import { themeOf } from './themes';
import { World } from './World';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Oyunu ilerletir, olayları sese ve arayüze dağıtır. */
function Loop() {
  const lastHud = useRef('');
  useFrame((_, dt) => {
    const s = useStore.getState();
    const input = sampleInput();
    // Bulgu ekranında oyun donar; bölüm sonu sevinci arkada sürer.
    if (s.screen === 'play' && !s.splash) game.advance(dt, input);
    else if (s.splash) game.settle(Math.min(dt, 0.05));

    for (const ev of game.events) {
      if (ev.type === 'sfx') sound.play(ev.name);
      else if (ev.type === 'found') {
        releaseAll();
        sound.play('found');
        s.setSplash(ev.finding);
      } else if (ev.type === 'bossWarning') {
        sound.play('warn');
        sound.mood('boss');
        s.setBanner('boss');
      } else if (ev.type === 'down') s.go(s.credits > 0 ? 'continue' : 'gameover');
      else {
        sound.play('win');
        sound.mood('normal');
        s.finish();
      }
    }
    game.events = [];

    const sig = game.signal();
    const hud: Hud = {
      hp: game.p.hp,
      score: game.score,
      multiplier: game.multiplier,
      signal: sig.level,
      signalDir: sig.dir,
      searching: game.hiddenLeft > 0,
      bossHp: game.boss && game.bossIntro <= 0 ? game.boss.hp / game.boss.maxHp : 0,
      hint: game.hint,
    };
    const key = JSON.stringify(hud);
    if (key !== lastHud.current) {
      lastHud.current = key;
      s.setHud(hud);
    }
  });
  return null;
}

function CameraRig() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const aspect = useThree((s) => s.size.width / s.size.height);
  const light = useRef<DirectionalLight>(null!);
  const target = useMemo(() => new Object3D(), []);
  const pos = useRef({ x: game.p.x + 2, y: 4, z: 30 });

  useEffect(() => {
    camera.fov = 32;
    camera.updateProjectionMatrix();
    camera.rotation.set(-0.09, 0, 0);
  }, [camera]);

  const theme = themeOf(game.scan);

  useFrame((_, dt) => {
    const p = game.p;
    const { arena } = game.level;
    const close = !!useStore.getState().splash || game.phase === 'won';
    // Dar ekranda yatay görüş kaybolmasın diye kamera uzaklaşır.
    const far = 21 * MathUtils.clamp(1.5 / aspect, 1, 1.7);
    const half = Math.tan((16 * Math.PI) / 180) * far * aspect;
    let x = p.x + p.dir * 1.8;
    if (game.bossOn && !close) x = MathUtils.clamp(x, arena.x0 + half - 3, Math.max(arena.x0 + half - 3, arena.x1 - half + 3));
    x = Math.max(x, half - 5);
    const goal = close ? { x: p.x + (game.phase === 'won' && !useStore.getState().splash ? 0 : p.dir), y: p.y + 2, z: 12 * MathUtils.clamp(1.2 / aspect, 1, 1.7) } : { x, y: Math.max(p.y, 0) * 0.7 + 4.8, z: far };
    const c = pos.current;
    c.x = MathUtils.damp(c.x, goal.x, 5, dt);
    c.y = MathUtils.damp(c.y, goal.y, 4, dt);
    c.z = MathUtils.damp(c.z, goal.z, close ? 7 : 3, dt);
    const amp = calm ? 0 : game.shake ** 2 * 0.6;
    camera.position.set(c.x + (Math.random() - 0.5) * amp, c.y + (Math.random() - 0.5) * amp, c.z);
    target.position.set(c.x, 0, 0);
    light.current.position.set(c.x - 8, 16, 12);
  });
  return (
    <>
      <primitive object={target} />
      <directionalLight
        ref={light} target={target} intensity={theme.sun[1]} color={theme.sun[0]} castShadow
        shadow-mapSize={[1024, 1024]} shadow-camera-left={-20} shadow-camera-right={20}
        shadow-camera-top={16} shadow-camera-bottom={-12} shadow-camera-far={50} shadow-normalBias={0.05}
      />
    </>
  );
}

export function Stage() {
  return (
    <>
      <Loop />
      <CameraRig />
      <World />
      {game.scan.raid && <Embers />}
      <Player />
      <Enemies />
      <Captive />
      <Props />
      <ScanWave />
      <Popups />
    </>
  );
}
