$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap(1, 1)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::SingleBitPerPixelGridFit
$fmt = [System.Drawing.StringFormat]::GenericTypographic
$fonts = @('Consolas', 'Cascadia Mono', 'Cascadia Code', 'JetBrains Mono',
           'Lucida Console', 'Courier New', 'Kanit', 'JBMono', 'Segoe UI Mono')
foreach ($f in $fonts) {
    try {
        $ff = New-Object System.Drawing.Font($f, 11, [System.Drawing.FontStyle]::Regular,
                                             [System.Drawing.GraphicsUnit]::Pixel)
        $r1 = $g.MeasureString([string][char]0x2588, $ff, 999, $fmt)
        $r2 = $g.MeasureString([string][char]0x2500, $ff, 999, $fmt)
        $r3 = $g.MeasureString(' ', $ff, 999, $fmt)
        $ok = ([math]::Abs($r1.Width - $r2.Width) -lt 0.05 -and
               [math]::Abs($r1.Width - $r3.Width) -lt 0.05)
        Write-Output ('{0,-18} block={1:N3} line={2:N3} space={3:N3} BOTH={4}' -f
            $f, $r1.Width, $r2.Width, $r3.Width, $ok)
        $ff.Dispose()
    } catch {
        Write-Output ('{0,-18} ERROR {1}' -f $f, $_.Exception.Message)
    }
}
$g.Dispose(); $bmp.Dispose()

# time: real 2026-12-16T04:04:05.920Z  |  warped 2026-12-16T04:04:30.095Z (+00:00:15.959)  |  5.0x  |  saved 15.959s  |  real 00:00:07.980  |  modelled 00:00:23.939  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
