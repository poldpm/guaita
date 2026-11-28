# Guaita (Windows): rep ordres per l'entrada estandard, una per linia, i fa la tecla multimedia
# corresponent, apaga la pantalla o enganxa el text dictat al mobil. El llanca servidor.js i mor amb ell.
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -Namespace Guaita -Name W -MemberDefinition @'
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);
[DllImport("user32.dll")] public static extern int SendMessage(int hWnd, int msg, int wParam, int lParam);
'@
function Tecla([byte]$vk) { [Guaita.W]::keybd_event($vk, 0, 1, [System.UIntPtr]::Zero); [Guaita.W]::keybd_event($vk, 0, 3, [System.UIntPtr]::Zero) }
function Prem([byte]$vk) { [Guaita.W]::keybd_event($vk, 0, 0, [System.UIntPtr]::Zero); [Guaita.W]::keybd_event($vk, 0, 2, [System.UIntPtr]::Zero) }
function Enganxa() {
  [Guaita.W]::keybd_event(0x11, 0, 0, [System.UIntPtr]::Zero)
  Prem 0x56
  [Guaita.W]::keybd_event(0x11, 0, 2, [System.UIntPtr]::Zero)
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
