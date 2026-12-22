'use strict';
const vscode = require('vscode');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { Session, describe, report } = require('./session');
const { createLive } = require('./live');
const { Library } = require('./store');
const { Replay } = require('./replay');
const { Panel, Heatmap } = require('./panel');
const { Viewer } = require('./viewer');
const { rating, lesson, headline, digest } = require('./coach');
const { summaryText, reviewText, practiceText, coachPrompt } = require('./summary');

const { window, workspace, languages, commands } = vscode;
const now = () => performance.now();
const info = message => { void window.showInformationMessage(message); };
const settings = key => workspace.getConfiguration('codestudy').get(key);
const baseOf = doc => doc?.uri.scheme === 'file'
  ? workspace.getWorkspaceFolder(doc.uri)?.uri.fsPath || path.dirname(doc.fileName)
  : workspace.workspaceFolders?.[0]?.uri.fsPath;

function structuralChange(document, change, single) {
  const { start, end } = change.range;
  const parts = change.text.split(/\r\n|\n|\r/);
  const added = parts.length - 1;
  return {
    start: start.line, end: end.line, added,
    atStart: start.character === 0 && end.character === 0 && parts.at(-1) === '',
    atEnd: single && !change.rangeLength && added > 0 && parts[0] === ''
      && document.lineAt(start.line + added).text === parts.at(-1)
  };
}

