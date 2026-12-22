'use strict';

// One replaceable, atomic snapshot per session. Independent VS Code windows
// never share a writer. The reader cannot choose paths through tool arguments.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_COUNT = 120;
const MAX_AGE = 90 * 86400000;

function projectId(root) {
  const real = fs.realpathSync.native(root);
  const key = process.platform === 'win32' ? real.toLowerCase() : real;
  return createHash('sha256').update(key).digest('hex');
}

class Library {
  constructor(project, base = path.join(os.homedir(), '.codestudy', 'v1')) {
    this.dir = path.join(base, projectId(project));
  }

  file(id) {
    if (!ID.test(id)) throw new Error('无效的记录标识');
    return path.join(this.dir, id + '.json');
  }

  ids() {
    try {
      return fs.readdirSync(this.dir, { withFileTypes: true })
        .filter(f => f.isFile() && f.name.endsWith('.json') && ID.test(f.name.slice(0, -5)))
        .map(f => f.name.slice(0, -5));
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
  }

  put(data) {
    const file = this.file(data.id);
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const tmp = file + '.' + process.pid + '.tmp';
    try {
      fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600, flag: 'wx' });
      fs.renameSync(tmp, file);
    } finally {
      try { fs.unlinkSync(tmp); } catch { /* already renamed */ }
    }
  }

  list(prune = false) {
    const result = [];
    for (const id of this.ids()) {
      try {
        const data = JSON.parse(fs.readFileSync(this.file(id), 'utf8'));
        if (data.schema !== 1 || data.id !== id || !Array.isArray(data.rows) ||
            !Array.isArray(data.events) || !Number.isFinite(data.updated)) continue;
        if (data.updated < Date.now() - MAX_AGE) {
          if (prune) this.remove(id);
          continue;
        }
        result.push(data);
      } catch (e) {
        if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e;
      }
    }
    result.sort((a,b) => b.updated - a.updated);
    if (prune) for (const old of result.slice(MAX_COUNT)) this.remove(old.id);
    return result.slice(0, MAX_COUNT);
  }

  remove(id) {
    try { fs.unlinkSync(this.file(id)); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }

  forget() {
    for (const id of this.ids()) this.remove(id);
  }
}
module.exports = { Library, projectId };
