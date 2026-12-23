!macro customUnInstall
  ; The program registers rhytm:// itself at every start, so removing it during an update does no harm
  DeleteRegKey HKCU "Software\Classes\rhytm"
  ; "Start z systemem" is the person's choice, so an update must keep it
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "pl.rhytm.desktop"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "pl.rhytm.desktop"
  ${endIf}
!macroend
