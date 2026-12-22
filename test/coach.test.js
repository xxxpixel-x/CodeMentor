'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { Session } = require('../src/session');
const { Replay } = require('../src/replay');
const { Library } = require('../src/store');
const { query, tools } = require('../src/mcp');
const { digest, rating, lesson } = require('../src/coach');
const { coachPrompt, summaryText, reviewText } = require('../src/summary');

function libraries(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'study-check-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  return ['A','B'].map(name=>{
    const project=path.join(root,name);
    fs.mkdirSync(project);
    return new Library(project,path.join(root,'user'));
  });
}
function sample(age=0) {
  const s=new Session();
  s.cursor(4,'while privateIndex < n:');
  s.edit({line:4,text:'while privateIndex <= n:',inserted:1,removed:0},100);
  s.edit({line:4,text:'while privateIndex < n:',inserted:0,removed:1},12600);
  return { schema:1,id:randomUUID(),state:'结束',shared:true,file:'example.py',language:'python',
    updated:Date.now()-age,started:Date.now()-age,rows:s.summary(),events:s.events,skipped:0,displaced:0 };
}
test('operator transitions survive without retaining source text',()=>{
  const s=sample();
  assert.deepEqual(s.rows[0].operators,['< → <=','<= → <']);
  assert.ok(s.rows[0].restored);
  assert.match(summaryText(s),/符号变化/);
  assert.doesNotMatch(JSON.stringify(s)+summaryText(s)+coachPrompt(s),/privateIndex/);
  assert.equal(lesson(s.rows[0]).topic,'循环边界');
});
test('different operands and multiple comparison operators do not create changes',()=>{
  const s=new Session();
  s.cursor(1,'a < b');
  s.edit({line:1,text:'a <= c',inserted:2,removed:1},0);
  s.edit({line:1,text:'a < b < c',inserted:1,removed:0},100);
  assert.deepEqual(s.summary()[0].operators,[]);
});
test('rapid ordinary text cannot reach the prompt threshold, continuous backspaces count as one repair',()=>{
  const s=new Session();
  for(let i=0;i<25;i++) s.edit({line:2,text:'x'.repeat(i+1),inserted:1,removed:0},100*i);
  assert.equal(rating(s.summary()[0],true),1);
  for(let i=0;i<6;i++) s.edit({line:2,text:'x'.repeat(24-i),inserted:0,removed:1},3000+i*100);
  assert.equal(s.summary()[0].repairs,1);
  s.edit({line:2,text:'xyz',inserted:1,removed:0},4000);
  s.edit({line:2,text:'xy',inserted:0,removed:1},4300);
  assert.equal(rating(s.summary()[0],true),2);
  s.rows.get(2).mark='只是在阅读';
  assert.equal(rating(s.summary()[0],true),0);
});
test('local replay joins typing, isolates deletes and has a hard length limit',()=>{
  const r=new Replay();
  r.visit(1,'a');r.change(1,'ab','输入',200);r.change(1,'abc','输入',300);
  r.change(1,'ab','删改',400);
  assert.equal(r.frames[0].before,'a');
  assert.equal(r.frames[0].after,'abc');
  assert.equal(r.frames.length,2);
  r.break();r.change(1,'x','输入',3000);
  assert.equal(r.frames.length,2);
  for(let i=0;i<300;i++) r.change(1,String(i),'输入',5000+2000*i);
  assert.equal(r.frames.length,200);
  r.change(1,'x'.repeat(502),'删改',800000);
  assert.equal(r.frames.at(-1).after,'299');
});
test('library is scoped to a single project, history survives reopen and deletion is local',t=>{
  const [a,b]=libraries(t);
  const s=sample();
  a.put(s);
  assert.equal(b.list().length,0);
  const restored=Object.create(Library.prototype);
  restored.dir=a.dir;
  assert.equal(query(restored,'study_line',{line:5}).row.longest,12.5);
  assert.match(query(b,'study_current').notice,/没有共享记录/);
  b.put(sample());
  a.forget();
  assert.equal(b.list().length,1);
  assert.equal(a.ids().length,0);
});
test('MCP queries cannot access arbitrary paths or send unknown options',t=>{
  const [a]=libraries(t);
  a.put(sample());
  assert.equal(tools.length,6);
  assert.ok(tools.every(t=>t.annotations.readOnlyHint && !t.annotations.openWorldHint));
  for (const args of [{path:'other'},{limit:5000},{session:'../bad'},{limit:0}])
    assert.throws(()=>query(a,'study_current',args));
  assert.throws(()=>query(a,'study_line',{}));
  assert.throws(()=>query(a,'erase'));
  assert.throws(()=>a.remove('../foreign'));
  assert.equal(a.ids().length,1);
});
test('MCP replay uses stable chronological pages and no code',t=>{
  const [a]=libraries(t);const s=sample();a.put(s);
  const last=query(a,'study_replay',{limit:2});
  const prior=query(a,'study_replay',{before:last.before,limit:50});
  assert.deepEqual([...prior.events,...last.events],JSON.parse(JSON.stringify(s.events)));
  assert.doesNotMatch(JSON.stringify(last),/privateIndex/);
});
test('review and practice respect the local date and self-identified topics',t=>{
  const [a]=libraries(t);
  const s=sample(3*86400000);s.rows[0].mark='想再练习';a.put(s);
  const recent=sample();recent.rows[0].mark='已理解';a.put(recent);
  assert.equal(query(a,'study_review').sessions,1);
  assert.equal(query(a,'study_review').topics.length,0);
  assert.equal(query(a,'study_history').total,2);
  assert.equal(query(a,'study_practice').topic,'循环边界');
  assert.equal(digest(a.list()).topics[0].marked,1);
  assert.match(reviewText(a.list()),/主动标记 1 行/);
  assert.match(query(a,'study_current',{session:s.id}).focus.mark,/想再练习/);
});
test('expired sessions are hidden, only the writer prunes, and a partial file is ignored',t=>{
  const [a]=libraries(t);a.put(sample(91*86400000));a.put(sample());
  fs.writeFileSync(a.file(randomUUID()),'{');
  assert.equal(a.list().length,1);
  assert.equal(a.ids().length,3);
  a.list(true);
  assert.equal(a.ids().length,2);
});
test('action buffer is bounded and cannot contain inserted text',()=>{
  const s=new Session();
  for(let i=0;i<400;i++) s.edit({line:i,text:'someSecret',inserted:1,removed:0},i*10);
  assert.equal(s.events.length,350);
  assert.doesNotMatch(JSON.stringify(s.events),/someSecret/);
});
