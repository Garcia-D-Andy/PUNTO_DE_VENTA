' Ejecuta un script de PowerShell de esta carpeta sin mostrar ninguna ventana.
' Uso: wscript.exe //B //Nologo ejecutar-oculto.vbs "iniciar-servidor.ps1"
Option Explicit
Dim shell, fso, baseDir, scriptName, ps1, comando, codigo
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
If WScript.Arguments.Count = 0 Then WScript.Quit 2
scriptName = WScript.Arguments(0)
ps1 = fso.BuildPath(baseDir, scriptName)
If Not fso.FileExists(ps1) Then WScript.Quit 3
comando = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & ps1 & """"
codigo = shell.Run(comando, 0, True)
WScript.Quit codigo
