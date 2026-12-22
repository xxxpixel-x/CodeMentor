'use strict';
const vscode = require('vscode');
const {clock}=require('./summary');

class Viewer {
  constructor() {
    this.entries = new Map();
    this.id = 0;
    this.change = new vscode.EventEmitter();
    this.onDidChange = this.change.event;
    this.provider = vscode.workspace.registerTextDocumentContentProvider('codestudy',this);
    this.close = vscode.workspace.onDidCloseTextDocument(doc=>{
      if (doc.uri.scheme==='codestudy') this.entries.delete(doc.uri.toString());
    });
  }
  uri(title,text,sensitive=false) {
    const uri = vscode.Uri.from({scheme:'codestudy',path:'/'+title,query:String(++this.id)});
    this.entries.set(uri.toString(),{text,sensitive,uri});
    return uri;
  }
  provideTextDocumentContent(uri) {
    return this.entries.get(uri.toString())?.text || '';
  }
  async show(title,text) {
    const doc = await vscode.workspace.openTextDocument(this.uri(title+'.md',text));
    return vscode.window.showTextDocument(doc,{viewColumn:vscode.ViewColumn.Beside,preview:true});
  }
  clearFrames() {
    for (const [key,v] of this.entries) {
      if (!v.sensitive) continue;
      this.entries.delete(key);
      this.change.fire(v.uri);
    }
  }
  clearAll() {
    const uris=[...this.entries.values()].map(v=>v.uri);
    this.entries.clear();
    for (const uri of uris) this.change.fire(uri);
  }
  async replay(run) {
    const frames=run?.replay?.frames;
    if (!frames?.length) {
      vscode.window.showInformationMessage('本轮还没有可对比的片段。请选择「开始带回放的学习」，在同一行做几次短编辑。');
      return;
    }
    const items=frames.map((f,i)=>({label:clock(f.at)+'  L'+f.line+' · '+f.kind,
      description:(i+1)+' / '+frames.length, detail:f.before.trim()+'  →  '+f.after.trim(),i}));
    const pick=await vscode.window.showQuickPick([...items].reverse(),{
      title:'本轮修改 · 仅内存', placeHolder:'选择一步比较改动前后，行号为当时位置',matchOnDetail:true
    });
    if (!pick || !run.replay) return;
    let i=pick.i;
    while (run.replay && frames[i]) {
      const f=frames[i];
      const a=this.uri('修改前.txt',f.before,true);
      const b=this.uri('修改后.txt',f.after,true);
      await vscode.commands.executeCommand('vscode.diff',a,b,
        'L'+f.line+' · '+f.kind+' · '+clock(f.at)+'  ('+(i+1)+'/'+frames.length+')',
        {preview:true,viewColumn:vscode.ViewColumn.Beside});
      if (!run.replay) break;
      const actions=[];
      if (i>0) actions.push('上一步');
      if (i<frames.length-1) actions.push('下一步');
      const clicked=await vscode.window.showInformationMessage('仅本轮可见 · '+(i+1)+' / '+frames.length,
        ...actions,'复制这次对比','完成');
      if (!run.replay) break;
      if (clicked==='上一步') i--;
      else if (clicked==='下一步') i++;
      else {
        if (clicked==='复制这次对比') await vscode.env.clipboard.writeText(
          '请结合这次改动追问我当时的思路，暂不改代码。\nL'+f.line+'\n- '+f.before+'\n+ '+f.after);
        break;
      }
    }
  }
  dispose() { this.provider.dispose();this.close.dispose();this.change.dispose();this.entries.clear(); }
}
module.exports={Viewer};
