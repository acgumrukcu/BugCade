import type { Check, Finding } from '../src/data/scan.ts';
import type { Dns } from './mail.ts';
import type { VersionSource } from './outdated.ts';

export interface Target {
  host: string;
  port?: number;
  httpPort?: number;
  /** Testlerde gerçek port numarasını yerel sunucununkine çevirir. */
  mapPort?: (port: number) => number;
  /** Testlerde DNS ve dış sürüm kaynakları yerine geçer. */
  dns?: Dns;
  versions?: VersionSource;
}

/** Kullanıcıya olduğu gibi gösterilebilen hata. */
export class ScanError extends Error {}

export type OnCheck = (check: Check) => void;

/** Kontrol sonuçlarını biriktirir ve oldukça bildirir. */
export function collector(onCheck: OnCheck) {
  const findings: Finding[] = [];
  const checks: Check[] = [];
  const report = (name: string, result: Check['result'], found: Finding[] = []) => {
    const check: Check = { name, result: found.length ? 'acik' : result };
    findings.push(...found.map((f) => ({ ...f, check: name })));
    checks.push(check);
    onCheck(check);
  };
  return { findings, checks, report };
}
