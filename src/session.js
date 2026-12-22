'use strict';

const { randomBytes, createHmac } = require('node:crypto');
const { topic } = require('./coach');

// Line numbers are zero-based until displayed. A pause must end in another
// small edit on the same line, with no interruption in between.
const MIN_PAUSE = 8000;
const MAX_PAUSE = 90000;
const MAX_GAP = 2000;
const MIN_INTERVALS = 4;
const HISTORY = 48;

function note(row, label) {
  if (row.sequence.at(-1) === label) return;
  row.sequence.push(label);
  if (row.sequence.length > 8) row.sequence.shift();
}

class Session {
  constructor(origin = 0) {
    this.origin = origin;
    this.events = [];
    this.rows = new Map();
    this.errors = new Map();
    this.key = randomBytes(32);
    this.skipped = 0;
    this.displaced = 0;
    this.interrupt();
  }

  trace(line, kind, now, duration) {
    const at = Math.max(0, Math.round(now - this.origin));
    const last = this.events.at(-1);
    if (last && last.kind === kind && last.line === line + 1 && at - last.end < 1500 && !duration) {
      last.end = at;
      last.count++;
    } else {
      this.events.push({ at, end: at, line: line + 1, kind, count: 1, duration });
      if (this.events.length > 350) this.events.shift();
    }
  }

  interrupt() {
    this.last = null;
    this.history = [];
    this.line = null;
    this.operator = null;
    this.errors.clear();
  }

  // Keep only a short, session-specific history for the current line.
  fingerprint(text) {
    return createHmac('sha256', this.key).update(text).digest('base64url');
  }

  // Only disclose a change between two allow-listed operator tokens when
  // the text on both sides is identical. Never persist the context digest.
  readOperator(text) {
    const matches = [...text.matchAll(/===|!==|==|!=|<=|>=|<|>|=/g)];
    if (matches.length !== 1) return null;
    const {0:value,index}=matches[0];
    const context=this.fingerprint(text.slice(0,index)+'\0'+text.slice(index+value.length));
    return { value, context };
  }

  cursor(line, text) {
    if (line === this.line) return;
    this.line = line;
    this.last = null;
    this.history = [this.fingerprint(text)];
    this.operator = this.readOperator(text);
  }

  diagnostics(lines, now) {
    const next = new Map();
    for (const line of lines) {
      next.set(line, this.errors.get(line) || { since: now, edited: false });
    }
    for (const [line, error] of this.errors) {
      if (error.edited && !next.has(line)) {
        const row = this.rows.get(line);
        row.cleared++;
        note(row, '报错消失');
        this.trace(line, '报错消失', now);
      }
    }
    this.errors = next;
  }

  // Apply disjoint edits bottom-up in the original coordinate system.
  // Keep unaffected lines aligned. Discard ambiguous joins and splits.
  rebase(changes, count = true) {
    this.interrupt();
    if (count) this.skipped++;
    for (const { start, end, added, atStart, atEnd } of changes) {
      const delta = added - (end - start);
      const moved = new Map();
      for (const [line, row] of this.rows) {
        if (line < start) moved.set(line, row);
        else if (line > end) moved.set(line + delta, row);
        else if (line === end && atStart) moved.set(line + delta, row);
        else if (line === start && atEnd) moved.set(line, row);
        else this.displaced++;
      }
      this.rows = moved;
    }
  }

  edit({ line, inserted, removed, reason, text }, now) {
    const row = this.rows.get(line) || {
      lineEdits: 0, intervals: 0, elapsed: 0, pauses: 0, longest: 0,
      revisions: 0, undo: 0, redo: 0, restored: false, cleared: 0, sequence: [],
      repairs: 0, errorEdits: 0, mark: '', operators:[]
    };
    this.rows.set(line, row);
    row.lineEdits++;
    if (reason === 'undo') row.undo++;
    else if (reason === 'redo') row.redo++;
    else if (removed > 0) row.revisions++;

    if (this.line !== line) {
      this.last = null;
      this.history = [];
      this.operator = null;
      this.line = line;
    }
    const single = !reason && inserted === 1 && removed === 0;
    const repair = reason === 'undo' || (!reason && removed > 0);
    if (repair && (!this.last?.repair || now - this.last.time > 1500)) row.repairs++;
    row.topic = topic(text);
    if (this.last) {
      const gap = now - this.last.time;
      if (gap >= MIN_PAUSE && gap <= MAX_PAUSE) {
        row.pauses++;
        row.longest = Math.max(row.longest, gap);
        note(row, '停顿 ' + (gap / 1000).toFixed(1) + ' 秒');
        this.trace(line, '停顿', now, Math.round(gap));
      }
      if (single && this.last.single && gap >= 20 && gap <= MAX_GAP) {
        row.intervals++;
        row.elapsed += gap;
      }
    }
    const error = this.errors.get(line);
    if (error && !error.edited && now - error.since >= 1500) {
      error.edited = true;
      row.errorEdits++;
      this.trace(line, '该行有报错', now);
      note(row, '该行有报错');
    }
    const kind = reason === 'undo' ? '撤销' : reason === 'redo' ? '重做' : single ? '输入' : '删改';
    note(row, kind);
    this.trace(line, kind, now);
    const op = this.readOperator(text);
    if (op && op.context===this.operator?.context && op.value!==this.operator.value) {
      const transition=this.operator.value+' → '+op.value;
      row.operators.push(transition);
      if (row.operators.length>8) row.operators.shift();
      this.trace(line,transition,now);
    }
    if (op) this.operator=op;
    const hash = this.fingerprint(text);
    if (hash !== this.history.at(-1)) {
      if (this.history.includes(hash)) {
        row.restored = true;
        note(row, '恢复先前内容');
        this.trace(line, '恢复先前内容', now);
      }
      this.history.push(hash);
      if (this.history.length > HISTORY) this.history.shift();
    }
    this.last = { single, repair, time: now };
  }

