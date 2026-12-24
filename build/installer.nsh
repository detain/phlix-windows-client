; electron-builder custom NSIS include (build.nsis.include in package.json).
;
; windows-071 (S-win-002): phlix:// protocol-registration cleanup.
; src/main/index.ts registers the HKCU phlix:// handler at packaged boot via
; Electron's setAsDefaultProtocolClient. Without removal on uninstall the
; class keeps pointing at a deleted binary — registry residue that can shadow
; a later install of the same scheme.
;
; app-builder-lib's uninstaller template inserts the customUnInstall macro
; inside the uninstall section, before the installed files are deleted, so
; $INSTDIR still holds the app executable here. The cleanup runs the app
; itself with --unregister-protocol: the argv-gated boot arm in
; src/main/index.ts calls app.removeAsDefaultProtocolClient('phlix') and
; exits before the single-instance lock — one registration API owns the
; registry layout, and the uninstaller never hand-guesses the key paths.
; ExecWait is uninstaller-thread blocking by design: the class must be gone
; before the files are. A failed run (missing exe, headless edge) cannot
; abort the uninstall — it only leaves the residue the status quo always had.
; The existence test is the RUNTIME LogicLib ${If} ${FileExists} — an !if
; compile-time directive would evaluate the literal "$INSTDIR\…" path on the
; build machine and never emit the ExecWait at all. LogicLib resolves at the
; !insertmacro site inside the uninstaller section, where the template has
; already included it (and common.nsh has defined APP_EXECUTABLE_FILENAME).
!macro customUnInstall
  ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --unregister-protocol'
  ${EndIf}
!macroend
