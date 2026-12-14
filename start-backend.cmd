@echo off
rem Double-click to start the PetPortal backend and get the public link.
cd /d "%~dp0"
"C:\Program Files\Git\bin\bash.exe" deploy/local/start-public.sh
pause
