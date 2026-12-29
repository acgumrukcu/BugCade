import { useEffect, useRef, useState } from 'react';
import { CHARACTERS, characterOf } from '../data/characters';
import { coverage, OWASP, owaspOf, type Category, type Coverage } from '../data/owasp';
import { bySeverity, SEVERITY, unsettled, type Check, type Scan, type StageId } from '../data/scan';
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

const names = (ids: StageId[]) => ids.map((h) => characterOf(h).name).join(', ');
const STATE: Record<Coverage['state'], string> = { acik: '', temiz: 'açık görülmedi', belirsiz: 'sonuç yok', yok: 'denenmedi', kismi: 'bir kısmı temiz', baska: 'bakılmadı', gorulmez: 'dışarıdan görülmez' };

function detail(c: Category, now: Coverage): string {
  const checks = 'checks' in now ? now.checks.map((k) => k.name).join(', ') : '';
  switch (now.state) {
    case 'baska': return `Bakabilen: ${names(now.left)}.`;
    case 'belirsiz': return `Sonuç vermeyen: ${checks}.`;
    case 'yok': return `Denenecek yer bulunamadı: ${checks}.`;
    case 'kismi': return [now.left.length && `Henüz bakmayan: ${names(now.left)}.`, checks && `Denenemeyen: ${checks}.`].filter(Boolean).join(' ');
    default: return c.blind;
  }
}

/** Sonuç çıkmayan kontroller, nedenlerine göre. */
function Unsettled({ checks }: { checks: Check[] }) {
  const why = [...new Set(checks.map((c) => c.why ?? 'Siteden net yanıt gelmedi.'))];
  return (
    <div className="unsettled">
      <h3>{checks.length} kontrol sonuç vermedi</h3>
      <p>Bunlar temiz sayılmaz.</p>
      <ul>
        {why.map((w) => (
          <li key={w}>
            <b>{checks.some((c) => c.why === w && c.result === 'yok') ? 'denenmedi' : 'sonuç yok'}</b>
            <div>
              <p>{w}</p>
              <small>{checks.filter((c) => (c.why ?? 'Siteden net yanıt gelmedi.') === w).map((c) => c.name).join(', ')}</small>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** On başlığın hangisine bakıldığını, hangisinin dışarıdan görülemediğini söyler. */
function OwaspCoverage({ scans }: { scans: Scan[] }) {
  return (
    <div className="owasp">
      <h3>OWASP Top 10 kapsamı</h3>
      <p>{scans.length > 1 ? `Bu oturumda ${scans.map((s) => characterOf(s.stage).name).join(', ')} ile yapılan taramalara göre.` : 'Her avcı bazı başlıklara bakar. Aynı siteyi başka avcılarla da tarayınca bu tablo dolar.'}</p>
      <ul>
        {OWASP.map((c) => {
          const now = coverage(c, scans);
          return (
            <li key={c.id} className={now.state}>
              <b>{now.state === 'acik' ? `${now.count} açık` : STATE[now.state]}</b>
              <div>
                <h4>{c.id} {c.name}</h4>
                <small>{detail(c, now)}</small>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Kanıttaki CVE numaralarını açıklamalarına bağlar. */
const withLinks = (text: string) =>
  text.split(/(CVE-\d{4}-\d+)/).map((part, i) =>
    i % 2 ? <a key={i} href={`https://nvd.nist.gov/vuln/detail/${part}`} target="_blank" rel="noreferrer">{part}</a> : part);

export function Report({ onGo }: Go) {
  const { found, isRecord, go, scan, played, seen } = useStore();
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
  const unclear = scan.checks.filter(unsettled);
  const clean = scan.checks.filter((c) => c.result === 'temiz').map((c) => c.name);
  const sec = Math.round(game.time);
  return (
    <section className="modal">
      <div className="panel report">
        <aside>
          {played ? (
            <>
              <h2 ref={head} tabIndex={-1}>{scan.raid ? 'Baskın savuşturuldu' : unclear.length ? 'Bölüm bitti' : 'Bölüm temizlendi'}</h2>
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
          <h3>{list.length ? `${scan.target} için düzeltilecekler` : unclear.length ? `${scan.target}: ${clean.length} kontrol temiz, ${unclear.length} kontrol sonuçsuz` : `${scan.target} için açık bulunmadı`}</h3>
          <ol>
            {list.map((f) => (
              <li key={f.id}>
                <span className="sev" style={{ background: SEVERITY[f.severity].color }}>{SEVERITY[f.severity].label}</span>
                <div>
                  <h4>{f.title}</h4>
                  <p>{f.fix}</p>
                  <small>{withLinks(f.evidence)}</small>
                  <small>OWASP {owaspOf(f, scan.stage).id}: {owaspOf(f, scan.stage).name}</small>
                </div>
              </li>
            ))}
          </ol>
          {unclear.length > 0 && <Unsettled checks={unclear} />}
          {!scan.raid && <OwaspCoverage scans={seen.filter((s) => s.target === scan.target)} />}
          {scan.real ? (
            <div className="note">
              {scan.raid && <p>Bu baskında yalnızca nöbetin bulduğu yeni açıklar var. Bütün liste için bu avcıyla yeniden tara.</p>}
              {clean.length > 0 && <p>Temiz: {clean.join(', ')}.</p>}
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
