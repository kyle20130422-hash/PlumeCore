/* PlumeCore 附加 ZIP 讀取器：讀取 nw.exe + package.nw 的 EXE 尾端資料 */
(function (global) {
  'use strict';

  function findEndRecord(buffer) {
    const min = Math.max(0, buffer.length - 22 - 0xffff);
    for (let i = buffer.length - 22; i >= min; i--) {
      if (buffer.readUInt32LE(i) === 0x06054b50) return i;
    }
    return -1;
  }

  function readZipEntry(buffer, wantedName) {
    if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
    const eocd = findEndRecord(buffer);
    if (eocd < 0) return null;
    const entryCount = buffer.readUInt16LE(eocd + 10);
    const centralSize = buffer.readUInt32LE(eocd + 12);
    const centralOffset = buffer.readUInt32LE(eocd + 16);
    // ZIP 內的 central/local offset 都是相對 ZIP 本身起點；自解壓 EXE 前面還有 PE bytes。
    const archiveStart = eocd - centralOffset - centralSize;
    const absoluteCentralOffset = archiveStart + centralOffset;
    if (archiveStart < 0 || absoluteCentralOffset + centralSize > eocd || absoluteCentralOffset > buffer.length) return null;
    let cursor = absoluteCentralOffset;
    for (let i = 0; i < entryCount && cursor + 46 <= buffer.length; i++) {
      if (buffer.readUInt32LE(cursor) !== 0x02014b50) return null;
      const method = buffer.readUInt16LE(cursor + 10);
      const compressedSize = buffer.readUInt32LE(cursor + 20);
      const uncompressedSize = buffer.readUInt32LE(cursor + 24);
      const nameLength = buffer.readUInt16LE(cursor + 28);
      const extraLength = buffer.readUInt16LE(cursor + 30);
      const commentLength = buffer.readUInt16LE(cursor + 32);
      const localOffset = archiveStart + buffer.readUInt32LE(cursor + 42);
      const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
      cursor += 46 + nameLength + extraLength + commentLength;
      if (name !== wantedName) continue;
      if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) return null;
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > buffer.length) return null;
      const compressed = buffer.subarray(dataStart, dataEnd);
      let output;
      if (method === 0) output = Buffer.from(compressed);
      else if (method === 8) output = require('zlib').inflateRawSync(compressed);
      else throw new Error(`不支援的 ZIP 壓縮方式：${method}`);
      if (output.length !== uncompressedSize) throw new Error(`封裝資料長度不符：${wantedName}`);
      return output;
    }
    return null;
  }

  function readFromExecutable(exePath, entryName) {
    try {
      const fs = require('fs');
      return readZipEntry(fs.readFileSync(exePath), entryName);
    } catch (_) { return null; }
  }

  global.PlumeArchive = Object.freeze({ readZipEntry, readFromExecutable });
})(window);
