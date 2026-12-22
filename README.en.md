# CodeMentor

**Learn to code, not just to prompt.**

An AI coding coach that understands how you write code, learns from your mistakes, and helps you become a better programmer.

[中文](README.md) · [Download VSIX](https://github.com/xxxpixel-x/CodeMentor/releases/download/v1.0.1/CodeMentor-1.0.1.vsix) · [Windows bundle](https://github.com/xxxpixel-x/CodeMentor/releases/download/v1.0.1/CodeMentor-1.0.1-Windows.zip) · [MIT](LICENSE)

## What happens between two identical versions?

In a binary search, you change `while left < right` to `while left <= right`, pause for eight seconds, then delete the equals sign. A diff of the first and last versions is empty. CodeMentor can still show you the decision you revisited.

```text
0:01   L6  < → <=
0:09   L6  Pause of 8.3 seconds
0:09   L6  <= → <
0:09   L6  Previous content restored
```

This translated example uses the [included exercise](examples/boundary.py#L6). The local coach asks what value the loop variable should have on the final iteration. You can mark a line for practice, dismiss it as reading time, or ask Codex a follow-up question.

**The extension UI and built-in exercises are currently in Chinese.** The instructions below include the command names to search for. Local review and prompts work without a model account. Codex integration is optional.

## Install

Use desktop VS Code 1.90 or later with a trusted local folder. Windows is the tested platform. Remote SSH, WSL, browser workspaces and untitled files are outside the current scope.

- **Local review** — Download the VSIX above. In Extensions, open the **…** menu and choose **Install from VSIX**. No separate Node.js installation is needed.
- **Windows with Codex** — Extract the Windows bundle. With Node.js 22, `code` and a configured `codex` CLI on your PATH, run the following in PowerShell from the extracted directory.

```powershell
.\install.ps1
codex mcp get codestudy
```

The [installer](install.ps1) uses the standard user extension directory and adds a local, user-level stdio MCP server. Run **Developer: Reload Window**, then open a new Codex conversation in the same project root. The earlier CodeStudy extension ID, server name, settings prefix and storage paths remain in use for compatibility.

## Try a session

1. Open [examples/boundary.py](examples/boundary.py) and place the cursor after `<` on line 6. Press `Ctrl+Shift+P` and search for `代码复盘`.
2. Choose `开始带回放的学习` to enable in-memory line comparisons. Type `=`, wait 8–10 seconds without moving off the line, then press Backspace.
3. Click `复盘` in the status bar. Expand `逐行复盘` for line details or select `对比代码变化` to step through the edits in VS Code's diff viewer.
4. Choose `停止记录` to stop. Check `今日复盘` for today's summary or `学习历史` for trends across sessions. Once the original condition is restored, run `python examples/boundary.py` to check three boundary cases.

To discuss a session in Codex, attach the relevant code selection and try this prompt.

> Use codestudy's study_current and study_replay to find a line where I paused or restored earlier code. Verify the evidence with study_line. Ask one question about my reasoning and wait before giving a hint. Leave the file unchanged.

## Data and controls

Recording starts only on request, for one active local file. Switching editors, losing window focus or pausing interrupts the timer. A long gap alone cannot tell you why someone paused.

| Command | Saved statistics | Available to project MCP | Source comparison |
| --- | --- | --- | --- |
| 开始学习 | Yes | Yes | Off |
| 开始带回放的学习 | Yes | Yes | In memory for this session |
| 开始私密练习 | No | No | Off |

- Statistics include relative file names, language, times, line numbers, counts, topic labels, feedback and selected operator transitions. They exclude full source lines, deleted text and diagnostic messages. The extension observes VS Code document changes and never hooks the system keyboard.
- Unencrypted JSON lives under `~/.codestudy/v1/<project-path-hash>/`. Queries return up to 120 sessions from the last 90 days. Older or excess records are pruned when another session starts. Use `清除本项目学习历史` to clear this project's stored history. Stop recording in other windows first.
- Private sessions leave previous history accessible. The extension does not contact a model on its own. A Codex tool call adds returned statistics to the conversation. Codex retains its own file access. Clipboard copies and optional Markdown exports are separate from the history store.
- The action timeline keeps 350 grouped steps. Source comparison holds up to 200 short-line changes in memory, limited to 500 UTF-16 units per line. Starting a new session or clearing in-memory records releases these comparisons. MCP never serves them.
- Speed estimates require at least four same-line single-character intervals of 20 ms to 2 s. A pause appears after another small edit on the same line, 8–90 s later. Bulk edits may be skipped. Completions and formatters can affect counts. A cleared diagnostic does not prove that the code is correct.

Set `codestudy.nudges` to disable or enable local coaching, `codestudy.nudgeSeconds` to adjust the wait from 8 to 90 seconds (default 20), and `codestudy.showHeatmap` to toggle inline statistics for new sessions. A local prompt needs additional evidence such as repeated revisions. Prompts are spaced at least three minutes apart.

## Read-only MCP tools

| Tool | Purpose |
| --- | --- |
| `study_current` | Inspect the latest session, including speed and suggested review lines. |
| `study_line` | Inspect one line, numbered from 1. |
| `study_replay` | Page through timestamped editing actions via `before`. |
| `study_history` | Find session IDs over the last 7 days by default. |
| `study_review` | Review daily patterns, starting with today. |
| `study_practice` | Suggest a practice exercise from recent topics or a specific line. |

If the tools report no data, match the Codex working directory to the VS Code project root and make at least one small edit outside private mode. See the [tool schemas](src/mcp.js) and [Codex MCP guide](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).

## Development and upgrades

With Node.js 22, run `npm test` and `npm run package`. Packaging fetches a pinned version of Microsoft's vsce. Press F5 in VS Code to launch a development host. The GitHub source archives require a build before running the installer.

The installer stops if another version or conflicting MCP entry exists. To upgrade, first confirm that `codex mcp get codestudy` points to this extension. Remove that registration with `codex mcp remove codestudy` and uninstall the old extension with `code --uninstall-extension codestudy-local.codestudy`. Run the new installer. Uninstalling leaves history and explicitly exported files in place.

[Report a problem](https://github.com/xxxpixel-x/CodeMentor/issues) with a minimal, anonymized exercise. Please omit real session logs and private code. Contributions are welcome under the [MIT license](LICENSE).
