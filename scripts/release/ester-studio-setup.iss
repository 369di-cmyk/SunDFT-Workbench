; Offline setup for an explicitly staged Ester Studio release candidate.
#ifndef StageRoot
  #error Define the checked StageRoot before compiling.
#endif
#ifndef SlotId
  #error Define the initial application slot before compiling.
#endif
#ifndef ProductVersion
  #error Define the product version before compiling.
#endif
#ifndef Channel
  #error Define the installation channel before compiling.
#endif
#if Channel == "beta"
  #ifdef DevSetup
    #define ProductName "Ester Studio Dev"
    #define ProductKey "EsterStudio.Dev"
  #else
    #define ProductName "Ester Studio Beta"
    #define ProductKey "EsterStudio.Beta"
  #endif
  #define FolderName "Ester Studio Dev"
#else
  #define ProductName "Ester Studio"
  #define ProductKey "EsterStudio.Stable"
  #define FolderName "Ester Studio"
#endif

[Setup]
#ifdef QaRegistrationId
AppId={#QaRegistrationId}
#else
AppId={#ProductKey}
#endif
AppName={#ProductName}
AppVersion={#ProductVersion}
VersionInfoVersion={#ExecutableVersion}
VersionInfoTextVersion={#ProductVersion}
VersionInfoProductTextVersion={#ProductVersion}
#if Defined(EngineeringSetup) && !Defined(DevSetup)
AppVerName={#ProductName} {#ProductVersion} (Engineering Preview)
#endif
AppPublisher=Ester Studio
DefaultDirName={code:DefaultInstallFolder}
PrivilegesRequired=lowest
#if Defined(TestSetup) && !Defined(QaRegistrationId)
CreateUninstallRegKey=no
#else
CreateUninstallRegKey=yes
#endif
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
#if Ver >= 0x07000000
SetupArchitecture=x64
#endif
MinVersion=10.0.17763
DisableProgramGroupPage=yes
CloseApplications=no
RestartApplications=no
UsePreviousAppDir=no
DirExistsWarning=no
WizardStyle=modern
SetupIconFile=installer-brand-assets\ester-studio-setup.ico
WizardImageFile=installer-brand-assets\wizard-banner-100.bmp, installer-brand-assets\wizard-banner-125.bmp, installer-brand-assets\wizard-banner-150.bmp, installer-brand-assets\wizard-banner-200.bmp
WizardSmallImageFile=installer-brand-assets\wizard-small-100.bmp, installer-brand-assets\wizard-small-125.bmp, installer-brand-assets\wizard-small-150.bmp, installer-brand-assets\wizard-small-200.bmp
WizardImageStretch=no
DisableWelcomePage=no
LicenseFile={#StageRoot}\slot\LICENSE.txt
UninstallDisplayIcon={app}\Ester-Studio.exe
ExtraDiskSpaceRequired={#AdditionalInstallBytes}
UninstallDisplaySize={#InstallPayloadBytes}
Compression=lzma2/ultra64
SolidCompression=yes
MergeDuplicateFiles=yes
CompressionThreads=2
SetupLogging=yes
OutputBaseFilename={#ProductName}-Setup

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "zhcn"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[CustomMessages]
Advanced=Advanced options
SharedPrompt=Shared data folder
MigrationPrompt=Existing Ester Studio folder
MigrationTitle=Import from an existing Ester Studio installation (optional)
MigrationSubtitle=Import your computing environment, model weights and preferences from Ester Studio 2.2.1 or later.
FreshInstall=Fresh installation (import later in Settings)
KeepInstalledData=Keep the data and environment from this installation
UseSelectedData=Use the selected shared data folder
ImportInstall=Import data and environment from an existing Ester Studio folder
MigrationInfo=Your original Ester Studio folder will be kept. You can follow live import progress when you first open the new version.
MigrationSummary=Import from an existing Ester Studio folder:
BrowseFolder=Browse...
BadFolder=Choose a local absolute folder path.
InstallRootTooLong=Choose a shorter installation folder (%1 characters or fewer), for example G:\Ester Studio.
SharedRootTooLong=Choose a shorter shared data folder (%1 characters or fewer), or shorten the installation folder to keep its default data folder.
UpdateInProgress=An update is still being checked in this folder. Open Ester Studio and let the update finish or recover, then close it before retrying Setup.
Overlap=Choose the data folder in the installation root or a separate folder outside it.
InUse=Close Ester Studio running in this folder before starting Setup again.
UnverifiedRoot=Setup could not verify the existing installation in this folder. Choose a new folder to preserve its files.
Nonempty=The application folder is not empty. Choose another folder to keep its files safe.
SlotInUse=The retained application files differ from this setup. Choose a different folder or keep the existing installation for recovery.
BridgeBusy=The MCP bridge is in use. Close the external client or disconnect its MCP session, then retry. Setup leaves the client running until you close or disconnect it.
BridgeReplaceError=Setup could not write the MCP bridge in this folder. Wait for any file scan to finish, check that the installation folder is writable, and retry.
SetupFolderChainError=The selected folder passes through a link, junction, or an entry that is not a directory. Choose a local folder with a regular directory path.
PreserveSetupRootError=Setup could not make a verified backup of existing installation files. Check read access and temporary disk space, then retry.
UninstallRetained=Setup kept program files it could not verify for removal. The remaining files and their installation record have been preserved.
UninstallCacheRetained=Uninstall kept some update cache files under the installation folder. They could not be verified or were in use.
LicenseConflict=Setup could not safely update the LICENSE.txt in this folder. Its existing contents have been preserved.
UninstallConflict=Setup could not verify the installed program files for removal. Close Ester Studio and retry, or reinstall this version to restore the uninstaller.
UninstallFilesInvalid=The MCP bridge or the original installation manifest is missing, inaccessible or does not match this uninstaller. The installation record was kept. Reinstall this version to repair it.
UninstallBusy=Close Ester Studio and wait until pending updates have finished before retrying the uninstall.
UninstallBridgeLaunch=MCP bridge could not start during uninstall (Windows error %1).
UninstallBridgeResult=MCP bridge could not finish the uninstall (exit code %1).
SharedDataCreateError=The shared data folder could not be created.
LayoutSaveError=The selected folders could not be saved.
PortableFlagError=The portable-mode flag could not be created.
InitialSlotError=The initial application version could not be activated.
BadMigration=Choose an authentic Ester Studio program folder, or select Fresh installation to continue without importing.
MigrationOverlap=Choose an existing program and data folder separate from the new installation and its shared data folder.
MigrationTooOld=Data and environment import requires Ester Studio 2.2.1 or later. Existing .es projects can still be opened directly.
MigrationTooNew=This source uses a newer version of Ester Studio. Install that version or later to import its data.
PortableDestination=This location is the original Ester Studio 2.2.1 folder or is inside it. Choose a separate installation folder.
PortableSourcePrefilled=The original folder is filled in on the next page.
SetupTooOld=This folder has a newer active version (%1). Use the same version of Setup or a newer one.
zhcn.Advanced=高级选项
zhcn.SharedPrompt=共享数据目录
zhcn.MigrationPrompt=已有 Ester Studio 目录
zhcn.MigrationTitle=从已有 Ester Studio 导入（可选）
zhcn.MigrationSubtitle=如果您此前安装过 Ester Studio（2.2.1 及以上版本），可在此直接导入计算环境、模型权重与个人设置。
zhcn.FreshInstall=全新安装（暂不导入，日后仍可在软件设置中导入）
zhcn.KeepInstalledData=继续使用当前目录原有数据与环境
zhcn.UseSelectedData=使用所选共享数据目录
zhcn.ImportInstall=从已有 Ester Studio 目录导入数据与环境
zhcn.MigrationInfo=已有 Ester Studio 目录将完整保留。安装后首次打开软件时可查看实时导入进度。
zhcn.MigrationSummary=从已有 Ester Studio 导入：
zhcn.BrowseFolder=浏览…
zhcn.BadFolder=请选择本机的绝对目录。
zhcn.InstallRootTooLong=请选择更短的安装目录（不超过 %1 个字符），例如 G:\Ester Studio。
zhcn.SharedRootTooLong=请选择更短的共享数据目录（不超过 %1 个字符），或缩短安装目录以使用其中的默认 data 文件夹。
zhcn.UpdateInProgress=此目录尚有更新待确认。请打开 Ester Studio，等待更新完成或恢复，再关闭软件并重试安装。
zhcn.Overlap=请选择安装目录下的 data 文件夹，或安装目录外的独立文件夹。
zhcn.InUse=请关闭此目录中正在运行的 Ester Studio，再重新安装。
zhcn.UnverifiedRoot=安装器无法验证此目录中的已有安装。请选择新目录以保留原文件。
zhcn.Nonempty=所选程序目录非空。请选择其他目录以保护其中的文件。
zhcn.SlotInUse=保留的程序文件与本安装包不同。请选择其他目录，或保留现有文件以便恢复。
zhcn.BridgeBusy=MCP 桥正在使用。请关闭外部客户端或断开其中的 MCP 连接，然后重试。安装器不会强制关闭客户端。
zhcn.BridgeReplaceError=安装器无法写入此目录中的 MCP 桥。请等待文件扫描结束，确认安装目录可写后重试。
zhcn.SetupFolderChainError=所选路径经过符号链接、目录联接或非目录项。请选择不经过此类项目的本机目录。
zhcn.PreserveSetupRootError=安装器未能为已有安装文件创建并校验备份。请检查文件读取权限和临时磁盘空间后重试。
zhcn.UninstallRetained=卸载保留了无法验证归属的程序文件及其安装登记。
zhcn.UninstallCacheRetained=安装目录中有更新缓存无法验证或正在使用，卸载时已保留。
zhcn.LicenseConflict=安装器无法安全更新该目录的 LICENSE.txt，现有内容已保留。
zhcn.UninstallConflict=暂时无法验证可卸载的程序文件。请关闭 Ester Studio 后重试，或重新安装本版以修复卸载器。
zhcn.UninstallFilesInvalid=MCP 桥或原安装清单缺失、无法读取，或与此卸载器不匹配。安装登记已保留，请重新安装本版进行修复。
zhcn.UninstallBusy=请关闭 Ester Studio，等待更新操作结束后重试卸载。
zhcn.UninstallBridgeLaunch=卸载时无法启动 MCP 桥（Windows 错误码 %1）。
zhcn.UninstallBridgeResult=MCP 桥未能完成卸载（退出码 %1）。
zhcn.SharedDataCreateError=无法创建共享数据目录。
zhcn.LayoutSaveError=无法保存所选目录。
zhcn.PortableFlagError=无法创建便携模式标记。
zhcn.InitialSlotError=无法启用初始应用版本。
zhcn.BadMigration=请选择可验证的 Ester Studio 程序目录，或选择「全新安装」暂不导入。
zhcn.MigrationOverlap=请选择与新安装目录及其共享数据目录互不重叠的已有程序和数据目录。
zhcn.MigrationTooOld=数据和环境导入支持 Ester Studio 2.2.1 及以上版本。已有 .es 项目仍可直接打开。
zhcn.MigrationTooNew=来源目录使用了更高版本的 Ester Studio。请安装该版本或更新版本后再导入。
zhcn.PortableDestination=所选位置是 Ester Studio 2.2.1 原目录或其子目录。请选择独立的新安装目录。
zhcn.PortableSourcePrefilled=已为下一页预填原目录。
zhcn.SetupTooOld=此目录正在使用更高版本（%1）。请使用相同版本或更新版本的安装器。

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"

[Files]
#ifdef BootstrapManifest
Source: "{#StageRoot}\setup-ownership.txt"; Flags: dontcopy
#endif
#ifdef DeduplicatedSlotFiles
Source: "{#StageRoot}\slot-members.sha256"; Flags: dontcopy
#endif
#ifdef HasBridge
Source: "{#StageRoot}\es-mcp-bridge.exe"; Flags: dontcopy; Check: InstallTemporaryVerifier
#endif
Source: "{#StageRoot}\Ester-Studio.exe"; DestDir: "{app}"; Flags: ignoreversion; BeforeInstall: EnsureLauncherIdle
#ifdef BootstrapManifest
Source: "{#StageRoot}\slot\.es-wave-manifest.json"; DestDir: "{app}"; DestName: ".es-wave-bootstrap.json"; Flags: ignoreversion uninsneveruninstall
#if Channel == "beta"
Source: "{#StageRoot}\slot\runtime\resources\app\desktop\update-beta-trust.json"; DestDir: "{app}"; DestName: ".es-wave-uninstall-trust.json"; Flags: ignoreversion
#if FileExists(StageRoot + "\slot\runtime\resources\app\desktop\reset-es-dev-to-anchor.cmd")
Source: "{#StageRoot}\slot\runtime\resources\app\desktop\reset-es-dev-to-anchor.cmd"; DestDir: "{app}"; Flags: onlyifdoesntexist
#endif
#ifdef HasStableTrust
Source: "{#StageRoot}\slot\runtime\resources\app\desktop\update-package-trust.json"; DestDir: "{app}"; DestName: ".es-wave-stable-trust.json"; Flags: ignoreversion
#endif
#else
Source: "{#StageRoot}\slot\runtime\resources\app\desktop\update-package-trust.json"; DestDir: "{app}"; DestName: ".es-wave-uninstall-trust.json"; Flags: ignoreversion
#endif
#endif
#ifdef DeduplicatedSlotFiles
  #include StageRoot + "\slot-files.iss"
#else
Source: "{#StageRoot}\slot\*"; DestDir: "{code:SlotContainer}\{#SlotId}"; Flags: ignoreversion recursesubdirs; Check: InstallSlotFiles
#endif

#ifndef TestSetup
[Icons]
Name: "{userdesktop}\{#ProductName}"; Filename: "{app}\Ester-Studio.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\Ester-Studio.exe"; Description: "{cm:LaunchProgram,{#ProductName}}"; Flags: nowait postinstall skipifsilent; Check: SetupCanLaunch
#endif

[Code]
const
  MaxSetupFolderLength = 140;
  BridgeRetryCount = 8;
  BridgeRetryDelayMs = 200;
  ErrorAccessDenied = 5;
  ErrorSharingViolation = 32;

type
  TSetupFileRename = record
    Flags: Cardinal;
#if Ver >= 0x07000000
    Alignment: Cardinal;
#endif
    RootDirectory: NativeUInt;
    FileNameLength: Cardinal;
    FileName: array[0..511] of Char;
  end;

  TSetupFileIdentity = record
    Attributes, CreationLow, CreationHigh, AccessLow, AccessHigh, WriteLow, WriteHigh: Cardinal;
    Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow: Cardinal;
  end;

  TSetupSystemTime = record
    Year, Month, DayOfWeek, Day, Hour, Minute, Second, Milliseconds: Word;
  end;

  TSetupFileTime = record
    Low, High: Cardinal;
  end;

  TSetupFindData = record
    Attributes, CreationLow, CreationHigh, AccessLow, AccessHigh, WriteLow, WriteHigh: Cardinal;
    SizeHigh, SizeLow, Reserved0, Reserved1: Cardinal;
    Name: array[0..259] of Char;
    AlternateName: array[0..13] of Char;
  end;

var
  AdvancedCheck: TNewCheckBox;
  SharedEdit, ExistingDataEdit, MigrationEdit: TNewPathEdit;
  SharedLabel, MigrationInfo: TNewStaticText;
  SharedBrowse, MigrationBrowse: TNewButton;
  MigrationPage: TWizardPage;
  FreshRadio, ImportRadio: TNewRadioButton;
  SelectedContainer, ChosenSharedDir, ChosenLegacyDir, PendingBridgeLeaf: String;
  PriorBridgeHash, PriorLicenseHash, PriorMcpAddonDigest, ExistingLaunchPath, ExistingHostPath: String;
  ExpectedActiveSlot: String;
  Reinstalling, ReuseSlot, ReuseBridge, SetupCommitted: Boolean;
  RollbackTargets, RollbackCopies, RollbackOldHashes, RollbackNewHashes: TArrayOfString;
  BridgeGuard: NativeUInt;

function OpenSetupFile(const FileName: String; Access, ShareMode: Cardinal;
  Security: NativeUInt; Disposition, Flags: Cardinal; Template: NativeUInt): NativeUInt;
  external 'CreateFileW@kernel32.dll stdcall';

function QuerySetupFile(Handle: NativeUInt; var Info: TSetupFileIdentity): Boolean;
  external 'GetFileInformationByHandle@kernel32.dll stdcall';

function ConvertSetupSystemTime(var Fields: TSetupSystemTime; var Stamp: TSetupFileTime): Boolean;
  external 'SystemTimeToFileTime@kernel32.dll stdcall';

function RenameSetupFile(Handle: NativeUInt; InfoClass: Integer;
  var Info: TSetupFileRename; InfoSize: Cardinal): Boolean;
  external 'SetFileInformationByHandle@kernel32.dll stdcall';

function DisposeSetupFile(Handle: NativeUInt; InfoClass: Integer;
  var DeleteFlag: Integer; InfoSize: Cardinal): Boolean;
  external 'SetFileInformationByHandle@kernel32.dll stdcall';

function CloseSetupFile(Handle: NativeUInt): Boolean;
  external 'CloseHandle@kernel32.dll stdcall';

function FirstSetupEntry(const Mask: String; var Data: TSetupFindData): NativeUInt;
  external 'FindFirstFileW@kernel32.dll stdcall';

function NextSetupEntry(Handle: NativeUInt; var Data: TSetupFindData): Boolean;
  external 'FindNextFileW@kernel32.dll stdcall';

function CloseSetupEntries(Handle: NativeUInt): Boolean;
  external 'FindClose@kernel32.dll stdcall';

function SetupWin32LastError: Integer;
begin
  { Pascal Script retains the error at the DLL boundary. A separate
    kernel32 GetLastError call may see an intervening Setup API call. }
  Result := DLLGetLastError;
end;

function MoveFileEx(const ExistingName, NewName: String; Flags: Cardinal): Boolean;
  external 'MoveFileExW@kernel32.dll stdcall';

function GetFileAttributesWin32(const Name: String): Cardinal;
  external 'GetFileAttributesW@kernel32.dll stdcall';

function ExtendedSetupPath(const FileName: String): String;
begin
  Result := FileName;
  { Inno's loader does not declare longPathAware. Keep ordinary paths for
    display and validation; hand long, already absolute local paths to Win32. }
  if (Length(FileName) >= 248) and (FileName[2] = ':') and (FileName[3] = '\') then
    Result := '\\?\' + FileName;
end;

function GetFileAttributes(const Name: String): Cardinal;
begin
  Result := GetFileAttributesWin32(ExtendedSetupPath(Name));
end;

function SetFileAttributes(const Name: String; Attributes: Cardinal): Boolean;
  external 'SetFileAttributesW@kernel32.dll stdcall';

function RmStartSession(var Session: Cardinal; Flags: Cardinal; Key: String): Cardinal;
  external 'RmStartSession@rstrtmgr.dll stdcall delayload';

function RmRegisterResources(Session, FileCount: Cardinal; var FileName: String;
  AppCount: Cardinal; Apps: NativeUInt; ServiceCount: Cardinal; Services: NativeUInt): Cardinal;
  external 'RmRegisterResources@rstrtmgr.dll stdcall delayload';

function RmGetList(Session: Cardinal; var Needed, Found: Cardinal; Apps: NativeUInt;
  var RebootReasons: Cardinal): Cardinal;
  external 'RmGetList@rstrtmgr.dll stdcall delayload';

function RmEndSession(Session: Cardinal): Cardinal;
  external 'RmEndSession@rstrtmgr.dll stdcall delayload';

function LocalFolder(const Value: String): Boolean;
begin
  Result := (Length(Value) > 3) and (Value[2] = ':') and (Value[3] = '\') and
    (Pos(#13, Value) = 0) and (Pos(#10, Value) = 0) and
    (Pos('\\', Value) = 0) and (Pos('\..\', AddBackslash(Value)) = 0) and
    (Pos('\.\', AddBackslash(Value)) = 0) and (Pos(':', Copy(Value, 3, MaxInt)) = 0);
end;

function FolderLengthError(const AppDir, SharedDir: String): String;
begin
  Result := '';
  if Length(AppDir) > MaxSetupFolderLength then
    Result := FmtMessage(CustomMessage('InstallRootTooLong'), [IntToStr(MaxSetupFolderLength)])
  else if Length(SharedDir) > MaxSetupFolderLength then
    Result := FmtMessage(CustomMessage('SharedRootTooLong'), [IntToStr(MaxSetupFolderLength)]);
end;

function OrdinaryFolderChain(const Value: String): Boolean;
var
  Cursor: String;
  Attributes: Cardinal;
begin
  Result := False;
  Cursor := RemoveBackslashUnlessRoot(Value);
  while Length(Cursor) > 3 do begin
    Attributes := GetFileAttributes(Cursor);
    if (Attributes <> $FFFFFFFF) and (((Attributes and $400) <> 0) or ((Attributes and $10) = 0)) then Exit;
    Cursor := ExtractFileDir(Cursor);
  end;
  Result := True;
end;

function Inside(const Parent, Child: String): Boolean;
begin
  Result := Pos(Lowercase(AddBackslash(Parent)), Lowercase(AddBackslash(Child))) = 1;
end;

function HasFiles(const Folder: String): Boolean;
var
  Entry: TFindRec;
begin
  Result := False;
  if FindFirst(ExtendedSetupPath(AddBackslash(Folder) + '*'), Entry) then begin
    try
      repeat
        if (Entry.Name <> '.') and (Entry.Name <> '..') then begin
          Result := True;
          Exit;
        end;
      until not FindNext(Entry);
    finally
      FindClose(Entry);
    end;
  end;
end;

function OrdinaryFile(const FileName: String): Boolean;
var
  Attributes: Cardinal;
begin
  Attributes := GetFileAttributes(FileName);
  Result := (Attributes <> $FFFFFFFF) and ((Attributes and $410) = 0);
end;

function DefaultInstallFolder(Param: String): String;
begin
  if DirExists('D:\') then Result := 'D:\{#FolderName}'
  else Result := ExpandConstant('{%USERPROFILE}\Ester Studio');
end;

function RootLicenseAccepted(const FileName: String): Boolean;
var
  Digest: String;
begin
  Result := True;
  if GetFileAttributes(FileName) = $FFFFFFFF then Exit;
  Result := False;
  if not OrdinaryFile(FileName) then Exit;
  Digest := GetSHA256OfFile(FileName);
  Result := (CompareText(Digest, '{#LicenseSha256}') = 0) or
    ((PriorLicenseHash <> '') and (CompareText(Digest, PriorLicenseHash) = 0));
end;

procedure StopSetupWithMessage(const Message: String);
begin
  Log(Message);
  SuppressibleMsgBox(Message, mbError, MB_OK, IDOK);
  Abort;
end;

procedure PublishRootLicense(const Root: String);
var
  Target, Source, Pending: String;
  Attributes, Writable: Cardinal;
begin
  Target := AddBackslash(Root) + 'LICENSE.txt';
  Source := AddBackslash(SelectedContainer) + '{#SlotId}\LICENSE.txt';
  if not OrdinaryFile(Source) or (CompareText(GetSHA256OfFile(Source), '{#LicenseSha256}') <> 0) or
    not RootLicenseAccepted(Target) then StopSetupWithMessage(ExpandConstant('{cm:LicenseConflict}'));
  Attributes := GetFileAttributes(Target);
  if (Attributes = $FFFFFFFF) or (CompareText(GetSHA256OfFile(Target), '{#LicenseSha256}') <> 0) then begin
    repeat
      Pending := AddBackslash(Root) + '.es-license-setup-' + IntToStr(Random(2147483647)) + '.tmp';
    until GetFileAttributes(Pending) = $FFFFFFFF;
    if not CopyFile(Source, Pending, True) then StopSetupWithMessage(ExpandConstant('{cm:LicenseConflict}'));
    try
      if CompareText(GetSHA256OfFile(Pending), '{#LicenseSha256}') <> 0 then
        StopSetupWithMessage(ExpandConstant('{cm:LicenseConflict}'));
      if (Attributes <> $FFFFFFFF) and ((Attributes and 1) <> 0) then begin
        Writable := Attributes and not 1;
        if Writable = 0 then Writable := $80;
        if not SetFileAttributes(Target, Writable) then StopSetupWithMessage(ExpandConstant('{cm:LicenseConflict}'));
      end;
      if not MoveFileEx(Pending, Target, 9) then begin
        if Attributes <> $FFFFFFFF then SetFileAttributes(Target, Attributes);
        StopSetupWithMessage(ExpandConstant('{cm:LicenseConflict}'));
      end;
    finally
      if OrdinaryFile(Pending) then DeleteFile(Pending);
    end;
  end;
  Attributes := GetFileAttributes(Target);
  if (Attributes = $FFFFFFFF) or not SetFileAttributes(Target, (Attributes and not $80) or 1) then
    StopSetupWithMessage(ExpandConstant('{cm:LicenseConflict}'));
end;

function FileIdle(const FileName: String): Boolean;
var
  Session, Needed, Found, RebootReasons: Cardinal;
  SessionKey, RegisteredName: String;
begin
  Result := False;
  SessionKey := StringOfChar(#0, 33);
  if RmStartSession(Session, 0, SessionKey) <> 0 then Exit;
  try
    RegisteredName := FileName;
    if RmRegisterResources(Session, 1, RegisteredName, 0, 0, 0, 0) <> 0 then Exit;
    Found := 0;
    Result := (RmGetList(Session, Needed, Found, 0, RebootReasons) = 0) and (Needed = 0);
  finally
    RmEndSession(Session);
  end;
end;

function ValidActiveTag(const Value: String): Boolean;
var
  Index: Integer;
begin
  Result := False;
  if (Length(Value) < 6) or (Length(Value) > 63) or (Value[1] <> 'v') or
    (Pos('..', Value) > 0) or (Value[Length(Value)] = '.') then Exit;
  for Index := 2 to Length(Value) do
    if Pos(Value[Index], '0123456789.-rdev') = 0 then Exit;
  Result := True;
end;

function HistoryMcpAddonDigest(const BootstrapHash: String): String;
#ifdef McpAddonHistory
var
  Row, History: String;
  Index: Integer;
#endif
begin
  Result := '';
#ifdef McpAddonHistory
  History := '{#McpAddonHistory}';
  Index := 1;
  while Index + 128 <= Length(History) do begin
    Row := Copy(History, Index, 129);
    if Row[65] <> ':' then Exit;
    if CompareText(Copy(Row, 1, 64), BootstrapHash) = 0 then begin
      Result := Copy(Row, 66, 64);
      Exit;
    end;
    Index := Index + 130;
  end;
#endif
end;

function ValidAutoCleanupReceipt(const Value: String): Boolean;
var
  Prefix, Rest, Count, Stamp: String;
  Separator, Index: Integer;
  Bytes: Int64;
  Fields: TSetupSystemTime;
  Converted: TSetupFileTime;
begin
  Result := False;
  Prefix := '{"schema":1,"removedBytes":';
  if Copy(Value, 1, Length(Prefix)) <> Prefix then Exit;
  Rest := Copy(Value, Length(Prefix) + 1, MaxInt);
  Separator := Pos(',"at":"', Rest);
  if (Separator < 2) or (Separator > 17) then Exit;
  Count := Copy(Rest, 1, Separator - 1);
  if (Length(Count) > 1) and (Count[1] = '0') then Exit;
  for Index := 1 to Length(Count) do
    if Pos(Count[Index], '0123456789') = 0 then Exit;
  Bytes := StrToInt64Def(Count, -1);
  if (Bytes < 0) or (Bytes > 9007199254740991) then Exit;
  Stamp := Copy(Rest, Separator + 7, MaxInt);
  if Length(Stamp) <> 26 then Exit;
  if (Stamp[5] <> '-') or (Stamp[8] <> '-') or (Stamp[11] <> 'T') or (Stamp[14] <> ':') or
    (Stamp[17] <> ':') or (Stamp[20] <> '.') or (Copy(Stamp, 24, 3) <> 'Z"}') then Exit;
  for Index := 1 to 23 do
    if (Index <> 5) and (Index <> 8) and (Index <> 11) and (Index <> 14) and (Index <> 17) and (Index <> 20) then
      if Pos(Stamp[Index], '0123456789') = 0 then Exit;
  Fields.Year := StrToInt(Copy(Stamp, 1, 4));
  Fields.Month := StrToInt(Copy(Stamp, 6, 2));
  Fields.DayOfWeek := 0;
  Fields.Day := StrToInt(Copy(Stamp, 9, 2));
  Fields.Hour := StrToInt(Copy(Stamp, 12, 2));
  Fields.Minute := StrToInt(Copy(Stamp, 15, 2));
  Fields.Second := StrToInt(Copy(Stamp, 18, 2));
  Fields.Milliseconds := StrToInt(Copy(Stamp, 21, 3));
  Result := ConvertSetupSystemTime(Fields, Converted);
end;

function RetireVerifiedSetupCacheFile(const Target, Digest: String): Boolean;
var
  FileName: String;
  Value: AnsiString;
  InitialHandle, DeleteHandle: NativeUInt;
  Initial, Current: TSetupFileIdentity;
  DeleteFlag: Integer;
begin
  Result := False;
  if not (OrdinaryFolderChain(ExtractFileDir(Target)) and OrdinaryFile(Target) and FileIdle(Target)) then Exit;
  FileName := ExtendedSetupPath(Target);
  InitialHandle := OpenSetupFile(FileName, $80, $7, 0, 3, $00200000, 0);
  if NativeInt(InitialHandle) = -1 then Exit;
  try
    if not QuerySetupFile(InitialHandle, Initial) or ((Initial.Attributes and $410) <> 0) or (Initial.Links <> 1) then Exit;
    if Digest <> '' then begin
      if CompareText(GetSHA256OfFile(Target), Digest) <> 0 then Exit;
    end else begin
      if (Initial.SizeHigh <> 0) or (Initial.SizeLow > 128) or not LoadStringFromFile(Target, Value) or
        not ValidAutoCleanupReceipt(String(Value)) then Exit;
    end;
    if not OrdinaryFolderChain(ExtractFileDir(Target)) then Exit;
    { The first handle keeps its file ID alive. A successful second open
      excludes content writers and removes only the identity just verified. }
    DeleteHandle := OpenSetupFile(FileName, $10080, 0, 0, 3, $00200000, 0);
    if NativeInt(DeleteHandle) = -1 then Exit;
    try
      if not QuerySetupFile(DeleteHandle, Current) or (Current.Links <> 1) or ((Current.Attributes and $410) <> 0) or
        (Current.Volume <> Initial.Volume) or (Current.IndexHigh <> Initial.IndexHigh) or (Current.IndexLow <> Initial.IndexLow) or
        (Current.SizeHigh <> Initial.SizeHigh) or (Current.SizeLow <> Initial.SizeLow) or
        (Current.WriteHigh <> Initial.WriteHigh) or (Current.WriteLow <> Initial.WriteLow) then Exit;
      DeleteFlag := 1;
      Result := DisposeSetupFile(DeleteHandle, 4, DeleteFlag, SizeOf(DeleteFlag));
    finally
      CloseSetupFile(DeleteHandle);
    end;
  finally
    CloseSetupFile(InitialHandle);
  end;
end;

procedure RetireVerifiedMcpAddon(const Root, Digest: String);
var
  Index: Integer;
  Folder, Target: String;
begin
  if Length(Digest) <> 64 then Exit;
  for Index := 1 to 64 do
    if Pos(Digest[Index], '0123456789abcdef') = 0 then Exit;
  Folder := AddBackslash(Root) + 'mcp\native';
  Target := AddBackslash(Folder) + 'es-mcp-dpapi-' + Digest + '.node';
  if RetireVerifiedSetupCacheFile(Target, Digest) then begin
    Log('Removed the verified MCP protection component ' + Digest + '.');
    RemoveDir(Folder);
  end;
end;

procedure RetireHistoricalMcpAddons(const Root: String);
#ifdef McpAddonHistory
var
  Row, History: String;
  Index: Integer;
#endif
begin
#ifdef McpAddonHistory
  History := '{#McpAddonHistory}';
  Index := 1;
  while Index + 128 <= Length(History) do begin
    Row := Copy(History, Index, 129);
    if Row[65] <> ':' then Exit;
    RetireVerifiedMcpAddon(Root, Copy(Row, 66, 64));
    Index := Index + 130;
  end;
#endif
#ifdef CurrentMcpAddonDigest
  RetireVerifiedMcpAddon(Root, '{#CurrentMcpAddonDigest}');
#endif
end;

function AuthenticateOwnedRoot(const AppDir: String): Boolean;
#ifdef BootstrapManifest
var
  Rows: TArrayOfString;
  BootstrapHash, LauncherHash, LauncherFile: String;
  Index: Integer;
#endif
begin
  Result := False;
  PriorBridgeHash := '';
  PriorLicenseHash := '';
  PriorMcpAddonDigest := '';
#ifdef BootstrapManifest
  ExtractTemporaryFile('setup-ownership.txt');
  if not LoadStringsFromFile(ExpandConstant('{tmp}\setup-ownership.txt'), Rows) then Exit;
  BootstrapHash := GetSHA256OfFile(AddBackslash(AppDir) + '.es-wave-bootstrap.json');
  LauncherFile := AddBackslash(AppDir) + 'Ester-Studio.exe';
  LauncherHash := '';
  if GetFileAttributes(LauncherFile) <> $FFFFFFFF then begin
    if not OrdinaryFile(LauncherFile) then Exit;
    LauncherHash := GetSHA256OfFile(LauncherFile);
  end;
  for Index := 0 to GetArrayLength(Rows) - 1 do begin
    if CompareText(Copy(Rows[Index], 1, 64), BootstrapHash) = 0 then begin
      if (LauncherHash <> '') and (CompareText(Copy(Rows[Index], 66, 64), LauncherHash) <> 0) then Exit;
      PriorBridgeHash := Copy(Rows[Index], 131, 64);
      PriorLicenseHash := Copy(Rows[Index], 196, 64);
      PriorMcpAddonDigest := HistoryMcpAddonDigest(BootstrapHash);
      Result := True;
      Exit;
    end;
  end;
#else
  { Compiler fixtures may reuse their own uninstalled directory. They may
    never overlay an existing executable without a verified bootstrap. }
  Result := GetFileAttributes(AddBackslash(AppDir) + 'Ester-Studio.exe') = $FFFFFFFF;
#endif
end;

function ExistingProgramIdle: Boolean;
begin
  Result := (ExistingLaunchPath = '') or FileIdle(ExistingLaunchPath);
  if Result and (ExistingHostPath <> '') then Result := FileIdle(ExistingHostPath);
end;

procedure EnsureLauncherIdle;
begin
  if not ExistingProgramIdle then StopSetupWithMessage(ExpandConstant('{cm:InUse}'));
end;

function ReadOwnedDirectory(const Directory: String; var SharedDirectory: String): Boolean;
var
  Base: String;
  Lines: TArrayOfString;
begin
  Result := False;
  Base := AddBackslash(Directory);
  if not (OrdinaryFolderChain(Directory) and OrdinaryFile(Base + 'installed-layout.ini') and
    OrdinaryFile(Base + 'active-slot.txt')) then Exit;
#ifdef BootstrapManifest
  if not OrdinaryFile(Base + '.es-wave-bootstrap.json') then Exit;
#endif
  if not LoadStringsFromFile(Base + 'installed-layout.ini', Lines) then Exit;
  if GetArrayLength(Lines) < 4 then Exit;
  if (Lines[0] <> '[EsterStudio]') or (Lines[1] <> 'Schema=1') or
    (Lines[2] <> 'Channel={#Channel}') or (Pos('SharedDataRoot=', Lines[3]) <> 1) then Exit;
  SharedDirectory := Copy(Lines[3], 16, MaxInt);
  Result := LocalFolder(SharedDirectory);
end;

function SlotContainer(Param: String): String;
begin
  Result := SelectedContainer;
  if Result = '' then Result := ExpandConstant('{app}\app');
end;

function BridgeTargetError(const Folder: String; var SameBridge: Boolean): String;
#ifdef HasBridge
var
  Target, TargetHash: String;
  Attributes: Cardinal;
  NativeError: Integer;
#endif
begin
  Result := '';
  SameBridge := False;
#ifdef HasBridge
  if not OrdinaryFolderChain(Folder) then begin
    Result := ExpandConstant('{cm:SetupFolderChainError}');
    Exit;
  end;
  Target := AddBackslash(Folder) + 'es-mcp-bridge.exe';
  Attributes := GetFileAttributesWin32(Target);
  if Attributes = $FFFFFFFF then begin
    NativeError := SetupWin32LastError;
    if (NativeError <> 2) and (NativeError <> 3) then begin
      Log('MCP bridge target inspection failed (Win32 error ' + IntToStr(NativeError) + ').');
      Result := ExpandConstant('{cm:UnverifiedRoot}');
    end;
    Exit;
  end;
  if not OrdinaryFile(Target) then begin
    Result := ExpandConstant('{cm:UnverifiedRoot}');
    Exit;
  end;
  TargetHash := GetSHA256OfFile(Target);
  SameBridge := CompareText(TargetHash, '{#BridgeSha256}') = 0;
  if SameBridge then Exit;
#ifdef BootstrapManifest
  if CompareText(TargetHash, PriorBridgeHash) <> 0 then begin
    Result := ExpandConstant('{cm:UnverifiedRoot}');
    Exit;
  end;
#endif
  if not FileIdle(Target) then Result := ExpandConstant('{cm:BridgeBusy}');
#endif
end;

function RetryBusyBridge(const Failure: String): Boolean;
begin
  Result := False;
  if WizardSilent or (Failure <> ExpandConstant('{cm:BridgeBusy}')) then Exit;
  Result := SuppressibleMsgBox(Failure, mbInformation, MB_RETRYCANCEL, IDCANCEL) = IDRETRY;
end;

function OpenProtectedSetupFile(const FileName: String; Access: Cardinal; var NativeError: Integer): NativeUInt;
begin
  { Share delete only, so Win32 cannot create a new image mapping. The trusted
    incoming file stays guarded across the rename, including the commit window. }
  NativeError := 0;
  Result := OpenSetupFile(FileName, Access, $4, 0, 3, $00200000, 0);
  if NativeInt(Result) = -1 then begin
    NativeError := SetupWin32LastError;
    Result := 0;
  end;
end;

function RenameGuardedFile(Handle: NativeUInt; const Destination: String; Restoring: Boolean; var NativeError: Integer): Boolean;
var
  Info: TSetupFileRename;
  Index: Integer;
begin
  Result := False;
  NativeError := 0;
  if Length(Destination) >= 512 then Exit;
  Info.Flags := 1;
  Info.RootDirectory := 0;
  Info.FileNameLength := Length(Destination) * 2;
  for Index := 1 to Length(Destination) do Info.FileName[Index - 1] := Destination[Index];
  if Restoring then begin
    { Only the installer's own held, execution-denied image is replaced this way. }
    Info.Flags := 3;
    Result := RenameSetupFile(Handle, 22, Info, SizeOf(Info));
  end else
    Result := RenameSetupFile(Handle, 3, Info, SizeOf(Info));
  if not Result then NativeError := SetupWin32LastError;
end;

function RetryBridgeWrite(const Step: String; NativeError, Attempt: Integer): Boolean;
begin
  Log(Format('MCP bridge %s failed (Win32 error %d, attempt %d of %d).', [Step, NativeError, Attempt + 1, BridgeRetryCount + 1]));
  Result := (Attempt < BridgeRetryCount) and ((NativeError = ErrorAccessDenied) or (NativeError = ErrorSharingViolation));
  if Result then Sleep(BridgeRetryDelayMs);
end;

function SameOrdinarySetupFile(const First, Second: TSetupFileIdentity): Boolean;
begin
  Result := ((First.Attributes and $410) = 0) and ((Second.Attributes and $410) = 0) and
    (First.Links = 1) and (Second.Links = 1) and (First.Volume = Second.Volume) and
    (First.IndexHigh = Second.IndexHigh) and (First.IndexLow = Second.IndexLow) and
    (First.SizeHigh = Second.SizeHigh) and (First.SizeLow = Second.SizeLow) and
    (First.WriteHigh = Second.WriteHigh) and (First.WriteLow = Second.WriteLow);
end;

function GuardOwnsTarget(const Target: String): Boolean;
var
  Opened: NativeUInt;
  NativeError: Integer;
  HeldInfo, NameInfo: TSetupFileIdentity;
begin
  Result := False;
  if (BridgeGuard = 0) or not OrdinaryFile(Target) then Exit;
  Opened := OpenProtectedSetupFile(Target, $80, NativeError);
  if Opened = 0 then Exit;
  try
    Result := QuerySetupFile(BridgeGuard, HeldInfo) and QuerySetupFile(Opened, NameInfo) and
      ((NameInfo.Attributes and $410) = 0) and (HeldInfo.Volume = NameInfo.Volume) and
      (HeldInfo.IndexHigh = NameInfo.IndexHigh) and (HeldInfo.IndexLow = NameInfo.IndexLow);
  finally
    CloseSetupFile(Opened);
  end;
end;

procedure ReleaseBridgeGuard;
begin
  if BridgeGuard = 0 then Exit;
  CloseSetupFile(BridgeGuard);
  BridgeGuard := 0;
end;

function PromoteBridge(const AppDir: String): String;
#ifdef HasBridge
var
  Folder, Pending, Target, Source: String;
  PendingGuard, IdentityGuard: NativeUInt;
  SameBridge, PendingCreated, PendingIdentified: Boolean;
  NativeError, OpenAttempt, RenameAttempt, DeleteFlag: Integer;
  VerifiedInfo, GuardedInfo, CurrentInfo: TSetupFileIdentity;
#endif
begin
  Result := '';
#ifdef HasBridge
  if ReuseBridge then Exit;
  Result := ExpandConstant('{cm:BridgeReplaceError}');
  Folder := AddBackslash(AppDir) + 'mcp';
  Pending := AddBackslash(Folder) + PendingBridgeLeaf;
  Target := AddBackslash(Folder) + 'es-mcp-bridge.exe';
  Source := ExpandConstant('{tmp}\es-mcp-bridge.exe');
  PendingGuard := 0;
  IdentityGuard := 0;
  PendingCreated := False;
  PendingIdentified := False;
  try
    try
      if not OrdinaryFile(Source) then ExtractTemporaryFile('es-mcp-bridge.exe');
      if not OrdinaryFile(Source) or (CompareText(GetSHA256OfFile(Source), '{#BridgeSha256}') <> 0) then Exit;
      if not OrdinaryFolderChain(Folder) then begin
        Result := ExpandConstant('{cm:SetupFolderChainError}');
        Exit;
      end;
      if not ForceDirectories(Folder) then Exit;
      if not OrdinaryFolderChain(Folder) then begin
        Result := ExpandConstant('{cm:SetupFolderChainError}');
        Exit;
      end;
      if not CopyFile(Source, Pending, True) then Exit;
      PendingCreated := True;
      IdentityGuard := OpenSetupFile(Pending, $80, $7, 0, 3, $00200000, 0);
      if NativeInt(IdentityGuard) = -1 then begin
        IdentityGuard := 0;
        Exit;
      end;
      PendingIdentified := QuerySetupFile(IdentityGuard, VerifiedInfo);
      if not PendingIdentified or not SameOrdinarySetupFile(VerifiedInfo, VerifiedInfo) or
        not OrdinaryFile(Pending) or (CompareText(GetSHA256OfFile(Pending), '{#BridgeSha256}') <> 0) then Exit;
      OpenAttempt := 0;
      repeat
        if not OrdinaryFolderChain(Folder) then begin
          Result := ExpandConstant('{cm:SetupFolderChainError}');
          Exit;
        end;
        if not OrdinaryFile(Pending) then Exit;
        PendingGuard := OpenProtectedSetupFile(Pending, $10080, NativeError);
        if PendingGuard <> 0 then Break;
        if not RetryBridgeWrite('open protected incoming file', NativeError, OpenAttempt) then Exit;
        OpenAttempt := OpenAttempt + 1;
      until False;
      if not QuerySetupFile(PendingGuard, GuardedInfo) or not SameOrdinarySetupFile(VerifiedInfo, GuardedInfo) then Exit;
      RenameAttempt := 0;
      repeat
        Result := BridgeTargetError(Folder, SameBridge);
        if Result = '' then begin
          if SameBridge then begin
            Log('Keeping the installed MCP bridge with the same SHA-256.');
            Exit;
          end;
          if RenameGuardedFile(PendingGuard, Target, False, NativeError) then begin
            BridgeGuard := PendingGuard;
            PendingGuard := 0;
            Log('Published the verified MCP bridge with execution held until setup commits.');
            Exit;
          end;
          Result := ExpandConstant('{cm:BridgeReplaceError}');
          if RetryBridgeWrite('publish guarded file', NativeError, RenameAttempt) then begin
            RenameAttempt := RenameAttempt + 1;
            Continue;
          end;
          Exit;
        end;
        if not RetryBusyBridge(Result) then Exit;
      until False;
    except
      Log('MCP bridge preparation failed: ' + GetExceptionMessage);
      Result := ExpandConstant('{cm:BridgeReplaceError}');
    end;
  finally
    if PendingGuard <> 0 then CloseSetupFile(PendingGuard);
    if PendingCreated and PendingIdentified and OrdinaryFolderChain(Folder) and OrdinaryFile(Pending) then begin
      PendingGuard := OpenSetupFile(Pending, $10080, $7, 0, 3, $00200000, 0);
      if NativeInt(PendingGuard) <> -1 then begin
        try
          if QuerySetupFile(PendingGuard, CurrentInfo) and SameOrdinarySetupFile(VerifiedInfo, CurrentInfo) then begin
            DeleteFlag := 1;
            if not DisposeSetupFile(PendingGuard, 4, DeleteFlag, SizeOf(DeleteFlag)) then
              Log('Could not remove the guarded setup temporary file (Win32 error ' + IntToStr(SetupWin32LastError) + ').');
          end;
        finally
          CloseSetupFile(PendingGuard);
        end;
      end;
    end;
    if IdentityGuard <> 0 then CloseSetupFile(IdentityGuard);
  end;
#endif
end;

function CheckBridge(const AppDir: String): String;
#ifdef HasBridge
var
  Folder: String;
#endif
begin
  Result := '';
  ReuseBridge := False;
#ifdef HasBridge
  Folder := AddBackslash(AppDir) + 'mcp';
  repeat
    Result := BridgeTargetError(Folder, ReuseBridge);
  until not RetryBusyBridge(Result);
  if (Result = '') and (PendingBridgeLeaf = '') then begin
    repeat
      PendingBridgeLeaf := '.es-mcp-setup-' + IntToStr(Random(2147483647)) + '.exe';
    until GetFileAttributes(AddBackslash(Folder) + PendingBridgeLeaf) = $FFFFFFFF;
  end;
  if (Result = '') and ReuseBridge then Log('Keeping the installed MCP bridge with the same SHA-256.');
#endif
end;

function PreserveSetupFile(const FileName, NewHash: String): Boolean;
var
  Index: Integer;
  Backup, OldHash: String;
begin
  Result := False;
  Index := GetArrayLength(RollbackTargets);
  Backup := '';
  if GetFileAttributes(FileName) <> $FFFFFFFF then begin
    if not OrdinaryFolderChain(ExtractFileDir(FileName)) or not OrdinaryFile(FileName) then Exit;
    OldHash := GetSHA256OfFile(FileName);
    repeat
      Backup := ExpandConstant('{tmp}\root-before-setup-') + IntToStr(Random(2147483647)) + '.bak';
    until GetFileAttributes(Backup) = $FFFFFFFF;
    if not CopyFile(FileName, Backup, True) or
      (CompareText(GetSHA256OfFile(Backup), OldHash) <> 0) then Exit;
  end;
  SetArrayLength(RollbackTargets, Index + 1);
  SetArrayLength(RollbackCopies, Index + 1);
  SetArrayLength(RollbackOldHashes, Index + 1);
  SetArrayLength(RollbackNewHashes, Index + 1);
  RollbackTargets[Index] := FileName;
  RollbackCopies[Index] := Backup;
  RollbackNewHashes[Index] := NewHash;
  RollbackOldHashes[Index] := OldHash;
  Result := True;
end;

function PreserveSetupRoot(const AppDir: String): Boolean;
var
  Base: String;
begin
  SetArrayLength(RollbackTargets, 0);
  SetArrayLength(RollbackCopies, 0);
  SetArrayLength(RollbackOldHashes, 0);
  SetArrayLength(RollbackNewHashes, 0);
  Base := AddBackslash(AppDir);
  Result := PreserveSetupFile(Base + 'active-slot.txt', '') and
    PreserveSetupFile(Base + 'installed-layout.ini', '') and
    PreserveSetupFile(Base + 'LICENSE.txt', '{#LicenseSha256}');
  if ExpandConstant('{param:ES_PORTABLE|0}') = '1' then
    Result := Result and PreserveSetupFile(Base + 'portable.flag', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
#ifdef LauncherSha256
  Result := Result and PreserveSetupFile(Base + 'Ester-Studio.exe', '{#LauncherSha256}');
#endif
#ifdef BootstrapManifest
  Result := Result and PreserveSetupFile(Base + '.es-wave-bootstrap.json', '{#BootstrapEnvelopeSha256}');
#endif
#ifdef UninstallTrustSha256
  Result := Result and PreserveSetupFile(Base + '.es-wave-uninstall-trust.json', '{#UninstallTrustSha256}');
#endif
#ifdef StableTrustSha256
  Result := Result and PreserveSetupFile(Base + '.es-wave-stable-trust.json', '{#StableTrustSha256}');
#endif
#ifdef HasBridge
  if not ReuseBridge then
    Result := Result and PreserveSetupFile(Base + 'mcp\es-mcp-bridge.exe', '{#BridgeSha256}');
#endif
end;

procedure NoteSetupFile(const Target, Pending: String);
var
  Index: Integer;
begin
  for Index := 0 to GetArrayLength(RollbackTargets) - 1 do
    if CompareText(RollbackTargets[Index], Target) = 0 then
      RollbackNewHashes[Index] := GetSHA256OfFile(Pending);
end;

procedure RestoreSetupFile(Index: Integer);
var
  Target, Backup, Digest, Pending: String;
  Attributes, Writable: Cardinal;
  Restored, GuardedTarget: Boolean;
  RestoreHandle: NativeUInt;
  NativeError: Integer;
  DeleteFlag: Integer;
begin
  Target := RollbackTargets[Index];
  Backup := RollbackCopies[Index];
  if RollbackNewHashes[Index] = '' then Exit;
  if not OrdinaryFolderChain(ExtractFileDir(Target)) then Exit;
  Attributes := GetFileAttributes(Target);
  GuardedTarget := (CompareText(ExtractFileName(Target), 'es-mcp-bridge.exe') = 0) and GuardOwnsTarget(Target);
  if (Attributes <> $FFFFFFFF) and not GuardedTarget then begin
    if not OrdinaryFile(Target) then Exit;
    Digest := GetSHA256OfFile(Target);
    if CompareText(Digest, RollbackOldHashes[Index]) = 0 then Exit;
    if CompareText(Digest, RollbackNewHashes[Index]) <> 0 then Exit;
    if (CompareText(ExtractFileName(Target), 'Ester-Studio.exe') = 0) or
      (CompareText(ExtractFileName(Target), 'es-mcp-bridge.exe') = 0) then
      if not FileIdle(Target) then begin
        Log('Previous installation file retained for retry because the new file is in use: ' + Target);
        Exit;
      end;
  end;
  if Backup <> '' then begin
    if not OrdinaryFile(Backup) or (CompareText(GetSHA256OfFile(Backup), RollbackOldHashes[Index]) <> 0) then Exit;
    repeat
      Pending := AddBackslash(ExtractFileDir(Target)) + '.es-setup-restore-' + IntToStr(Random(2147483647)) + '.tmp';
    until GetFileAttributes(Pending) = $FFFFFFFF;
    if not CopyFile(Backup, Pending, True) then Exit;
  end else begin
    if Attributes = $FFFFFFFF then Exit;
    Pending := '';
  end;
  try
    if (Attributes <> $FFFFFFFF) and ((Attributes and 1) <> 0) then begin
      Writable := Attributes and not 1;
      if Writable = 0 then Writable := $80;
      if not SetFileAttributes(Target, Writable) then Exit;
    end;
    if GuardedTarget then begin
      if Pending <> '' then begin
        RestoreHandle := OpenProtectedSetupFile(Pending, $10080, NativeError);
        Restored := False;
        if RestoreHandle <> 0 then
          try
            Restored := RenameGuardedFile(RestoreHandle, Target, True, NativeError);
          finally
            CloseSetupFile(RestoreHandle);
          end;
      end else begin
        DeleteFlag := 1;
        Restored := DisposeSetupFile(BridgeGuard, 4, DeleteFlag, SizeOf(DeleteFlag));
      end;
    end else if Pending <> '' then Restored := MoveFileEx(Pending, Target, 9)
    else Restored := DeleteFile(Target);
    if Restored then Log('Restored the verified pre-install state: ' + Target)
    else begin
      if Attributes <> $FFFFFFFF then SetFileAttributes(Target, Attributes);
      Log('Setup could not restore an occupied installation entry: ' + Target);
    end;
  finally
    if (Pending <> '') and OrdinaryFile(Pending) then DeleteFile(Pending);
  end;
end;

function SetupFileMatches(const Target, Expected: String): Boolean;
begin
  Result := OrdinaryFolderChain(ExtractFileDir(Target)) and OrdinaryFile(Target);
  if Result then Result := CompareText(GetSHA256OfFile(Target), Expected) = 0;
end;

function GetCustomSetupExitCode: Integer;
begin
  if SetupCommitted then Result := 0 else Result := 10;
end;

function SetupCanLaunch: Boolean;
begin
  Result := SetupCommitted;
end;

procedure DeinitializeSetup;
var
  Index: Integer;
begin
  try
    if SetupCommitted then Exit;
    for Index := GetArrayLength(RollbackTargets) - 1 downto 0 do
      try
        RestoreSetupFile(Index);
      except
        Log('Verified rollback could not finish: ' + GetExceptionMessage);
      end;
  finally
    ReleaseBridgeGuard;
  end;
end;

function SlotContainsOnlyKnownFiles(const Base, Subdir: String; Expected: TStringList): Boolean;
var
  Entry: TSetupFindData;
  Search: NativeUInt;
  Member, Name: String;
  Index: Integer;
begin
  Result := False;
  if not OrdinaryFolderChain(Base + Subdir) then Exit;
  Search := FirstSetupEntry(ExtendedSetupPath(Base + Subdir + '*'), Entry);
  if NativeInt(Search) = -1 then Exit;
  try
    repeat
      Name := '';
      for Index := 0 to 259 do begin
        if Entry.Name[Index] = #0 then Break;
        Name := Name + Entry.Name[Index];
      end;
      if Name = '' then Exit;
      if (Name <> '.') and (Name <> '..') then begin
        Member := Subdir + Name;
        if (Entry.Attributes and $400) <> 0 then Exit;
        if (Entry.Attributes and $10) <> 0 then begin
          if not SlotContainsOnlyKnownFiles(Base, Member + '\', Expected) then Exit;
        end else if Expected.IndexOf(Member) < 0 then Exit;
      end;
      if not NextSetupEntry(Search, Entry) then begin
        { ERROR_NO_MORE_FILES is the positive proof of complete enumeration. }
        Result := SetupWin32LastError = 18;
        Exit;
      end;
    until False;
  finally
    CloseSetupEntries(Search);
  end;
end;

function MatchingRetainedSlot(const SlotDir: String): Boolean;
#ifdef DeduplicatedSlotFiles
var
  Expected: TStringList;
  Rows: TArrayOfString;
  Base, Member, FileName: String;
  Index: Integer;
#endif
begin
  Result := False;
#ifdef DeduplicatedSlotFiles
  ExtractTemporaryFile('slot-members.sha256');
  if not LoadStringsFromFile(ExpandConstant('{tmp}\slot-members.sha256'), Rows) then Exit;
  if GetArrayLength(Rows) = 0 then Exit;
  Base := AddBackslash(SlotDir);
  Expected := TStringList.Create;
  try
    Expected.Sorted := True;
    for Index := 0 to GetArrayLength(Rows) - 1 do begin
      Member := Copy(Rows[Index], 66, MaxInt);
      if Member = '' then Exit;
      Expected.Add(Member);
    end;
    if not SlotContainsOnlyKnownFiles(Base, '', Expected) then Exit;
    for Index := 0 to GetArrayLength(Rows) - 1 do begin
      FileName := Base + Copy(Rows[Index], 66, MaxInt);
      if not (OrdinaryFolderChain(ExtractFileDir(FileName)) and OrdinaryFile(FileName)) then Exit;
      if CompareText(GetSHA256OfFile(ExtendedSetupPath(FileName)), Copy(Rows[Index], 1, 64)) <> 0 then Exit;
    end;
    Result := True;
  finally
    Expected.Free;
  end;
#endif
end;

function InstallSlotFiles: Boolean;
begin
  Result := not ReuseSlot;
end;

function SelectedSharedFolder(const AppDir: String): String;
var
  SavedFolder: String;
begin
  Result := Trim(ExpandConstant('{param:ES_SHARED_DATA|}'));
  if AdvancedCheck.Checked and (Result = '') then Result := Trim(SharedEdit.Text);
  if Result = '' then begin
    if ReadOwnedDirectory(AppDir, SavedFolder) then Result := SavedFolder
    else Result := AddBackslash(AppDir) + 'data';
  end;
  Result := RemoveBackslashUnlessRoot(Result);
end;

function InstallTemporaryVerifier: Boolean;
begin
  { Explicit extraction only. Do not add a second bridge to the destination size. }
  Result := False;
end;

function MigrationVerifierStatus(const Source, Target, Data, Version: String): Integer;
#ifdef HasBridge
var
  Verifier, Params: String;
  Status: Integer;
#endif
begin
  Result := -1;
#ifdef HasBridge
  if not (LocalFolder(Source) and LocalFolder(Target) and LocalFolder(Data)) then Exit;
  if (Pos('"', Source) > 0) or (Pos('"', Target) > 0) or (Pos('"', Data) > 0) then Exit;
  Verifier := ExpandConstant('{tmp}\es-mcp-bridge.exe');
  if not FileExists(Verifier) then ExtractTemporaryFile('es-mcp-bridge.exe');
  try
    if not OrdinaryFile(Verifier) or (CompareText(GetSHA256OfFile(Verifier), '{#BridgeSha256}') <> 0) then Exit;
    Params := '--check-migration-source "' + Source + '" --target-root "' + Target +
      '" --target-data "' + Data + '" --current-version "' + Version + '"';
    if Exec(Verifier, Params, ExpandConstant('{tmp}'), SW_HIDE, ewWaitUntilTerminated, Status) then
      Result := Status;
  finally
    DeleteFile(Verifier);
  end;
#endif
end;

function MigrationError(const Source, Target, Data: String): String;
begin
  Result := ExpandConstant('{cm:BadMigration}');
  case MigrationVerifierStatus(Source, Target, Data, '{#ProductVersion}') of
    0: Result := '';
    3: Result := ExpandConstant('{cm:MigrationOverlap}');
    4: Result := ExpandConstant('{cm:MigrationTooOld}');
    5: Result := ExpandConstant('{cm:MigrationTooNew}');
  end;
end;

function InspectSetupSource(const Source, SourceData, MaxVersion: String): Integer;
var
  ProbeRoot: String;
begin
  { Use two absent paths under a disjoint directory, without creating either.
    The shipped verifier can authenticate a source without treating the
    actual installation target as its proposed import destination. }
  repeat
    ProbeRoot := Copy(Source, 1, 3) + '.es-setup-check-' + IntToStr(Random(2147483647));
  until (GetFileAttributes(ProbeRoot) = $FFFFFFFF) and not Inside(Source, ProbeRoot) and
    not Inside(ProbeRoot, Source) and ((SourceData = '') or
      (not Inside(SourceData, ProbeRoot) and not Inside(ProbeRoot, SourceData)));
  Result := MigrationVerifierStatus(Source, AddBackslash(ProbeRoot) + 'program',
    AddBackslash(ProbeRoot) + 'data', MaxVersion);
end;

function PortableInstallAncestor(const Target: String): String;
var
  Folder, Provenance: String;
begin
  Result := '';
  if not LocalFolder(Target) or not OrdinaryFolderChain(Target) then Exit;
  Folder := Target;
  while LocalFolder(Folder) do begin
    Provenance := AddBackslash(Folder) + 'runtime\provenance\';
    if OrdinaryFile(Provenance + 'update-manifest.json') and
      OrdinaryFile(Provenance + 'update-manifest.sig') and
      (InspectSetupSource(Folder, '', '2.2.1') = 0) then begin
      Result := Folder;
      Exit;
    end;
    Folder := ExtractFileDir(Folder);
  end;
end;

function ActiveRevisionIsNewer(const ActiveTag: String): Boolean;
var
  ActiveRevision, SetupRevision, Prefix: String;
begin
  Prefix := 'v{#ProductVersion}-r';
  Result := False;
  if Pos(Prefix, ActiveTag) <> 1 then Exit;
  ActiveRevision := Copy(ActiveTag, Length(Prefix) + 1, MaxInt);
  SetupRevision := Copy('{#SlotId}', Length(Prefix) + 1, MaxInt);
  Result := (Length(ActiveRevision) > Length(SetupRevision)) or
    ((Length(ActiveRevision) = Length(SetupRevision)) and (CompareText(ActiveRevision, SetupRevision) > 0));
end;

function ExistingActiveSlotError(const AppDir, SharedDir, Tag: String): String;
var
  Status: Integer;
begin
  Result := '';
  if not HasFiles(AddBackslash(SelectedContainer) + Tag) then Exit;
  Status := InspectSetupSource(AppDir, SharedDir, '{#ProductVersion}');
  if (Status = 5) or ((Status = 0) and ActiveRevisionIsNewer(Tag)) then
    Result := FmtMessage(CustomMessage('SetupTooOld'), [Tag])
  else if Status <> 0 then
    Result := ExpandConstant('{cm:UnverifiedRoot}');
end;

function SavedImportSource(const AppDir: String): String;
var
  Lines: TArrayOfString;
  Index: Integer;
  Selected: Boolean;
begin
  Result := '';
  Selected := False;
  if not LoadStringsFromFile(AddBackslash(AppDir) + 'installed-layout.ini', Lines) then Exit;
  for Index := 4 to GetArrayLength(Lines) - 1 do begin
    if Pos('MigrationSource=', Lines[Index]) = 1 then Result := Copy(Lines[Index], 17, MaxInt);
    if Lines[Index] = 'ImportSelected=1' then Selected := True;
  end;
  if not Selected or not LocalFolder(Result) then Result := '';
end;

function InitializeSetup: Boolean;
begin
#ifdef TestSetup
  Result := (ExpandConstant('{param:ES_TEST|0}') = '1') and
    (ExpandConstant('{param:DIR|}') <> '');
#else
  Result := True;
#endif
end;

procedure ChooseSharedFolder(Sender: TObject);
var
  Folder: String;
begin
  Folder := SharedEdit.Text;
  if BrowseForFolder(SharedLabel.Caption, Folder, True) then SharedEdit.Text := Folder;
end;

procedure ToggleAdvanced(Sender: TObject);
begin
  SharedLabel.Visible := AdvancedCheck.Checked;
  SharedEdit.Visible := AdvancedCheck.Checked;
  SharedBrowse.Visible := AdvancedCheck.Checked;
end;

procedure ChooseMigrationFolder(Sender: TObject);
var
  Folder: String;
begin
  Folder := MigrationEdit.Text;
  if BrowseForFolder(ExpandConstant('{cm:MigrationPrompt}'), Folder, False) then MigrationEdit.Text := Folder;
end;

procedure ToggleMigration(Sender: TObject);
begin
  MigrationEdit.Enabled := ImportRadio.Checked;
  MigrationBrowse.Enabled := ImportRadio.Checked;
  MigrationInfo.Visible := ImportRadio.Checked;
end;

function RequestedImportSource: String;
begin
  Result := Trim(ExpandConstant('{param:ES_IMPORT_SOURCE|}'));
  if Result = '' then Result := Trim(ExpandConstant('{param:ES_IMPORT_V221|}'));
end;

procedure InitializeMigrationWizard;
begin
  MigrationPage := CreateCustomPage(wpSelectDir, ExpandConstant('{cm:MigrationTitle}'),
    ExpandConstant('{cm:MigrationSubtitle}'));
  FreshRadio := TNewRadioButton.Create(MigrationPage.Surface);
  FreshRadio.Parent := MigrationPage.Surface;
  FreshRadio.Top := ScaleY(12);
  FreshRadio.Width := MigrationPage.SurfaceWidth;
  FreshRadio.Height := ScaleY(22);
  FreshRadio.Caption := ExpandConstant('{cm:FreshInstall}');
  FreshRadio.OnClick := @ToggleMigration;
  ExistingDataEdit := TNewPathEdit.Create(MigrationPage.Surface);
  ExistingDataEdit.Parent := MigrationPage.Surface;
  ExistingDataEdit.Left := ScaleX(20);
  ExistingDataEdit.Top := FreshRadio.Top + FreshRadio.Height + ScaleY(3);
  ExistingDataEdit.Width := MigrationPage.SurfaceWidth - ExistingDataEdit.Left;
  ExistingDataEdit.Anchors := [akLeft, akTop, akRight];
  ExistingDataEdit.ReadOnly := True;
  ExistingDataEdit.Visible := False;
  ImportRadio := TNewRadioButton.Create(MigrationPage.Surface);
  ImportRadio.Parent := MigrationPage.Surface;
  ImportRadio.Top := FreshRadio.Top + FreshRadio.Height + ScaleY(8);
  ImportRadio.Width := MigrationPage.SurfaceWidth;
  ImportRadio.Height := ScaleY(22);
  ImportRadio.Caption := ExpandConstant('{cm:ImportInstall}');
  ImportRadio.OnClick := @ToggleMigration;

  MigrationEdit := TNewPathEdit.Create(MigrationPage.Surface);
  MigrationEdit.Parent := MigrationPage.Surface;
  MigrationEdit.Left := ScaleX(20);
  MigrationEdit.Top := ImportRadio.Top + ImportRadio.Height + ScaleY(8);
  MigrationEdit.Width := MigrationPage.SurfaceWidth - MigrationEdit.Left -
    WizardForm.DirBrowseButton.Width - ScaleX(12);
  MigrationEdit.Anchors := [akLeft, akTop, akRight];
  MigrationEdit.Text := RequestedImportSource;
  MigrationBrowse := TNewButton.Create(MigrationPage.Surface);
  MigrationBrowse.Parent := MigrationPage.Surface;
  MigrationBrowse.Caption := ExpandConstant('{cm:BrowseFolder}');
  MigrationBrowse.Width := WizardForm.DirBrowseButton.Width;
  MigrationBrowse.Height := WizardForm.DirBrowseButton.Height;
  MigrationBrowse.Left := MigrationPage.SurfaceWidth - MigrationBrowse.Width;
  MigrationBrowse.Top := MigrationEdit.Top - ScaleY(1);
  MigrationBrowse.Anchors := [akTop, akRight];
  MigrationBrowse.OnClick := @ChooseMigrationFolder;

  MigrationInfo := TNewStaticText.Create(MigrationPage.Surface);
  MigrationInfo.Parent := MigrationPage.Surface;
  MigrationInfo.Left := MigrationEdit.Left;
  MigrationInfo.Top := MigrationEdit.Top + MigrationEdit.Height + ScaleY(12);
  MigrationInfo.Width := MigrationPage.SurfaceWidth - MigrationInfo.Left;
  MigrationInfo.Height := ScaleY(64);
  MigrationInfo.AutoSize := False;
  MigrationInfo.WordWrap := True;
  MigrationInfo.Caption := ExpandConstant('{cm:MigrationInfo}');
  MigrationInfo.Anchors := [akLeft, akTop, akRight];

  if MigrationEdit.Text = '' then FreshRadio.Checked := True else ImportRadio.Checked := True;
  ToggleMigration(FreshRadio);
end;

procedure InitializeWizard;
begin
  AdvancedCheck := TNewCheckBox.Create(WizardForm);
  AdvancedCheck.Parent := WizardForm.SelectDirPage;
  AdvancedCheck.Left := WizardForm.DirEdit.Left;
  AdvancedCheck.Top := WizardForm.DirEdit.Top + WizardForm.DirEdit.Height + ScaleY(15);
  AdvancedCheck.Width := WizardForm.DirEdit.Width;
  AdvancedCheck.Caption := ExpandConstant('{cm:Advanced}');
  AdvancedCheck.OnClick := @ToggleAdvanced;
  SharedLabel := TNewStaticText.Create(WizardForm);
  SharedLabel.Parent := WizardForm.SelectDirPage;
  SharedLabel.Left := WizardForm.DirEdit.Left;
  SharedLabel.Top := AdvancedCheck.Top + AdvancedCheck.Height + ScaleY(8);
  SharedLabel.Caption := ExpandConstant('{cm:SharedPrompt}');
  SharedEdit := TNewPathEdit.Create(WizardForm);
  SharedEdit.Parent := WizardForm.SelectDirPage;
  SharedEdit.Left := WizardForm.DirEdit.Left;
  SharedEdit.Width := WizardForm.DirEdit.Width;
  SharedEdit.Top := SharedLabel.Top + SharedLabel.Height + ScaleY(3);
  SharedEdit.Anchors := [akLeft, akTop, akRight];
  SharedBrowse := TNewButton.Create(WizardForm);
  SharedBrowse.Parent := WizardForm.SelectDirPage;
  SharedBrowse.Caption := ExpandConstant('{cm:BrowseFolder}');
  SharedBrowse.Width := WizardForm.DirBrowseButton.Width;
  SharedBrowse.Height := WizardForm.DirBrowseButton.Height;
  SharedBrowse.Left := WizardForm.DirBrowseButton.Left;
  SharedBrowse.Top := SharedEdit.Top - ScaleY(1);
  SharedBrowse.Anchors := [akTop, akRight];
  SharedBrowse.OnClick := @ChooseSharedFolder;
  ToggleAdvanced(AdvancedCheck);
  InitializeMigrationWizard;
end;

function ReadMigrationSource: String;
begin
  Result := '';
  if ImportRadio.Checked then
    Result := RemoveBackslashUnlessRoot(Trim(MigrationEdit.Text));
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Target, Failure, Portable: String;
begin
  Result := True;
  if (CurPageID = wpSelectDir) and not WizardSilent then begin
    Target := RemoveBackslashUnlessRoot(Trim(WizardForm.DirEdit.Text));
    Failure := FolderLengthError(Target, SelectedSharedFolder(Target));
    if Failure <> '' then begin
      MsgBox(Failure, mbError, MB_OK);
      if (Length(Target) <= MaxSetupFolderLength) and AdvancedCheck.Checked then
        WizardForm.ActiveControl := SharedEdit
      else WizardForm.ActiveControl := WizardForm.DirEdit;
      Result := False;
      Exit;
    end;
    Portable := PortableInstallAncestor(Target);
    if Portable <> '' then begin
      Failure := CustomMessage('PortableDestination');
      if RequestedImportSource = '' then begin
        MigrationEdit.Text := Portable;
        ImportRadio.Checked := True;
        ToggleMigration(ImportRadio);
        Failure := Failure + ' ' + CustomMessage('PortableSourcePrefilled');
      end;
      MsgBox(Failure, mbError, MB_OK);
      WizardForm.ActiveControl := WizardForm.DirEdit;
      Result := False;
      Exit;
    end;
  end;
  if (CurPageID = MigrationPage.ID) and ImportRadio.Checked and not WizardSilent then begin
    Target := RemoveBackslashUnlessRoot(Trim(WizardDirValue));
    Failure := MigrationError(ReadMigrationSource, Target, SelectedSharedFolder(Target));
    Result := Failure = '';
    if not Result then begin
      MsgBox(Failure, mbError, MB_OK);
      WizardForm.ActiveControl := MigrationEdit;
    end;
  end;
end;

procedure CurPageChanged(CurPageID: Integer);
var
  Target, PreviousData, CurrentData: String;
  NextTop: Integer;
begin
  if MigrationPage = nil then Exit;
  if CurPageID <> MigrationPage.ID then Exit;
  Target := RemoveBackslashUnlessRoot(Trim(WizardDirValue));
  NextTop := FreshRadio.Top + FreshRadio.Height;
  FreshRadio.Caption := CustomMessage('FreshInstall');
  ExistingDataEdit.Visible := False;
  if ReadOwnedDirectory(Target, PreviousData) and AuthenticateOwnedRoot(Target) then begin
    CurrentData := SelectedSharedFolder(Target);
    if CompareText(CurrentData, RemoveBackslashUnlessRoot(PreviousData)) = 0 then
      FreshRadio.Caption := CustomMessage('KeepInstalledData')
    else
      FreshRadio.Caption := CustomMessage('UseSelectedData');
    ExistingDataEdit.Text := CurrentData;
    ExistingDataEdit.Visible := True;
    NextTop := ExistingDataEdit.Top + ExistingDataEdit.Height;
  end;
  ImportRadio.Top := NextTop + ScaleY(8);
  MigrationEdit.Top := ImportRadio.Top + ImportRadio.Height + ScaleY(8);
  MigrationBrowse.Top := MigrationEdit.Top - ScaleY(1);
  MigrationInfo.Top := MigrationEdit.Top + MigrationEdit.Height + ScaleY(12);
end;

procedure AppendReadySection(var Memo: String; const Section, NewLine: String);
begin
  if Section = '' then Exit;
  if Memo <> '' then Memo := Memo + NewLine + NewLine;
  Memo := Memo + Section;
end;

function UpdateReadyMemo(Space, NewLine, MemoUserInfo, MemoDirInfo, MemoTypeInfo,
  MemoComponentsInfo, MemoGroupInfo, MemoTasksInfo: String): String;
begin
  Result := '';
  AppendReadySection(Result, MemoUserInfo, NewLine);
  AppendReadySection(Result, MemoDirInfo, NewLine);
  AppendReadySection(Result, MemoTypeInfo, NewLine);
  AppendReadySection(Result, MemoComponentsInfo, NewLine);
  AppendReadySection(Result, MemoGroupInfo, NewLine);
  AppendReadySection(Result, MemoTasksInfo, NewLine);
  if ReadMigrationSource <> '' then
    AppendReadySection(Result, ExpandConstant('{cm:MigrationSummary}') +
      NewLine + Space + ReadMigrationSource, NewLine);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  AppDir, DefaultDataDir, SavedDataDir, SlotDir, LegacySlots, PriorTag, HostFile: String;
  ActiveLines: TArrayOfString;
  KnownRoot: Boolean;
begin
  AppDir := RemoveBackslashUnlessRoot(Trim(WizardDirValue));
  PriorBridgeHash := '';
  PriorLicenseHash := '';
  PriorMcpAddonDigest := '';
  PendingBridgeLeaf := '';
  if not LocalFolder(AppDir) then begin
    Result := ExpandConstant('{cm:BadFolder}');
    Exit;
  end;
  Result := FolderLengthError(AppDir, '');
  if Result <> '' then Exit;
  DefaultDataDir := AddBackslash(AppDir) + 'data';
  SelectedContainer := AddBackslash(AppDir) + 'app';
  LegacySlots := AddBackslash(AppDir) + 'apps';
  KnownRoot := ReadOwnedDirectory(AppDir, SavedDataDir);
  if KnownRoot and (GetFileAttributes(LegacySlots) <> $FFFFFFFF) then begin
    if GetFileAttributes(SelectedContainer) <> $FFFFFFFF then begin
      Result := ExpandConstant('{cm:SlotInUse}');
      Exit;
    end;
    SelectedContainer := LegacySlots;
  end;
  ChosenSharedDir := SelectedSharedFolder(AppDir);
  Result := FolderLengthError(AppDir, ChosenSharedDir);
  if Result <> '' then Exit;
  ChosenLegacyDir := ReadMigrationSource;
  SlotDir := AddBackslash(SelectedContainer) + '{#SlotId}';
  Result := '';
  Reinstalling := False;
  ReuseSlot := False;
  ExpectedActiveSlot := '';
  ExistingLaunchPath := '';
  ExistingHostPath := '';
  if not (LocalFolder(AppDir) and LocalFolder(ChosenSharedDir)) then
    Result := ExpandConstant('{cm:BadFolder}')
  else if not (OrdinaryFolderChain(SlotDir) and OrdinaryFolderChain(ChosenSharedDir)) then
    Result := ExpandConstant('{cm:SetupFolderChainError}')
  else if (CompareText(ChosenSharedDir, DefaultDataDir) <> 0) and
    (Inside(AppDir, ChosenSharedDir) or Inside(ChosenSharedDir, AppDir)) then
    Result := ExpandConstant('{cm:Overlap}')
  else if PortableInstallAncestor(AppDir) <> '' then
    Result := ExpandConstant('{cm:PortableDestination}')
  else if ImportRadio.Checked then Result := MigrationError(ChosenLegacyDir, AppDir, ChosenSharedDir);
  if (Result = '') and HasFiles(AppDir) then begin
    if not KnownRoot then
      Result := ExpandConstant('{cm:Nonempty}')
    else if not AuthenticateOwnedRoot(AppDir) then
      Result := ExpandConstant('{cm:UnverifiedRoot}')
    else begin
      Reinstalling := True;
      if GetFileAttributes(AddBackslash(AppDir) + 'update-trial.txt') <> $FFFFFFFF then begin
        Result := ExpandConstant('{cm:UpdateInProgress}');
        Exit;
      end;
      if not LoadStringsFromFile(AddBackslash(AppDir) + 'active-slot.txt', ActiveLines) or
        (GetArrayLength(ActiveLines) <> 1) then begin
        Result := ExpandConstant('{cm:UnverifiedRoot}');
        Exit;
      end;
      PriorTag := ActiveLines[0];
      if not ValidActiveTag(PriorTag) then begin
        Result := ExpandConstant('{cm:UnverifiedRoot}');
        Exit;
      end;
      ExpectedActiveSlot := PriorTag;
      Result := ExistingActiveSlotError(AppDir, SavedDataDir, PriorTag);
      if Result <> '' then Exit;
      if OrdinaryFile(AddBackslash(AppDir) + 'Ester-Studio.exe') then begin
        ExistingLaunchPath := AddBackslash(AppDir) + 'Ester-Studio.exe';
        HostFile := AddBackslash(SelectedContainer) + PriorTag + '\runtime\Ester-Studio-host.exe';
        if OrdinaryFolderChain(ExtractFileDir(HostFile)) and OrdinaryFile(HostFile) then ExistingHostPath := HostFile;
        if not ExistingProgramIdle then begin
          Result := ExpandConstant('{cm:InUse}');
          Exit;
        end;
      end;
      if HasFiles(SlotDir) then begin
        ReuseSlot := MatchingRetainedSlot(SlotDir);
        if not ReuseSlot then Result := ExpandConstant('{cm:SlotInUse}');
      end;
      if (Result = '') and (ChosenLegacyDir = '') and
        (CompareText(ChosenSharedDir, RemoveBackslashUnlessRoot(SavedDataDir)) = 0) then
        ChosenLegacyDir := SavedImportSource(AppDir);
    end;
  end;
  if (Result = '') and not RootLicenseAccepted(AddBackslash(AppDir) + 'LICENSE.txt') then
    Result := ExpandConstant('{cm:LicenseConflict}');
  if Result = '' then Result := CheckBridge(AppDir);
  if Result = '' then begin
    try
      if not PreserveSetupRoot(AppDir) then
        Result := ExpandConstant('{cm:PreserveSetupRootError}');
    except
      Log('Setup root backup failed: ' + GetExceptionMessage);
      Result := ExpandConstant('{cm:PreserveSetupRootError}');
    end;
    if Result = '' then Result := PromoteBridge(AppDir);
  end;
end;

function InitializeUninstall: Boolean;
var
  Root, Launcher, ActiveSlot, Container, HostFile: String;
  ActiveLines: TArrayOfString;
begin
  Root := AddBackslash(ExpandConstant('{app}'));
  Launcher := Root + 'Ester-Studio.exe';
  Result := not OrdinaryFile(Launcher) or FileIdle(Launcher);
  if Result and OrdinaryFile(Root + 'active-slot.txt') then begin
    if LoadStringsFromFile(Root + 'active-slot.txt', ActiveLines) and (GetArrayLength(ActiveLines) = 1) then begin
      ActiveSlot := ActiveLines[0];
      if ValidActiveTag(ActiveSlot) then begin
        Container := Root + 'app';
        if not DirExists(Container) then Container := Root + 'apps';
        HostFile := AddBackslash(Container) + ActiveSlot + '\runtime\Ester-Studio-host.exe';
        if OrdinaryFolderChain(ExtractFileDir(HostFile)) and OrdinaryFile(HostFile) then Result := FileIdle(HostFile);
      end;
    end;
  end;
  if not Result then SuppressibleMsgBox(ExpandConstant('{cm:UninstallBusy}'), mbError, MB_OK, IDOK);
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
#if Defined(BootstrapManifest) && Defined(HasBridge)
var
  Root, Bridge, Bootstrap, Params, Failure: String;
  ExitCode, Index: Integer;
  Output: TExecOutput;
  Started, Verified: Boolean;
#endif
begin
#if Defined(BootstrapManifest) && Defined(HasBridge)
  if Step <> usUninstall then Exit;
  Root := AddBackslash(ExpandConstant('{app}'));
  Bridge := Root + 'mcp\es-mcp-bridge.exe';
  Bootstrap := Root + '.es-wave-bootstrap.json';
  if not (OrdinaryFolderChain(ExtractFileDir(Bridge)) and OrdinaryFile(Bridge) and OrdinaryFile(Bootstrap)) then begin
    Log('Retaining unregistered slots: the original signed installation files could not be read.');
    StopSetupWithMessage(ExpandConstant('{cm:UninstallFilesInvalid}'));
  end;
  if not FileIdle(Bridge) then StopSetupWithMessage(ExpandConstant('{cm:BridgeBusy}'));
  try
    Verified := SetupFileMatches(Bridge, '{#BridgeSha256}') and
      SetupFileMatches(Bootstrap, '{#BootstrapEnvelopeSha256}');
  except
    Verified := False;
    Log('Could not read original launcher authority: ' + GetExceptionMessage);
  end;
  if not Verified then begin
    Log('Retaining unregistered slots: original launcher authority could not be verified.');
    StopSetupWithMessage(ExpandConstant('{cm:UninstallFilesInvalid}'));
  end;
  Params := '--uninstall-owned-slots --bootstrap {#SlotId} --bootstrap-sha256 {#BootstrapEnvelopeSha256}';
  try
    Started := ExecAndCaptureOutput(Bridge, Params, Root, SW_HIDE, ewWaitUntilTerminated, ExitCode, Output);
  except
    Log('MCP bridge output capture failed: ' + GetExceptionMessage);
    StopSetupWithMessage(ExpandConstant('{cm:UninstallConflict}'));
  end;
  if Started then begin
    Log('Verified program-slot uninstall result: ' + IntToStr(ExitCode));
    if (ExitCode = 0) or (ExitCode = 4) then begin
      if ExitCode = 4 then begin
        Log('Preserving unverified or occupied update cache files under app or apps.');
        if not UninstallSilent then
          SuppressibleMsgBox(ExpandConstant('{cm:UninstallCacheRetained}'), mbInformation, MB_OK, IDOK);
      end;
      RetireHistoricalMcpAddons(Root);
      if RetireVerifiedSetupCacheFile(Root + '.es-storage-last-auto-clean.json', '') then
        Log('Removed the verified automatic storage maintenance receipt.');
      if OrdinaryFolderChain(ExtractFileDir(Bridge)) and OrdinaryFile(Bridge) and
        (CompareText(GetSHA256OfFile(Bridge), '{#BridgeSha256}') = 0) and FileIdle(Bridge) then
        if DeleteFile(Bridge) then RemoveDir(ExtractFileDir(Bridge));
      if GetFileAttributes(Bridge) <> $FFFFFFFF then
        Log('Preserving the MCP bridge because it changed or was reopened during removal.');
      Exit;
    end;
    Failure := FmtMessage(CustomMessage('UninstallBridgeResult'), [IntToStr(ExitCode)]);
    if ExitCode = 2 then Failure := Failure + #13#10 + CustomMessage('UninstallBusy');
    if ExitCode = 3 then Failure := Failure + #13#10 + CustomMessage('UninstallRetained');
    for Index := 0 to GetArrayLength(Output.StdErr) - 1 do
      Log('MCP bridge: ' + Output.StdErr[Index]);
    if GetArrayLength(Output.StdErr) > 0 then
      Failure := Failure + #13#10 + Copy(Trim(Output.StdErr[0]), 1, 400);
    StopSetupWithMessage(Failure);
  end else
    StopSetupWithMessage(FmtMessage(CustomMessage('UninstallBridgeLaunch'), [IntToStr(ExitCode)]) + #13#10 + SysErrorMessage(ExitCode));
#endif
end;

procedure RetireObsoleteStage(const Root: String);
#if Defined(BootstrapManifest) && Defined(HasBridge)
var
  Bridge, Params: String;
  ExitCode: Integer;
#endif
begin
#if Defined(BootstrapManifest) && Defined(HasBridge)
  if not OrdinaryFile(AddBackslash(Root) + 'update-staged.json') then Exit;
  Bridge := AddBackslash(Root) + 'mcp\es-mcp-bridge.exe';
  if not (OrdinaryFolderChain(ExtractFileDir(Bridge)) and OrdinaryFile(Bridge)) or
    (CompareText(GetSHA256OfFile(Bridge), '{#BridgeSha256}') <> 0) then Exit;
  Params := '--retire-obsolete-staged --bootstrap {#SlotId} --bootstrap-sha256 {#BootstrapEnvelopeSha256}';
  if Exec(Bridge, Params, Root, SW_HIDE, ewWaitUntilTerminated, ExitCode) then
    Log('Authenticated staged update cleanup result: ' + IntToStr(ExitCode));
#endif
end;

procedure CurStepChanged(Step: TSetupStep);
var
  AppDir, Config, Pending, Pointer, FlagPath: String;
  CommitFlags: Cardinal;
  Lines: TArrayOfString;
begin
  if Step = ssInstall then begin
    AppDir := ExpandConstant('{app}');
    if Reinstalling then begin
      if GetFileAttributes(AddBackslash(AppDir) + 'update-trial.txt') <> $FFFFFFFF then
        StopSetupWithMessage(ExpandConstant('{cm:UpdateInProgress}'));
      if not LoadStringsFromFile(AddBackslash(AppDir) + 'active-slot.txt', Lines) or
        (GetArrayLength(Lines) <> 1) or (Lines[0] <> ExpectedActiveSlot) then
        StopSetupWithMessage(ExpandConstant('{cm:UnverifiedRoot}'));
      EnsureLauncherIdle;
    end;
  end;
  if Step <> ssPostInstall then Exit;
  AppDir := AddBackslash(ExpandConstant('{app}'));
#ifdef HasBridge
  if BridgeGuard <> 0 then begin
    if not GuardOwnsTarget(AppDir + 'mcp\es-mcp-bridge.exe') then
      StopSetupWithMessage(ExpandConstant('{cm:BridgeReplaceError}'));
  end else if not SetupFileMatches(AppDir + 'mcp\es-mcp-bridge.exe', '{#BridgeSha256}') then
    StopSetupWithMessage(ExpandConstant('{cm:BridgeReplaceError}'));
#endif
#ifdef LauncherSha256
  if not SetupFileMatches(AppDir + 'Ester-Studio.exe', '{#LauncherSha256}') then
    StopSetupWithMessage(ExpandConstant('{cm:UnverifiedRoot}'));
#endif
#ifdef BootstrapManifest
  if not SetupFileMatches(AppDir + '.es-wave-bootstrap.json', '{#BootstrapEnvelopeSha256}') then
    StopSetupWithMessage(ExpandConstant('{cm:UnverifiedRoot}'));
#endif
#ifdef UninstallTrustSha256
  if not SetupFileMatches(AppDir + '.es-wave-uninstall-trust.json', '{#UninstallTrustSha256}') then
    StopSetupWithMessage(ExpandConstant('{cm:UnverifiedRoot}'));
#endif
#ifdef StableTrustSha256
  if not SetupFileMatches(AppDir + '.es-wave-stable-trust.json', '{#StableTrustSha256}') then
    StopSetupWithMessage(ExpandConstant('{cm:UnverifiedRoot}'));
#endif
  CommitFlags := 8;
  if Reinstalling then CommitFlags := 9;
  if not ForceDirectories(ChosenSharedDir) then StopSetupWithMessage(ExpandConstant('{cm:SharedDataCreateError}'));
  Config := AppDir + 'installed-layout.ini';
  Pending := Config + '.new';
  SetArrayLength(Lines, 4);
  Lines[0] := '[EsterStudio]';
  Lines[1] := 'Schema=1';
  Lines[2] := 'Channel={#Channel}';
  Lines[3] := 'SharedDataRoot=' + ChosenSharedDir;
  if ChosenLegacyDir <> '' then begin
    SetArrayLength(Lines, 6);
    Lines[4] := 'MigrationSource=' + ChosenLegacyDir;
    Lines[5] := 'ImportSelected=1';
  end;
  if not SaveStringsToUTF8File(Pending, Lines, False) then
    StopSetupWithMessage(ExpandConstant('{cm:LayoutSaveError}'));
  NoteSetupFile(Config, Pending);
  if not MoveFileEx(Pending, Config, CommitFlags) then
    StopSetupWithMessage(ExpandConstant('{cm:LayoutSaveError}'));
  FlagPath := AppDir + 'portable.flag';
  if (ExpandConstant('{param:ES_PORTABLE|0}') = '1') and not SaveStringToFile(FlagPath, '', False) then
    StopSetupWithMessage(ExpandConstant('{cm:PortableFlagError}'));
  PublishRootLicense(AppDir);
  Pointer := AppDir + 'active-slot.txt';
  Pending := Pointer + '.new';
  if not SaveStringToFile(Pending, '{#SlotId}' + #10, False) then
    StopSetupWithMessage(ExpandConstant('{cm:InitialSlotError}'));
  NoteSetupFile(Pointer, Pending);
  if not MoveFileEx(Pending, Pointer, CommitFlags) then
    StopSetupWithMessage(ExpandConstant('{cm:InitialSlotError}'));
  SetupCommitted := True;
  ReleaseBridgeGuard;
#ifdef CurrentMcpAddonDigest
  if CompareText(PriorMcpAddonDigest, '{#CurrentMcpAddonDigest}') <> 0 then
    RetireVerifiedMcpAddon(AppDir, PriorMcpAddonDigest);
#endif
  RetireObsoleteStage(AppDir);
end;
