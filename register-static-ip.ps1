# Registers the whatisthis-static-ip task (runs as SYSTEM, Highest).
# Run elevated. Idempotent: -Force replaces an existing copy.
$ErrorActionPreference = 'Stop'

$script = 'C:\Users\User\airflow_migration_project\static-ip-permanent.ps1'
if (-not (Test-Path $script)) { throw "missing $script" }

$xml = @'
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Keep 192.168.1.23 as a permanent secondary address on Wi-Fi (two-tier: DHCP primary follows the network, the .23 identity never moves).</Description>
  </RegistrationInfo>
  <Triggers>
    <BootTrigger>
      <StartBoundary>2026-01-01T00:00:00</StartBoundary>
      <Repetition>
        <Interval>PT5M</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
      <Enabled>true</Enabled>
      <Delay>PT30S</Delay>
    </BootTrigger>
    <EventTrigger>
      <Enabled>true</Enabled>
      <Delay>PT10S</Delay>
      <Subscription>&lt;QueryList&gt;&lt;Query Id="0" Path="Microsoft-Windows-NetworkProfile/Operational"&gt;&lt;Select Path="Microsoft-Windows-NetworkProfile/Operational"&gt;*[System[(EventID=10000)]]&lt;/Select&gt;&lt;/Query&gt;&lt;/QueryList&gt;</Subscription>
    </EventTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>S-1-5-18</UserId>
      <RunLevel>HighestAvailable</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <DisallowStartOnRemoteAppSession>false</DisallowStartOnRemoteAppSession>
    <UseUnifiedSchedulingEngine>true</UseUnifiedSchedulingEngine>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT2M</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>powershell.exe</Command>
      <Arguments>-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "C:\Users\User\airflow_migration_project\static-ip-permanent.ps1"</Arguments>
      <WorkingDirectory>C:\Users\User\airflow_migration_project</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
'@

$tmp = 'C:\Users\User\airflow_migration_project\_static_ip_task.xml'
[IO.File]::WriteAllText($tmp, $xml, [Text.Encoding]::Unicode)
Register-ScheduledTask -TaskName 'whatisthis-static-ip' -Xml (Get-Content -Raw $tmp) -Force | Out-Null
Remove-Item $tmp -Force

$task = Get-ScheduledTask -TaskName 'whatisthis-static-ip'
$info = $task | Get-ScheduledTaskInfo
"REGISTERED name=$($task.TaskName) state=$($task.State) principal=$($task.Principal.UserId) runlevel=$($task.Principal.RunLevel) triggers=$($task.Triggers.Count) last=$($info.LastRunTime) result=$($info.LastTaskResult)"
