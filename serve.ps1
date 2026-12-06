# Small local server for Sprocket Studio (no Node/Python needed).
#   - serves the app's static files
#   - /api/printables/*   searches Printables (public API, no account needed)
#   - /api/thingiverse/*  proxies the Thingiverse API, adding your app token on the
#     server side so it never reaches the browser
#
# Usage:  powershell -ExecutionPolicy Bypass -File serve.ps1 [-Port 5173] [-NoBrowser]
# Token:  $env:THINGIVERSE_TOKEN, or the file .thingiverse-token next to this script
#         (the in-app "Connect Thingiverse" box writes that file for you).
param([int]$Port = 5173, [switch]$NoBrowser, [switch]$Dist)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
# -Dist serves the built site (bash build.sh) with the "/*" headers from dist/_headers,
# to check the production Content-Security-Policy locally.
$siteHeaders = @{}
if ($Dist) {
  $root = Join-Path $root 'dist'
  $inAll = $false
  foreach ($line in [IO.File]::ReadAllLines((Join-Path $root '_headers'))) {
    if ($line -match '^\S') { $inAll = ($line.Trim() -eq '/*'); continue }
    if ($inAll -and $line -match '^\s+([^:]+):\s*(.+)$') { $siteHeaders[$Matches[1]] = $Matches[2] }
  }
}
$api =if ($env:THINGIVERSE_API) { $env:THINGIVERSE_API.TrimEnd('/') } else { 'https://api.thingiverse.com' }
$tokenFile = if ($env:THINGIVERSE_TOKEN_FILE) { $env:THINGIVERSE_TOKEN_FILE } else { Join-Path $root '.thingiverse-token' }
$maxDownload = 80MB
$origin = "http://localhost:$Port"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Web
function Get-Query($req) { , [System.Web.HttpUtility]::ParseQueryString($req.Url.Query) }  # UTF-8 decoding

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'
  '.ico' = 'image/x-icon'; '.wasm' = 'application/wasm'; '.md' = 'text/markdown; charset=utf-8'
  '.stl' = 'model/stl'; '.3mf' = 'model/3mf'; '.woff2' = 'font/woff2'; '.mp3' = 'audio/mpeg'; '.ogg' = 'audio/ogg'
  '.wav' = 'audio/wav'; '.cur' = 'image/x-icon'
}

function Get-Token {
  if ($env:THINGIVERSE_TOKEN) { return $env:THINGIVERSE_TOKEN.Trim() }
  if (Test-Path $tokenFile -PathType Leaf) { return ([IO.File]::ReadAllText($tokenFile)).Trim() }
  return ''
}

function Send($res, [int]$status, [byte[]]$bytes, [string]$type) {
  $res.StatusCode = $status
  if ($type) { $res.ContentType = $type }
  $res.Headers.Add('Cache-Control', 'no-cache')
  $res.Headers.Add('X-Content-Type-Options', 'nosniff')
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}
function SendJson($res, [int]$status, $obj) {
  $json = if ($obj -is [string]) { $obj } else { ConvertTo-Json $obj -Compress -Depth 6 }
  Send $res $status ([Text.Encoding]::UTF8.GetBytes($json)) 'application/json; charset=utf-8'
}

# GET $api$path with the token. Follows redirects (the Authorization header is not
# forwarded to other hosts). Returns @{ status; type; bytes; name }.
function Invoke-Upstream([string]$path, [string]$token, [long]$limit = 8MB) {
  return Invoke-Http "$api$path" @{ Authorization = "Bearer $token" } $null $limit
}

# GET (or POST JSON when $body is given) to an absolute URL.
function Invoke-Http([string]$url, [hashtable]$headers, [string]$body, [long]$limit = 8MB) {
  $req = [Net.HttpWebRequest]::Create($url)
  $req.Method = if ($body) { 'POST' } else { 'GET' }
  $req.UserAgent = 'SprocketStudio/1.0'
  $req.Timeout = 30000
  $req.ReadWriteTimeout = 60000
  $req.AllowAutoRedirect = $true
  if ($headers) { foreach ($k in $headers.Keys) { $req.Headers.Add($k, $headers[$k]) } }
  if ($body) {
    $req.ContentType = 'application/json'
    $b = [Text.Encoding]::UTF8.GetBytes($body)
    $req.ContentLength = $b.Length
    $s = $req.GetRequestStream(); $s.Write($b, 0, $b.Length); $s.Close()
  }
  $resp = $null
  try { $resp = $req.GetResponse() }
  catch {
    $ex = $_.Exception
    while ($ex -and -not ($ex -is [Net.WebException])) { $ex = $ex.InnerException }
    if ($ex -and $ex.Response) { $resp = $ex.Response } else { return @{ status = 502; type = 'text/plain'; bytes = [Text.Encoding]::UTF8.GetBytes("Couldn't reach Thingiverse") } }
  }
  try {
    if ($resp.ContentLength -gt $limit) { return @{ status = 413; type = 'text/plain'; bytes = [Text.Encoding]::UTF8.GetBytes('File too large') } }
    $in = $resp.GetResponseStream(); $ms = New-Object IO.MemoryStream
    $buf = New-Object byte[] 65536
    while (($n = $in.Read($buf, 0, $buf.Length)) -gt 0) {
      $ms.Write($buf, 0, $n)
      if ($ms.Length -gt $limit) { return @{ status = 413; type = 'text/plain'; bytes = [Text.Encoding]::UTF8.GetBytes('File too large') } }
    }
    $name = [IO.Path]::GetFileName([Uri]::UnescapeDataString($resp.ResponseUri.AbsolutePath))
    return @{ status = [int]$resp.StatusCode; type = $resp.ContentType; bytes = $ms.ToArray(); name = $name }
  } finally { $resp.Close() }
}

