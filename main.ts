import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 1_048_576;
const MAX_DIMENSION = 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const IEND_TRAILER = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(slice: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < slice.byteLength; i++) {
    c = CRC_TABLE[(c ^ slice[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function verifyPngImage(buf: Buffer): void {
  if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES) {
    throw new Error(`Invalid image byte length: ${buf.byteLength} (must be 1..${MAX_BYTES})`);
  }
  if (buf.byteLength < 45 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('Invalid PNG signature');
  }
  const ihdrType = buf.subarray(12, 16).toString('ascii');
  if (ihdrType !== 'IHDR') {
    throw new Error(`Expected IHDR first chunk, got ${ihdrType}`);
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width < 1 || width > MAX_DIMENSION || height < 1 || height > MAX_DIMENSION) {
    throw new Error(`Image dimensions ${width}x${height} exceed ${MAX_DIMENSION}x${MAX_DIMENSION}`);
  }
  if (!buf.subarray(buf.byteLength - 12).equals(IEND_TRAILER)) {
    throw new Error('Missing valid PNG IEND trailer');
  }

  let offset = 8;
  let sawIend = false;
  while (offset < buf.byteLength) {
    if (offset + 12 > buf.byteLength) {
      throw new Error('Truncated PNG chunk header');
    }
    const length = buf.readUInt32BE(offset);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > buf.byteLength) {
      throw new Error('Truncated PNG chunk payload');
    }
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const expectedCrc = buf.readUInt32BE(offset + 8 + length);
    const actualCrc = crc32(buf.subarray(offset + 4, offset + 8 + length));
    if (expectedCrc !== actualCrc) {
      throw new Error(`CRC mismatch in PNG chunk ${type}`);
    }
    offset = chunkEnd;
    if (type === 'IEND') {
      sawIend = true;
      break;
    }
  }
  if (!sawIend || offset !== buf.byteLength) {
    throw new Error('Incomplete or trailing bytes after IEND');
  }
}

function main(): void {
  const rootDir = dirname(fileURLToPath(import.meta.url));
  const sourcePath = join(rootDir, 'entry.png');
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const targetPath = join(outputDir, 'entry.png');

  const imageBytes = readFileSync(sourcePath);
  verifyPngImage(imageBytes);

  mkdirSync(outputDir, { recursive: true });
  writeFileSync(targetPath, imageBytes);
}

main();
