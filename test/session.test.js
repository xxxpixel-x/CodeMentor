'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Session, report } = require('../src/session');
const { createLive } = require('../src/live');

function add(session, time, line = 0, text = 'x') {
  session.edit({ line, inserted: 1, removed: 0, text }, time);
}

test('speed uses short intervals on one line, independent of pauses', () => {
  const s = new Session();
  for (let i = 1; i <= 6; i++) add(s, 200 * i, 13, 'x'.repeat(i));
  add(s, 15200, 13, 'xxxxxxz');
  add(s, 27200, 14);
  const [a, b] = s.summary();
  assert.equal(a.line, 14);
  assert.equal(a.speed, 5);
  assert.equal(a.longest, 14);
  assert.equal(a.samples, 5);
  assert.equal(b.speed, null);
  assert.equal(b.pauses, 0);
  assert.match(report('main.ts', s, true), /L14，约 5.0 字符/);
});

test('losing focus, navigating to another line and idle time interrupt pauses', () => {
  const s = new Session();
  add(s, 0);
  s.interrupt();
  add(s, 20000);
  s.cursor(3, '');
  s.cursor(0, 'x');
  add(s, 40000);
  add(s, 131000);
  assert.equal(s.summary()[0].pauses, 0);
});

test('restoring a line without undo is distinct from a cleared diagnostic', () => {
  const s = new Session();
  s.cursor(2, 'i < n');
  add(s, 0, 2, 'i <= n');
  s.edit({ line: 2, inserted: 0, removed: 1, text: 'i < n' }, 9000);
  const row = s.summary()[0];
  assert.equal(row.restored, true);
  assert.deepEqual(row.sequence, ['输入', '停顿 9.0 秒', '删改', '恢复先前内容']);
  assert.equal(row.undo, 0);
  assert.equal(row.cleared, 0);
  assert.equal(row.revisions, 1);
});

test('undo and redo do not inflate manual insertion speeds or deletions', () => {
  const s = new Session();
  for (const reason of ['undo', 'redo', 'undo', 'redo', 'undo']) {
    s.edit({ line: 0, inserted: 1, removed: 1, text: reason, reason }, s.summary()[0]?.edits * 50 || 0);
  }
  const row = s.summary()[0];
  assert.equal(row.undo, 3);
  assert.equal(row.redo, 2);
  assert.equal(row.speed, null);
  assert.equal(row.revisions, 0);
});

test('only a stable error followed by an edit on the same line and disappearance counts', () => {
  const s = new Session();
  s.diagnostics([0, 1], 0);
  add(s, 500, 0);
  add(s, 2200, 1);
  s.diagnostics([], 2800);
  assert.deepEqual(s.summary().map(r => r.cleared), [0, 1]);
  assert.match(report('main.ts', s, true), /该行有报错 → 输入 → 报错消失/);
});

test('inserted lines move positions, ambiguous changes drop stale statistics', () => {
  const s = new Session();
  add(s, 0, 0);
  add(s, 1000, 4);
  s.rebase([{ start: 0, end: 0, added: 2, atStart: true }]);
  assert.deepEqual(s.summary().map(r => r.line), [3, 7]);
  s.rebase([{ start: 2, end: 4, added: 0 }]);
  assert.deepEqual(s.summary().map(r => r.line), [5]);
  assert.equal(s.displaced, 1);
});

test('line text does not remain in the session or generated report', () => {
  const s = new Session();
  const privateText = 'my_private_line_content';
  s.cursor(0, privateText);
  add(s, 100, 0, privateText + '!');
  assert.ok(!JSON.stringify([s, [...s.rows], s.summary()]).includes(privateText));
  assert.ok(!report('example.py', s, false).includes(privateText));
  s.interrupt();
  assert.equal(s.history.length, 0);
});

test('live report writes only its own file, truncates old data and excludes it from Git', t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'codestudy-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const a = createLive(temp);
  const b = createLive(temp);
  try {
    a.write('longer content');
    a.write('摘要');
    b.write('unrelated');
  } finally {
    a.close();
    b.close();
  }
  assert.equal(fs.readFileSync(a.file, 'utf8'), '摘要');
  assert.equal(fs.readFileSync(b.file, 'utf8'), 'unrelated');
  assert.equal(fs.readFileSync(path.join(path.dirname(a.file), '.gitignore'), 'utf8'), '*\n');
});
