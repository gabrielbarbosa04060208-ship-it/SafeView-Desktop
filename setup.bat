@echo off
echo ============================================
echo  SafeView Desktop --- Setup Automatico
echo ============================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Node.js nao encontrado! Instale em https://nodejs.org & pause & exit /b 1 )
echo [OK] Node.js encontrado.

where git >nul 2>nul
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Git nao encontrado! Instale em https://git-scm.com & pause & exit /b 1 )
echo [OK] Git encontrado.

if not exist "apps" mkdir apps

if not exist "apps\safeview" (
    echo. & echo [1/4] Clonando SafeView...
    git clone https://github.com/gabrielbarbosa04060208-ship-it/safeview40.git apps\safeview
    if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao clonar SafeView. & pause & exit /b 1 )
    echo [OK] SafeView clonado.
) else ( echo [OK] SafeView ja existe. )

if not exist "apps\dashboard" (
    echo. & echo [2/4] Clonando Dashboard...
    git clone https://github.com/gabrielbarbosa04060208-ship-it/dashboardsafeview.git apps\dashboard
    if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao clonar Dashboard. & pause & exit /b 1 )
    echo [OK] Dashboard clonado.
) else ( echo [OK] Dashboard ja existe. )

echo.
echo [3/4] Aplicando patches no SafeView...
if not exist "apps\safeview\src\integrations\supabase" mkdir "apps\safeview\src\integrations\supabase"
if not exist "apps\safeview\src\hooks"       mkdir "apps\safeview\src\hooks"
if not exist "apps\safeview\src\components"  mkdir "apps\safeview\src\components"

copy /Y "safeview-patches\src\integrations\supabase\client-local.ts" "apps\safeview\src\integrations\supabase\client-local.ts"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar client-local.ts do SafeView. & pause & exit /b 1 )

copy /Y "safeview-patches\src\hooks\useSessionPersistence.ts" "apps\safeview\src\hooks\useSessionPersistence.ts"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar useSessionPersistence.ts. & pause & exit /b 1 )

copy /Y "safeview-patches\src\App.tsx" "apps\safeview\src\App.tsx"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar App.tsx do SafeView. & pause & exit /b 1 )

copy /Y "safeview-patches\src\components\TitleBar.tsx" "apps\safeview\src\components\TitleBar.tsx"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar TitleBar.tsx do SafeView. & pause & exit /b 1 )

copy /Y "safeview-patches\vite.config.ts" "apps\safeview\vite.config.ts"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar vite.config.ts do SafeView. & pause & exit /b 1 )

echo [OK] Patches do SafeView aplicados.

echo.
echo Copiando icone...
if not exist "electron" mkdir "electron"
copy /Y "assets\icon.ico" "electron\icon.ico"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar icon.ico. & pause & exit /b 1 )
copy /Y "assets\icon.png" "electron\icon.png"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar icon.png. & pause & exit /b 1 )
echo [OK] Icone copiado.

echo.
echo [4/4] Aplicando patches no Dashboard...
if not exist "apps\dashboard\src\integrations\supabase" mkdir "apps\dashboard\src\integrations\supabase"
if not exist "apps\dashboard\src\hooks"            mkdir "apps\dashboard\src\hooks"
if not exist "apps\dashboard\src\pages"            mkdir "apps\dashboard\src\pages"
if not exist "apps\dashboard\src\components\dashboard" mkdir "apps\dashboard\src\components\dashboard"
if not exist "apps\dashboard\src\components"       mkdir "apps\dashboard\src\components"
if not exist "apps\dashboard\src\utils"            mkdir "apps\dashboard\src\utils"

copy /Y "dashboard-patches\src\integrations\supabase\client-local.ts" "apps\dashboard\src\integrations\supabase\client-local.ts"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar client-local.ts do Dashboard. & pause & exit /b 1 )

copy /Y "dashboard-patches\src\hooks\useMonitoringSessions.ts" "apps\dashboard\src\hooks\useMonitoringSessions.ts"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar useMonitoringSessions.ts. & pause & exit /b 1 )

copy /Y "dashboard-patches\src\pages\Index.tsx" "apps\dashboard\src\pages\Index.tsx"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar Index.tsx. & pause & exit /b 1 )

copy /Y "dashboard-patches\src\pages\SessionDetail.tsx" "apps\dashboard\src\pages\SessionDetail.tsx"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar SessionDetail.tsx. & pause & exit /b 1 )

copy /Y "dashboard-patches\src\components\dashboard\ChatWidget.tsx" "apps\dashboard\src\components\dashboard\ChatWidget.tsx"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar ChatWidget.tsx. & pause & exit /b 1 )

copy /Y "dashboard-patches\src\App.tsx" "apps\dashboard\src\App.tsx"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar App.tsx do Dashboard. & pause & exit /b 1 )

copy /Y "dashboard-patches\src\components\TitleBar.tsx" "apps\dashboard\src\components\TitleBar.tsx"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar TitleBar.tsx do Dashboard. & pause & exit /b 1 )

copy /Y "dashboard-patches\src\utils\exportSessionsReportPdf.ts" "apps\dashboard\src\utils\exportSessionsReportPdf.ts"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar exportSessionsReportPdf.ts. & pause & exit /b 1 )

copy /Y "dashboard-patches\vite.config.ts" "apps\dashboard\vite.config.ts"
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha ao copiar vite.config.ts do Dashboard. & pause & exit /b 1 )

echo [OK] Patches do Dashboard aplicados.

echo.
echo Limpando builds anteriores...
if exist "dist-electron"       rmdir /s /q "dist-electron"
if exist "apps\safeview\dist"  rmdir /s /q "apps\safeview\dist"
if exist "apps\dashboard\dist" rmdir /s /q "apps\dashboard\dist"
echo [OK] Builds anteriores removidos.

echo.
echo Instalando dependencias do Electron...
call npm install
if %ERRORLEVEL% NEQ 0 ( echo [ERRO] Falha nas dependencias do Electron. & pause & exit /b 1 )
echo [OK] Electron instalado.

echo.
echo Instalando dependencias do SafeView...
pushd apps\safeview
call npm install
if %ERRORLEVEL% NEQ 0 ( popd & echo [ERRO] Falha nas dependencias do SafeView. & pause & exit /b 1 )
popd
echo [OK] SafeView instalado.

echo.
echo Instalando dependencias do Dashboard...
pushd apps\dashboard
call npm install
if %ERRORLEVEL% NEQ 0 ( popd & echo [ERRO] Falha nas dependencias do Dashboard. & pause & exit /b 1 )
call npm install react-markdown
if %ERRORLEVEL% NEQ 0 ( popd & echo [ERRO] Falha ao instalar react-markdown. & pause & exit /b 1 )
call npm install jspdf
if %ERRORLEVEL% NEQ 0 ( popd & echo [ERRO] Falha ao instalar jspdf. & pause & exit /b 1 )
call npm install html2canvas
if %ERRORLEVEL% NEQ 0 ( popd & echo [ERRO] Falha ao instalar html2canvas. & pause & exit /b 1 )
popd
echo [OK] Dashboard instalado.

echo.
echo ============================================
echo  Setup concluido com sucesso!
echo ============================================
echo.
echo PROXIMO PASSO - Gerar o instalador .exe:
echo Abra um terminal como ADMINISTRADOR e rode:
echo   cd /d "%CD%"
echo   npm run build
echo.
echo IMPORTANTE: Na primeira vez que usar o chat
echo no Dashboard, clique no icone de engrenagem
echo e configure sua chave gratuita do Gemini:
echo https://aistudio.google.com/app/apikey
echo.
pause