function activate(context) {
  let current, cached = [], cacheRoot;
  const test = context.extensionMode===vscode.ExtensionMode.Test;
  const storageRoot = test ? context.globalStorageUri.fsPath : undefined;
  const status = window.createStatusBarItem(vscode.StatusBarAlignment.Left, 20);
  status.name = '代码复盘';
  status.command = 'codestudy.review';
  const viewer = new Viewer();
  const heat = new Heatmap();
  const panel = new Panel(()=>({
    data:current && data(current), history:cached,
    replay:current?.replay?.frames.length, quiet:current?.quiet
  }));
  const tree = window.createTreeView('codestudy.panel',{ treeDataProvider:panel,showCollapseAll:true });
  context.subscriptions.push(status,viewer,heat,panel,tree);

  function root() {
    return current?.root || baseOf(window.activeTextEditor?.document);
  }
  function reload(prune=false) {
    cacheRoot=root();
    try {
      cached=cacheRoot ? new Library(cacheRoot,storageRoot).list(prune) : [];
    } catch (err) {
      cached=[];
      window.showErrorMessage('CodeMentor 无法读取项目历史。'+err.message);
    }
    panel.refresh();
  }
  function focused(run) {
    return !run.paused && !run.stopped && window.state.focused && window.activeTextEditor?.document===run.doc;
  }
  function state(run) {
    return run.stopped?'结束':focused(run)?'记录中':'暂停';
  }
  function data(run) {
    return {schema:1,id:run.id,file:run.name,language:run.language,shared:!!run.store,
      state:state(run),started:run.started,updated:run.updated,rows:run.stats.summary(),events:run.stats.events,
      skipped:run.stats.skipped,displaced:run.stats.displaced};
  }
  function showStatus(run) {
    const icon=run.stopped?'check':focused(run)?'record':'debug-pause';
    status.text='$('+icon+') 复盘 · '+state(run)+' '+run.stats.rows.size+' 行'+(run.replay?' $(history)':'');
    status.tooltip=[run.name,run.store?'本地历史 · Codex 可按项目读取统计':'仅内存 · 不共享',
      run.replay?'代码回放仅在本轮内存中保留':'',run.savedPath||'', '点击查看逐行复盘'].filter(Boolean).join('\n');
    status.show();
  }
  function paint(run) {
    const valid = !run.doc.isClosed && (!run.stopped || run.doc.version===run.stopVersion);
    heat.update(run.doc, valid && run.heat ? run.stats.summary() : []);
  }
  function snapshot(run) {
    return report(run.name,run.stats,run.stopped);
  }
  function flush(run) {
    clearTimeout(run.timer);
    run.timer=undefined;
    if (run.store && (run.stats.rows.size || run.stats.events.length)) {
      try {
        run.updated=Date.now();
        const item=data(run);
        run.store.put(item);
        cached=[item,...cached.filter(r=>r.id!==item.id)].slice(0,120);
      } catch (err) {
        run.store=undefined;
        window.showErrorMessage('历史写入失败，已转为仅内存。'+err.message);
      }
    }
    if (run.live) {
      try { run.live.write(snapshot(run)); }
      catch (err) {
        window.showErrorMessage('摘要写入失败。'+err.message);
        run.live.close();
        run.live=undefined;
      }
    }
    showStatus(run);
    paint(run);
    panel.refresh();
  }
  function changed(run) {
    if (!run.timer) run.timer=setTimeout(()=>flush(run),650);
  }
  function interrupt(run) {
    clearTimeout(run.nudgeTimer);
    run.stats.interrupt();
    run.replay?.break();
  }
  function readErrors(run) {
    const lines=languages.getDiagnostics(run.doc.uri)
      .filter(d=>d.severity===vscode.DiagnosticSeverity.Error)
      .map(d=>d.range.start.line);
    run.stats.diagnostics(lines,now());
  }
  function sampleCursor(run) {
    const editor=window.activeTextEditor;
    if (!focused(run) || editor.selections.length!==1) return;
    const line=editor.selection.active.line;
    if (run.stats.line!==line || (run.replay && run.replay.line!==line)) {
      const text=run.doc.lineAt(line).text;
      run.stats.cursor(line,text);
      run.replay?.visit(line,text);
    }
  }
  function reset(run) {
    interrupt(run);
    if (focused(run)) {
      sampleCursor(run);
      readErrors(run);
    }
    showStatus(run);
    changed(run);
  }
  function scheduleNudge(run,line) {
    clearTimeout(run.nudgeTimer);
    if (run.quiet || run.prompted.has(line) || !settings('nudges')) return;
    const last=run.stats.last;
    run.nudgeTimer=setTimeout(async()=>{
      if (!focused(run) || run.quiet || last!==run.stats.last || run.stats.line!==line ||
          now()-run.lastPrompt<180000 || now()-last.time>90000 || !settings('nudges')) return;
      const row=run.stats.rows.get(line);
      if (!row || rating(row,true)<2 || row.mark) return;
      run.lastPrompt=now();
      run.prompted.add(line);
      const q=lesson(row);
      const why = row.repairs>=2 ? '有 '+row.repairs+' 组删改' : '出现过报错';
      const action=await window.showInformationMessage('L'+(line+1)+' '+why+'，刚刚停了一会儿。'+q.question,
        '给我提示','只是在阅读','复制提问','本轮静音');
      if (current!==run || run.stopped || row!==run.stats.rows.get(line)) return;
      if (action==='只是在阅读') mark(line+1,action);
      if (action==='本轮静音') quiet();
      if (action==='给我提示') info(q.hint);
      if (action==='复制提问') await copy(line+1);
    },1000*(settings('nudgeSeconds')||20));
  }
  function changeDocument(run,event) {
    const {document,contentChanges:changes,reason}=event;
    if (document!==run.doc || !changes.length) return;
    const change=changes[0], line=change.range.start.line;
    const inside=focused(run);
    const singleLine=changes.length===1 && change.range.isSingleLine && !/[\r\n]/.test(change.text);
    if (!inside || !singleLine) {
      interrupt(run);
      const ordered=[...changes].sort((a,b)=>b.rangeOffset-a.rangeOffset);
      run.stats.rebase(ordered.map(c=>structuralChange(document,c,inside && changes.length===1)),inside);
      if (inside) readErrors(run);
    } else if (!reason && ((change.text.length>1 &&
      !(change.rangeLength>0 && /^(===|!==|!=|==|<=|>=)$/.test(change.text))) || change.rangeLength>64)) {
      run.stats.skipped++;
      interrupt(run);
      readErrors(run);
    } else {
      const why=reason===vscode.TextDocumentChangeReason.Undo?'undo':
        reason===vscode.TextDocumentChangeReason.Redo?'redo':undefined;
      const text=document.lineAt(line).text, at=now();
      run.stats.edit({line,inserted:change.text.length,removed:change.rangeLength,reason:why,text},at);
      run.replay?.change(line,text,why==='undo'?'撤销':why==='redo'?'重做':change.rangeLength?'删改':'输入',at-run.stats.origin);
      scheduleNudge(run,line);
    }
    changed(run);
  }

  function start(mode='normal') {
    if (current && !current.stopped) return review();
    const doc=window.activeTextEditor?.document;
    if (!workspace.isTrusted || !doc || doc.uri.scheme!=='file') {
      return info('请在可信工作区打开一个本地代码文件，再开始记录。');
    }
    const folder=baseOf(doc);
    const store=mode==='private'?undefined:new Library(folder,storageRoot);
    discard();
    const run=current={
      doc,root:folder,name:path.relative(folder,doc.fileName).replace(/[\r\n]/g,' ').split(path.sep).join('/'),
      language:doc.languageId,id:randomUUID(),started:Date.now(),updated:Date.now(),store,
      stats:new Session(now()),replay:mode==='replay'?new Replay():undefined,
      paused:false,stopped:false,heat:!!settings('showHeatmap'),quiet:false,
      prompted:new Set(),lastPrompt:-Infinity,hasFocus:window.state.focused
    };
    run.listeners=[
      workspace.onDidChangeTextDocument(e=>changeDocument(run,e)),
      window.onDidChangeActiveTextEditor(()=>reset(run)),
      window.onDidChangeWindowState(e=>{
        if (run.hasFocus!==e.focused) {
          run.hasFocus=e.focused;
          reset(run);
        }
      }),
      window.onDidChangeTextEditorSelection(e=>{
        if (e.textEditor.document!==doc || !focused(run)) return;
        if (e.selections.length===1) sampleCursor(run);
        else interrupt(run);
      }),
      languages.onDidChangeDiagnostics(e=>{
        if (focused(run) && e.uris.some(uri=>uri.toString()===doc.uri.toString())) {
          readErrors(run);
          changed(run);
        }
      }),
      workspace.onDidCloseTextDocument(closed=>{ if (closed===doc) stop(); })
    ];
    reload(true);
    reset(run);
    void commands.executeCommand('setContext','codestudy.running',true);
    window.setStatusBarMessage(store?'CodeMentor · 此文件的统计将保存到本机并可由本项目 Codex 查询。':'CodeMentor · 私密练习，仅在内存中统计。',6000);
  }

  function stop() {
    const run=current;
    if (!run || run.stopped) return;
    run.stopped=true;
    run.stopVersion=run.doc.version;
    for (const sub of run.listeners) sub.dispose();
    run.listeners=[];
    interrupt(run);
    run.stats.key=undefined;
    flush(run);
    run.live?.close();
    run.live=undefined;
    void commands.executeCommand('setContext','codestudy.running',false);
  }

  function discard() {
    if (!current) return;
    stop();
    heat.update(current.doc,[]);
    current.replay=undefined;
    viewer.clearFrames();
    current=undefined;
    status.hide();
    panel.refresh();
  }
  function pause() {
    if (!current || current.stopped) return info('请先开始一轮学习。');
    current.paused=!current.paused;
    reset(current);
    flush(current);
  }
  function quiet() {
    if (!current || current.stopped) return;
    current.quiet=!current.quiet;
    panel.refresh();
    window.setStatusBarMessage(current.quiet?'已暂停本轮主动提示':'已恢复本轮主动提示',2500);
  }
  function mark(line,value) {
    const r=current?.stats.rows.get(line-1);
    if (!r) return;
    r.mark=value;
    flush(current);
  }
  async function copy(line) {
    if (!current) return info('请先开始一轮学习。');
    if (!current.stopped) flush(current);
    await vscode.env.clipboard.writeText(coachPrompt(data(current),line));
    window.setStatusBarMessage('已复制复盘提问。在 Codex 侧栏粘贴即可，未保存的代码可另附选区。',5500);
  }
  async function live() {
    const run = current;
    if (!run || run.stopped) return window.showInformationMessage('请先开始记录。');
    if (run.live) return window.showInformationMessage('正在更新 ' + run.savedPath);
    if (!run.store) return info('私密模式不写入磁盘。可使用「复制给 Codex 的提问」。');
    const folder = workspace.getWorkspaceFolder(run.doc.uri);
    if (!folder || folder.uri.scheme !== 'file') {
      return window.showInformationMessage('请先在 VS Code 中打开代码所在的项目文件夹。');
    }
    const ok = await window.showInformationMessage('在项目内保存本轮实时摘要？', {
      modal: true,
      detail: '将新建 .codestudy-随机编号/review.md，包含文件名、行号和编辑统计，不含代码。'
        + '同项目工具可读取。停止后文件保留，清空内存不会删除文件。扩展不会主动上传。'
    }, '保存实时摘要');
    if (!ok || current !== run || run.stopped || run.live) return;
    try {
      run.live = createLive(folder.uri.fsPath);
      run.savedPath = run.live.relative;
      run.savedUri = vscode.Uri.file(run.live.file);
      flush(run);
      if (!run.live) return;
      showStatus(run);
      const action = await window.showInformationMessage('正在更新 ' + run.savedPath, '复制读取提示');
      if (action) await vscode.env.clipboard.writeText(
        '请读取项目文件 ' + run.savedPath + ' 中最新的复盘摘要。' + '按行分析停顿和修改，先问一个问题，暂不改代码。');
    } catch (error) {
      window.showErrorMessage('无法创建实时摘要。' + error.message);
    }
  }


  async function inspect(line) {
    const run=current;
    if (!run) return;
    const rows=run.stats.summary();
    if (!line) {
      const pick=await window.showQuickPick(rows.map(r=>({ label:'L'+r.line+'  '+r.topic,detail:describe(r),line:r.line })),
        {title:'选择一行复盘',matchOnDetail:true});
      line=pick?.line;
    }
    const row=rows.find(r=>r.line===line);
    if (!row || current!==run) return;
    const target=run.stats.rows.get(line-1);
    const action=await window.showQuickPick([
      {label:'$(go-to-file) 跳回这行',id:'jump',detail:row.sequence.join(' → ')},
      {label:'$(lightbulb) 看一个提示',id:'hint',detail:lesson(row).question},
      {label:'$(comment-discussion) 复制这行的 Codex 提问',id:'ask'},
      {label:'$(book) 做一道同类练习',id:'practice'},
      ...['想再练习','只是在阅读','已理解','清除标记'].map(value=>({label:value,id:'mark',value}))
    ],{title:'L'+line+' · '+row.topic,placeHolder:describe(row)});
    if (current!==run || !action) return;
    if (target!==run.stats.rows.get(line-1)) return info('行号已变化，请重新选择。');
    if (action.id==='jump') {
      const editor=await window.showTextDocument(run.doc.uri);
      const point=editor.document.validatePosition(new vscode.Position(line-1,0));
      editor.selection=new vscode.Selection(point,point);
      editor.revealRange(editor.selection,vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    }
    if (action.id==='ask') return copy(line);
    if (action.id==='hint') info(lesson(row).hint);
    if (action.id==='practice') return practice(row.topic);
    if (action.id==='mark') mark(line,action.value==='清除标记'?'':action.value);
  }

  function practice(topic) {
    const target=topic?{topic}:(current && headline(data(current)).focus)||digest(cached).topics[0];
    return viewer.show('针对练习',practiceText(target));
  }
  async function forget() {
    const folder=root();
    if (!folder) return;
    const answer=await window.showWarningMessage('清除当前项目的全部学习历史？',{
      modal:true,detail:'停止当前记录并移除本项目的本地统计。单独导出的 Markdown 文件和剪贴板不会变化。'
    },'清除历史');
    if (answer!=='清除历史' || folder!==root()) return;
    discard();
    new Library(folder,storageRoot).forget();
    viewer.clearAll();
    reload();
    info('当前项目的本地学习历史已清空。');
  }
  function review() {
    reload();
    return commands.executeCommand('codestudy.panel.focus');
  }
  function help() {
    return viewer.show('CodeMentor 使用与隐私',require('node:fs').readFileSync(context.asAbsolutePath('README.md'),'utf8'));
  }
  const actions={
    start:()=>start(), private:()=>start('private'), startReplay:()=>start('replay'),
    stop, pause, review, copy:()=>copy(), live, clear:()=>{discard();viewer.clearAll();reload();},
    quiet, inspect, forget, practice, help,
    heat:()=>{
      if (!current) return info('请先开始一轮学习。');
      current.heat=!current.heat;
      paint(current);
      window.setStatusBarMessage(current.heat?'已显示行内统计':'已隐藏行内统计',3000);
    },
    summary:()=>current?viewer.show('本轮复盘',summaryText(data(current))):review(),
    replay:()=>viewer.replay(current),
    history:()=>{reload();return viewer.show('学习历史',reviewText(cached));},
    today:()=>{reload();return viewer.show('今日复盘',reviewText(cached,true));},
    past:id=>{
      const item=cached.find(s=>s.id===id);
      if (item) return viewer.show('历史复盘',summaryText(item));
    }
  };
  for (const [id,fn] of Object.entries(actions)) {
    context.subscriptions.push(commands.registerCommand('codestudy.'+id,fn));
  }
  context.subscriptions.push(
    window.onDidChangeActiveTextEditor(()=>{
      if (!current && root()!==cacheRoot) reload();
    }),
    window.onDidChangeVisibleTextEditors(()=>{if(current) paint(current);}),
    workspace.onDidChangeTextDocument(e=>{
      if (current?.stopped && current.doc===e.document && current.heat) paint(current);
    }),
    tree.onDidChangeVisibility(e=>{ if(e.visible) reload(); })
  );
  reload();
  const cleanup={dispose:()=>{if (current && !current.stopped) stop();}};
  context.subscriptions.unshift(cleanup);
  if (test) return {
    snapshot:()=>current && snapshot(current), data:()=>current && data(current),
    frames:()=>current?.replay?.frames, storageRoot, mark, tree:()=>panel.getChildren()
  };
}
module.exports = { activate };
