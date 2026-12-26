/** Yalnızca sahipliği DNS kaydıyla kanıtlanan alan adları taranır. */
import { createHmac, randomBytes } from 'node:crypto';
import { resolve4, resolveNs, resolveTxt, Resolver } from 'node:dns/promises';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { domainToASCII } from 'node:url';
import type { TxtRecord } from '../src/data/scan.ts';

export function normalizeHost(input: unknown): string | undefined {
  if (typeof input !== 'string' || input.length > 300) return undefined;
  const bare = input.trim().replace(/^[a-z]+:\/\//i, '').replace(/[/?#:].*$/, '').replace(/\.$/, '');
  const host = domainToASCII(bare).toLowerCase();
  const label = '[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?';
  return host.length <= 253 && new RegExp(`^(${label}\\.)+[a-z][a-z0-9-]*[a-z0-9]$`).test(host) ? host : undefined;
}

/** Bu kuruluma özel gizli anahtar; kod başka birinin kurulumunda geçmez. */
export function loadSecret(dir: string): string {
  const file = join(dir, 'secret');
  try {
    return readFileSync(file, 'utf8');
  } catch {
    mkdirSync(dir, { recursive: true });
    const secret = randomBytes(32).toString('hex');
    writeFileSync(file, secret, { mode: 0o600 });
    return secret;
  }
}

/** Kod, alan adına bağlıdır. www için kök alan adının kaydı istenir. */
export function recordFor(host: string, secret: string): TxtRecord {
  const zone = host.replace(/^www\./, '');
  const code = createHmac('sha256', secret).update(zone).digest('hex').slice(0, 32);
  return { name: `_bugcade.${zone}`, value: `bugcade-dogrulama=${code}` };
}

export type TxtLookup = (name: string) => Promise<string[]>;

const flat = (rows: string[][]) => rows.map((r) => r.join(''));

/** Önce sistem DNS'i, olmazsa alan adının kendi sunucuları: yeni kayıt önbelleğe takılmaz. */
export const lookupTxt: TxtLookup = async (name) => {
  const found = await resolveTxt(name).then(flat, () => []);
  if (found.some((v) => v.startsWith('bugcade-dogrulama='))) return found;
  for (let zone = name.split('.').slice(1); zone.length >= 2; zone = zone.slice(1)) {
    const servers = await resolveNs(zone.join('.')).catch(() => []);
    if (!servers.length) continue;
    const ips = (await Promise.all(servers.slice(0, 2).map((s) => resolve4(s).catch(() => [])))).flat();
    if (!ips.length) break;
    const direct = new Resolver({ timeout: 2500, tries: 1 });
    direct.setServers(ips.slice(0, 2));
    return direct.resolveTxt(name).then(flat, () => []);
  }
  return found;
};

/** Üst alan adının sahibi alt alan adlarını da tarayabilir. */
export async function isOwned(host: string, secret: string, lookup: TxtLookup = lookupTxt): Promise<boolean> {
  for (let labels = host.split('.'); labels.length >= 2; labels = labels.slice(1)) {
    const record = recordFor(labels.join('.'), secret);
    if ((await lookup(record.name)).includes(record.value)) return true;
  }
  return false;
}
