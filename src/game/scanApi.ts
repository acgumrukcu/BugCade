/** Bilgisayardaki tarama motoruyla konuşur. Motor yoksa oyun örnek veriyle sürer. */
import type { Check, Scan, ScanMessage, StageId, TxtRecord, Watch } from '../data/scan';

export interface Ownership {
  host: string;
  owned: boolean;
  record: TxtRecord;
}

/** Motor açıksa daha önce taranan alan adları, değilse null. */
export async function findEngine(): Promise<string[] | null> {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) return null;
  try {
    const body = await (await fetch('/api/durum')).json();
    return body.bugcade ? body.domains : null;
  } catch {
    return null;
  }
}

async function post(path: string, domain: string, extra: object = {}): Promise<Response> {
  const res = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ domain, ...extra }),
  }).catch(() => {
    throw new Error('Tarama motoruna ulaşılamadı. Terminalde npm start hâlâ çalışıyor mu, kontrol et.');
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? 'Tarama motoru beklenmedik bir yanıt verdi.');
  return res;
}

export const checkOwnership = async (domain: string): Promise<Ownership> => (await post('/api/dogrula', domain)).json();

const watchPost = async (path: string, domain: string, extra?: object): Promise<Watch[]> => (await post(path, domain, extra)).json();
export const saveWatch = (domain: string, every: number, stages: StageId[]) => watchPost('/api/nobet', domain, { every, stages });
export const removeWatch = (domain: string) => watchPost('/api/nobet/kaldir', domain);
export const scanSoon = (domain: string) => watchPost('/api/nobet/simdi', domain);
export const markSeen = (domain: string, stage: StageId) => watchPost('/api/nobet/goruldu', domain, { stage });

/** Motor yoksa ya da kapandıysa null. */
export async function loadWatches(): Promise<Watch[] | null> {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) return null;
  try {
    const list = await (await fetch('/api/nobet')).json();
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

export async function runScan(domain: string, stage: StageId, addresses: string, onCheck: (check: Check) => void): Promise<Scan> {
  const reader = (await post('/api/tara', domain, { stage, addresses })).body!.pipeThrough(new TextDecoderStream()).getReader();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
    if (done) throw new Error('Tarama yarıda kesildi. Yeniden dene.');
    text += value;
    const lines = text.split('\n');
    text = lines.pop()!;
    for (const line of lines) {
      const m = JSON.parse(line) as ScanMessage;
      if (m.type === 'adim') onCheck(m.check);
      else if (m.type === 'sonuc') return m.scan;
      else throw new Error(m.message);
    }
  }
}
