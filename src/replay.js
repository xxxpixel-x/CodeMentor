'use strict';

// Deliberately separate from Session and Library. This buffer never crosses
// the persistence/MCP boundary and holds only changed lines, not whole files.
class Replay {
  constructor() {
    this.frames = [];
    this.break();
  }

  break() {
    this.line = null;
    this.text = null;
    this.burst = null;
  }

  visit(line,text) {
    if (line === this.line) return;
    this.break();
    if (text.length <= 500) {
      this.line = line;
      this.text = text;
    }
  }

  change(line,text,kind,at) {
    if (this.line !== line || text.length > 500) {
      this.break();
      this.visit(line,text);
      return;
    }
    if (text === this.text) return;
    const prev = this.burst;
    if (prev && prev.kind === kind && (kind === '输入' || kind === '删改') && at-prev.at < 1100) {
      prev.after = text;
      prev.at = at;
    } else {
      this.burst = {line:line+1,before:this.text,after:text,kind,at};
      this.frames.push(this.burst);
      if (this.frames.length > 200) this.frames.shift();
    }
    this.text = text;
  }
}
module.exports = { Replay };
