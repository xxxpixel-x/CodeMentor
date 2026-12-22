'use strict';
// A real offline Codex client connection. No model turn, account or credentials.
const {spawn} = require('node:child_process');
const readline = require('node:readline');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {Library} = require('../src/store');
const {Session} = require('../src/session');

async function run(fromHost) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'codestudy-codex-'));
  const project = fromHost?.project || path.join(root,'project with spaces');
  const home = path.join(root,'codex-home');
  const data = fromHost?.base || path.join(root,'records');
  if(!fromHost) fs.mkdirSync(project);
  fs.mkdirSync(home);
  const store = new Library(project,data);
  const s = new Session();
  s.cursor(4,'if a < b');
  s.edit({line:4, inserted:1, removed:0, text:'if a <= b'},100);
  s.edit({line:4, inserted:0, removed:1, text:'if a < b'},12300);
  const record = {schema:1, id:randomUUID(), file:'trial.py', language:'python', started:Date.now(), updated:Date.now(),
    state:'记录中', skipped:0, displaced:0, rows:s.summary(), events:s.events};
  if(!fromHost) store.put(record);
  const server = fromHost ? path.resolve(__dirname,'../src/mcp.js') : path.resolve(process.argv[3] || 'src/mcp.js');
  fs.writeFileSync(path.join(home,'config.toml'),'[mcp_servers.codestudy]\ncommand = '+JSON.stringify(fromHost?.node || process.execPath)+
    '\nargs = '+JSON.stringify([server,data])+'\n');
  const cli = spawn(fromHost?.cli || process.argv[2] || 'codex',['app-server','--stdio'],{
    cwd:root, windowsHide:true, stdio:['pipe','pipe','pipe'],
    env:{...process.env,CODEX_HOME:home,OPENAI_API_KEY:'',CODEX_API_KEY:''}
  });
  const pending = new Map();
  let next = 1;
  const send = o => cli.stdin.write(JSON.stringify({jsonrpc:'2.0',...o})+'\n');
  function call(method,params) {
    return new Promise((resolve,reject)=>{
      const id=next++;
      const timer = setTimeout(()=>reject(new Error('timeout '+method)),25000);
      pending.set(id, m=>{
        clearTimeout(timer);
        if (m.error) reject(new Error(JSON.stringify(m.error)));
        else resolve(m.result);
      });
      send({method,params,id});
    });
  }
  cli.stderr.on('data',chunk=>{ if (process.env.DEBUG_CODESTUDY) console.error(chunk.toString().slice(0,800)); });
  const lines = readline.createInterface({input:cli.stdout});
  lines.on('line',line=>{
    const msg=JSON.parse(line);
    if (msg.method && msg.id !== undefined) return send({id:msg.id,error:{code:-32601,message:'unsupported'}});
    if (msg.id !== undefined) {
      pending.get(msg.id)?.(msg);
      pending.delete(msg.id);
    }
  });
  try {
    await call('initialize',{clientInfo:{name:'codestudy_check',title:'CodeMentor',version:require('../package.json').version},capabilities:{experimentalApi:true}});
    send({method:'initialized'});
    const {thread} = await call('thread/start',{ephemeral:true,cwd:project,approvalPolicy:'never',sandbox:'read-only'});
    const threadId = thread.id;
    let item;
    for (let attempt=0;attempt<20;attempt++) {
      const servers = await call('mcpServerStatus/list',{threadId,serverName:'codestudy'});
      item = servers.data.find(s=>s.name==='codestudy');
      if (item && Object.keys(item.tools).length) break;
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    if (process.env.DEBUG_CODESTUDY) console.log(JSON.stringify(item).slice(0,450));
    assert.ok(item,'Server not registered');
    console.log('MCP discovery',Object.keys(item.tools));
    assert.equal(Object.keys(item.tools).length,6);
    for (const tool of Object.keys(item.tools)) {
      const result = await call('mcpServer/tool/call',{threadId,server:'codestudy',tool,arguments:tool==='study_line'?{line:5}:{}});
      const text = result.content[0].text;
      assert.ok(!result.isError,text);
      const reply = JSON.parse(text);
      assert.ok(!reply.notice,text);
      if (tool==='study_line') {
        assert.ok(reply.row.restored && reply.row.longest>=8);
        assert.deepEqual(reply.row.operators,['< → <=','<= → <']);
      }
      if (tool==='study_review') assert.equal(reply.sessions,1);
      if (tool==='study_current') assert.equal(reply.file,fromHost?'exercise.txt':record.file);
      if (tool==='study_history') assert.equal(reply.total,1);
      assert.doesNotMatch(text,/if a|privateIndex|bulk content/);
      console.log(tool,'OK');
    }
  } finally {
    cli.stdin.end();
    cli.kill();
    if (cli.exitCode === null) await new Promise(res=>cli.once('exit',res));
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
  }
}
module.exports={run};
if (require.main===module) run().catch(err=>{console.error(err);process.exitCode=1;});
