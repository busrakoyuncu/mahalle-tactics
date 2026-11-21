# Plays Mahalle Tactics from this folder on Windows: serves the game in .\game at
# http://localhost:PORT and opens it in the browser. Browsers won't load the game's models and
# sounds from a file opened by double-click, so it needs this tiny local server. Only this
# computer can reach it; close the window to stop it. Uses nothing but what Windows has.
$ErrorActionPreference = "Stop"
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "game"))
$types = @{
  ".html" = "text/html; charset=utf-8"; ".js" = "text/javascript"; ".css" = "text/css"
  ".json" = "application/json"; ".glb" = "model/gltf-binary"; ".webp" = "image/webp"
  ".jpg" = "image/jpeg"; ".png" = "image/png"; ".svg" = "image/svg+xml"; ".mp3" = "audio/mpeg"
  ".woff2" = "font/woff2"; ".woff" = "font/woff"
}

$listener = $null
foreach ($p in 8123..8140) {
  try {
    $candidate = New-Object System.Net.HttpListener
    $candidate.Prefixes.Add("http://localhost:$p/")
    $candidate.Start()
    $listener = $candidate
    $port = $p
    break
  } catch { }
}
if (-not $listener) { Write-Host "Couldn't find a free port (8123-8140)."; exit 1 }

$url = "http://localhost:$port/"
Write-Host ""
Write-Host "  Mahalle Tactics is running: $url"
Write-Host "  Keep this window open while you play; close it to stop."
Write-Host ""
try { Start-Process $url } catch { }

while ($listener.IsListening) {
  $context = $listener.GetContext()
  try {
    $path = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath)
    if ($path -eq "/") { $path = "/index.html" }
    $file = [IO.Path]::GetFullPath((Join-Path $root $path.TrimStart("/")))
    $response = $context.Response
    if ($file.StartsWith($root + [IO.Path]::DirectorySeparatorChar) -and (Test-Path -LiteralPath $file -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $kind = $types[[IO.Path]::GetExtension($file).ToLower()]
      if (-not $kind) { $kind = "application/octet-stream" }
      $response.ContentType = $kind
      $response.Headers.Add("Cache-Control", "no-cache")
      $response.ContentLength64 = $bytes.Length
      if ($context.Request.HttpMethod -ne "HEAD") { $response.OutputStream.Write($bytes, 0, $bytes.Length) }
    } else {
      $response.StatusCode = 404
    }
  } catch {
    # the browser went away mid-answer: nothing to do
  } finally {
    try { $context.Response.Close() } catch { }
  }
}
