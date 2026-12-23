# Guaita (Windows): rep ordres per l'entrada estandard, una per linia, i fa la tecla multimedia
# corresponent, apaga la pantalla o enganxa el text dictat al mobil. El llanca servidor.js i mor amb ell.
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -Namespace Guaita -Name W -MemberDefinition @'
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);
[DllImport("user32.dll")] public static extern int SendMessage(int hWnd, int msg, int wParam, int lParam);
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr hWnd, out uint pid);
'@
function Tecla([byte]$vk) { [Guaita.W]::keybd_event($vk, 0, 1, [System.UIntPtr]::Zero); [Guaita.W]::keybd_event($vk, 0, 3, [System.UIntPtr]::Zero) }
function Prem([byte]$vk) { [Guaita.W]::keybd_event($vk, 0, 0, [System.UIntPtr]::Zero); [Guaita.W]::keybd_event($vk, 0, 2, [System.UIntPtr]::Zero) }
function Enganxa() {
  [Guaita.W]::keybd_event(0x11, 0, 0, [System.UIntPtr]::Zero)
  Prem 0x56
  [Guaita.W]::keybd_event(0x11, 0, 2, [System.UIntPtr]::Zero)
}
# Combinacio de tecles: es premen en ordre i es deixen anar al reves. Fletxes, Inici, Fi, Supr,
# Impr Pant i la tecla Windows son tecles 'esteses' (flag 1).
$esteses = @(0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2C, 0x2D, 0x2E, 0x5B)
function Combinacio([int[]]$codis) {
  foreach ($c in $codis) { $f = 0; if ($esteses -contains $c) { $f = 1 }; [Guaita.W]::keybd_event([byte]$c, 0, $f, [System.UIntPtr]::Zero); Start-Sleep -Milliseconds 15 }
  [array]::Reverse($codis)
  foreach ($c in $codis) { $f = 2; if ($esteses -contains $c) { $f = 3 }; [Guaita.W]::keybd_event([byte]$c, 0, $f, [System.UIntPtr]::Zero) }
}
while ($null -ne ($l = [Console]::In.ReadLine())) {
  $l = $l.Trim()
  if ($l.StartsWith('enganxa')) {
    # enganxa <text en base64>  o  enganxa-retorn <text en base64>
    $parts = $l.Split(' ', 2)
    if ($parts.Count -eq 2) {
      $text = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[1]))
      Set-Clipboard -Value $text
      Start-Sleep -Milliseconds 120
      Enganxa
      if ($parts[0] -eq 'enganxa-retorn') { Start-Sleep -Milliseconds 250; Prem 0x0D }
      [Console]::Out.WriteLine('fet')
    }
    continue
  }
  if ($l -match '^tecles ([0-9,]+)$') { Combinacio ([int[]]($Matches[1].Split(','))); continue }
  if ($l -eq 'davant') {
    # Quin programa te el focus: abans d'escriure en una conversa, Guaita comprova que sigui Claude o el navegador.
    $idp = [uint32]0; $nom = ''
    [Guaita.W]::GetWindowThreadProcessId([Guaita.W]::GetForegroundWindow(), [ref]$idp) | Out-Null
    if ($idp) { $nom = (Get-Process -Id $idp).ProcessName }
    [Console]::Out.WriteLine("davant $nom")
    continue
  }
  switch ($l) {
    'play'            { Tecla 0xB3 }
    'seguent'         { Tecla 0xB0 }
    'anterior'        { Tecla 0xB1 }
    'silenci'         { Tecla 0xAD }
    'volum-avall'     { Tecla 0xAE; Tecla 0xAE }
    'volum-amunt'     { Tecla 0xAF; Tecla 0xAF }
    'apagar-pantalla' { [Guaita.W]::SendMessage(0xFFFF, 0x0112, 0xF170, 2) | Out-Null }
  }
}
