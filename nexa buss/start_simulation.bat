@echo off
cd /d "%~dp0"
echo Starting NexaBus Live Simulation Server...
echo Open http://localhost:8080/ in your browser.
python simulate_nexabus.py
pause
