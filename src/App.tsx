import { Canvas } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { BasicShadowMap } from 'three';
import { sound } from './game/audio';
import { handleKey, releaseAll } from './game/input';
import { game, raidsOf, useStore, type Screen } from './game/store';
import { CHARACTERS } from './data/characters';
import { loadWatches } from './game/scanApi';
import { themeOf } from './scene/themes';
import { Lobby } from './scene/Lobby';
import { Stage } from './scene/Stage';
import { Hud } from './ui/Hud';
import { Continue, GameOver, Pause, Report, Select, Title } from './ui/Screens';
import { FindingSplash } from './ui/FindingSplash';
import { Target } from './ui/Target';
import { WatchTower } from './ui/Watch';

/** Sahne bu yükseklikte çizilip büyütülür: piksel görüntüsü buradan gelir. */
const PIXEL_HEIGHT = 380;
const useDpr = () => {
  const read = () => Math.min(1, PIXEL_HEIGHT / window.innerHeight);
  const [dpr, setDpr] = useState(read);
  useEffect(() => {
    const on = () => setDpr(read());
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);
  return dpr;
};

/** Menülerde Enter'ın yaptığı iş. */
function confirm(screen: Screen) {
  const s = useStore.getState();
  sound.play('start');
  const [raid] = raidsOf(s.watches);
  if (screen === 'title') raid ? s.enter(raid) : s.go('select');
  else if (screen === 'select') s.go('target');
  else if (screen === 'pause') s.go('play');
  else if (screen === 'continue') s.useCredit();
  else if (screen === 'gameover') s.go('title');
  else if (screen === 'report') s.startRun();
}

function useKeyboard() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      sound.unlock();
      const s = useStore.getState();
      if (s.screen === 'target' || s.screen === 'nobet') {
        // Bu ekranlarda yazı yazılır; harfler kısayol sayılmaz.
        if (e.code === 'Escape') s.go(s.screen === 'nobet' ? 'title' : 'select');
        return;
      }
      if (e.code === 'KeyM' && !e.repeat) return s.toggleMute();
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (s.screen === 'play' && !s.splash) s.go('pause');
        else if (s.screen === 'pause') s.go('play');
        else if (s.screen === 'select') s.go('title');
        return;
      }
      if (s.screen === 'play') {
        // Bulgu ekranı kendi tuşlarını dinler.
        if (s.splash) return;
        if (handleKey(e, true)) e.preventDefault();
        return;
      }
      if (s.screen === 'select' && ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) {
        const at = CHARACTERS.findIndex((c) => c.id === s.hero) + (e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : 1);
        return s.pick(CHARACTERS[(at + CHARACTERS.length) % CHARACTERS.length].id);
      }
      const onButton = document.activeElement instanceof HTMLButtonElement;
      if (!e.repeat && (e.code === 'Enter' || (e.code === 'Space' && s.screen !== 'report')) && !onButton) {
        e.preventDefault();
        confirm(s.screen);
      }
    };
    const up = (e: KeyboardEvent) => handleKey(e, false);
    const blur = () => {
      releaseAll();
      const s = useStore.getState();
      if (s.screen === 'play' && !s.splash) s.go('pause');
    };
    const tap = () => sound.unlock();
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    addEventListener('pointerdown', tap);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', blur);
      removeEventListener('pointerdown', tap);
    };
  }, []);
}

/** Motor açıksa nöbet sonuçlarını belli aralıklarla alır. */
function useWatches() {
  // Nöbet kulesindeyken sonuçlar tarama sürerken de görünsün.
  const near = useStore((s) => s.screen === 'nobet');
  useEffect(() => {
    let alive = true;
    let timer = 0;
    const look = async () => {
      const list = await loadWatches();
      if (!alive) return;
      if (list) useStore.getState().setWatches(list);
      // Sayfa motorsuz açıldıysa sormaya devam etmenin anlamı yok.
      if (list || useStore.getState().watches) timer = window.setTimeout(look, near ? 2500 : 20_000);
    };
    void look();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [near]);
}

export function App() {
  const screen = useStore((s) => s.screen);
  const runId = useStore((s) => s.runId);
  const played = useStore((s) => s.played);
  const scan = useStore((s) => s.scan);
  const siege = useStore((s) => raidsOf(s.watches).length > 0);
  const splash = useStore((s) => s.splash);
  const dpr = useDpr();
  useKeyboard();
  useWatches();
  useEffect(() => {
    releaseAll();
    if (screen === 'pause') sound.mood('quiet');
    if (screen === 'play') sound.mood(game.bossOn ? 'boss' : 'normal');
    if (screen === 'title') {
      sound.track('sovalye');
      sound.mood('normal');
    }
  }, [screen]);

  const lobby = screen === 'title' || screen === 'select' || screen === 'target' || screen === 'nobet' || (screen === 'report' && !played);
  const theme = themeOf(lobby ? { stage: 'sovalye', raid: siege } : scan);
  const go = () => confirm(screen);
  return (
    <main>
      <Canvas dpr={dpr} shadows={{ type: BasicShadowMap }} gl={{ antialias: false }} flat>
        <color attach="background" args={[theme.sky]} />
        {!lobby && <fog attach="fog" args={[theme.fog, 34, 78]} />}
        <hemisphereLight args={theme.ambient} />
        {lobby ? <Lobby /> : <Stage key={runId} />}
      </Canvas>
      {!lobby && screen !== 'report' && <Hud />}
      {splash && screen === 'play' && <FindingSplash finding={splash} />}
      {screen === 'title' && <Title onGo={go} />}
      {screen === 'select' && <Select onGo={go} />}
      {screen === 'target' && <Target />}
      {screen === 'nobet' && <WatchTower />}
      {screen === 'pause' && <Pause onGo={go} />}
      {screen === 'continue' && <Continue onGo={go} />}
      {screen === 'gameover' && <GameOver onGo={go} />}
      {screen === 'report' && <Report onGo={go} />}
    </main>
  );
}
