# Project task runner. Uses the portable Node in .tools/node if present, else node on PATH.
#   .\kt.ps1 check      validate data + run tests (run before declaring any task done)
#   .\kt.ps1 validate   data/i18n/source integrity only
#   .\kt.ps1 test       unit tests only
#   .\kt.ps1 serve      dev server on :8080 (LAN-reachable for phones)
param([Parameter(Position = 0)][string]$Task = 'check', [Parameter(ValueFromRemainingArguments = $true)]$Rest)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$node = Join-Path $root '.tools\node\node.exe'
if (-not (Test-Path $node)) { $node = 'node' }
Push-Location $root
try {
  switch ($Task) {
    'validate' { & $node tools/validate.mjs @Rest; exit $LASTEXITCODE }
    'test'     { & $node --test tests/; exit $LASTEXITCODE }
    'serve'    { & $node tools/serve.mjs @Rest; exit $LASTEXITCODE }
    'check'    {
      & $node tools/validate.mjs; $v = $LASTEXITCODE
      & $node --test tests/; $t = $LASTEXITCODE
      if ($v -ne 0 -or $t -ne 0) { Write-Host "CHECK FAILED (validate=$v, test=$t)"; exit 1 }
      Write-Host 'CHECK OK'
    }
    default    { Write-Host "unknown task '$Task' (check|validate|test|serve)"; exit 1 }
  }
} finally { Pop-Location }
