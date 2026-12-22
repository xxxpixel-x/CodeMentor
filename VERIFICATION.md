# CodeMentor v1.0.1 验收记录

在 Windows 上使用 VS Code 1.151.1、Node.js 22.23.3 和 Codex CLI 0.169.0 验证。测试使用独立的临时配置和人工构造的练习文件，没有向模型发送真实代码。

| 检查 | 结果 |
| --- | --- |
| `npm test` | 18 项通过，0 失败。覆盖插入速度、停顿、撤销、恢复、诊断、项目隔离和查询边界。 |
| VS Code 宿主 | 触发文档编辑、撤销、重做、换行、暂停和停止。打开复盘树、报告、今日复盘和针对练习，检查手动标记与对比内容。 |
| 私密练习 | 同一项目在私密练习前后的共享历史逐项相等。 |
| VS Code 与 Codex 联调 | 在临时文件的第 5 行给 `<` 添加等号，约 8.3 秒后再删除。宿主捕获了两段对比，Codex 从统计中读到停顿、恢复和两次运算符变化。 |
| 数据范围 | 六个 MCP 工具调用成功，输出均未包含测试使用的私有变量名。 |
| 发行包 | 在独立用户目录中安装 VSIX，检查扩展 ID 和版本，比对全部 10 个运行模块、清单与 README 品牌信息。 |

## 复测

运行 `npm test` 可执行 [编辑统计测试](test/session.test.js)和[复盘与数据隔离测试](test/coach.test.js)。运行 `npm run package` 生成 VSIX。

[宿主测试](test/host.js)会操作编辑器和临时文件，请使用单独的测试窗口。下面的 PowerShell 示例从仓库根目录执行。将两个环境变量指向实际的 Node.js 和 Codex 原生可执行文件后，测试还会从 VS Code 启动 Codex 并检查所有工具。省略变量可只测试 VS Code。

```powershell
$env:CODESTUDY_TEST_NODE = node -p "process.execPath"
$env:CODESTUDY_TEST_CLI = 'C:\path\to\codex.exe'
$tempRoot = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
code --user-data-dir "$tempRoot\profile" --extensions-dir "$tempRoot\extensions" `
  --disable-extensions --extensionDevelopmentPath "$PWD" `
  --extensionTestsPath "$PWD\test\host.js"
```

如只需验证 MCP，可运行 `node test/codex.js "C:\path\to\codex.exe"`，另可传入已安装的 `mcp.js` 路径作为第二个参数。[测试脚本](test/codex.js)使用临时 `CODEX_HOME`，通过 Codex app-server 的 `mcpServerStatus/list` 和 `mcpServer/tool/call` 验证发现和调用。

测试验证了本机数据链路和功能行为。提示是否适合个人习惯、模型实际回答质量、其他操作系统的兼容性仍需单独评估。
