import type { PluginBinaryInfo } from './binary.ts';
import type { ApplePluginTarget } from './targets.ts';

// Universal headers use big-endian integers, even for little-endian Mach-O slices.
const selectSlice = (input: Buffer, cpu: number): Buffer => {
  if (input.length < 8) throw new Error('Truncated Mach-O header.');
  const magic = input.readUInt32BE(0);
  if (magic !== 0xcafebabe && magic !== 0xcafebabf) return input;
  const wide = magic === 0xcafebabf;
  const stride = wide ? 32 : 20;
  const count = input.readUInt32BE(4);
  const end = 8 + count * stride;
  if (end > input.length) throw new Error('Truncated Mach-O slice table.');
  let slice: Buffer | undefined;
  for (let at = 8; at < end; at += stride) {
    const offset = wide
      ? Number(input.readBigUInt64BE(at + 8))
      : input.readUInt32BE(at + 8);
    const size = wide
      ? Number(input.readBigUInt64BE(at + 16))
      : input.readUInt32BE(at + 12);
    if (offset < end || size < 32 || offset + size > input.length)
      throw new Error('Invalid Mach-O slice range.');
    if (input.readUInt32BE(at) !== cpu) continue;
    if (slice) throw new Error('Ambiguous Mach-O CPU slices.');
    slice = input.subarray(offset, offset + size);
  }
  if (!slice) throw new Error('No matching Mach-O CPU slice.');
  return slice;
};

const cString = (data: Buffer, offset: number, end: number): string => {
  const bytes = data.subarray(offset, end);
  const nul = bytes.indexOf(0);
  if (nul < 0) throw new Error('Unterminated Mach-O string.');
  return bytes.toString('utf8', 0, nul);
};

// dyld uses a compressed trie, including in stripped binaries. Do not count
// imports or re-exports as implementations of the native entry point.
const exportedSymbols = (trie: Buffer): string[] => {
  const pending = [{ offset: 0, name: '' }];
  const visited = new Set<number>();
  const symbols: string[] = [];
  while (pending.length) {
    const node = pending.pop()!;
    if (
      visited.has(node.offset) ||
      node.offset >= trie.length ||
      node.name.length > 16384
    )
      throw new Error('Invalid Mach-O export trie.');
    visited.add(node.offset);
    let cursor = node.offset;
    const readUleb = (): number => {
      let value = 0;
      for (let shift = 0; shift <= 49 && cursor < trie.length; shift += 7) {
        const byte = trie[cursor++]!;
        value += (byte & 127) * 2 ** shift;
        if (!(byte & 128) && Number.isSafeInteger(value)) return value;
      }
      throw new Error('Invalid Mach-O export encoding.');
    };
    const size = readUleb();
    const end = cursor + size;
    if (end >= trie.length) throw new Error('Truncated Mach-O export trie.');
    if (size) {
      const flags = readUleb();
      if (!(flags & 8)) {
        readUleb(); // Symbol address.
        if (node.name.startsWith('_')) symbols.push(node.name.slice(1));
      }
      if (cursor > end) throw new Error('Invalid Mach-O terminal size.');
    }
    cursor = end;
    const children = trie[cursor++]!;
    for (let i = 0; i < children; i++) {
      const edge = cString(trie, cursor, trie.length);
      if (!edge) throw new Error('Empty Mach-O export edge.');
      cursor += Buffer.byteLength(edge) + 1;
      pending.push({ offset: readUleb(), name: node.name + edge });
    }
  }
  return symbols;
};

/**
 * Validates one Apple dynamic library without invoking a platform loader.
 * @param input - A thin Mach-O or a universal binary.
 * @param target - Required CPU and destination, distinguishing iPhone and Simulator.
 * @returns Loader information for the selected slice.
 */
