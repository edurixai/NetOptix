@echo off
color 0a
node backend/banner.js
echo.
echo [Development Mode]
echo.
echo Launching Backend in a separate window on Port 6789...
start cmd /k "title NetOptix Backend && color 0a && cd backend && node server.js"

echo Launching Frontend dev server in this window on Port 4321...
cd frontend
npm.cmd run dev
