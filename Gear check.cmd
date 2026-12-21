@echo off
rem Gear check: lists the items you copy in the game (hover, Ctrl+Alt+C) and marks which are worth a price check.
rem Keep this window open while you copy items. Close it to stop.
cd /d "%~dp0"
python -I tools\gear_check.py
if errorlevel 1 pause
