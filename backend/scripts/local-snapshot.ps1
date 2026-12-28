# Development only. Keep the encrypted snapshot tied to the current Windows account.
param([string]$RestoreFile, [int]$TestPort=33927)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$root=Join-Path $PSScriptRoot '..\..\data'
$scope=[System.Security.Cryptography.DataProtectionScope]::CurrentUser
if ($RestoreFile) {
 if ($TestPort -ne 33927) {throw 'Use the isolated test instance only'}
 $name='internship_restore_'+[guid]::NewGuid().ToString('N').Substring(0,10)
 $p=New-Object System.Diagnostics.ProcessStartInfo
 $p.FileName='C:\xampp\mysql\bin\mysql.exe'
 $p.Arguments="--no-defaults --host=127.0.0.1 --port=$TestPort -u root --binary-mode"
 $p.UseShellExecute=$false
 $p.RedirectStandardInput=$true
 $p.CreateNoWindow=$true
 $bytes=[System.Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($RestoreFile),$null,$scope)
 $child=[System.Diagnostics.Process]::Start($p)
 $child.StandardInput.WriteLine("CREATE DATABASE $name CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; USE $name;")
 $child.StandardInput.Flush()
 $child.StandardInput.BaseStream.Write($bytes,0,$bytes.Length)
 $child.StandardInput.Close()
 $child.WaitForExit()
 if ($child.ExitCode -ne 0) {throw 'Restore failed'}
 Write-Output $name
} else {
 $p=New-Object System.Diagnostics.ProcessStartInfo
 $p.FileName='C:\xampp\mysql\bin\mysqldump.exe'
 $p.Arguments='--no-defaults --host=127.0.0.1 --port=3306 -u root --single-transaction --skip-lock-tables --hex-blob --no-tablespaces placement_guides'
 $p.UseShellExecute=$false
 $p.RedirectStandardOutput=$true
 $p.CreateNoWindow=$true
 $child=[System.Diagnostics.Process]::Start($p)
 $stream=New-Object System.IO.MemoryStream
 $child.StandardOutput.BaseStream.CopyTo($stream)
 $child.WaitForExit()
 if ($child.ExitCode -ne 0 -or $stream.Length -lt 100) {throw 'Backup failed'}
 $file=Join-Path $root ("portal-"+[guid]::NewGuid().ToString('N')+".dpapi")
 [IO.File]::WriteAllBytes($file,[System.Security.Cryptography.ProtectedData]::Protect($stream.ToArray(),$null,$scope))
 Write-Output ([IO.Path]::GetFullPath($file))
}
