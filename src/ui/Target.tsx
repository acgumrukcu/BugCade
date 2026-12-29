import { useEffect, useRef, useState, type FormEvent } from 'react';
import { characterOf } from '../data/characters';
import { SAMPLES } from '../data/sampleScan';
import { ACTIVE_STAGES, CHECK_COUNT, unsettled, type Check, type Scan } from '../data/scan';
import { sound } from '../game/audio';
import { checkOwnership, findEngine, runScan, type Ownership } from '../game/scanApi';
import { useStore } from '../game/store';

type Step =
  | { kind: 'sor' }
  | { kind: 'bekle'; text: string }
  | { kind: 'kanit'; own: Ownership; tried: boolean }
  | { kind: 'tara'; host: string; checks: Check[] }
  | { kind: 'bitti'; scan: Scan };

const MARK: Record<Check['result'], string> = { temiz: 'temiz', acik: 'açık', belirsiz: 'sonuç yok', yok: 'denenmedi' };

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(value).then(() => setCopied(true), () => {});
  return (
    <div className="copy">
      <span>{label}</span>
      <code>{value}</code>
      <button type="button" onClick={copy}>{copied ? 'Kopyalandı' : 'Kopyala'}</button>
    </div>
  );
}

/** Sahipliği kanıtlayan DNS kaydını gösterir. */
export function Proof({ own, tried, action, onRetry, onBack }: { own: Ownership; tried: boolean; action: string; onRetry: () => void; onBack: () => void }) {
  return (
    <>
      <h2>{own.host} senin mi?</h2>
      <p>Yalnızca sahibi olduğun siteler taranır. Alan adını yönettiğin panelde şu TXT kaydını ekle:</p>
      <CopyRow label="Ad" value={own.record.name} />
      <CopyRow label="Değer" value={own.record.value} />
      <p>Bazı paneller alan adını kendisi ekler. Öyleyse Ad kutusuna yalnızca <code>_bugcade</code> ile başlayan ilk kısmı yaz.</p>
      {tried && <p className="error" role="alert">Kayıt henüz görünmüyor. Yayılması birkaç dakika sürebilir, biraz sonra yeniden dene.</p>}
      <div className="row">
        <button className="main" onClick={onRetry}>{action}</button>
        <button onClick={onBack}>Başka alan adı</button>
      </div>
    </>
  );
}

function CheckList({ checks }: { checks: Check[] }) {
  return (
    <ul className="checks">
      {checks.map((c) => <li key={c.name} className={c.result}><b>{MARK[c.result]}</b> {c.name}</li>)}
    </ul>
  );
}

