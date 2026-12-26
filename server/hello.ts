/**
 * Elle kurulan TLS ClientHello. Güncel OpenSSL eski sürümleri ve 3DES, RC4 gibi
 * şifreleri hiç desteklemediği için sunucunun bunları kabul edip etmediği ancak
 * böyle sorulabilir. El sıkışma tamamlanmaz: ServerHello görülünce bağlantı kapanır.
 */
import { randomBytes } from 'node:crypto';
import { connect, isIP } from 'node:net';

export const VERSION = { ssl3: 0x0300, tls10: 0x0301, tls11: 0x0302, tls12: 0x0303, tls13: 0x0304 };

export const SUITES = {
  tls13: [0x1301, 0x1302, 0x1303],
  /** Oturum anahtarını geçici üreten (ileri gizlilikli) paketler. */
  forward: [
    0xc02f, 0xc030, 0xc02b, 0xc02c, 0xcca8, 0xcca9, 0xccaa, 0x009e, 0x009f, 0xc013, 0xc014, 0xc009, 0xc00a,
    0xc027, 0xc028, 0xc023, 0xc024, 0x0033, 0x0039, 0x0067, 0x006b,
  ],
  staticRsa: [0x009c, 0x009d, 0x002f, 0x0035, 0x003c, 0x003d],
  tripleDes: [0x000a, 0xc012, 0xc008, 0x0016, 0x0013],
  rc4: [0x0005, 0x0004, 0xc011, 0xc007],
  /** Şifresiz, kimliksiz ve ihraç sınıfı paketler. */
  broken: [
    0x0001, 0x0002, 0x003b, 0xc010, 0xc006, 0x0034, 0x003a, 0x006c, 0x006d, 0x0018, 0x001b, 0xc018, 0xc019,
    0x0003, 0x0006, 0x0008, 0x0014, 0x0017, 0x0019,
  ],
};
export const LEGACY = [...SUITES.forward, ...SUITES.staticRsa, ...SUITES.tripleDes, ...SUITES.rc4];

const u8 = (n: number) => Buffer.from([n]);
const u16 = (n: number) => Buffer.from([n >> 8, n & 255]);
const vec8 = (b: Buffer) => Buffer.concat([u8(b.length), b]);
const vec16 = (b: Buffer) => Buffer.concat([u16(b.length), b]);
const list = (nums: number[]) => Buffer.concat(nums.map(u16));
const ext = (type: number, body: Buffer) => Buffer.concat([u16(type), vec16(body)]);

export function clientHello(host: string, version: number, suites: number[]): Buffer {
  const exts: Buffer[] = [];
  if (version > VERSION.ssl3) {
    if (!isIP(host)) exts.push(ext(0, vec16(Buffer.concat([u8(0), vec16(Buffer.from(host, 'ascii'))]))));
    exts.push(ext(10, vec16(list([0x001d, 0x0017, 0x0018, 0x0019]))), ext(11, vec8(u8(0))));
  }
  if (version >= VERSION.tls12) {
    exts.push(ext(13, vec16(list([0x0403, 0x0503, 0x0603, 0x0804, 0x0805, 0x0806, 0x0401, 0x0501, 0x0601, 0x0203, 0x0201]))));
  }
  if (version === VERSION.tls13) {
    exts.push(ext(43, vec8(u16(VERSION.tls13))), ext(51, vec16(Buffer.concat([u16(0x001d), vec16(randomBytes(32))]))));
  }
  const body = Buffer.concat([
    u16(Math.min(version, VERSION.tls12)),
    randomBytes(32),
    vec8(version === VERSION.tls13 ? randomBytes(32) : Buffer.alloc(0)),
    vec16(list(suites)),
    vec8(u8(0)),
    ...(exts.length ? [vec16(Buffer.concat(exts))] : []),
  ]);
  const handshake = Buffer.concat([u8(1), u8(0), vec16(body)]);
  return Buffer.concat([u8(22), u16(Math.min(version, VERSION.tls10)), vec16(handshake)]);
}

export type Reply =
  | { kind: 'kabul'; version: number; suite: number }
  | { kind: 'ret' }
  | { kind: 'belirsiz' };

/** Yanıt henüz tamamlanmadıysa undefined döner. */
export function parseReply(data: Buffer): Reply | undefined {
  if (data.length < 5) return undefined;
  if (data[0] === 21) return { kind: 'ret' };
  if (data[0] !== 22) return { kind: 'belirsiz' };
  const parts: Buffer[] = [];
  for (let at = 0; at + 5 <= data.length && data[at] === 22; ) {
    const end = at + 5 + data.readUInt16BE(at + 3);
    parts.push(data.subarray(at + 5, end));
    at = end;
  }
  const hs = Buffer.concat(parts);
  if (hs.length < 4) return undefined;
  if (hs[0] !== 2) return { kind: 'belirsiz' };
  const size = hs.readUIntBE(1, 3);
  if (hs.length < 4 + size) return undefined;
  const b = hs.subarray(4, 4 + size);
  if (b.length < 38) return { kind: 'belirsiz' };
  let version = b.readUInt16BE(0);
  let at = 35 + b[34];
  if (at + 3 > b.length) return { kind: 'belirsiz' };
  const suite = b.readUInt16BE(at);
  at += 5;
  while (at + 4 <= b.length) {
    const type = b.readUInt16BE(at);
    const len = b.readUInt16BE(at + 2);
    if (type === 43 && len === 2 && at + 6 <= b.length) version = b.readUInt16BE(at + 4);
    at += 4 + len;
  }
  return { kind: 'kabul', version, suite };
}

export function ask(host: string, port: number, version: number, suites: number[], timeout = 6000): Promise<Reply> {
  return new Promise((resolve) => {
    let data = Buffer.alloc(0);
    let open = false;
    const socket = connect({ host, port });
    const done = (reply: Reply) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(reply);
    };
    const timer = setTimeout(() => done({ kind: 'belirsiz' }), timeout);
    socket.on('connect', () => {
      open = true;
      socket.write(clientHello(host, version, suites));
    });
    socket.on('data', (chunk) => {
      data = Buffer.concat([data, chunk]);
      const reply = parseReply(data);
      if (reply) done(reply);
      else if (data.length > 70_000) done({ kind: 'belirsiz' });
    });
    // Bağlandıktan sonra tek bayt göndermeden kapatmak da bir ret biçimidir.
    const closed = () => done({ kind: open && data.length === 0 ? 'ret' : 'belirsiz' });
    socket.on('error', closed);
    socket.on('close', closed);
  });
}
