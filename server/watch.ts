/**
 * Otomatik nöbet: seçilen siteleri belirli aralıklarla tarar, önceki sonuçla
 * karşılaştırır ve yalnızca yeni çıkan açıkları haber verir.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bySeverity, STAGE_IDS, WATCH_HOURS, worse, type Finding, type Scan, type StageId, type Watch } from '../src/data/scan.ts';
import { ScanError } from './collect.ts';

const HOUR = 3_600_000;

interface Result {
  at: string;
  findings: Finding[];
  /** Kullanıcının henüz görmediği yeni açıklar. */
  fresh: Finding[];
  error?: string;
}
interface State {
  watches: Record<string, { every: number; stages: StageId[]; next: number; problem?: string }>;
  results: Record<string, Partial<Record<StageId, Result>>>;
}

/** Bulgu yeni mi, ağırlaştı mı ya da kapsamına yeni bir şey (port, dosya, açık) mı girdi. */
export function isNews(f: Finding, old: Finding[]): boolean {
  const was = old.find((o) => o.id === f.id);
  return !was || worse(f, was) || !!f.items?.some((i) => !was.items?.includes(i));
}

/** Yeni taramayı eski sonuçla birleştirir. İlk taramada kıyas olmadığı için hiçbir şey yeni sayılmaz. */
export function compare(scan: Scan, old?: Result): Result {
  // Sonuç alınamayan kontroldeki eski bulgu kapanmış sayılmaz, yoksa sonraki taramada yanlış alarm verirdi.
  const unclear = new Set(scan.checks.filter((c) => c.result === 'belirsiz').map((c) => c.name));
  const kept = (old?.findings ?? []).filter((o) => o.check && unclear.has(o.check) && !scan.findings.some((f) => f.id === o.id));
  const findings = [...scan.findings, ...kept].sort(bySeverity);
  const fresh = old ? findings.filter((f) => old.fresh.some((o) => o.id === f.id) || isNews(f, old.findings)) : [];
  return { at: scan.scannedAt ?? new Date().toISOString(), findings, fresh };
}

export interface WatchOptions {
  dir: string;
  scan: (host: string, stage: StageId) => Promise<Scan>;
  owned: (host: string) => Promise<boolean>;
  notify: (title: string, body: string) => void;
  /** Aynı anda tek tarama yürüsün diye elle yapılan taramayla paylaşılan kilit. */
  lock: { busy: boolean };
  now?: () => number;
}

export function createWatch({ dir, scan, owned, notify, lock, now = Date.now }: WatchOptions) {
  const file = join(dir, 'nobet.json');
  let running: string | undefined;
  let state: State = { watches: {}, results: {} };
  try {
    state = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    // Bozuk dosyanın üstüne sessizce yazılmaz, kenara alınır.
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
      renameSync(file, `${file}.bozuk`);
      console.error('Nöbet kaydı okunamadı, nobet.json.bozuk adıyla saklandı.');
    }
  }
  const save = () => {
    mkdirSync(dir, { recursive: true });
    // Yarım yazılmış dosya kalmasın.
    writeFileSync(`${file}.tmp`, JSON.stringify(state));
    renameSync(`${file}.tmp`, file);
  };

  const patrol = async (host: string) => {
    const watch = state.watches[host];
    if (!(await owned(host))) {
      watch.problem = 'Sahiplik kaydı görülemedi. İnternet bağlantını ve DNS’teki TXT kaydını kontrol et.';
      watch.next = now() + HOUR;
      return save();
    }
    delete watch.problem;
    const news: Finding[] = [];
    let reached = false;
    for (const stage of watch.stages) {
      // Nöbet bu sırada kaldırılmış olabilir.
      if (state.watches[host] !== watch) return;
      const all = (state.results[host] ??= {});
      const old = all[stage];
      try {
        const next = compare(await scan(host, stage), old?.at ? old : undefined);
        news.push(...next.fresh.filter((f) => !old || isNews(f, old.findings)));
        all[stage] = next;
        reached = true;
      } catch (e) {
        if (!(e instanceof ScanError)) console.error(e);
        all[stage] = { at: '', findings: [], fresh: [], ...old, error: e instanceof ScanError ? e.message : 'Tarama beklenmedik biçimde durdu.' };
      }
      save();
    }
    watch.next = now() + (reached ? watch.every : Math.min(watch.every, 1)) * HOUR;
    save();
    if (news.length) {
      const titles = news.sort(bySeverity).map((f) => f.title);
      notify(`BugCade: ${host} baskın altında`, `${news.length} yeni açık: ${titles.slice(0, 3).join(', ')}${titles.length > 3 ? '…' : ''}`);
    }
  };

  return {
    list(): Watch[] {
      return Object.entries(state.watches).map(([host, w]) => ({
        host, every: w.every, next: w.next, problem: w.problem, running: running === host,
        results: w.stages.map((stage) => {
          const r = state.results[host]?.[stage];
          return { stage, at: r?.at || undefined, count: r?.findings.length ?? 0, fresh: r?.fresh ?? [], error: r?.error };
        }),
      }));
    },
    set(host: string, every: unknown, stages: unknown): boolean {
      const picked = STAGE_IDS.filter((s) => Array.isArray(stages) && stages.includes(s));
      if (!picked.length || !WATCH_HOURS.some((h) => h === every)) return false;
      state.watches[host] = { every: every as number, stages: picked, next: now() };
      save();
      return true;
    },
    remove(host: string) {
      delete state.watches[host];
      delete state.results[host];
      save();
    },
    soon(host: string) {
      if (state.watches[host]) state.watches[host].next = now();
    },
    /** Elle yapılan taramanın sonucunu kullanıcı zaten görür: yeni sayılmaz. */
    record(result: Scan) {
      if (!state.watches[result.target]) return;
      const all = (state.results[result.target] ??= {});
      all[result.stage] = { ...compare(result, all[result.stage]), fresh: [] };
      save();
    },
    seen(host: string, stage: StageId) {
      const r = state.results[host]?.[stage];
      if (!r) return;
      r.fresh = [];
      save();
    },
    /** Zamanı gelen siteleri sırayla tarar. Uyku yüzünden kaçan tarama ilk çağrıda yapılır. */
    async tick() {
      if (lock.busy) return;
      lock.busy = true;
      try {
        for (const host of Object.keys(state.watches)) {
          if (!state.watches[host] || state.watches[host].next > now()) continue;
          running = host;
          await patrol(host);
        }
      } finally {
        running = undefined;
        lock.busy = false;
      }
    },
  };
}
