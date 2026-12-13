; Hooks NSIS pour Tauri v2 (bundle > windows > nsis > installerHooks)
; Macros reconnues par Tauri : NSIS_HOOK_PREINSTALL / POSTINSTALL / PREUNINSTALL / POSTUNINSTALL

!macro NSIS_HOOK_PREINSTALL
  ; Ferme Sisyphus s'il tourne avant de remplacer les fichiers
  nsExec::Exec 'taskkill /F /IM "sisyphus.exe"'
  Pop $0
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Place pour des actions après copie des fichiers (ex : clé de registre perso)
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec 'taskkill /F /IM "sisyphus.exe"'
  Pop $0
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Retire le lancement au démarrage s'il avait été activé
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Sisyphus"
!macroend