  summary() {
    return [...this.rows].map(([line, row]) => ({
      line: line + 1, edits: row.lineEdits,
      speed: row.intervals >= MIN_INTERVALS ? 1000 * row.intervals / row.elapsed : null,
      samples: row.intervals, pauses: row.pauses, longest: row.longest / 1000,
      revisions: row.revisions, undo: row.undo, redo: row.redo,
      restored: row.restored, cleared: row.cleared, sequence: [...row.sequence],
      repairs: row.repairs, topic: row.topic, errorEdits: row.errorEdits, mark: row.mark,
      operators: [...row.operators]
    })).sort((a, b) => a.line - b.line);
  }
}

function describe(row) {
  const parts = [row.edits + ' 次编辑'];
  if (row.speed !== null) parts.push(row.speed.toFixed(1) + ' 字符/秒（' + row.samples + ' 个间隔）');
  if (row.pauses) parts.push('停顿 ' + row.pauses + ' 次，最长 ' + row.longest.toFixed(1) + ' 秒');
  if (row.revisions) parts.push('删除或替换 ' + row.revisions + ' 次');
  if (row.undo) parts.push('撤销 ' + row.undo + ' 次');
  if (row.redo) parts.push('重做 ' + row.redo + ' 次');
  if (row.restored) parts.push('曾恢复至先前内容');
  if (row.cleared) parts.push('编辑后该行报错消失 ' + row.cleared + ' 次');
  if (row.mark) parts.push(row.mark);
  if (row.operators?.length) parts.push('符号变化 '+row.operators.join('，'));
  return parts.join(' · ');
}

function report(name, session, stopped) {
  const rows = session.summary();
  const fastest = rows.filter(r => r.speed !== null).sort((a, b) => b.speed - a.speed)[0];
  const longest = rows.filter(r => r.pauses).sort((a, b) => b.longest - a.longest)[0];
  const out = [
    '# 代码复盘 · ' + name + (stopped ? '（已停止）' : '（本轮快照）'), '',
    '行号对应采样时的文件。速度仅估算连续单字符插入。停顿是同一行两次编辑间隔 8–90 秒，原因未知。',
    '恢复内容、撤销和报错消失都不能证明逻辑正确。自动编辑也可能影响统计。', ''
  ];
  if (fastest) out.push('- 连续输入最快的采样行 L' + fastest.line + '，约 ' + fastest.speed.toFixed(1) + ' 字符/秒');
  if (longest) out.push('- 最长停顿在 L' + longest.line + '，约 ' + longest.longest.toFixed(1) + ' 秒');
  if (session.skipped) out.push('- 未统计 ' + session.skipped + ' 次批量或跨行编辑');
  if (session.displaced) out.push('- 因内容替换或行号不明确，已舍弃 ' + session.displaced + ' 条旧行记录');
  out.push('', '## 按行查看', '');
  if (!rows.length) out.push('暂无可分析的单行编辑。');
  for (const row of rows) {
    out.push('- L' + row.line + '　' + describe(row));
    if (row.sequence.length > 1) out.push('  - 最近的变化顺序　' + row.sequence.join(' → '));
  }
  return out.join('\n') + '\n';
}

const prompt = '请结合我指定的代码和下面的编辑记录，找出一处写得流畅、另一处值得复盘的地方。'
  + '区分观察和推测，证据不足就说明。先问我一个具体问题，等我回答后再给最小提示。请不要改代码或直接给答案。';

module.exports = { Session, describe, report, prompt };
