import { crc32, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createZipArchive, normalizeEntryPath, type ZipEntry } from './ZipArchiveWriter';

type ReadEntry = Readonly<{ name: string; flags: number; method: number; data: Buffer }>;

const readZip = (zip: Buffer): readonly ReadEntry[] => {
  const eocd = zip.length - 22;
  expect(zip.readUInt32LE(eocd)).toBe(0x06054b50);
  const count = zip.readUInt16LE(eocd + 10);
  let at = zip.readUInt32LE(eocd + 16);
  const entries: ReadEntry[] = [];
  for (let i = 0; i < count; i++) {
    expect(zip.readUInt32LE(at)).toBe(0x02014b50);
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    entries.push(readLocal(zip, local, zip.readUInt32LE(at + 16)));
    at += 46 + nameLength;
  }
  return entries;
};

const readLocal = (zip: Buffer, at: number, expectedCrc: number): ReadEntry => {
  expect(zip.readUInt32LE(at)).toBe(0x04034b50);
  const flags = zip.readUInt16LE(at + 6);
  const method = zip.readUInt16LE(at + 8);
  const compressed = zip.readUInt32LE(at + 18);
  const nameLength = zip.readUInt16LE(at + 26);
  const start = at + 30 + nameLength;
  const body = zip.subarray(start, start + compressed);
  const data = method === 8 ? inflateRawSync(body) : Buffer.from(body);
  expect(crc32(data)).toBe(expectedCrc);
  return { name: zip.subarray(at + 30, start).toString('utf8'), flags, method, data };
};

const date = new Date(2026, 11, 21, 10, 30, 0);
const text = (path: string, value: string): ZipEntry => ({ path, data: Buffer.from(value, 'utf8') });

describe('createZipArchive', () => {
  it('creates a valid empty archive', () => {
    const zip = createZipArchive([], date);
    expect(zip.length).toBe(22);
    expect(readZip(zip)).toEqual([]);
  });

  it('round-trips text and binary files with crc and sizes', () => {
    const binary = Buffer.from([0, 255, 1, 254, 0, 0, 10, 13]);
    const entries = readZip(createZipArchive([text('src/a.ts', 'export const a = 1;\n'.repeat(50)), { path: 'img/x.bin', data: binary }], date));
    expect(entries.map(e => e.name)).toEqual(['src/a.ts', 'img/x.bin']);
    expect(entries[0].data.toString('utf8')).toBe('export const a = 1;\n'.repeat(50));
    expect(entries[0].method).toBe(8);
    expect(entries[1].data.equals(binary)).toBe(true);
    expect(entries[1].method).toBe(0);
  });

  it('stores non-ASCII names as UTF-8 with the language encoding flag', () => {
    const [entry] = readZip(createZipArchive([text('docs/設計.md', '内容')], date));
    expect(entry.name).toBe('docs/設計.md');
    expect(entry.flags & 0x0800).toBe(0x0800);
    expect(entry.data.toString('utf8')).toBe('内容');
  });

  it('normalizes backslashes and leading slashes in entry paths', () => {
    expect(normalizeEntryPath('\\src\\lib\\a.ts')).toBe('src/lib/a.ts');
    expect(readZip(createZipArchive([text('src\\b.ts', 'b')], date))[0].name).toBe('src/b.ts');
  });

  it('handles empty files', () => {
    const [entry] = readZip(createZipArchive([text('empty.txt', '')], date));
    expect(entry.data.length).toBe(0);
  });

  it('rejects more entries than a zip without zip64 can hold', () => {
    const entry = text('a.txt', 'a');
    const entries = Array.from({ length: 0x10000 }, () => entry);
    expect(() => createZipArchive(entries, date)).toThrow('Too many files for a zip archive.');
  });
});
