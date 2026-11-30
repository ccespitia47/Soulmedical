import { inflateRawSync } from 'zlib';
import { encryptedZip } from './zip-crypto';

// ── Descifrado ZipCrypto mínimo (el mismo algoritmo que usa Windows) ──────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32Byte = (crc: number, b: number) => (CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8)) >>> 0;

function zipCryptoDecrypt(data: Buffer, password: string): Buffer {
  let k0 = 0x12345678;
  let k1 = 0x23456789;
  let k2 = 0x34567890;
  const update = (b: number) => {
    k0 = crc32Byte(k0, b);
    k1 = (Math.imul((k1 + (k0 & 0xff)) >>> 0, 134775813) + 1) >>> 0;
    k2 = crc32Byte(k2, k1 >>> 24);
  };
  for (const b of Buffer.from(password, 'utf8')) update(b);
  const out = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) {
    const temp = (k2 | 2) & 0xffff;
    const c = data[i] ^ ((Math.imul(temp, temp ^ 1) >>> 8) & 0xff);
    update(c);
    out[i] = c;
  }
  return out.subarray(12); // cabecera de cifrado de 12 bytes
}

/** Lee las entradas desde el directorio central (tamaños fiables). */
function entries(zip: Buffer) {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  const list: { name: string; flags: number; method: number; data: Buffer }[] = [];
  for (let i = 0; i < count; i++) {
    const flags = zip.readUInt16LE(p + 8);
    const method = zip.readUInt16LE(p + 10);
    const csize = zip.readUInt32LE(p + 20);
    const nlen = zip.readUInt16LE(p + 28);
    const elen = zip.readUInt16LE(p + 30);
    const clen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const name = zip.subarray(p + 46, p + 46 + nlen).toString('utf8');
    const lnlen = zip.readUInt16LE(local + 26);
    const lelen = zip.readUInt16LE(local + 28);
    const start = local + 30 + lnlen + lelen;
    list.push({ name, flags, method, data: zip.subarray(start, start + csize) });
    p += 46 + nlen + elen + clen;
  }
  return list;
}

describe('encryptedZip', () => {
  it('produce un Buffer no vacío con firma PK', async () => {
    const zip = await encryptedZip(
      [
        { name: 'a.txt', buffer: Buffer.from('hola') },
        { name: 'b.txt', buffer: Buffer.from('mundo') },
      ],
      'password123',
    );
    expect(Buffer.isBuffer(zip)).toBe(true);
    expect(zip.length).toBeGreaterThan(50);
    // Firma ZIP estándar (PK\003\004)
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
  });

  it('usa ZipCrypto (no AES) y al descifrar devuelve el PDF intacto — lo que hace Windows', async () => {
    const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5000, 7), Buffer.from('%%EOF')]);
    const zip = await encryptedZip([{ name: 'Juan Pérez.pdf', buffer: pdf }], '1020304050');
    const [entry] = entries(zip);
    expect(entry.name).toBe('Juan Pérez.pdf');
    expect(entry.flags & 1).toBe(1); // cifrado
    expect(entry.method).not.toBe(99); // 99 = AES (no lo abre Windows)
    const plain = zipCryptoDecrypt(entry.data, '1020304050');
    const content = entry.method === 8 ? inflateRawSync(plain) : plain;
    expect(content.equals(pdf)).toBe(true);
  });

  it('rechaza si password vacía', async () => {
    await expect(encryptedZip([{ name: 'x', buffer: Buffer.alloc(0) }], '')).rejects.toThrow();
  });
});
