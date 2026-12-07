@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "CHECK_ONLY="
if /I "%~1"=="--check" set "CHECK_ONLY=1"

set "REPO_URL=https://github.com/hoangherokar98/mindmap-3d-buc-xa.git"
set "ACTIONS_URL=https://github.com/hoangherokar98/mindmap-3d-buc-xa/actions/workflows/publish.yml"
set "SITE_URL=https://mindmap-3d-buc-xa.pages.dev/"
set "PROJECT_FILES=.github README.md app assets data index.html package.json serve.mjs start.cmd test vendor deploy.bat"

pushd "%~dp0" || goto :fail_without_directory
set "MINDMAP_DIR=%CD:\=/%"
if not exist "index.html" goto :wrong_directory
if not exist "data\pwr.json" goto :wrong_directory
if not exist ".github\workflows\publish.yml" goto :wrong_directory
if not exist ".git" goto :wrong_directory

set "GIT_EXE="
for /f "delims=" %%G in ('where.exe git.exe 2^>nul') do if not defined GIT_EXE set "GIT_EXE=%%G"
if not defined GIT_EXE if exist "%ProgramFiles%\Git\cmd\git.exe" set "GIT_EXE=%ProgramFiles%\Git\cmd\git.exe"
if not defined GIT_EXE if exist "%LocalAppData%\Programs\Git\cmd\git.exe" set "GIT_EXE=%LocalAppData%\Programs\Git\cmd\git.exe"
if not defined GIT_EXE if exist "%ProgramFiles%\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1204-27-0_26.1204.27.0_x64__3k8sg7r9htsxt\dependencies\native\git\cmd\git.exe" set "GIT_EXE=%ProgramFiles%\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1204-27-0_26.1204.27.0_x64__3k8sg7r9htsxt\dependencies\native\git\cmd\git.exe"
if not defined GIT_EXE call :find_codex_git
if not defined GIT_EXE (
  echo [LOI] Khong tim thay Git. Cai Git for Windows roi mo lai deploy.bat.
  goto :fail
)
set "CURRENT_BRANCH="
for /f "delims=" %%B in ('call "%GIT_EXE%" --no-pager -c "safe.directory=%MINDMAP_DIR%" symbolic-ref --quiet HEAD') do set "CURRENT_BRANCH=%%B"
if not "%CURRENT_BRANCH%"=="refs/heads/main" (
  echo [LOI] Hay chuyen kho Mindmap sang nhanh main truoc khi chay.
  goto :fail
)

where.exe npm.cmd >nul 2>&1
if errorlevel 1 (
  echo [LOI] Khong tim thay npm. Cai Node.js roi mo lai deploy.bat.
  goto :fail
)
echo [1/4] Kiem tra Mindmap...
call npm.cmd test
if errorlevel 1 goto :fail
if defined CHECK_ONLY (
  echo [OK] Kiem tra cuc bo thanh cong.
  goto :done
)

echo [2/4] Kiem tra nhanh main tren GitHub...
"%GIT_EXE%" --no-pager -c "safe.directory=%MINDMAP_DIR%" fetch --no-tags "%REPO_URL%" refs/heads/main
if errorlevel 1 goto :fail
"%GIT_EXE%" --no-pager -c "safe.directory=%MINDMAP_DIR%" merge-base --is-ancestor FETCH_HEAD HEAD
if errorlevel 1 goto :need_sync

echo.
echo Thay doi cuc bo se dua len GitHub va kich hoat Cloudflare Pages:
"%GIT_EXE%" --no-pager -c "safe.directory=%MINDMAP_DIR%" status --short --untracked-files=all -- %PROJECT_FILES%
if errorlevel 1 goto :fail
"%GIT_EXE%" --no-pager -c "safe.directory=%MINDMAP_DIR%" log -5 --oneline FETCH_HEAD..HEAD
if errorlevel 1 goto :fail
echo.
choice.exe /c YN /n /m "Day len GitHub va trien khai Cloudflare? [Y/N] "
if not "%errorlevel%"=="1" goto :cancelled

echo [3/4] Tao commit...
"%GIT_EXE%" --no-pager -c "safe.directory=%MINDMAP_DIR%" add -A -- %PROJECT_FILES%
if errorlevel 1 goto :fail
"%GIT_EXE%" --no-pager -c "safe.directory=%MINDMAP_DIR%" diff --cached --quiet -- %PROJECT_FILES%
if errorlevel 2 goto :fail
if errorlevel 1 (
  "%GIT_EXE%" --no-pager -c "safe.directory=%MINDMAP_DIR%" commit --only -m "Update Mindmap" -- %PROJECT_FILES%
  if errorlevel 1 goto :fail
)

"%GIT_EXE%" --no-pager -c "safe.directory=%MINDMAP_DIR%" merge-base --is-ancestor HEAD FETCH_HEAD
if not errorlevel 1 goto :up_to_date
if errorlevel 2 goto :fail

echo [4/4] Day commit len GitHub...
"%GIT_EXE%" --no-pager -c "safe.directory=%MINDMAP_DIR%" push "%REPO_URL%" HEAD:refs/heads/main
if errorlevel 1 goto :fail
echo [OK] GitHub da nhan commit. GitHub Actions se kiem tra va trien khai Cloudflare.
goto :show_links

:up_to_date
echo [OK] Nhanh main da cap nhat. Theo doi ban trien khai trong GitHub Actions.
:show_links
echo GitHub Actions: %ACTIONS_URL%
echo Web Mindmap:    %SITE_URL%
goto :done

:find_codex_git
for /f "delims=" %%G in ('powershell.exe -NoProfile -Command "foreach ($app in (Get-AppxPackage -Name OpenAI.CodexPrimaryRuntime*)) { Join-Path $app.InstallLocation 'dependencies\native\git\cmd\git.exe' }"') do if not defined GIT_EXE if exist "%%G" set "GIT_EXE=%%G"
exit /b 0

:need_sync
echo [LOI] GitHub main co commit ma ban cuc bo chua co. Hay dong bo main, roi chay lai.
goto :fail

:wrong_directory
echo [LOI] Mo deploy.bat trong thu muc mindmap-web da ket noi GitHub.
goto :fail

:cancelled
echo Da huy.
goto :done

:done
popd
if not defined CHECK_ONLY pause
exit /b 0

:fail
popd
:fail_without_directory
echo Trien khai dung lai. Xem dong loi phia tren.
if not defined CHECK_ONLY pause
exit /b 1
