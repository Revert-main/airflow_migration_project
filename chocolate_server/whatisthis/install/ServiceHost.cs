using System;
using System.Diagnostics;
using System.IO;
using System.ServiceProcess;

/* Minimal Service Control Handler for whatisthis.
 *
 * A bare `node.exe script.js` cannot be a Windows service: it never calls
 * StartServiceCtrlDispatcher, so the SCM times out and start fails with 1053. This
 * host speaks the protocol, launches node as a child, and restarts the service if node
 * dies. It is compiled at install time from the copy of this file on the ISO with the
 * .NET Framework's csc, so nothing extra has to be shipped or trusted. */

public class WTService : ServiceBase
{
    private Process child;

    public WTService()
    {
        ServiceName = "whatisthis";
        CanStop = true;
        CanShutdown = true;
        AutoLog = false;
    }

    private static void Log(string s)
    {
        try
        {
            string dir = @"C:\ProgramData\whatisthis\logs";
            Directory.CreateDirectory(dir);
            File.AppendAllText(Path.Combine(dir, "service-host.log"),
                DateTime.Now.ToString("s") + "  " + s + Environment.NewLine);
        }
        catch { }
    }

    protected override void OnStart(string[] args)
    {
        Log("host starting");
        ProcessStartInfo psi = new ProcessStartInfo();
        psi.FileName = @"C:\Program Files\whatisthis\app\node.exe";
        psi.Arguments = "\"C:\\Program Files\\whatisthis\\app\\whatisthis\\standalone.cjs\"";
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.WorkingDirectory = @"C:\Program Files\whatisthis";
        psi.EnvironmentVariables["WT_DATA_DIR"] = @"C:\ProgramData\whatisthis\wt_index";
        child = Process.Start(psi);
        Log("node pid " + (child == null ? "?" : child.Id.ToString()));
        if (child != null)
        {
            child.EnableRaisingEvents = true;
            child.Exited += delegate
            {
                Log("node exited with " + child.ExitCode + "; exiting so the SCM restarts us");
                try { Environment.Exit(1); } catch { }
            };
        }
    }

    protected override void OnStop()
    {
        Log("host stopping");
        try { if (child != null && !child.HasExited) child.Kill(); } catch { }
    }

    protected override void OnShutdown() { OnStop(); }
}

public static class WTServiceEntry
{
    public static void Main(string[] args)
    {
        ServiceBase.Run(new WTService());
    }
}
