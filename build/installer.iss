; Creates one setup file from the folder that build/package.mjs makes.
; Usage: ISCC.exe /DAppVersion=0.1.0 build\installer.iss

#ifndef AppVersion
  #error Define AppVersion
#endif

[Setup]
; Never change the ID: Windows uses it to recognize an update.
AppId={{A5D0E0B2-6E3B-4B0C-9C57-2F1E8D4B7C31}
AppName=Proto Monitor
AppVersion={#AppVersion}
AppPublisher=proto-monitor contributors
AppPublisherURL=https://github.com/olugashi/proto-monitor
DefaultDirName={autopf}\ProtoMonitor
DisableProgramGroupPage=yes
; Installs for the current user, so it needs no administrator rights.
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
LicenseFile=..\LICENSE
SourceDir=.
OutputDir=..\artifacts
OutputBaseFilename=ProtoMonitor-Setup
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\ProtoMonitor.exe

[Tasks]
Name: desktop; Description: "Create a desktop shortcut"

[InstallDelete]
; The folder contains only files of the program. Those of an older version that no longer exist must not stay.
Type: files; Name: "{app}\*.dll"
Type: filesandordirs; Name: "{app}\wwwroot"
Type: filesandordirs; Name: "{app}\licenses"

[Files]
Source: "..\artifacts\ProtoMonitor\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Dirs]
; The settings and the ICD. They stay when the program is removed.
Name: "{localappdata}\proto-monitor"; Flags: uninsneveruninstall

[Icons]
Name: "{autoprograms}\Proto Monitor\Proto Monitor"; Filename: "{app}\ProtoMonitor.exe"
Name: "{autoprograms}\Proto Monitor\Settings folder"; Filename: "{localappdata}\proto-monitor"
Name: "{autodesktop}\Proto Monitor"; Filename: "{app}\ProtoMonitor.exe"; Tasks: desktop

[Run]
Filename: "{app}\ProtoMonitor.exe"; Description: "Start Proto Monitor"; Flags: nowait postinstall skipifsilent
