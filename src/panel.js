'use strict';
const vscode = require('vscode');
const { headline, rating, digest } = require('./coach');
const { speed, eventName } = require('./summary');
const { describe } = require('./session');

function item(label,icon,description,command,arg) {
  const node = new vscode.TreeItem(label);
  node.description=description;
  node.iconPath=new vscode.ThemeIcon(icon);
  if (command) node.command = {command:'codestudy.'+command,title:label,arguments:arg === undefined ? [] : [arg]};
  return node;
}
function group(label,icon,description,children,expanded=false) {
  const node = item(label,icon,description);
  node.collapsibleState = expanded ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed;
  node.id=icon+':'+label;
  node.children=children;
  return node;
}

class Panel {
  constructor(getState) {
    this.getState=getState;
    this.emitter=new vscode.EventEmitter();
    this.onDidChangeTreeData=this.emitter.event;
  }
  refresh() { this.emitter.fire(undefined); }
  dispose() { this.emitter.dispose(); }
  getTreeItem(node) { return node; }
  getChildren(node) {
    if (node) return node.children();
    const {data:s,history,replay,quiet} = this.getState();
    if (!s && !history.length) return [];
    const nodes=[];
    if (s) {
      const h=headline(s);
      const state=item(s.file, s.state==='记录中'?'record':s.state==='结束'?'pass':'debug-pause',
        s.state+(s.shared?' · 本地历史':' · 仅内存'),'summary');
      state.tooltip='查看本轮报告和时间线';
      nodes.push(state);
      const label = h.edits+' 次编辑 · '+h.pauses+' 次停顿 · '+h.repairs+' 组删改';
      nodes.push(item(label,'pulse',h.speed ? speed(h.speed) : '','summary'));
      if (h.focus) nodes.push(item('回看 L'+h.focus.line+' · '+h.focus.topic,'lightbulb',
        h.focus.mark || (h.focus.longest?'停顿 '+h.focus.longest.toFixed(1)+' 秒':h.focus.repairs+' 组删改'),'inspect',h.focus.line));
      if (h.fastest) nodes.push(item('最快 L'+h.fastest.line,'zap',speed(h.fastest.speed),'inspect',h.fastest.line));
      nodes.push(item('复制给 Codex 的提问','comment-discussion',s.shared?'含会话 ID':'仅摘要','copy'));
      if (s.rows.length) {
        nodes.push(group('逐行复盘','list-selection',h.lines+' 行',()=>s.rows.map(r=>{
          const row = item('L'+r.line+'  '+r.topic,r.mark?'bookmark':rating(r)>=2?'warning':rating(r)?'circle-large':'dash',
            r.mark || (r.pauses?r.longest.toFixed(1)+' 秒':r.repairs?r.repairs+' 组删改':r.speed?speed(r.speed):r.edits+' 次'),'inspect',r.line);
          row.tooltip=describe(r)+'\n'+r.sequence.join(' → ');
          return row;
        }),true));
        nodes.push(group('编辑时间线','history',s.events.length+' 步',()=>
          [...s.events].reverse().map(e=>item(eventName(e),'circle-small','','summary'))));
      }
      if (replay) nodes.push(item('对比代码变化','diff',replay+' 段','replay'));
      if (s.state!=='结束') nodes.push(item(quiet?'恢复主动提示':'本轮静音',quiet?'bell':'bell-slash','','quiet'));
      else nodes.push(item('开始新一轮','play','','start'));
    } else nodes.push(item('开始学习','play','当前文件','start'));
    if (history.length) {
      const h=digest(history);
      nodes.push(item('今日复盘','calendar','','today'));
      nodes.push(group('历史与练习','library',history.length+' 轮',()=>[
        item('查看每日记录','graph',h.daily.length+' 天','history'),
        ...h.topics.map(t=>item('练习 · '+t.topic,'book',t.sessions+' 轮涉及','practice',t.topic)),
        ...history.map(r=>item(r.file,'file-code',new Date(r.started).toLocaleString('zh-CN'),'past',r.id))
      ]));
    }
    nodes.push(item('使用与隐私','question','','help'));
    return nodes;
  }
}

// A fixed set of theme-aware VS Code decorations; never inject source as Markdown.
class Heatmap {
  constructor() {
    this.types=['editorInfo.foreground','editorWarning.foreground','charts.orange'].map(id=>{
      const color = new vscode.ThemeColor(id);
      return vscode.window.createTextEditorDecorationType({
        isWholeLine:true, overviewRulerColor:color,overviewRulerLane:vscode.OverviewRulerLane.Right,
        borderWidth:'0 0 0 2px',borderStyle:'solid',borderColor:color,
        after:{margin:'0 0 0 2em',color,fontStyle:'italic'}
      });
    });
  }
  update(doc,rows) {
    for (const editor of vscode.window.visibleTextEditors) {
      if (editor.document !== doc) continue;
      const groups=[[],[],[]];
      for (const r of rows) {
        if (r.line>doc.lineCount) continue;
        const level=Math.min(2,rating(r));
        const detail = [r.speed ? speed(r.speed):'', r.pauses?'停顿 '+r.longest.toFixed(1)+'s':'',
          r.repairs?'删改 '+r.repairs+' 组':'', r.restored?'曾恢复':'',r.cleared?'报错消失':'',r.mark]
          .filter(Boolean).join('  ·  ');
        if (!detail) continue;
        groups[level].push({range:doc.lineAt(r.line-1).range,hoverMessage:describe(r),renderOptions:{after:{contentText:detail}}});
      }
      this.types.forEach((t,i)=>editor.setDecorations(t,groups[i]));
    }
  }
  dispose() { this.types.forEach(t=>t.dispose()); }
}
module.exports={Panel,Heatmap};
