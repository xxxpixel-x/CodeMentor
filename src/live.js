'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Only started after explicit confirmation. Never open an existing report
// for writing, even if a user renames the new directory during a session.
function createLive(root) {
  const folder = fs.mkdtempSync(path.join(root, '.codestudy-'));
  fs.writeFileSync(path.join(folder, '.gitignore'), '*\n', { flag: 'wx' });
  const file = path.join(folder, 'review.md');
  const fd = fs.openSync(file, 'wx', 0o600);
  let closed = false;
  return {
    file,
    relative: path.basename(folder) + '/review.md',
    write(text) {
      const data = Buffer.from(text);
      let offset = 0;
      while (offset < data.length) {
        const written = fs.writeSync(fd, data, offset, data.length - offset, offset);
        if (!written) throw new Error('写入摘要失败');
        offset += written;
      }
      fs.ftruncateSync(fd, data.length);
    },
    close() {
      if (closed) return;
      closed = true;
      fs.closeSync(fd);
    }
  };
}

module.exports = { createLive };
