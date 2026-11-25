import subprocess


def run(script, timeout=25):
    try:
        r = subprocess.run(['powershell', '-NoProfile', '-Command', script],
                           capture_output=True, text=True, errors='replace', timeout=timeout)
        return r.returncode, r.stdout, r.stderr
    except Exception as e:
        return 'EXC', '', str(e)


script1 = (
    "$m=@{}; foreach ($i in 59288) {"
    " $p=Get-Process -Id $i -ErrorAction SilentlyContinue;"
    " $m[$i]=($p -ne $null -and -not $p.HasExited) };"
    " $m.GetEnumerator() | ForEach-Object { $_.Key + '=' + $_.Value }")
rc, out, err = run(script1)
print('SCRIPT1 rc=', rc)
print('OUT:', repr(out[:400]))
print('ERR:', repr(err[:400]))

script2 = (
    "Get-NetTCPConnection -LocalPort 4100,4125 -State Listen -ErrorAction SilentlyContinue |"
    " ForEach-Object { $_.LocalPort + '=' + $_.OwningProcess }")
rc, out, err = run(script2)
print('SCRIPT2 rc=', rc)
print('OUT:', repr(out[:400]))
print('ERR:', repr(err[:400]))

rc, out, err = run("Get-Process -Id 59288 | Select-Object -ExpandProperty Id")
print('SCRIPT3 rc=', rc, 'OUT:', repr(out[:200]), 'ERR:', repr(err[:200]))

# time: real 2026-11-25T08:34:06.114Z  |  warped 2026-11-25T08:34:51.128Z (+00:00:03.732)  |  5.0x  |  saved 3.732s  |  real 00:00:01.867  |  modelled 00:00:05.599  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
