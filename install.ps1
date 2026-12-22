# Local Windows setup. Never replace an unrelated MCP entry or downgrade a VSIX.
$ErrorActionPreference = 'Stop'
$version = '1.0.1'
$extensionId = 'codestudy-local.codestudy'
$bundle = Join-Path $PSScriptRoot "CodeMentor-$version.vsix"
$extension = Join-Path $HOME ".vscode\extensions\$extensionId-$version"
$server = Join-Path $extension 'src\mcp.js'
if (-not (Test-Path -LiteralPath $bundle -PathType Leaf)) { throw "Missing $bundle" }
$node = node -p "require('node:fs').realpathSync(process.execPath)"
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $node)) { throw 'Install Node.js 22 first.' }
$found = codex mcp get codestudy --json 2>&1
$exists = $LASTEXITCODE -eq 0
if ($exists) {
    $entry = $found | ConvertFrom-Json
    if ($entry.transport.command -ne $node -or $entry.transport.args.Count -ne 1 -or $entry.transport.args[0] -ne $server) {
        throw 'A different codestudy MCP entry already exists. It was not modified.'
    }
} elseif (($found | Out-String) -notmatch 'No MCP server named') {
    throw 'Unable to check existing MCP configuration.'
}
$list = code --list-extensions --show-versions
if ($LASTEXITCODE -ne 0) { throw 'Cannot list installed VS Code extensions.' }
$installed = $list | Where-Object { $_ -like "$extensionId@*" }
if ($installed -and $installed -ne "$extensionId@$version") { throw "Existing extension $installed was left unchanged." }
if (-not $installed) {
    code --install-extension $bundle
    if ($LASTEXITCODE -ne 0) { throw 'VSIX installation failed.' }
}
if (-not (Test-Path -LiteralPath $server -PathType Leaf)) { throw "Check the VS Code extension path. Expected $server" }
foreach ($module in @('mcp.js','store.js','coach.js')) {
    $sourceFile = Join-Path $PSScriptRoot "src\$module"
    if (Test-Path -LiteralPath $sourceFile -PathType Leaf) {
        $localHash = (Get-FileHash -LiteralPath $sourceFile).Hash
        $installHash = (Get-FileHash -LiteralPath (Join-Path $extension "src\$module")).Hash
        if ($localHash -ne $installHash) { throw "Installed module did not match $module. Stopping before MCP registration." }
    }
}
if (-not $exists) {
    codex mcp add codestudy -- $node $server
    if ($LASTEXITCODE -ne 0) { throw 'MCP registration failed.' }
}
$check = codex mcp get codestudy --json | ConvertFrom-Json
if (-not $check.enabled -or $check.transport.args[0] -ne $server) { throw 'MCP configuration is not active.' }
Write-Output "Verified $extensionId@$version and the codestudy stdio MCP entry."
Write-Output "Server: $server"
Write-Output 'Recording stays off until you start a session in VS Code.'
