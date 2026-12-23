; The program registers rhytm:// itself at every start, so removing it during an update does no harm
!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\rhytm"
!macroend