function Handle-Thingiverse($ctx, [string]$sub) {
  $req = $ctx.Request; $res = $ctx.Response
  if ($sub -eq 'status') { SendJson $res 200 @{ configured = [bool](Get-Token); canConfigure = $true }; return }

  if ($sub -eq 'token') {
    # Only our own pages may set the token (blocks other websites posting to localhost).
    if ($req.HttpMethod -ne 'POST' -or $req.Headers['Origin'] -ne $origin -or $req.ContentType -notlike 'application/json*') { SendJson $res 403 @{ error = 'Forbidden' }; return }
    $body = (New-Object IO.StreamReader($req.InputStream, [Text.Encoding]::UTF8)).ReadToEnd()
    try { $tok = [string](ConvertFrom-Json $body).token } catch { $tok = '' }
    $tok = $tok.Trim()
    if ($tok -eq '') { if (Test-Path $tokenFile) { Remove-Item $tokenFile }; SendJson $res 200 @{ configured = $false }; return }
    if ($tok -notmatch '^[A-Za-z0-9._-]{8,200}$') { SendJson $res 400 @{ error = "That doesn't look like a Thingiverse app token." }; return }
    $check = Invoke-Upstream '/search/gear?type=things&per_page=1' $tok
    if ($check.status -ne 200) { SendJson $res 400 @{ error = "Thingiverse rejected that token (HTTP $($check.status))." }; return }
    [IO.File]::WriteAllText($tokenFile, $tok)
    SendJson $res 200 @{ configured = $true }; return
  }

  $token = Get-Token
  if (-not $token) { SendJson $res 503 @{ error = 'not_configured' }; return }
  if ($req.HttpMethod -ne 'GET') { SendJson $res 405 @{ error = 'Method not allowed' }; return }

  $path = $null; $isFile = $false
  if ($sub -eq 'search') {
    $q = [string]((Get-Query $req)['q']); $page = [string]((Get-Query $req)['page'])
    if (-not $page -or $page -notmatch '^\d{1,3}$') { $page = '1' }
    $q = $q.Trim(); if ($q.Length -gt 100) { $q = $q.Substring(0, 100) }
    if (-not $q) { SendJson $res 400 @{ error = 'Type something to search for.' }; return }
    $path = "/search/$([Uri]::EscapeDataString($q))?type=things&per_page=24&page=$page&sort=relevant"
  }
  elseif ($sub -match '^thing/(\d{1,12})$') { $path = "/things/$($Matches[1])" }
  elseif ($sub -match '^thing/(\d{1,12})/files$') { $path = "/things/$($Matches[1])/files" }
  elseif ($sub -match '^file/(\d{1,12})$') { $path = "/files/$($Matches[1])/download"; $isFile = $true }
  else { SendJson $res 404 @{ error = 'Unknown endpoint' }; return }

  $limit = if ($isFile) { $maxDownload } else { 8MB }
  $up = Invoke-Upstream $path $token $limit
  if ($up.status -eq 401 -or $up.status -eq 403) { SendJson $res 502 @{ error = 'Thingiverse refused the app token. Reconnect it in the Thingiverse window.' }; return }
  if ($up.status -ne 200) { SendJson $res $up.status @{ error = "Thingiverse returned HTTP $($up.status)." }; return }
  if ($isFile) {
    if ($up.name) { $ctx.Response.Headers.Add('X-File-Name', [Uri]::EscapeDataString($up.name)) }
    Send $res 200 $up.bytes 'application/octet-stream'
  } else {
    Send $res 200 $up.bytes 'application/json; charset=utf-8'
  }
}

# ---- Printables: public GraphQL API, no account needed. Only these fixed queries
# are sent (no passthrough); user text goes in GraphQL variables.
$printablesApi = if ($env:PRINTABLES_API) { $env:PRINTABLES_API } else { 'https://api.printables.com/graphql/' }
$printablesFiles = if ($env:PRINTABLES_API) { ([Uri]$env:PRINTABLES_API).Authority } else { 'files.printables.com' }
$PQ_SEARCH = 'query S($q: String!, $limit: Int, $offset: Int) { searchPrints2(query: $q, limit: $limit, offset: $offset) { totalCount items { id name slug likesCount image { filePath } user { publicUsername } license { name } } } }'
$PQ_MODEL = 'query M($id: ID!) { print(id: $id) { id name slug image { filePath } user { publicUsername } license { name } stls { id name fileSize } } }'
$PQ_LINK = 'mutation D($id: ID!, $printId: ID!) { getDownloadLink(id: $id, printId: $printId, fileType: stl, source: model_detail) { ok output { link } } }'

