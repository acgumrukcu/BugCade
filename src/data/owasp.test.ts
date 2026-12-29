import { describe, expect, it } from 'vitest';
import { coverage, OWASP, owaspOf } from './owasp';
import { SAMPLES } from './sampleScan';
import { STAGE_IDS, type Check } from './scan';

const at = (id: string) => OWASP.find((c) => c.id === id)!;

describe('OWASP kapsamı', () => {
  it('her bulgunun başlığına o avcı gerçekten bakar', () => {
    for (const stage of STAGE_IDS) for (const f of SAMPLES[stage].findings) expect(owaspOf(f, stage).hunters).toContain(stage);
    expect(owaspOf({ id: 'cve-nginx' }, 'antikaci').id).toBe('A03');
    expect(owaspOf({ id: 'sqlerror' }, 'simyaci').id).toBe('A05');
  });

  it('bakılmayan ve dışarıdan görülemeyen başlığı temiz saymaz', () => {
    const scans = [{ ...SAMPLES.simyaci, findings: [] }];
    expect(coverage(at('A05'), scans)).toEqual({ state: 'temiz' });
    expect(coverage(at('A03'), scans)).toEqual({ state: 'baska', left: ['antikaci'] });
    expect(coverage(at('A10'), scans)).toMatchObject({ state: 'kismi', left: ['tercuman'] });
    expect(coverage(at('A06'), scans)).toEqual({ state: 'gorulmez' });
    expect(coverage(at('A05'), [{ ...scans[0], checks: [{ name: 'Yansıyan XSS', result: 'belirsiz' }] }])).toMatchObject({ state: 'belirsiz' });
  });

  it('başlığı yalnızca kendi kontrolleriyle değerlendirir', () => {
    const checks: Check[] = [{ name: 'Yansıyan XSS', result: 'yok' }, { name: 'Açık yönlendirme', result: 'belirsiz' }, { name: 'Parola formları', result: 'temiz' }, { name: 'Hata ayrıntıları', result: 'yok' }];
    const scans = [{ ...SAMPLES.simyaci, findings: [], checks }];
    expect(coverage(at('A04'), scans)).toMatchObject({ state: 'kismi', checks: [] });
    expect(coverage(at('A05'), scans)).toMatchObject({ state: 'yok' });
    expect(coverage(at('A01'), scans)).toMatchObject({ state: 'belirsiz' });
    expect(coverage(at('A05'), [{ ...scans[0], checks: [checks[0], { name: 'Şablon enjeksiyonu', result: 'temiz' }] }])).toMatchObject({ state: 'kismi' });
    expect(coverage(at('A05'), [SAMPLES.simyaci])).toMatchObject({ state: 'acik' });
    expect(coverage(at('A05'), [SAMPLES.simyaci])).toEqual({ state: 'acik', count: 3 });
  });
});
