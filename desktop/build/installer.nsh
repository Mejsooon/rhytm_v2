!macro customUnInstall
  ; An update keeps rhytm://, because a sign-in in the browser may be about to come back, and "Start z systemem", because
  ; it is the person's choice
  ${ifNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\rhytm"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "pl.rhytm.desktop"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "pl.rhytm.desktop"
  ${endIf}
!macroend
