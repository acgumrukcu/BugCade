import { useEffect, useRef, useState } from 'react';
import { CHARACTERS, characterOf } from '../data/characters';
import { bySeverity, SEVERITY } from '../data/scan';
import { sound } from '../game/audio';
import { TOUCH } from '../game/input';
import { game, raidsOf, useStore } from '../game/store';

type Go = { onGo: () => void };
const num = (n: number) => n.toLocaleString('tr-TR');

export function Title({ onGo }: Go) {
  const { best, watches, go, enter } = useStore();
  const raids = raidsOf(watches);
  const news = raids.reduce((n, r) => n + r.findings.length, 0);
  return (
    <section className="title">
      <h1 className="sr">BugCade</h1>
      <p className="pitch" role={news ? 'alert' : undefined}>
        {news ? `Baskın var! ${[...new Set(raids.map((r) => r.target))].join(', ')} için ${news} yeni açık bulundu` : 'Sitenin güvenlik açıklarını kaleden kovala'}
      </p>
      <div className="row">
        {news > 0 && <button className="main blink" onClick={() => enter(raids[0])}>Kaleyi savun</button>}
        <button className={news ? '' : 'main blink'} onClick={news ? () => go('select') : onGo}>Jeton at</button>
        <button onClick={() => go('nobet')}>{watches?.length ? `Nöbet kulesi, ${watches.length} site` : 'Nöbet kulesi'}</button>
      </div>
      <p className="foot">
        <span>En yüksek puan {num(best)}</span>
        <span>{TOUCH ? 'Telefonu yan çevirince daha rahat oynanır' : 'Enter ile başla, M ile sesi kapat'}</span>
      </p>
    </section>
  );
}

export function Select({ onGo }: Go) {
  const { hero, pick } = useStore();
  const at = CHARACTERS.findIndex((c) => c.id === hero);
  const c = CHARACTERS[at];
  const turn = (d: number) => pick(CHARACTERS[(at + d + CHARACTERS.length) % CHARACTERS.length].id);
  return (
    <section className="select">
      <h2>Avcını seç</h2>
      <div className="roster">
        <button className="turn" aria-label="Önceki avcı" onClick={() => turn(-1)}>◀</button>
        <article aria-live="polite">
          <h3>{c.name}</h3>
          <p>{c.hunts}</p>
          <p className="skill">{c.skill}</p>
          <button className="main" onClick={onGo}>Bu avcıyla git</button>
        </article>
        <button className="turn" aria-label="Sonraki avcı" onClick={() => turn(1)}>▶</button>
        <nav aria-label="Avcılar">
          {CHARACTERS.map((o) => (
            <button key={o.id} aria-current={o.id === hero || undefined} onClick={() => pick(o.id)}>
              <b>{o.name}</b>
              <span>{o.topic}</span>
            </button>
          ))}
        </nav>
      </div>
    </section>
  );
}

export function Pause({ onGo }: Go) {
  const { muted, toggleMute, go } = useStore();
  return (
    <section className="modal">
      <div className="panel">
        <h2>Oyun durdu</h2>
        <dl className="keys">
          <div><dt>← → ya da A D</dt><dd>yürü</dd></div>
          <div><dt>Boşluk</dt><dd>zıpla, düşmanın üstüne de basabilirsin</dd></div>
          <div><dt>K</dt><dd>tara, gizli açıkları ortaya çıkar</dd></div>
          <div><dt>J</dt><dd>vur</dd></div>
          <div><dt>↓</dt><dd>platformdan in</dd></div>
        </dl>
        <div className="row">
          <button className="main" onClick={onGo}>Oyuna dön</button>
          <button onClick={toggleMute}>{muted ? 'Sesi aç' : 'Sesi kapat'}</button>
          <button onClick={() => go('title')}>Oyundan çık</button>
        </div>
      </div>
    </section>
  );
}

