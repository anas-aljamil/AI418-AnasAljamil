@echo off
rem Mawjood, lite website: starts it for this computer, http://127.0.0.1:8001, and the same Wi-Fi.
rem Double-click this file. Close the window or press Ctrl+C to stop. See ..\README.md.
cd /d "%~dp0..\.."
set PY=python
where py >nul 2>nul && set PY=py
%PY% scripts\public_link.py --lite --port 8001 --local
pause
