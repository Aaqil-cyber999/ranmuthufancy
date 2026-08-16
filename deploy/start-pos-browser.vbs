' QuickBill POS - hidden launcher for the logon auto-start of the POS browser.
' Runs start-pos-browser.ps1 fully hidden (no console window flashes).
Set WshShell = CreateObject("WScript.Shell")
WshShell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\Users\NewGen\ranmuthufancy\deploy\start-pos-browser.ps1""", 0, False
