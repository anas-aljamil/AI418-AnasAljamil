@echo off
rem Mawjood, lite website: starts it with its fixed public link, https://<name>.ts.net:8443 (Tailscale Funnel).
rem Needs Tailscale once: see ..\README.md. Close the window or press Ctrl+C to stop.
cd /d "%~dp0..\.."
set PY=python
where py >nul 2>nul && set PY=py
%PY% scripts\public_link.py --lite --port 8001 --tailscale
pause