export function Continue({ onGo }: Go) {
  const credits = useStore((s) => s.credits);
  const [n, setN] = useState(9);
  useEffect(() => {
    const id = setInterval(() => setN((v) => v - 1), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (n < 0) useStore.getState().go('gameover');
    else sound.play('move');
  }, [n]);
  return (
    <section className="modal center">
      <h2 className="huge">Devam mı?</h2>
      <div className="count" key={n}>{Math.max(0, n)}</div>
      <button className="main" onClick={onGo}>Jeton at, {credits} kaldı</button>
    </section>
  );
}

export function GameOver({ onGo }: Go) {
  const found = useStore((s) => s.found);
  return (
    <section className="modal center">
      <h2 className="huge">Oyun bitti</h2>
      <p>{num(game.score)} puan, {found.length} açık bulundu</p>
      <button className="main" onClick={onGo}>Başa dön</button>
    </section>
  );
}

function rank() {
  const penalty = game.hitsTaken + Math.max(0, (game.time - 150) / 30);
  return penalty < 2 ? 'S' : penalty < 6 ? 'A' : penalty < 12 ? 'B' : 'C';
}

export function Report({ onGo }: Go) {
  const { found, isRecord, go, scan, played } = useStore();
  const [shown, setShown] = useState(0);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    head.current?.focus();
    const t0 = performance.now();
    let id = 0;
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / 1200);
      setShown(Math.round(game.score * k));
      if (k < 1) id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, []);
  const list = scan.findings.filter((f) => !played || found.includes(f.id)).sort(bySeverity);
  const unclear = scan.checks.filter((c) => c.result === 'belirsiz').map((c) => c.name);
  const clean = scan.checks.filter((c) => c.result === 'temiz').map((c) => c.name);
  const sec = Math.round(game.time);
  return (
    <section className="modal">
      <div className="panel report">
        <aside>
          {played ? (
            <>
              <h2 ref={head} tabIndex={-1}>{scan.raid ? 'Baskın savuşturuldu' : 'Bölüm temizlendi'}</h2>
              <div className="rank" aria-label={`Derece ${rank()}`}>{rank()}</div>
              <p className="total">{num(shown)}</p>
              {isRecord && <p className="record">Yeni rekor!</p>}
              <p>Süre {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}, {game.hitsTaken} darbe</p>
            </>
          ) : (
            <>
              <h2 ref={head} tabIndex={-1}>Tarama raporu</h2>
              <div className="rank">{list.length}</div>
              <p>açık bulundu</p>
            </>
          )}
          <button className="main" onClick={onGo}>{played ? 'Tekrar oyna' : 'Bölüme gir'}</button>
          {scan.raid ? <button onClick={() => go('nobet')}>Nöbet kulesi</button> : <button onClick={() => go('target')}>{scan.real ? 'Yeniden tara' : 'Site seç'}</button>}
          <button onClick={() => go(scan.raid ? 'title' : 'select')}>{scan.raid ? 'Kaleye dön' : 'Başka avcı seç'}</button>
        </aside>
        <div className="findings">
          <h3>{list.length ? `${scan.target} için düzeltilecekler` : `${scan.target} için açık bulunmadı`}</h3>
          <ol>
            {list.map((f) => (
              <li key={f.id}>
                <span className="sev" style={{ background: SEVERITY[f.severity].color }}>{SEVERITY[f.severity].label}</span>
                <div><h4>{f.title}</h4><p>{f.fix}</p><small>{f.evidence}</small></div>
              </li>
            ))}
          </ol>
          {scan.real ? (
            <div className="note">
              {scan.raid && <p>Bu baskında yalnızca nöbetin bulduğu yeni açıklar var. Bütün liste için bu avcıyla yeniden tara.</p>}
              {clean.length > 0 && <p>Temiz: {clean.join(', ')}.</p>}
              {unclear.length > 0 && <p>Sonuç alınamadı: {unclear.join(', ')}.</p>}
              <p>
                {new Date(scan.scannedAt!).toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' })} tarihinde yalnızca {characterOf(scan.stage).topic} tarandı. {characterOf(scan.stage).limit}
                {list.length > 0 && ' Oyunda yenmek siteyi düzeltmez: önerileri sunucunda uygula, sonra yeniden tara.'}
              </p>
            </div>
          ) : <p className="note">Bu bulgular örnek veridir, hiçbir site taranmadı.</p>}
        </div>
      </div>
    </section>
  );
}
