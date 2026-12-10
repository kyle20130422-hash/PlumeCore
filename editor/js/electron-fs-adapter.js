/* Electron File System Access compatibility adapter. It exposes only the
   directory/file operations needed by PlumeCore Hub, never Node.js itself. */
(function (global) {
  'use strict';
  if (!global.PlumeHost?.isElectron) return;

  const join = (base, name) => base ? `${base}/${name}` : name;
  const toBase64 = async value => {
    let bytes;
    if (value instanceof Blob) bytes = new Uint8Array(await value.arrayBuffer());
    else if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
    else if (ArrayBuffer.isView(value)) bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    else bytes = new TextEncoder().encode(String(value ?? ''));
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    return btoa(binary);
  };
  const fromBase64 = value => {
    const binary = atob(value || '');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  };

  class PlumeFileHandle {
    constructor(rootId, relativePath, name, mode = 'readwrite') { this.rootId = rootId; this.relativePath = relativePath; this.name = name; this.mode = mode; this.kind = 'file'; }
    async getFile() {
      const result = await global.PlumeHost.fs.readFile(this.rootId, this.relativePath);
      const bytes = fromBase64(result.base64);
      return {
        name: this.name, size: bytes.byteLength, lastModified: result.mtime || Date.now(), type: result.mimeType || '',
        text: async () => new TextDecoder().decode(bytes),
        arrayBuffer: async () => bytes.slice(0),
        slice: (start, end) => new Blob([bytes.slice(start, end)])
      };
    }
    async createWritable(options = {}) {
      if (this.mode !== 'readwrite') throw new DOMException('這個資料夾是唯讀授權。', 'NoModificationAllowedError');
      let latest = options.keepExistingData ? new Uint8Array(await (await this.getFile()).arrayBuffer()) : new Uint8Array(0);
      let position = 0;
      const bytesOf = async value => {
        if (value instanceof Blob) return new Uint8Array(await value.arrayBuffer());
        if (value instanceof ArrayBuffer) return new Uint8Array(value);
        if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
        return new TextEncoder().encode(String(value ?? ''));
      };
      const writeAt = (chunk, offset) => {
        const next = new Uint8Array(Math.max(latest.length, offset + chunk.length));
        next.set(latest);
        next.set(chunk, offset);
        latest = next;
        position = offset + chunk.length;
      };
      return {
        write: async value => {
          if (value && typeof value === 'object' && value.type === 'seek') { position = Math.max(0, Number(value.position) || 0); return; }
          if (value && typeof value === 'object' && value.type === 'truncate') { latest = latest.slice(0, Math.max(0, Number(value.size) || 0)); position = Math.min(position, latest.length); return; }
          if (value && typeof value === 'object' && value.type === 'write') {
            const chunk = await bytesOf(value.data);
            writeAt(chunk, Number.isFinite(value.position) ? Math.max(0, value.position) : position);
            return;
          }
          const chunk = await bytesOf(value);
          writeAt(chunk, position);
        },
        close: async () => global.PlumeHost.fs.writeFile(this.rootId, this.relativePath, await toBase64(latest)),
        abort: async () => { latest = new Uint8Array(0); position = 0; }
      };
    }
    async isSameEntry(other) { return !!other && other.kind === 'file' && global.PlumeHost.fs.sameEntry({rootId:this.rootId,relativePath:this.relativePath},{rootId:other.rootId,relativePath:other.relativePath}); }
  }

  class PlumeDirectoryHandle {
    constructor(descriptor, relativePath = '') {
      this.rootId = descriptor.rootId;
      this.rootName = descriptor.name || '資料夾';
      this.mode = descriptor.mode === 'read' ? 'read' : 'readwrite';
      this.relativePath = relativePath;
      this.name = relativePath ? relativePath.split('/').pop() : this.rootName;
      this.kind = 'directory';
    }
    async getDirectoryHandle(name, options = {}) {
      const relative = join(this.relativePath, name);
      await global.PlumeHost.fs.ensureDirectory(this.rootId, relative, !!options.create);
      return new PlumeDirectoryHandle({ rootId: this.rootId, name: this.rootName, mode: this.mode }, relative);
    }
    async getFileHandle(name, options = {}) {
      const relative = join(this.relativePath, name);
      await global.PlumeHost.fs.ensureFile(this.rootId, relative, !!options.create);
      return new PlumeFileHandle(this.rootId, relative, name, this.mode);
    }
    async *entries() {
      const items = await global.PlumeHost.fs.listDirectory(this.rootId, this.relativePath);
      for (const item of items) {
        const relative = join(this.relativePath, item.name);
        yield [item.name, item.kind === 'directory'
          ? new PlumeDirectoryHandle({ rootId: this.rootId, name: this.rootName, mode: this.mode }, relative)
          : new PlumeFileHandle(this.rootId, relative, item.name, this.mode)];
      }
    }
    async removeEntry(name, options = {}) { return global.PlumeHost.fs.removeEntry(this.rootId, join(this.relativePath, name), !!options.recursive); }
    async queryPermission(options = {}) { return options?.mode === 'readwrite' && this.mode !== 'readwrite' ? 'denied' : 'granted'; }
    async requestPermission(options = {}) { return this.queryPermission(options); }
    async isSameEntry(other) { return !!other && other.kind === 'directory' && global.PlumeHost.fs.sameEntry({rootId:this.rootId,relativePath:this.relativePath},{rootId:other.rootId,relativePath:other.relativePath}); }
  }

  global.PlumeElectronFS = Object.freeze({
    fromDescriptor: descriptor => descriptor ? new PlumeDirectoryHandle(descriptor) : null
  });

  global.showDirectoryPicker = async options => {
    const project = await global.PlumeHost.project?.getRoot?.();
    if (project && String(options?.id || '').startsWith('plumecore-project-')) return new PlumeDirectoryHandle(project);
    const descriptor = await global.PlumeHost.directories.pick({ mode: options?.mode || 'readwrite' });
    if (!descriptor) throw new DOMException('使用者取消資料夾選擇。', 'AbortError');
    return new PlumeDirectoryHandle(descriptor);
  };
})(window);
