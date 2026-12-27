; Hooks NSIS pour Tauri v2 (bundle > windows > nsis > installerHooks)
; Macros reconnues par Tauri : NSIS_HOOK_PREINSTALL / POSTINSTALL / PREUNINSTALL / POSTUNINSTALL

; Dossier de ce fichier, évalué à l'inclusion (et non à l'expansion des macros).
!define SISYPHUS_HOOKS_DIR "${__FILEDIR__}"

; Ajoute ("add") ou retire ("remove") $INSTDIR du PATH utilisateur.
; Le PATH ne passe jamais par une variable NSIS : au-delà de 1024 caractères,
; ReadRegStr renvoie une chaîne vide et on écraserait tout le PATH.
; En cas d'échec du script, le PATH reste inchangé.
!macro SISYPHUS_UPDATE_PATH ACTION
  InitPluginsDir
  File "/oname=$PLUGINSDIR\update-path.ps1" "${SISYPHUS_HOOKS_DIR}\update-path.ps1"
  System::Call 'kernel32::SetEnvironmentVariable(t "SISYPHUS_INSTALL_DIR", t "$INSTDIR")'
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\update-path.ps1" -Action ${ACTION}'
  Pop $0
  StrCmp $0 "0" +2 0
  DetailPrint "PATH non modifié (code $0)"
  ; Prévient les programmes ouverts que l'environnement a changé
  System::Call 'user32::SendMessageTimeout(i 0xffff, i 0x001A, i 0, t "Environment", i 0, i 5000, *i .r2)'
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; Ferme Sisyphus s'il tourne avant de remplacer les fichiers
  nsExec::Exec 'taskkill /F /IM "sisyphus.exe"'
  Pop $0
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Crée la commande `sisyphus`, utilisable depuis n'importe quel dossier.
  FileOpen $0 "$INSTDIR\sisyphus.cmd" w
  FileWrite $0 '@echo off$\r$\n'
  FileWrite $0 'start "" "%~dp0Sisyphus.exe"$\r$\n'
  FileClose $0

  ; Sans effet si le dossier est déjà dans le PATH (réinstallation, mise à jour).
  !insertmacro SISYPHUS_UPDATE_PATH "add"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec 'taskkill /F /IM "sisyphus.exe"'
  Pop $0
  ; Supprimé avant la désinstallation, pour que $INSTDIR puisse être retiré vide.
  Delete "$INSTDIR\sisyphus.cmd"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !insertmacro SISYPHUS_UPDATE_PATH "remove"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Sisyphus"
!macroend
