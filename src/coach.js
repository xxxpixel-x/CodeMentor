'use strict';

// These are cues to ask better questions, never assessments of ability.
const lessons = {
  '循环边界': [
    '最后一次进入循环时，变量的值应该是多少？',
    '用空输入和仅有一个元素的输入，分别列出每轮开始、结束时的值。',
    '写一个函数，返回有序数组中第一个不小于目标的下标。先给出空数组、重复值和目标比最大值大时的结果。'
  ],
  '条件判断': [
    '恰好等于临界值的输入，应该走哪个分支？',
    '把临界值前后各取一个值，先写预期，再代入实际条件。',
    '实现区间重叠判断。先定义两个区间只接触端点时算不算重叠，并各写一个测试。'
  ],
  '索引与切片': [
    '索引最小和最大各是多少，空输入还成立吗？',
    '在长度为 0、1、2 的序列上分别画出能读取的位置。',
    '实现取序列最后 n 项的函数。覆盖 n 为 0、超过长度和空输入的情况。'
  ],
  '函数与返回值': [
    '所有执行路径都会返回调用方需要的值吗？',
    '先给调用方写一个断言，再倒推参数、返回类型和缺省行为。',
    '写一个查找首个重复元素的函数。定义没找到时的返回值，先写三个测试。'
  ],
  '异步顺序': [
    '执行到这里时，哪些结果已经可用？',
    '把开始、完成和失败三个时刻写出来，检查谁在等待谁。',
    '写两个耗时不同的异步任务，保持输出与输入顺序一致，再模拟一次任务失败。'
  ],
  '异常处理': [
    '这条路径上最早可能失败的是哪一步？',
    '列出期望捕获的错误和应当继续向外传递的错误。',
    '写一个读取并校验数字的函数，分别处理空输入、格式错误和越界。'
  ],
  '变量更新': [
    '这行需要的是更新前的值，还是更新后的值？',
    '选一个最小输入，写下每一步更新前后各变量的值。',
    '一次遍历求数组第二大的不同值。先定义全部相等和只有一个值时的返回结果。'
  ],
  '编辑与验证': [
    '你预期这一步会产生什么结果？能用一个输入验证吗？',
    '保留一个会失败的最小例子，每次只修改一个条件再运行。',
    '把刚才反复修改的一小段提取成独立函数，写一个正常用例和一个反例，再尝试简化。'
  ]
};

function topic(text) {
  const t = text.trim();
  if (/^(#|\/\/|\/\*)/.test(t)) return '编辑与验证';
  if (/\b(await|async|Promise)\b/.test(t)) return '异步顺序';
  if (/\b(try|catch|except|throw|raise|finally)\b/.test(t)) return '异常处理';
  if (/\b(while|for|do|break|continue)\b/.test(t)) return '循环边界';
  if (/\b(if|elif|else|switch|case|match)\b|[<>]=?|[!=]==?/.test(t)) return '条件判断';
  if (/\w\s*\[/.test(t)) return '索引与切片';
  if (/\b(function|def|return|fn|func|yield)\b|=>/.test(t)) return '函数与返回值';
  if (/(\+\+|--|=)/.test(t)) return '变量更新';
  return '编辑与验证';
}

function rating(row, pendingPause = false) {
  if (row.mark === '已理解' || row.mark === '只是在阅读') return 0;
  return Number(row.pauses > 0 || pendingPause)
    + Number(row.repairs >= 2 || row.undo >= 2)
    + Number(row.errorEdits > 0 || row.cleared > 0)
    + (row.mark === '想再练习' ? 3 : 0);
}

function lesson(row) {
  const key = row?.topic || '编辑与验证';
  const [question, hint, exercise] = lessons[key] || lessons['编辑与验证'];
  return { line: row?.line, topic: key, question, hint, exercise };
}

function headline(data) {
  const rows = data.rows;
  const focus = rows.filter(r => rating(r) > 0)
    .sort((a,b) => rating(b) - rating(a) || b.longest - a.longest || b.repairs - a.repairs)[0];
  const fastest = rows.filter(r => r.speed !== null).sort((a,b) => b.speed - a.speed)[0];
  const sum = key => rows.reduce((n,r) => n + r[key], 0);
  const intervals = sum('samples');
  const seconds = rows.reduce((n,r) => n + (r.speed ? r.samples / r.speed : 0), 0);
  const measured = rows.reduce((n,r) => n + (r.speed ? r.samples : 0), 0);
  return {
    id: data.id, file: data.file, language: data.language, started: data.started,
    updated: data.updated, state: data.state !== '结束' && Date.now() - data.updated > 180000
      ? '最近无更新' : data.state,
    lines: rows.length, edits: sum('edits'), pauses: sum('pauses'), repairs: sum('repairs'),
    undos: sum('undo'), cleared: sum('cleared'), skipped: data.skipped, displaced: data.displaced,
    speed: intervals && seconds ? +(measured / seconds).toFixed(1) : null,
    fastest, focus
  };
}

function localDay(ms) {
  const d = new Date(ms);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}

function digest(sessions) {
  const days = new Map(), groups = new Map(), speeds = [];
  for (const s of sessions) {
    const h = headline(s);
    const day = localDay(s.started);
    const summary = days.get(day) || { day, sessions:0, edits:0, repairs:0, pauses:0, cleared:0 };
    summary.sessions++;
    for (const key of ['edits','repairs','pauses','cleared']) summary[key] += h[key];
    days.set(day, summary);
    if (h.speed) speeds.push(h.speed);
    const seen = new Set();
    for (const r of s.rows) {
      if (!rating(r)) continue;
      const entry = groups.get(r.topic) || { topic:r.topic, sessions:0, marked:0, combined:0, example:{ file:s.file, line:r.line, id:s.id } };
      if (!seen.has(r.topic)) entry.sessions++;
      seen.add(r.topic);
      if (r.mark === '想再练习') entry.marked++;
      if (rating(r) >= 2) entry.combined++;
      groups.set(r.topic, entry);
    }
  }
  const topics = [...groups.values()].sort((a,b) =>
    b.marked-a.marked || b.sessions-a.sessions || b.combined-a.combined);
  speeds.sort((a,b) => a-b);
  const mid = Math.floor(speeds.length/2);
  return {
    sessions: sessions.length, daily:[...days.values()].sort((a,b)=>b.day.localeCompare(a.day)),
    medianSpeed: speeds.length ? +((speeds[mid]+speeds[speeds.length-1-mid])/2).toFixed(1) : null,
    topics, practice: topics.slice(0,3).map(t => lesson(t))
  };
}

const guidance = '仅描述观测到的编辑行为。停顿原因未知，主题来自行文本特征，恢复或诊断消失不证明改对。'
  + '核实用户标记和代码后，先问一个具体问题，等回答后逐级提示。不要直接改写。';
module.exports = { topic, rating, lesson, headline, localDay, digest, guidance };
