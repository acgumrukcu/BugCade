/**
 * Testler için sertifika üretir. Bilgisayardaki openssl komutu kullanılmaz: macOS'ta bu ad
 * LibreSSL'dir ve bazı seçenekleri farklıdır.
 */
import { generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';

export interface TestCert {
  key: string;
  cert: string;
  privateKey: KeyObject;
  name: string;
}
export interface CertOptions {
  name?: string;
  /** Sertifikanın kapsadığı alan adı. */
  san?: string;
  days?: number;
  bits?: number;
  /** Verilmezse sertifika kendi kendine imzalanır. */
  issuer?: TestCert;
}

const der = (tag: number, ...parts: Buffer[]): Buffer => {
  const body = Buffer.concat(parts);
  const size = body.length < 128 ? [body.length] : body.length < 256 ? [0x81, body.length] : [0x82, body.length >> 8, body.length & 255];
  return Buffer.concat([Buffer.from([tag, ...size]), body]);
};
const seq = (...parts: Buffer[]) => der(0x30, ...parts);
const oid = (hex: string) => der(0x06, Buffer.from(hex, 'hex'));
const cn = (name: string) => seq(der(0x31, seq(oid('550403'), der(0x0c, Buffer.from(name)))));
const time = (d: Date) => der(0x17, Buffer.from(`${d.toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`));
const SHA256_RSA = seq(oid('2a864886f70d01010b'), der(0x05));

export function makeCert({ name = 'test', san = 'localhost', days = 90, bits = 2048, issuer }: CertOptions = {}): TestCert {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: bits });
  const now = Date.now();
  const serial = Buffer.concat([Buffer.from([1]), randomBytes(8)]);
  const names = seq(oid('551d11'), der(0x04, seq(der(0x82, Buffer.from(san)))));
  const body = seq(
    der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, serial), SHA256_RSA, cn(issuer?.name ?? name),
    seq(time(new Date(now - 60_000)), time(new Date(now + days * 86_400_000))), cn(name),
    publicKey.export({ type: 'spki', format: 'der' }), der(0xa3, seq(names)),
  );
  const signature = sign('sha256', body, issuer?.privateKey ?? privateKey);
  const cert = seq(body, SHA256_RSA, der(0x03, Buffer.from([0]), signature));
  return {
    name, privateKey, key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    cert: `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----\n`,
  };
}