export function Target() {
  const { enter, skipToReport, hero } = useStore();
  const [engine, setEngine] = useState<string[] | null | undefined>();
  const [domain, setDomain] = useState('');
  const [addresses, setAddresses] = useState('');
  const [error, setError] = useState('');
  const [step, setStep] = useState<Step>({ kind: 'sor' });
  const alive = useRef(true);
  const busy = useRef(false);

  useEffect(() => {
    alive.current = true;
    void findEngine().then((d) => {
      if (!alive.current) return;
      setEngine(d);
      if (d?.[0]) setDomain(d[0]);
    });
    return () => { alive.current = false; };
  }, []);

  const start = async (name: string, tried: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setError('');
    setStep({ kind: 'bekle', text: 'DNS kaydına bakılıyor' });
    try {
      const own = await checkOwnership(name);
      if (!alive.current) return;
      if (!own.owned) return setStep({ kind: 'kanit', own, tried });
      setStep({ kind: 'tara', host: own.host, checks: [] });
      const scan = await runScan(own.host, hero, ACTIVE_STAGES.includes(hero) ? addresses : '', (check) => {
        if (!alive.current) return;
        sound.play(check.result === 'acik' ? 'reveal' : 'move');
        setStep((s) => (s.kind === 'tara' ? { ...s, checks: [...s.checks, check] } : s));
      });
      if (!alive.current) return;
      sound.play('found');
      setStep({ kind: 'bitti', scan });
    } catch (e) {
      if (!alive.current) return;
      setError((e as Error).message);
      setStep({ kind: 'sor' });
    } finally {
      busy.current = false;
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void start(domain, false);
  };

  return (
    <section className="modal">
      <div className="panel target">
        {step.kind === 'sor' && (
          <>
            <h2>Hangi siteyi tarıyoruz?</h2>
            <p>{characterOf(hero).name} sitendeki {characterOf(hero).topic} için yola çıkıyor.</p>
            {engine && ACTIVE_STAGES.includes(hero) && (
              <p className="warn">Bu tarama sitendeki adreslere tırnak ve özel işaret içeren zararsız deneme girdileri gönderir. Veritabanından veri çekmez, hiçbir şeyi değiştirmez, POST formu göndermez. Güvenlik duvarın ya da kayıtların bunu saldırı denemesi olarak gösterebilir.</p>
            )}
            {engine && (
              <form onSubmit={submit}>
                <label htmlFor="domain">Kendi alan adın</label>
                <div className="row">
                  <input
                    id="domain" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="magaza.com" autoFocus
                    autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="url" list="domains"
                  />
                  <datalist id="domains">{engine.map((d) => <option key={d} value={d} />)}</datalist>
                  <button className="main" disabled={!domain.trim()}>Tara</button>
                </div>
                {ACTIVE_STAGES.includes(hero) && (
                  <>
                    <label htmlFor="addresses">Denenecek adresler (isteğe bağlı)</label>
                    <input
                      id="addresses" value={addresses} onChange={(e) => setAddresses(e.target.value)} placeholder="/arama?q=deneme"
                      autoCapitalize="none" autoCorrect="off" spellCheck={false}
                    />
                    <small>Avcı parametreli adresleri kendisi arar. Bulamazsa buraya sitendeki arama ya da listeleme adresini yaz, birden fazlaysa boşlukla ayır.</small>
                  </>
                )}
              </form>
            )}
            {error && <p className="error" role="alert">{error}</p>}
            {engine === null && (
              <p>Gerçek bir siteyi taramak için oyunu BugCade klasöründe <code>npm install</code> ve ardından <code>npm start</code> ile aç. Bu pencerede yalnızca örnek site var.</p>
            )}
            <button className={engine === null ? 'main' : ''} onClick={() => enter(SAMPLES[hero])}>Örnek siteyle oyna</button>
          </>
        )}
        {step.kind === 'bekle' && <h2 role="status">{step.text}…</h2>}
        {step.kind === 'kanit' && (
          <Proof own={step.own} tried={step.tried} action="Kaydı ekledim, tara" onRetry={() => void start(step.own.host, true)} onBack={() => setStep({ kind: 'sor' })} />
        )}
        {step.kind === 'tara' && (
          <>
            <h2 role="status">{step.host} taranıyor</h2>
            <p>{characterOf(hero).name} iş başında.</p>
            <div className="progress"><i style={{ width: `${(step.checks.length / CHECK_COUNT[hero]) * 100}%` }} /></div>
            <CheckList checks={step.checks} />
          </>
        )}
        {step.kind === 'bitti' && (
          <>
            <h2>{step.scan.findings.length ? `${step.scan.findings.length} açık saklandı` : step.scan.checks.some(unsettled) ? 'Bazı kontroller sonuç vermedi' : 'Açık bulunmadı'}</h2>
            <CheckList checks={step.scan.checks} />
            {[...new Set(step.scan.checks.filter(unsettled).map((c) => c.why))].map((w) => <p key={w} className="warn">{w}</p>)}
            <div className="row">
              <button className="main" autoFocus onClick={() => enter(step.scan)}>Bölüme gir</button>
              <button onClick={() => skipToReport(step.scan)}>Oynamadan raporu gör</button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
