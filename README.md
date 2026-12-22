# CodeMentor

**Learn to code, not just to prompt.**

**学会编程，而不只是学会提问。**

An AI coding coach that understands how you write code, learns from your mistakes, and helps you become a better programmer.

一个能够观察你的编程过程、理解你的思考习惯、发现知识盲区的开源 AI 编程教练。

[下载 VSIX](https://github.com/xxxpixel-x/CodeMentor/releases/download/v1.0.1/CodeMentor-1.0.1.vsix) · [Windows 完整包](https://github.com/xxxpixel-x/CodeMentor/releases/download/v1.0.1/CodeMentor-1.0.1-Windows.zip) · [English](README.en.md) · [验收记录](VERIFICATION.md) · [MIT](LICENSE)

## 一次改回原样的编辑，能告诉你什么？

写二分查找时，你把 `while left < right` 改成了 `while left <= right`。想了几秒，你又删掉了等号。最终的代码没有变化，这段犹豫却很值得复盘。

下面用[随附的二分查找练习](examples/boundary.py)模拟这次编辑，输出来自 CodeMentor 的时间线。

```text
0:01   L6  输入
0:01   L6  < → <=
0:09   L6  停顿 8.3 秒
0:09   L6  删改
0:09   L6  <= → <
0:09   L6  恢复先前内容
```

在这一行打开提示，先想想这个问题。

> 最后一次进入循环时，变量的值应该是多少？

你可以自己推演，标记「想再练习」，也可以让 Codex 结合代码继续追问。**停顿和修改只能指出值得回看的地方**。阅读文档、尝试另一种写法、理解边界条件，都可能留下相似的记录。

## 安装

使用桌面版 VS Code 1.90 或更新版本，打开可信工作区中的本地文件。扩展界面为中文。当前版本在 Windows 上完成验收。

| 想怎么用 | 下载与准备 |
| --- | --- |
| 在本机看逐行统计、回放与提示 | [VSIX 安装包](https://github.com/xxxpixel-x/CodeMentor/releases/download/v1.0.1/CodeMentor-1.0.1.vsix)，无需 API Key 或单独安装 Node.js |
| 同时让 Codex 读取练习记录 | [Windows 完整包](https://github.com/xxxpixel-x/CodeMentor/releases/download/v1.0.1/CodeMentor-1.0.1-Windows.zip)，另需 Node.js 22、VS Code 的 `code` 命令和已配置的 Codex CLI |

### 只安装扩展

在 VS Code 扩展视图点 **… → 从 VSIX 安装**，选中下载的文件。也可以在下载目录执行。

```powershell
code --install-extension .\CodeMentor-1.0.1.vsix
```

### 在 Windows 上同时配置 Codex

解压完整包，进入解压后的目录，用 PowerShell 执行。

```powershell
.\install.ps1
codex mcp get codestudy
```

[安装脚本](install.ps1)会检查现有配置，在默认 VS Code 用户目录安装扩展，并注册一个用户级、本机 stdio 的只读 MCP 服务。它不会开始记录。如果只下载了 GitHub 自动生成的源码包，需要先执行 `npm run package` 生成 VSIX。

**关于旧名称**　CodeMentor 沿用早期 CodeStudy 的扩展 ID `codestudy-local.codestudy`、设置前缀 `codestudy` 和 MCP 服务名 `codestudy`，原有历史仍可读取。安装脚本遇到其他版本或不匹配的同名服务会停止。升级前请查看[升级与卸载](#升级与卸载)。

## 第一次练习

1. 打开一个本地文件，按 `Ctrl+Shift+P` 搜索「代码复盘」。也可以在资源管理器展开 **CodeMentor · 代码复盘**。
2. 选择「开始带回放的学习」。在 [examples/boundary.py](examples/boundary.py#L6) 第 6 行的 `<` 后输入 `=`，保持光标在该行，等 8 至 10 秒，再按退格键。
3. 点击状态栏的「复盘」，展开「逐行复盘」。选择一行可跳回代码、查看提示，或标记「只是在阅读」「已理解」「想再练习」。
4. 选择「对比代码变化」，在 VS Code 差异视图中前后切换。恢复示例原样后运行 `python examples/boundary.py`，三个断言都通过时会输出 `OK`。
5. 选择「停止记录」，打开「今日复盘」或「学习历史」。新一轮开始后，上一轮的源码对比会从内存中释放。

### 三种记录方式

| 模式 | 保存本机统计 | 本项目 MCP 可读取本轮统计 | 短行源码对比 |
| --- | --- | --- | --- |
| 开始学习 | 是 | 是 | 关闭 |
| 开始带回放的学习 | 是 | 是 | 仅在本轮内存中 |
| 开始私密练习 | 否 | 否 | 关闭 |

**默认不记录。** 只统计你手动选择的活动文件。切换文件、窗口失焦或主动暂停会打断计时。私密练习不会隐藏以前已保存的历史。

## 让 Codex 接着问

配置 MCP 后，在 VS Code 中运行 `Developer: Reload Window`，在同一项目根目录新建 Codex 对话。「复制给 Codex 的提问」会带上本轮 ID，也可以直接提问。

> 用 codestudy 的 study_current 和 study_replay 回顾刚才的练习。找出一处写得流畅和一处改回原样的地方，用 study_line 核实。先问我一个问题，等我回答再给最小提示，不要修改文件。

> 用 study_review 看最近 7 天，把我标记为「想再练习」的主题排在前面。用 study_practice 出一道不同场景的练习，只给题目和测试用例。

本地提示由规则触发。需要结合源码推理时，再向 Codex 提问。未保存的代码可以手动附上选区。以下工具只读统计，不能读取内存中的源码对比。

| 工具 | 适用场景 | 常用参数 |
| --- | --- | --- |
| `study_current` | 最近更新的一轮、最快行和建议回看的行 | `session`、`limit` |
| `study_line` | 查看一行的修改、标记和提示 | 必填 `line`，从 1 开始，可选 `session` |
| `study_replay` | 按时间回看合并后的编辑动作 | `session`、`limit`、上一页返回的 `before` |
| `study_history` | 查询练习列表和 ID | `days` 默认 7，`limit` 默认 12 |
| `study_review` | 查看按天汇总的趋势和反复出现的主题 | `days` 默认 1 |
| `study_practice` | 生成一道针对练习 | `days` 默认 30，或指定 `session` 和 `line` |

`days` 范围为 1–90，按本地开始日期归组。`limit` 范围为 1–50。详见 [MCP 实现](src/mcp.js) 和 [Codex MCP 配置](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)。

## 提示与设置

在 VS Code 设置中搜索 `CodeMentor`，或在 `settings.json` 中调整。

```json
{
  "codestudy.nudges": true,
  "codestudy.nudgeSeconds": 20,
  "codestudy.showHeatmap": true
}
```

默认停顿 20 秒，同时有多组删改、反复撤销或在持续报错后编辑等迹象时，扩展才会给出本地引导问题。等待时间可设为 8–90 秒。每轮同一行号最多提示一次，两次提示至少间隔 3 分钟。面板可单独关闭本轮提示或行内统计。

练习推荐优先考虑「想再练习」，再按出现的轮数和多项信号排序。「只是在阅读」和「已理解」的行不参与推荐。内置八类题目，主题由行内语法特征推测，可能分类错误。

## 数据与隐私

- **采集范围**　使用 VS Code 文档变化事件，不监听系统键盘、终端输入或其他应用。同一窗口中查文档、看侧栏或使用终端的时间仍可能算入编辑间隔。
- **本地历史**　按项目真实路径隔离，目录为 `~/.codestudy/v1/<项目路径摘要>/`。每轮一份未加密 JSON，记录相对文件名、语言、时间、行号、计数、分类、标记和有限的运算符变化。统计不含源文件正文、删除的文本或完整报错消息。
- **保留期限**　查询最多返回 90 天内最近 120 轮。扩展约每 650 毫秒刷新一次有变化的统计，停止时立即写入。下一轮开始时清理超期或超量历史。
- **共享边界**　扩展不主动请求模型。调用 MCP 后，返回的统计会进入模型上下文。Codex 自己的文件访问权限不受私密模式影响。主动复制提问或代码对比会写入系统剪贴板。
- **删除记录**　「清空内存中的记录」释放本轮内存。「清除本项目学习历史」经确认后删除该项目的本地统计。请先停止其他窗口中的记录。单独导出的 `.codestudy-xxxxxx/review.md` 需自行删除，使用 MCP 无需导出。

<details>
<summary>统计口径与局限</summary>

- 连续输入速度使用同一行相邻单字符插入的时间间隔，纳入 20 毫秒到 2 秒的样本。每行至少有 4 个有效间隔才显示速度。
- 停顿指同一行相邻小编辑间隔 8 至 90 秒，继续编辑后才计入统计。输入法、自动补全、格式化和其他扩展也可能产生编辑事件。
- 连续删除按组统计。恢复检测使用当前行最近 48 个状态的临时指纹。仅当可识别的运算符唯一、两侧上下文一致时，才记录运算符变化。注释或字符串可能误判。
- 错误需持续至少 1.5 秒，随后该行被编辑且错误消失，才计入报错消失次数。逻辑正确性仍需用测试验证。
- 长粘贴、多光标或跨行编辑通常跳过。行号不确定时会舍弃旧行统计。时间线保留最近 350 个合并动作，行号对应动作发生时的位置。
- 源码回放限最近 200 段短行变化，单行最多 500 个 UTF-16 单元。连续同类输入会合并，无法还原每次按键或整个文件。

</details>

## 排查问题

| 现象 | 检查方法 |
| --- | --- |
| 找不到开始命令 | 确认工作区可信，打开已保存的本地文件。暂不支持浏览器版、无标题文档、SSH 或 WSL 远程工作区。 |
| Codex 看不到工具 | 运行 `codex mcp get codestudy`，确认服务已启用且脚本路径存在，重载窗口后新建对话。 |
| 工具返回没有记录 | 确认 Codex 工作目录与 VS Code 项目根目录一致。单独打开文件时使用文件所在目录。确认选了保存统计的模式并做过单行编辑。 |
| 有时间线却没有代码对比 | 只有开始时选「带回放」才保留短行版本。历史记录只能回放动作。 |

## 升级与卸载

如果需要删除历史，请在卸载前运行「清除本项目学习历史」。升级时可以保留历史。先用 `codex mcp get codestudy` 确认同名服务属于本扩展，再按需移除旧集成和扩展。

```powershell
codex mcp remove codestudy
code --uninstall-extension codestudy-local.codestudy
```

只装了 VSIX 时跳过第一条命令。升级时重新运行新版完整包中的安装脚本，确保 MCP 指向新版目录。

## 从源码运行

```sh
git clone https://github.com/xxxpixel-x/CodeMentor.git
cd CodeMentor
npm test
npm run package
```

使用 Node.js 22。运行时只依赖 VS Code API 和 Node.js 内置模块，测试无需安装依赖。打包时 npm 会获取指定版本的微软 `vsce` 工具。在 VS Code 打开源码目录按 `F5` 可启动扩展开发窗口。

| 位置 | 用途 |
| --- | --- |
| [extension.js](src/extension.js) · [panel.js](src/panel.js) | 编辑事件、原生侧栏与行内标记 |
| [session.js](src/session.js) · [replay.js](src/replay.js) | 统计、动作时间线、临时代码片段 |
| [coach.js](src/coach.js) · [summary.js](src/summary.js) | 引导问题、练习与报告 |
| [store.js](src/store.js) · [mcp.js](src/mcp.js) | 本地历史、只读查询 |
| [test/](test/) · [验收记录](VERIFICATION.md) | 单元测试与 VS Code、Codex 联调方法 |

欢迎[提交问题](https://github.com/xxxpixel-x/CodeMentor/issues)或 Pull Request。请提供 VS Code 版本、复现步骤和最小示例，提交前移除私人代码与真实练习记录。

## 致谢与许可

设计参考 [Cognitive Coach](https://github.com/chashvith/Metacognitive-Offloading)、[CodeSensei](https://github.com/RomanGod6/CodeSensei) 和 [Chronos History](https://github.com/ilidio/Chronos-History-for-VS-Code)。

CodeMentor 采用 [MIT 许可证](LICENSE)。
