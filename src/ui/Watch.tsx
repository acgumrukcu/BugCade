import { useEffect, useState, type FormEvent } from 'react';
import { characterOf, CHARACTERS } from '../data/characters';
import { SAMPLES } from '../data/sampleScan';
import { ACTIVE_STAGES, STAGE_IDS, WATCH_HOURS, type Scan, type StageId, type Watch } from '../data/scan';
import { checkOwnership, findEngine, removeWatch, saveWatch, scanSoon, type Ownership } from '../game/scanApi';
import { raidsOf, useStore } from '../game/store';
import { Proof } from './Target';

const EVERY: Record<number, string> = { 6: '6 saatte bir', 24: 'Her gün', 168: 'Haftada bir' };
const when = (ms: number) => new Date(ms).toLocaleString('tr-TR', { weekday: 'long', hour: '2-digit', minute: '2-digit' });

const { sovalye } = SAMPLES;
const SAMPLE_RAID: Scan = { ...sovalye, raid: true, findings: sovalye.findings.filter((f) => ['sweet32', 'nofs', 'expired'].includes(f.id)) };

function Post({ w }: { w: Watch }) {
  const { setWatches, enter } = useStore();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState('');
  const act = (job: Promise<Watch[]>) => job.then(setWatches, (e: Error) => setError(e.message));
  const status = w.running ? 'Şimdi taranıyor' : w.next <= Date.now() ? 'Tarama birazdan başlıyor' : `Sıradaki tarama ${when(w.next)}`;
  return (
    <article className="post">
      <h3>{w.host}</h3>
      <p>{EVERY[w.every]}. {status}.</p>
      {w.problem && <p className="error">{w.problem}</p>}
      <ul>
        {w.results.map((r) => (
          <li key={r.stage} className={r.fresh.length ? 'raid' : ''}>
            <b>{characterOf(r.stage).name}</b>
            <span>
              {r.fresh.length ? `${r.fresh.length} yeni açık` : r.error ?? (r.at ? (r.count ? `Yeni yok, bilinen ${r.count} açık` : 'Temiz') : 'Henüz taranmadı')}
            </span>
          </li>
        ))}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        {raidsOf([w]).map((raid) => (
          <button key={raid.stage} className="main" onClick={() => enter(raid)}>Baskına git: {characterOf(raid.stage).name}</button>
        ))}
        <button disabled={w.running} onClick={() => act(scanSoon(w.host))}>Şimdi tara</button>
        <button onClick={() => (sure ? act(removeWatch(w.host)) : setSure(true))}>{sure ? 'Emin misin? Nöbeti kaldır' : 'Nöbeti kaldır'}</button>
      </div>
    </article>
  );
}

/** Nöbet kulesi: hangi site ne sıklıkta kendiliğinden taransın. */
export function WatchTower() {
  const { watches, setWatches, enter, go } = useStore();
  const [known, setKnown] = useState<string[] | null | undefined>();
  const [domain, setDomain] = useState('');
  const [every, setEvery] = useState<number>(24);
  const [stages, setStages] = useState<StageId[]>(STAGE_IDS.filter((s) => !ACTIVE_STAGES.includes(s)));
  const [own, setOwn] = useState<Ownership>();
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void findEngine().then((d) => {
      setKnown(d);
      const guarded = useStore.getState().watches?.map((w) => w.host) ?? [];
      setDomain((v) => v || (d?.find((x) => !guarded.includes(x)) ?? ''));
    });
  }, []);

  const start = async (name: string, again: boolean) => {
    setError('');
    setBusy(true);
    try {
      const o = await checkOwnership(name);
      setTried(again);
      setOwn(o.owned ? undefined : o);
      if (!o.owned) return;
      setWatches(await saveWatch(o.host, every, stages));
      setDomain('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void start(domain, false);
  };
  const flip = (id: StageId) => setStages((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <section className="modal">
      <div className="panel target tower">
        {own ? (
          <Proof own={own} tried={tried} action="Kaydı ekledim, nöbete al" onRetry={() => void start(own.host, true)} onBack={() => setOwn(undefined)} />
        ) : (
          <>
            <h2>Nöbet kulesi</h2>
            <p>Siteni kendiliğinden tarar. Öncekinde olmayan bir açık çıkarsa haber verir ve kaleye baskın başlar.</p>
            {watches?.map((w) => <Post key={w.host} w={w} />)}
            {known && (
              <form onSubmit={submit}>
                <label htmlFor="guard">{watches?.length ? 'Başka bir alan adını nöbete al' : 'Nöbete alınacak alan adın'}</label>
                <input
                  id="guard" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="magaza.com"
                  autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url" list="known"
                />
                <datalist id="known">{known.map((d) => <option key={d} value={d} />)}</datalist>
                <fieldset>
                  <legend>Ne sıklıkta?</legend>
                  {WATCH_HOURS.map((h) => (
                    <label key={h}><input type="radio" name="every" checked={every === h} onChange={() => setEvery(h)} />{EVERY[h]}</label>
                  ))}
                </fieldset>
                <fieldset>
                  <legend>Kim nöbet tutsun?</legend>
                  {CHARACTERS.map((c) => (
                    <label key={c.id}><input type="checkbox" checked={stages.includes(c.id)} onChange={() => flip(c.id)} />{c.name}{ACTIVE_STAGES.includes(c.id) && ' (deneme girdisi gönderir)'}</label>
                  ))}
                </fieldset>
                {error && <p className="error" role="alert">{error}</p>}
                <button className="main" disabled={busy || !domain.trim() || !stages.length}>Nöbete al</button>
                <p className="note">İlk tarama başlangıç kabul edilir, haber sonraki taramalarda çıkan yeni açıklar için gelir. Nöbet, Terminal’de npm start açık kaldıkça sürer. Bilgisayar uyurken kaçan tarama uyanınca yapılır.</p>
              </form>
            )}
            {known === null && <p>Nöbet için oyunu BugCade klasöründe <code>npm install</code> ve ardından <code>npm start</code> ile aç. Bu pencerede yalnızca örnek bir baskın var.</p>}
            <div className="row">
              <button className={known === null ? 'main' : ''} onClick={() => enter(SAMPLE_RAID)}>Örnek baskını oyna</button>
              <button onClick={() => go('title')}>Kaleye dön</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
