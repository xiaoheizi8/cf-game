$ErrorActionPreference = 'Stop'
$f = 'D:\workspace\cf-game\src\game\actor.ts'
$b = [IO.File]::ReadAllBytes($f)

# 按 0x0A 切成原始字节行（不做任何字符编码转换）
$starts = New-Object System.Collections.Generic.List[int]
$starts.Add(0)
for ($i = 0; $i -lt $b.Length; $i++) { if ($b[$i] -eq 10 -and $i -lt $b.Length - 1) { $starts.Add($i + 1) } }
$nLines = $starts.Count
$raw = @()
for ($i = 0; $i -lt $nLines; $i++) {
  $s = $starts[$i]
  $e = if ($i -lt $nLines - 1) { $starts[$i + 1] - 2 } else { $b.Length - 1 }
  if ($e -lt $s) { $raw += ,@() } else { $raw += ,$b[$s..$e] }
}
$lat = [Text.Encoding]::GetEncoding(1252)
$ascii = @($raw | ForEach-Object { $lat.GetString($_) })
"lines=$nLines"

$utf8 = New-Object System.Text.UTF8Encoding($false)
function IdxOf($pattern) { for ($i = 0; $i -lt $ascii.Count; $i++) { if ($ascii[$i] -match $pattern) { return $i } } return -1 }

$fixes = @{}
$merci = IdxOf '^  merc: \{'
if ($merci -lt 0) { throw 'merc line not found' }
$fixes[$merci - 1] = '  // 团队竞技：潜伏者（穿红衣的人类兵种，阵营仍记为 ghost 以复用敌我判定）'
$fixes[$merci] = "  merc: { hp: 100, speed: 5.1, jump: 5.1, scale: 1, hunch: 0, r: .38, faction: 'ghost', label: '潜伏者' }"

$si = IdxOf '^export const SOLDIER'
if ($si -lt 0) { throw 'SOLDIER not found' }
$fixes[$si - 1] = '/** 人形（拿枪、有头盔战术背心）而非变异体 */'

$gi = IdxOf '^export const GLOW'
if ($gi -lt 0) { throw 'GLOW not found' }
$fixes[$gi - 1] = '/** 各形态的发光/血液色 */'

$ai = IdxOf '^  // ---- AI /'
if ($ai -ge 0) { $fixes[$ai] = '  // ---- AI / 战斗状态（由 Game 读写）----' }

$sti = IdxOf '^  step\(dt: number, wish: THREE\.Vector3'
if ($sti -lt 0) { throw 'step not found' }
$fixes[$sti - 1] = '  /** 位移积分：愿望方向 + 重力 + 跳跃 */'

$pi = IdxOf '^  pose\(dt: number\) \{'
if ($pi -lt 0) { throw 'pose not found' }
$fixes[$pi - 1] = '  /** 视觉姿态 */'

# 被吞掉换行的注释行：// 武器块（跟随右手）  const acc2 = ...
$ci = IdxOf '^\s*//.*const acc2 = box'
$split = $null
if ($ci -ge 0) {
  $m = [regex]::Match($ascii[$ci], 'const acc2 = box.*$')
  $split = @('  // 武器块（跟随右手）', ('  ' + $m.Value))
}

$out = New-Object System.Collections.Generic.List[byte]
for ($i = 0; $i -lt $ascii.Count; $i++) {
  if ($fixes.ContainsKey($i)) { $txt = $fixes[$i] } elseif ($ci -ge 0 -and $i -eq $ci) { $txt = $split[0] } else { $txt = $null }
  if ($null -ne $txt) {
    foreach ($by in $utf8.GetBytes($txt + "`r")) { $out.Add($by) }
    $out.Add(10)
    if ($ci -ge 0 -and $i -eq $ci) {
      foreach ($by in $utf8.GetBytes($split[1] + "`r")) { $out.Add($by) }
      $out.Add(10)
    }
  } else {
    foreach ($by in $raw[$i]) { $out.Add($by) }
    $out.Add(10)
  }
}
[IO.File]::WriteAllBytes($f, $out.ToArray())
"bytes=$($out.Count) fixes=$($fixes.Count) acc2Split=$($ci -ge 0)"
