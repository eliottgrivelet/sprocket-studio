# Fake Thingiverse + Printables APIs for tests. Thingiverse shapes follow api.thingiverse.com:
#   /search/{term}  /things/{id}  /things/{id}/files  /files/{id}/download (302 -> CDN)
# Every API call needs "Authorization: Bearer test-token" (401 otherwise).
#   /graphql/  fake Printables GraphQL (searchPrints2, print, getDownloadLink); model 666 links off-site
param([int]$Port = 5174)
$tri = { param($a, $b, $c) "facet normal 0 0 0`nouter loop`nvertex $a`nvertex $b`nvertex $c`nendloop`nendfacet`n" }
$stl = "solid g`n" + (& $tri '0 0 0' '25 0 0' '0 25 0') + (& $tri '0 0 0' '0 25 0' '0 0 25') + (& $tri '0 0 0' '0 0 25' '25 0 0') + (& $tri '25 0 0' '0 0 25' '0 25 0') + "endsolid g`n"
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://localhost:$Port/")
$l.Start()
Write-Host "mock thingiverse on $Port"
while ($l.IsListening) {
  $ctx = $l.GetContext(); $req = $ctx.Request; $res = $ctx.Response
  $p = $req.Url.AbsolutePath
  $status = 200; $type = 'application/json'; $body = ''
  if ($p -like '/cdn/*' -or $p -like '/pfiles/*') { $type = 'application/octet-stream'; $body = $stl }
  elseif ($p -eq '/graphql/') {
    # fake Printables GraphQL (anonymous)
    $g = ConvertFrom-Json ((New-Object IO.StreamReader($req.InputStream)).ReadToEnd())
    $v = $g.variables
    if ($g.query -match 'searchPrints2') {
      $term = ([string]$v.q) -replace '["\\]', ''
      $body = '{"data":{"searchPrints2":{"totalCount":2,"items":[{"id":"501","name":"Robot arm ' + $term + '","slug":"robot-arm","likesCount":99,"image":null,"user":{"publicUsername":"printer_pat"},"license":{"name":"Creative Commons - Attribution - Noncommercial"}},{"id":"666","name":"Sketchy model","slug":"x","likesCount":1,"image":null,"user":{"publicUsername":"mallory"},"license":{"name":"Standard Digital File License"}}]}}}'
    }
    elseif ($g.query -match 'print\(id') {
      $id = [string]$v.id
      $body = '{"data":{"print":{"id":"' + $id + '","name":"Robot arm","slug":"robot-arm","image":null,"user":{"publicUsername":"printer_pat"},"license":{"name":"Creative Commons - Attribution - Noncommercial"},"stls":[{"id":"7001","name":"arm_link.stl","fileSize":684},{"id":"7002","name":"photo.png","fileSize":10}]}}}'
    }
    elseif ($g.query -match 'getDownloadLink') {
      $link = if ([string]$v.printId -eq '666') { 'https://evil.example/steal' } else { "http://localhost:$Port/pfiles/arm_link.stl" }
      $body = '{"data":{"getDownloadLink":{"ok":true,"output":{"link":"' + $link + '"}}}}'
    }
    else { $body = '{"errors":[{"message":"unknown query"}]}' }
  }
  elseif ($req.Headers['Authorization'] -ne 'Bearer test-token') { $status = 401; $body = '{"error":"Unauthorized"}' }
  elseif ($p -match '^/search/(.+)$') {
    $term = [Uri]::UnescapeDataString($Matches[1]) -replace '"', ''
    $body = '{"total":2,"hits":[{"id":101,"name":"Planetary ' + $term + '","thumbnail":"http://localhost:' + $Port + '/cdn/thumb.png","public_url":"https://www.thingiverse.com/thing:101","creator":{"name":"maker_one"},"like_count":42},{"id":102,"name":"Bracket set","thumbnail":"","public_url":"https://www.thingiverse.com/thing:102","creator":{"name":"maker_two"},"like_count":7}]}'
  }
  elseif ($p -eq '/things/101') { $body = '{"id":101,"name":"Planetary gear","license":"Creative Commons - Attribution","creator":{"name":"maker_one"},"public_url":"https://www.thingiverse.com/thing:101"}' }
  elseif ($p -eq '/things/101/files') { $body = '[{"id":9001,"name":"sun_gear.stl","size":684,"download_url":"https://api.thingiverse.com/files/9001/download"},{"id":9002,"name":"instructions.pdf","size":5000}]' }
  elseif ($p -eq '/files/9001/download') { $status = 302; $res.RedirectLocation = "http://localhost:$Port/cdn/sun_gear.stl" }
  else { $status = 404; $body = '{"error":"Not found"}' }
  $bytes = [Text.Encoding]::UTF8.GetBytes($body)
  $res.StatusCode = $status; $res.ContentType = $type; $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length); $res.OutputStream.Close()
}
