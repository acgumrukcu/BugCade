import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Finding, Scan, StageId, Watch } from '../src/data/scan.ts';
import { createApi } from './api.ts';
import { ScanError } from './collect.ts';
import { createWatch } from './watch.ts';

const HOUR = 3_600_000;
const f = (id: string, over: Partial<Finding> = {}): Finding => ({
  id, creature: 'kilit', creatureName: id, severity: 'orta', title: id, summary: '', evidence: '', fix: '', check: id, ...over,
});

function setup(dir = mkdtempSync(join(tmpdir(), 'bugcade-'))) {
  const w = { time: 0, found: [] as Finding[], unclear: [] as string[], fail: false, mine: true, notes: [] as string[], scans: 0, dir };
  const watch = createWatch({
    dir, lock: { busy: false }, now: () => w.time, owned: async () => w.mine,
    notify: (title, body) => w.notes.push(`${title} | ${body}`),
    scan: async (target, stage): Promise<Scan> => {
      w.scans++;
      if (w.fail) throw new ScanError('Site yanıt vermedi.');
      return { stage, target, real: true, scannedAt: '2026-01-01', findings: w.found, checks: w.unclear.map((name) => ({ name, result: 'belirsiz' })) };
    },
  });
  const round = async (found: Finding[], unclear: string[] = []) => {
    Object.assign(w, { found, unclear, time: w.time + 24 * HOUR });
    await watch.tick();
    return watch.list()[0].results[0].fresh.map((x) => x.id);
  };
  return { w, watch, round };
}
const stages: StageId[] = ['sovalye'];

describe('otomatik nöbet', () => {
  it('ilk tarama alarm vermez, sonra yalnızca yeni açığı bir kez haber verir', async () => {
    const { w, watch, round } = setup();
    watch.set('a.com', 24, stages);
    expect(await round([f('eski')])).toEqual([]);
    expect(await round([f('eski'), f('yeni')])).toEqual(['yeni']);
    expect(await round([f('eski'), f('yeni')])).toEqual(['yeni']);
    expect(w.notes).toEqual(['BugCade: a.com baskın altında | 1 yeni açık: yeni']);
    watch.seen('a.com', 'sovalye');
    expect(await round([f('eski'), f('yeni')])).toEqual([]);
    expect(await round([f('eski')])).toEqual([]);
    expect(await round([f('eski'), f('yeni')])).toEqual(['yeni']);
    expect(w.notes).toHaveLength(2);
  });

  it('kapanan açık baskından düşer, ağırlaşan ve kapsamı büyüyen açık yeni sayılır', async () => {
    const { watch, round } = setup();
    watch.set('a.com', 24, stages);
    await round([f('port', { items: ['3306'] }), f('spf')]);
    expect(await round([f('port', { items: ['3306', '5432'] }), f('spf', { severity: 'yuksek' })])).toEqual(['spf', 'port']);
    expect(await round([f('spf', { severity: 'yuksek' })])).toEqual(['spf']);
    watch.seen('a.com', 'sovalye');
    expect(await round([f('spf')])).toEqual([]);
  });

  it('sonuç alınamayan kontrol yanlış alarm üretmez', async () => {
    const { w, watch, round } = setup();
    watch.set('a.com', 24, stages);
    await round([f('tls')]);
    await round([], ['tls']);
    expect(watch.list()[0].results[0].count).toBe(1);
    expect(await round([f('tls')])).toEqual([]);
    w.fail = true;
    await round([]);
    expect(watch.list()[0].results[0]).toMatchObject({ count: 1, error: 'Site yanıt vermedi.' });
    w.fail = false;
    expect(await round([f('tls')])).toEqual([]);
    expect(watch.list()[0].results[0].error).toBeUndefined();
    expect(w.notes).toEqual([]);
  });

  it('ilk tarama başarısızsa sonraki başarılı tarama başlangıç sayılır', async () => {
    const { w, watch, round } = setup();
    watch.set('a.com', 24, stages);
    w.fail = true;
    await round([]);
    expect(watch.list()[0].next).toBe(w.time + HOUR);
    w.fail = false;
    expect(await round([f('x')])).toEqual([]);
    expect(watch.list()[0].next).toBe(w.time + 24 * HOUR);
  });

  it('zamanı gelmeden ve sahiplik görünmeden taramaz, yeniden açılınca kaldığı yerden sürer', async () => {
    const { w, watch, round } = setup();
    watch.set('a.com', 24, stages);
    await round([f('x')]);
    w.time += HOUR;
    await watch.tick();
    expect(w.scans).toBe(1);
    w.mine = false;
    await round([f('x')]);
    expect(w.scans).toBe(1);
    expect(watch.list()[0].problem).toContain('Sahiplik');

    const again = setup(w.dir);
    again.w.time = w.time;
    expect(await again.round([f('x'), f('y')])).toEqual(['y']);
  });

  it('elle yapılan tarama görülmüş sayılır', async () => {
    const { w, watch, round } = setup();
    watch.set('a.com', 24, stages);
    await round([]);
    watch.record({ stage: 'sovalye', target: 'a.com', real: true, findings: [f('x')], checks: [] });
    expect(await round([f('x')])).toEqual([]);
    expect(w.notes).toEqual([]);
  });

  it('bozuk kaydı silmez, kenara alır', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bugcade-'));
    writeFileSync(join(dir, 'nobet.json'), '{yarım');
    expect(setup(dir).watch.list()).toEqual([]);
    expect(existsSync(join(dir, 'nobet.json.bozuk'))).toBe(true);
  });

  it('API: yalnızca doğrulanan alan nöbete girer', async () => {
    const zone: Record<string, string[]> = {};
    const dns = { txt: async () => [], mx: async () => [], caa: async () => 1, ds: async () => true };
    const api = createApi({ dir: mkdtempSync(join(tmpdir(), 'bugcade-')), lookup: async (n) => zone[n] ?? [], target: (host) => ({ host, dns }) });
    const server = createServer((q, s) => void api(q, s));
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/`;
    const post = (path: string, body: object) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ domain: 'a.com', ...body }) });
    const list = async (): Promise<Watch[]> => (await fetch(`${base}nobet`)).json();
    expect((await post('nobet', { every: 24, stages: ['ulak'] })).status).toBe(403);
    const { record } = await (await post('dogrula', {})).json();
    zone[record.name] = [record.value];
    expect((await post('nobet', { every: 1, stages: ['ulak'] })).status).toBe(400);
    expect((await post('nobet', { every: 24, stages: [] })).status).toBe(400);
    expect((await post('nobet', { every: 24, stages: ['ulak', 'yok'] })).status).toBe(200);
    await expect.poll(async () => (await list())[0].results).toMatchObject([{ stage: 'ulak', count: 2, fresh: [] }]);
    await post('nobet/kaldir', {});
    expect(await list()).toEqual([]);
    server.close();
  });
});
