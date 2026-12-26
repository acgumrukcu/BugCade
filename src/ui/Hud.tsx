import gsap from 'gsap';
import { useEffect, useRef, type PointerEvent } from 'react';
import { characterOf } from '../data/characters';
import { bossOf } from '../data/scan';
import { MAX_HP, SKILLS, type Input } from '../game/engine';
import { press, TOUCH } from '../game/input';
import { useStore } from '../game/store';

const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];

function Heart({ full }: { full: boolean }) {
  return (
    <svg viewBox="-1 -1 9 8" className="heart" shapeRendering="crispEdges" aria-hidden>
      {HEART.flatMap((row, y) => [...row].map((c, x) => c === '#' && (
        <rect key={`o${x}-${y}`} x={x - 1} y={y - 1} width="3" height="3" fill="#12265e" />
      )))}
      {HEART.flatMap((row, y) => [...row].map((c, x) => c === '#' && (
        <rect key={`${x}-${y}`} x={x} y={y} width="1.02" height="1.02" fill={full ? '#d93a2b' : '#4a62a8'} />
      )))}
      {full && <rect x="1" y="1" width="1" height="1" fill="#fff" />}
    </svg>
  );
}

const HINTS: Record<string, [keys: string, text: string][]> = {
  yuru: TOUCH ? [['◀ ▶', 'yürü'], ['Zıpla', 'engeli aş']] : [['← →', 'yürü'], ['Boşluk', 'zıpla']],
  tara: [[TOUCH ? 'Tara' : 'K', 'tara']],
  vur: [[TOUCH ? 'Vur' : 'J', 'vur']],
  kapi: [['Kapı kilitli', 'geride kalan açıkları bul, sinyali izle']],
  acildi: [['Kapı açıldı', 'sağa git']],
  temiz: [['Açık yok', 'kapı açık, sağa yürü']],
};

function Banner() {
  const banner = useStore((s) => s.banner);
  const scan = useStore((s) => s.scan);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!banner) return;
    const tl = gsap.timeline({ onComplete: () => useStore.getState().setBanner(null) });
    tl.from(ref.current, { scaleY: 0, duration: 0.18, ease: 'power3.out' })
      .from('.banner b', { x: '-60vw', duration: 0.35, ease: 'power4.out' }, 0.05)
      .from('.banner span', { x: '60vw', duration: 0.35, ease: 'power4.out' }, 0.1)
      .to(ref.current, { scaleY: 0, duration: 0.15, delay: 1.35 });
    return () => { tl.kill(); };
  }, [banner]);
  if (!banner) return null;
  const n = scan.findings.length;
  return (
    <div ref={ref} key={banner} className={`banner ${banner} ${scan.raid ? 'boss' : ''}`} role="status">
      <b>{banner === 'boss' ? 'Dikkat, boss!' : scan.raid ? 'Baskın var!' : characterOf(scan.stage).level}</b>
      <span>{banner === 'boss' ? bossOf(scan)?.creatureName : `Hedef ${scan.target}, ${n ? `${n} ${scan.raid ? 'yeni ' : ''}açık gizli` : 'açık bulunmadı'}`}</span>
    </div>
  );
}

function TouchButton({ action, children }: { action: keyof Input; children: string }) {
  const set = (down: boolean) => (e: PointerEvent) => {
    e.preventDefault();
    press(action, down);
  };
  return (
    <button className="touch" tabIndex={-1} onPointerDown={set(true)} onPointerUp={set(false)} onPointerLeave={set(false)} onPointerCancel={set(false)}>
      {children}
    </button>
  );
}

export function Hud() {
  const hud = useStore((s) => s.hud);
  const found = useStore((s) => s.found);
  const scan = useStore((s) => s.scan);
  const hint = hud.hint === 'yuru' && SKILLS[scan.stage].glide ? [...HINTS.yuru, ['Basılı tut', 'süzül'] as [string, string]] : HINTS[hud.hint];
  return (
    <div className="hud">
      <div className="hud-left">
        <div className="hearts" role="img" aria-label={`${hud.hp} can`}>
          {Array.from({ length: MAX_HP }, (_, i) => <Heart key={i} full={i < hud.hp} />)}
        </div>
        <div className="score">
          {hud.score.toLocaleString('tr-TR')}
          {hud.multiplier > 1 && <em key={hud.multiplier}>x{hud.multiplier}</em>}
        </div>
      </div>
      <div className="hud-right">
        <div className="slots" role="img" aria-label={`${found.length} / ${scan.findings.length} açık bulundu`}>
          {scan.findings.map((f, i) => <i key={f.id} className={i < found.length ? 'on' : ''}>{i < found.length ? '!' : '?'}</i>)}
        </div>
        <div>{found.length} / {scan.findings.length} açık</div>
      </div>
      {hud.searching && (
        <div className="signal">
          <span className={hud.signalDir < 0 ? 'on' : ''}>◀</span>
          <div className="bars">{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= hud.signal ? 'on' : ''} />)}</div>
          <span className={hud.signalDir > 0 ? 'on' : ''}>▶</span>
          <small>açık sinyali</small>
        </div>
      )}
      {hud.bossHp > 0 && (
        <div className="boss-bar">
          {bossOf(scan)?.creatureName}
          <div><i style={{ width: `${hud.bossHp * 100}%` }} /></div>
        </div>
      )}
      {hint && (
        <div className="hint" role="status">{hint.map(([k, t]) => <span key={k}><kbd>{k}</kbd> {t}{hud.hint === 'tara' && `: ${characterOf(scan.stage).disguise}`}</span>)}</div>
      )}
      <Banner />
      <button className="touch pause" tabIndex={-1} onClick={() => useStore.getState().go('pause')}>Dur</button>
      <div className="touchpad">
        <div><TouchButton action="left">◀</TouchButton><TouchButton action="right">▶</TouchButton></div>
        <div><TouchButton action="scan">Tara</TouchButton><TouchButton action="attack">Vur</TouchButton><TouchButton action="jump">Zıpla</TouchButton></div>
      </div>
    </div>
  );
}
