# Guaita (Windows): cada 1,5 s escriu en una linia JSON que sona ara i quanta grafica es fa servir.
# El llanca servidor.js i mor amb ell. Nomes llegeix: no canvia res de l'ordinador.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$gestor = $null
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  function Espera($op, $tipus) { $t = $asTask.MakeGenericMethod($tipus).Invoke($null, @($op)); $null = $t.Wait(2000); if ($t.IsCompleted) { $t.Result } else { $null } }
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
  $tipusGestor = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
  $tipusProps = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
  $gestor = Espera ($tipusGestor::RequestAsync()) $tipusGestor
} catch {}
$volta = 0
$gpu = $null
while ($true) {
  $musica = $null
  if ($gestor) {
    try {
      $s = $gestor.GetCurrentSession()
      if ($s) {
        $p = Espera ($s.TryGetMediaPropertiesAsync()) $tipusProps
        $info = $s.GetPlaybackInfo()
        $tl = $s.GetTimelineProperties()
        $musica = @{
          titol = [string]$p.Title; artista = [string]$p.Artist; app = [string]$s.SourceAppUserModelId
          estat = [string]$info.PlaybackStatus
          posicio = $tl.Position.TotalSeconds; durada = $tl.EndTime.TotalSeconds
          actualitzat = $tl.LastUpdatedTime.ToUnixTimeMilliseconds()
        }
      }
    } catch {}
  }
  if ($volta % 2 -eq 0) {
    try {
      $m = Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction Stop | Where-Object { $_.Name -like '*engtype_3D' } | Measure-Object -Property UtilizationPercentage -Sum
      $gpu = [math]::Min(100, [math]::Round([double]$m.Sum, 1))
    } catch { $gpu = $null }
  }
  $volta++
  [Console]::Out.WriteLine((@{ musica = $musica; gpu = $gpu } | ConvertTo-Json -Compress -Depth 4))
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 1500
}