function Invoke-Graphql([string]$query, [hashtable]$vars) {
  $body = ConvertTo-Json @{ query = $query; variables = $vars } -Compress -Depth 5
  return Invoke-Http $printablesApi $null $body 8MB
}

function Handle-Printables($ctx, [string]$sub) {
  $req = $ctx.Request; $res = $ctx.Response
  if ($req.HttpMethod -ne 'GET') { SendJson $res 405 @{ error = 'Method not allowed' }; return }
  $up = $null
  if ($sub -eq 'search') {
    $q = ([string]((Get-Query $req)['q'])).Trim(); if ($q.Length -gt 100) { $q = $q.Substring(0, 100) }
    $page = [string]((Get-Query $req)['page']); if ($page -notmatch '^\d{1,3}$') { $page = '1' }
    if (-not $q) { SendJson $res 400 @{ error = 'Type something to search for.' }; return }
    $up = Invoke-Graphql $PQ_SEARCH @{ q = $q; limit = 24; offset = 24 * ([int]$page - 1) }
  }
  elseif ($sub -match '^model/(\d{1,12})$') { $up = Invoke-Graphql $PQ_MODEL @{ id = $Matches[1] } }
  elseif ($sub -match '^file/(\d{1,12})/(\d{1,12})$') {
    $mid = $Matches[1]; $fid = $Matches[2]
    $l = Invoke-Graphql $PQ_LINK @{ id = $fid; printId = $mid }
    if ($l.status -ne 200) { SendJson $res 502 @{ error = "Printables returned HTTP $($l.status)." }; return }
    try { $link = [string](ConvertFrom-Json ([Text.Encoding]::UTF8.GetString($l.bytes))).data.getDownloadLink.output.link } catch { $link = '' }
    if (-not $link) { SendJson $res 502 @{ error = "Printables didn't give a download link for that file." }; return }
    $u = [Uri]$link
    # only follow links to Printables' own file host
    if ($u.Authority -ne $printablesFiles -or ($u.Scheme -ne 'https' -and -not $env:PRINTABLES_API)) { SendJson $res 502 @{ error = 'Unexpected download location.' }; return }
    $f = Invoke-Http $link $null $null $maxDownload
    if ($f.status -ne 200) { SendJson $res $f.status @{ error = "Download failed (HTTP $($f.status))." }; return }
    if ($f.name) { $res.Headers.Add('X-File-Name', [Uri]::EscapeDataString($f.name)) }
    Send $res 200 $f.bytes 'application/octet-stream'; return
  }
  else { SendJson $res 404 @{ error = 'Unknown endpoint' }; return }
  if ($up.status -ne 200) { SendJson $res 502 @{ error = "Printables returned HTTP $($up.status)." }; return }
  Send $res 200 $up.bytes 'application/json; charset=utf-8'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Sprocket Studio running at http://localhost:$Port/  (Ctrl+C to stop)"
Write-Host ("Thingiverse search: " + $(if (Get-Token) { 'connected' } else { 'not connected (connect it from the Print tab)' }))
if (-not $NoBrowser) { Start-Process "http://localhost:$Port/" }

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
      $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
      if ($path.StartsWith('api/thingiverse/')) { Handle-Thingiverse $ctx $path.Substring(16); continue }
      if ($path.StartsWith('api/printables/')) { Handle-Printables $ctx $path.Substring(15); continue }
      if ($path -eq '') { $path = 'index.html' }
      $full = [IO.Path]::GetFullPath((Join-Path $root $path))
      # never serve dotfiles (the token lives in .thingiverse-token) or anything outside the app folder
      $hidden = $path -split '[\\/]' | Where-Object { $_.StartsWith('.') }
      if ($hidden -or $path.StartsWith('api/') -or -not $full.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $full -PathType Leaf)) {
        Send $res 404 ([Text.Encoding]::UTF8.GetBytes('Not found')) 'text/plain'
      } else {
        $ext = [IO.Path]::GetExtension($full).ToLower()
        $type = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
        foreach ($k in $siteHeaders.Keys) { if ($k -ne 'X-Content-Type-Options') { $res.Headers.Add($k, $siteHeaders[$k]) } }
        Send $res 200 ([IO.File]::ReadAllBytes($full)) $type
      }
    } catch {
      try { SendJson $res 500 @{ error = "Server error: $($_.Exception.Message)" } } catch {}
    } finally { try { $res.OutputStream.Close() } catch {} }
  }
} finally { $listener.Stop() }
