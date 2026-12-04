@echo off
rem Mawjood, lite website: puts its own database (mawjood_lite) back to the demo data.
rem Everything changed on the lite website is lost. The full website's database is not touched.
rem Stop the lite website first (close its window). See ..\README.md.
cd /d "%~dp0..\.."
set /p ANSWER=Erase the lite website's data and load the demo data again? Type yes: 
if /i not "%ANSWER%"=="yes" (echo Nothing changed. & pause & exit /b)
set PY=python
where py >nul 2>nul && set PY=py
%PY% scripts\reset_db.py --db mawjood_lite
pause