export const inspectMachO = (
  input: Buffer,
  target: ApplePluginTarget
): PluginBinaryInfo => {
  const cpu = target.endsWith('-arm64') ? 0x100000c : 0x1000007;
  const platform = target.startsWith('macos-')
    ? 1
    : target.startsWith('ios-simulator-')
      ? 7
      : 2;
  const data = selectSlice(input, cpu);
  if (
    data.length < 32 ||
    data.readUInt32LE(0) !== 0xfeedfacf ||
    data.readUInt32LE(12) !== 6
  )
    throw new Error('Expected a 64-bit Mach-O dynamic library.');
  if (data.readUInt32LE(4) !== cpu)
    throw new Error('Mach-O CPU does not match ' + target);
  const commands = data.readUInt32LE(16);
  const end = 32 + data.readUInt32LE(20);
  if (end > data.length) throw new Error('Truncated Mach-O load commands.');
  const checked = (start: number, size: number): Buffer => {
    if (start < end || start + size > data.length)
      throw new Error('Invalid Mach-O table offset.');
    return data.subarray(start, start + size);
  };
  let offset = 32;
  let soname: string | undefined;
  let hasPlatform = false;
  let functions: string[] | undefined;
  let trie: Buffer | undefined;
  let symbols: Buffer | undefined;
  let strings: Buffer | undefined;
  const needed: string[] = [];
  const runpath: string[] = [];
  for (let i = 0; i < commands; i++) {
    if (offset + 8 > end) throw new Error('Truncated Mach-O command.');
    const command = data.readUInt32LE(offset) & 0x7fffffff; // Ignore LC_REQ_DYLD.
    const size = data.readUInt32LE(offset + 4);
    if (size < 8 || size % 8 || offset + size > end)
      throw new Error('Invalid Mach-O command length.');
    const word = (at: number): number => {
      if (at + 4 > size) throw new Error('Truncated Mach-O command.');
      return data.readUInt32LE(offset + at);
    };
    if (command === 0x32) {
      // LC_BUILD_VERSION records the destination separately from cputype.
      if (hasPlatform || word(8) !== platform || 24 + word(20) * 8 > size)
        throw new Error('Mach-O platform does not match ' + target);
      const minimum = word(12);
      if (!minimum || minimum > (platform === 1 ? 12 : 15) * 65536)
        throw new Error('Unsupported Mach-O minimum OS version for ' + target);
      hasPlatform = true;
    } else if ([0xc, 0xd, 0x18, 0x1f, 0x20, 0x23, 0x1c].includes(command)) {
      const start = word(8);
      if (start < (command === 0x1c ? 12 : 24) || start >= size)
        throw new Error('Invalid Mach-O load command string.');
      const name = cString(data, offset + start, offset + size);
      if (!name) throw new Error('Missing Mach-O library name or path.');
      if (command === 0xd) {
        if (soname) throw new Error('Duplicate Mach-O install name.');
        soname = name;
      } else if (command === 0x1c) runpath.push(name);
      else needed.push(name);
    } else if (command === 0x33 || command === 0x22) {
      // LC_DYLD_EXPORTS_TRIE or the export part of LC_DYLD_INFO[_ONLY].
      const entry = command === 0x33 ? 8 : 40;
      if (word(entry + 4)) trie = checked(word(entry), word(entry + 4));
    } else if (command === 0x19) {
      // LC_SEGMENT_64 uses an array of 80-byte section_64 records.
      const count = word(64);
      if (72 + count * 80 > size) throw new Error('Invalid Mach-O sections.');
      for (let j = 0; j < count; j++) {
        const at = offset + 72 + j * 80;
        if (data.toString('ascii', at, at + 11) !== '__muon_api\0') continue;
        if (
          data.toString('ascii', at + 16, at + 23) !== '__TEXT\0' ||
          functions
        )
          throw new Error('Invalid Mach-O function catalog.');
        const section = checked(
          data.readUInt32LE(at + 48),
          Number(data.readBigUInt64LE(at + 40))
        );
        const names = cString(section, 0, section.length);
        if (
          section.subarray(Buffer.byteLength(names)).some((byte) => byte !== 0)
        )
          throw new Error('Multiple Mach-O function catalogs.');
        functions = names.split('\n');
      }
    } else if (command === 2) {
      // LC_SYMTAB, nlist_64 fallback for libraries without a dyld trie.
      if (word(12)) {
        symbols = checked(word(8), word(12) * 16);
        strings = checked(word(16), word(20));
      }
    }
    offset += size;
  }
  if (!hasPlatform || offset !== end)
    throw new Error('Missing Mach-O platform or invalid commands.');
  if (!soname) throw new Error('Missing Mach-O install name.');
  const exports = trie ? exportedSymbols(trie) : [];
  if (!trie && symbols && strings) {
    for (let at = 0; at < symbols.length; at += 16) {
      // N_SECT | N_EXT, with a defined section and no N_PEXT or N_STAB.
      if (symbols[at + 4] !== 0x0f || !symbols[at + 5]) continue;
      const symbol = cString(strings, symbols.readUInt32LE(at), strings.length);
      if (symbol.startsWith('_')) exports.push(symbol.slice(1));
    }
  }
  return {
    exports,
    needed,
    soname,
    runpath,
    ...(functions ? { functions } : {}),
  };
};
