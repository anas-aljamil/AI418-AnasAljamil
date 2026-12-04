@echo off
rem Mawjood Lite: puts its database (mawjood_lite, DB_NAME in .env) back to the demo data.
rem Everything changed on Mawjood Lite is lost. The full website's database is not touched.
rem Stop Mawjood Lite first (close its window). See README.md.
cd /d "%~dp0"
set /p ANSWER=Erase Mawjood Lite's data and load the demo data again? Type yes: 
if /i not "%ANSWER%"=="yes" (echo Nothing changed. & pause & exit /b)
set PY=python
where py >nul 2>nul && set PY=py
%PY% scripts\reset_db.py
pause
