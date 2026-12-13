@echo off
color 0a
node backend/banner.js
echo.
echo Backend port: 6789
echo Frontend port: 4321 (Vite Dev Server) or 6789 (Production Build)
echo.

cd backend
node server.js
pause
