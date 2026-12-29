@echo off
rem ============================================================
rem  LMS - خاموش کردن سرورها
rem  دو پنجره‌ای را که start.bat باز کرده بود می‌بندد:
rem  «LMS Backend» و «LMS Frontend»
rem ============================================================
chcp 65001 >nul
echo در حال خاموش کردن سرورهای LMS...
taskkill /FI "WINDOWTITLE eq LMS Backend*" /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq LMS Frontend*" /F >nul 2>&1
echo سرورها خاموش شدند.
pause
