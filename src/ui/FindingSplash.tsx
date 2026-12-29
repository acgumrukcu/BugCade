import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { owaspOf } from '../data/owasp';
import { SEVERITY, type Finding } from '../data/scan';
import { TOUCH } from '../game/input';
import { useStore } from '../game/store';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Açık yenildiğinde oyunu donduran çizgi roman anı. */
export function FindingSplash({ finding }: { finding: Finding }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let ready = false;
    const close = () => ready && useStore.getState().setSplash(null);
    const ctx = gsap.context(() => {
      const tl = gsap.timeline();
      if (!calm) {
        tl.from('.splash-flash', { opacity: 1, duration: 0.25 }, 0)
          .from('.splash-band', { xPercent: -110, duration: 0.35, ease: 'power4.out' }, 0.05)
          .from('.splash-shout', { scale: 3, opacity: 0, duration: 0.28, ease: 'power4.in' }, 0.2)
          .from('.splash-card', { y: 60, opacity: 0, duration: 0.3, ease: 'back.out(2)' }, 0.5);
      }
    }, root);
    // Dövüşte basılı kalan tuş ekranı hemen kapatmasın.
    const arm = setTimeout(() => { ready = true; }, 900);
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.code === 'KeyM') return;
      e.preventDefault();
      close();
    };
    addEventListener('keydown', key);
    const el = root.current!;
    el.addEventListener('pointerdown', close);
    return () => {
      ctx.revert();
      clearTimeout(arm);
      removeEventListener('keydown', key);
      el.removeEventListener('pointerdown', close);
    };
  }, [finding]);

  const sev = SEVERITY[finding.severity];
  const kind = owaspOf(finding, useStore((s) => s.scan.stage));
  return (
    <div ref={root} className="splash" role="dialog" aria-label="Açık bulundu">
      <div className="splash-flash" />
      <div className="splash-band"><div className="splash-shout">Açık bulundu!</div></div>
      <div className="splash-card">
        <p className="caught">{finding.creatureName} yakalandı</p>
        <h2>{finding.title}</h2>
        <p>{finding.summary}</p>
        <footer>
          <span className="tags"><span className="sev" style={{ background: sev.color }}>{sev.label}</span> OWASP {kind.id}: {kind.name}</span>
          <span>{TOUCH ? 'Devam etmek için dokun' : 'Devam etmek için bir tuşa bas'}</span>
        </footer>
      </div>
    </div>
  );
}
