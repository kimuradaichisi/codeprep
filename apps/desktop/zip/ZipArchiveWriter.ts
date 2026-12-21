import { crc32, deflateRawSync } from 'node:zlib';

export type ZipEntry = Readonly<{
  path: string;
  data: Uint8Array;
}>;

const MAX_ENTRIES = 0xffff;
const MAX_SIZE = 0xffffffff;
const UTF8_FLAG = 0x0800;
const DEFLATE = 8;
const STORE = 0;

type EncodedEntry = Readonly<{
  name: Buffer;
  crc: number;
  method: number;
  body: Buffer;
  size: number;
}>;

export const createZipArchive = (entries: readonly ZipEntry[], date: Date): Buffer => {
  if (entries.length > MAX_ENTRIES) throw new Error('Too many files for a zip archive.');
  const { time, day } = toDosDateTime(date);
  const encoded = entries.map(encodeEntry);
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of encoded) {
    const local = Buffer.concat([localHeader(entry, time, day), entry.body]);
    centrals.push(centralHeader(entry, time, day, offset));
    locals.push(local);
    offset += local.length;
  }
  const central = Buffer.concat(centrals);
  return Buffer.concat([...locals, central, endOfCentral(encoded.length, central.length, offset)]);
};

const encodeEntry = (entry: ZipEntry): EncodedEntry => {
  if (entry.data.length > MAX_SIZE) throw new Error(`File is too large for a zip archive: ${entry.path}`);
  const raw = Buffer.from(entry.data);
  const deflated = deflateRawSync(raw);
  const useDeflate = deflated.length < raw.length;
  return {
    name: Buffer.from(normalizeEntryPath(entry.path), 'utf8'),
    crc: crc32(raw),
    method: useDeflate ? DEFLATE : STORE,
    body: useDeflate ? deflated : raw,
    size: raw.length,
  };
};

export const normalizeEntryPath = (path: string): string =>
  path.replace(/\\/g, '/').replace(/^\/+/, '');

const localHeader = (entry: EncodedEntry, time: number, day: number): Buffer => {
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  writeEntryFields(header, 6, entry, time, day);
  header.writeUInt16LE(entry.name.length, 26);
  header.writeUInt16LE(0, 28);
  return Buffer.concat([header, entry.name]);
};

const centralHeader = (entry: EncodedEntry, time: number, day: number, offset: number): Buffer => {
  const header = Buffer.alloc(46);
  header.writeUInt32LE(0x02014b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(20, 6);
  writeEntryFields(header, 8, entry, time, day);
  header.writeUInt16LE(entry.name.length, 28);
  header.writeUInt32LE(offset, 42);
  return Buffer.concat([header, entry.name]);
};

const writeEntryFields = (header: Buffer, at: number, entry: EncodedEntry, time: number, day: number): void => {
  header.writeUInt16LE(UTF8_FLAG, at);
  header.writeUInt16LE(entry.method, at + 2);
  header.writeUInt16LE(time, at + 4);
  header.writeUInt16LE(day, at + 6);
  header.writeUInt32LE(entry.crc, at + 8);
  header.writeUInt32LE(entry.body.length, at + 12);
  header.writeUInt32LE(entry.size, at + 16);
};

const endOfCentral = (count: number, centralSize: number, centralOffset: number): Buffer => {
  if (centralOffset > MAX_SIZE) throw new Error('Selected files are too large for a zip archive.');
  const record = Buffer.alloc(22);
  record.writeUInt32LE(0x06054b50, 0);
  record.writeUInt16LE(count, 8);
  record.writeUInt16LE(count, 10);
  record.writeUInt32LE(centralSize, 12);
  record.writeUInt32LE(centralOffset, 16);
  return record;
};

const toDosDateTime = (date: Date): Readonly<{ time: number; day: number }> => {
  const year = Math.max(date.getFullYear(), 1980);
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 7) | date.getDate(),
  };
};
