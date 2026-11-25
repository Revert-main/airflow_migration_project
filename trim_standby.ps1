# Trim the Windows standby list, so the host's "free" memory is real.
#
# Measured 2026-11-10: Windows had 0.85 GB free of 15.8 GB while 1.67 GB sat
# in "Memory Compression" and the standby list held the rest. The standby list
# is pages that are cached but not in use -- they are the first thing the
# system gives back under pressure, and trimming them is reversible: the
# pages come back from disk when something asks for them.
#
# The PowerShell schedule on this host declares 1.5 GB free as the floor
# below which its celery worker starts losing tasks. This is the cheapest
# way to get there without taking memory away from the guest VM, whose
# configuration change (6.1 GB -> 5 GB) is already prepared for the next
# shutdown.
if (-not ("TrimStandby" -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TrimStandby {
    [DllImport("ntdll.dll")]
    public static extern int NtSetSystemInformation(int classOfInformation,
        IntPtr systemInformation, int systemInformationLength, out uint previousState);
    public static int Purge() {
        int SYSTEM_MEMORY_LIST_INFORMATION = 0x50;
        int MEMORY_PURGE_STANDBY_LIST = 4;
        IntPtr p = IntPtr.Zero;
        try {
            int size = sizeof(int);
            p = Marshal.AllocHGlobal(size);
            Marshal.WriteInt32(p, MEMORY_PURGE_STANDBY_LIST);
            uint previousState;
            return NtSetSystemInformation(SYSTEM_MEMORY_LIST_INFORMATION, p, size, out previousState);
        } finally { if (p != IntPtr.Zero) Marshal.FreeHGlobal(p); }
    }
}
"@
}

$before = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB
$rc = [TrimStandby]::Purge()
Start-Sleep -Seconds 3
$after = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1MB
Write-Output ("standby purge rc=" + $rc + "  free " + [math]::Round($before,2) + " GB -> " + [math]::Round($after,2) + " GB")
