@echo off
REM CYBERNEXUS 2.0 - one-click launcher for Windows 10/11
REM Requires: Python 3.10+ (py launcher) and Node.js 18+ (npm) on PATH.
setlocal
cd /d "%~dp0"

where py >nul 2>nul || (echo [ERROR] Python launcher "py" not found. Install Python 3.10+ from python.org and tick "Add to PATH". & pause & exit /b 1)
where npm >nul 2>nul || (echo [ERROR] npm not found. Install Node.js 18+ LTS from nodejs.org. & pause & exit /b 1)

if not exist ".venv\Scripts\python.exe" (
  echo [1/4] Creating Python virtual environment...
  py -3 -m venv .venv || (echo [ERROR] venv creation failed & pause & exit /b 1)
)
if not exist ".venv\.deps_ok" (
  echo [2/4] Installing backend dependencies...
  ".venv\Scripts\python.exe" -m pip install --upgrade pip >nul
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt || (echo [ERROR] pip install failed & pause & exit /b 1)
  echo ok> ".venv\.deps_ok"
)
if not exist "frontend\node_modules" (
echo [3/4] Installing frontend dependencies - first run only...  pushd frontend
  call npm install || (echo [ERROR] npm install failed & popd & pause & exit /b 1)
  popd
)
echo [4/4] Preparing synthetic demo data and model...
".venv\Scripts\python.exe" scripts\bootstrap_demo.py || (echo [ERROR] bootstrap failed & pause & exit /b 1)

start "CYBERNEXUS API (port 8000)" cmd /k ""%~dp0.venv\Scripts\python.exe" -m uvicorn backend.app.main:app --port 8000"
start "CYBERNEXUS UI (port 5173)" cmd /k "cd /d "%~dp0frontend" && npm run dev"
timeout /t 6 >nul
start "" http://localhost:5173
echo.
echo CYBERNEXUS is starting.  UI: http://localhost:5173   API docs: http://127.0.0.1:8000/docs
echo Close the two console windows to stop it.
endlocal
