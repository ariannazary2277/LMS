@echo off
rem ============================================================
rem  LMS - سامانه مدیریت آموزش، کورس‌ها و آزمون‌ها
rem  اجرای سریع در ویندوز: روی این فایل دابل‌کلیک کنید.
rem  کارهایی که انجام می‌دهد:
rem    ۱) بررسی Python 3.12 و Node.js
rem    ۲) ساخت محیط مجازی بک‌اند و نصب پکیج‌ها (فقط بار اول)
rem    ۳) ساخت دیتابیس و حساب‌های نمایشی (فقط بار اول)
rem    ۴) نصب پکیج‌های فرانت‌اند (فقط بار اول)
rem    ۵) اجرای بک‌اند و فرانت‌اند در دو پنجره جدا
rem  نیازی به Docker ،PostgreSQL یا Redis نیست.
rem ============================================================
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo.
echo  ===== سامانه مدیریت آموزش - در حال راه‌اندازی... =====
echo.

rem ---------- بررسی Python ----------
set "PY="
py -3.12 --version >nul 2>&1 && set "PY=py -3.12"
if not defined PY (
  py --version >nul 2>&1 && set "PY=py"
)
if not defined PY (
  python --version >nul 2>&1 && set "PY=python"
)
if not defined PY (
  echo [خطا] Python پیدا نشد.
  echo Python 3.12 را از python.org نصب کنید و هنگام نصب تیک
  echo "Add python.exe to PATH" را بزنید، بعد دوباره start.bat را اجرا کنید.
  pause
  exit /b 1
)
if not "%PY%"=="py -3.12" (
  echo [هشدار] Python 3.12 پیدا نشد؛ با نسخه دیگری ادامه می‌دهم.
  echo اگر نصب پکیج‌ها خطا داد، Python 3.12 را نصب کنید.
)
echo [۱/۵] Python آماده است.

rem ---------- بررسی Node.js و npm ----------
node --version >nul 2>&1
if errorlevel 1 (
  echo [خطا] Node.js پیدا نشد.
  echo Node.js 20 ^(LTS^) را از nodejs.org نصب کنید،
  echo بعد دوباره start.bat را اجرا کنید.
  pause
  exit /b 1
)
call npm --version >nul 2>&1
if errorlevel 1 (
  echo [خطا] npm پیدا نشد. Node.js را دوباره نصب کنید.
  pause
  exit /b 1
)
echo [۲/۵] Node.js آماده است.

rem ---------- بک‌اند: محیط مجازی ----------
if not exist "backend\.venv\Scripts\python.exe" (
  echo [۳/۵] در حال ساخت محیط مجازی بک‌اند... (فقط بار اول، کمی طول می‌کشد)
  %PY% -m venv "backend\.venv"
  if errorlevel 1 (
    echo [خطا] ساخت محیط مجازی ناموفق بود.
    pause
    exit /b 1
  )
) else (
  echo [۳/۵] محیط مجازی بک‌اند از قبل ساخته شده است.
)

rem ---------- بک‌اند: نصب پکیج‌ها ----------
echo در حال نصب/به‌روزرسانی پکیج‌های بک‌اند...
"backend\.venv\Scripts\python.exe" -m pip install -r "backend\requirements.txt"
if errorlevel 1 (
  echo [خطا] نصب پکیج‌های بک‌اند ناموفق بود.
  echo اگر Python شما نسخه 3.14 است، Python 3.12 را نصب کنید.
  pause
  exit /b 1
)

rem ---------- بک‌اند: دیتابیس ----------
rem اگر دیتابیس از قبل نباشد، بعد از migrate حساب‌های نمایشی ساخته می‌شوند.
set "NEED_SEED="
if not exist "backend\db.sqlite3" set "NEED_SEED=1"

echo در حال ساخت/به‌روزرسانی دیتابیس...
"backend\.venv\Scripts\python.exe" "backend\manage.py" migrate
if errorlevel 1 (
  echo [خطا] migrate ناموفق بود.
  pause
  exit /b 1
)

if defined NEED_SEED (
  echo در حال ساخت حساب‌های نمایشی...
  "backend\.venv\Scripts\python.exe" "backend\manage.py" seed_demo
  if errorlevel 1 (
    echo [خطا] seed_demo ناموفق بود.
    pause
    exit /b 1
  )
) else (
  echo دیتابیس از قبل ساخته شده است؛ حساب‌های نمایشی دوباره ساخته نمی‌شوند.
)

rem ---------- فرانت‌اند: نصب پکیج‌ها ----------
if not exist "frontend\node_modules" (
  echo [۴/۵] در حال نصب پکیج‌های فرانت‌اند... (فقط بار اول، کمی طول می‌کشد)
  pushd "frontend"
  call npm install
  if errorlevel 1 (
    echo [خطا] نصب پکیج‌های فرانت‌اند ناموفق بود.
    popd
    pause
    exit /b 1
  )
  popd
) else (
  echo [۴/۵] پکیج‌های فرانت‌اند از قبل نصب شده‌اند.
)

rem ---------- اجرا ----------
echo [۵/۵] در حال اجرای سرورها...
echo.
echo  بک‌اند:    http://127.0.0.1:8000/
echo  فرانت‌اند: http://localhost:5173/
echo.
echo  دو پنجره جدا باز می‌شود: «LMS Backend» و «LMS Frontend».
echo  آن دو پنجره را باز بگذارید؛ با بستن هر کدام، همان سرور خاموش می‌شود.
echo  برای خاموش کردن هر دو، فایل stop.bat را اجرا کنید.
echo.
echo  مرورگر را باز کنید: http://localhost:5173/
echo  با یکی از حساب‌های نمایشی وارد شوید.
echo.

start "LMS Backend" cmd /k "cd /d "%~dp0backend" && "%~dp0backend\.venv\Scripts\python.exe" manage.py runserver"
start "LMS Frontend" cmd /k "cd /d "%~dp0frontend" && call npm run dev"

endlocal
exit /b 0
