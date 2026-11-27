# Guaita (Windows): rep ordres per l'entrada estandard, una per linia, i fa la tecla multimedia
# corresponent o apaga la pantalla. El llanca servidor.js i mor amb ell.
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -Namespace Guaita -Name W -MemberDefinition @'
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);
[DllImport("user32.dll")] public static extern int SendMessage(int hWnd, int msg, int wParam, int lParam);
'@
function Tecla([byte]$vk) { [Guaita.W]::keybd_event($vk, 0, 1, [System.UIntPtr]::Zero); [Guaita.W]::keybd_event($vk, 0, 3, [System.UIntPtr]::Zero) }
while ($null -ne ($l = [Console]::In.ReadLine())) {
  switch ($l.Trim()) {
    'play'            { Tecla 0xB3 }
    'seguent'         { Tecla 0xB0 }
    'anterior'        { Tecla 0xB1 }
    'silenci'         { Tecla 0xAD }
    'volum-avall'     { Tecla 0xAE; Tecla 0xAE }
    'volum-amunt'     { Tecla 0xAF; Tecla 0xAF }
    'apagar-pantalla' { [Guaita.W]::SendMessage(0xFFFF, 0x0112, 0xF170, 2) | Out-Null }
  }
}
