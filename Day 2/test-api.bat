@echo off

set BASE=http://localhost:3000/api/notes
set ALICE=Bearer token-alice-secret
set BOB=Bearer token-bob-secret

echo.
echo ============================================================
echo  TEST 1: POST /api/notes  (Create a note as Alice)
echo ============================================================
curl -s -w "\nHTTP_STATUS: %%{http_code}\n" -X POST %BASE% ^
  -H "Content-Type: application/json" ^
  -H "Authorization: %ALICE%" ^
  -d "{\"title\": \"My Secret Note\", \"content\": \"This is a top-secret message encrypted at rest.\"}"

echo.
echo ============================================================
echo  TEST 2: POST /api/notes  (Validation error – missing content)
echo ============================================================
curl -s -w "\nHTTP_STATUS: %%{http_code}\n" -X POST %BASE% ^
  -H "Content-Type: application/json" ^
  -H "Authorization: %ALICE%" ^
  -d "{\"title\": \"Bad Note\"}"

echo.
echo ============================================================
echo  TEST 3: POST /api/notes  (Unauthorized – no token)
echo ============================================================
curl -s -w "\nHTTP_STATUS: %%{http_code}\n" -X POST %BASE% ^
  -H "Content-Type: application/json" ^
  -d "{\"title\": \"Hacker\", \"content\": \"Should fail.\"}"

echo.
echo ============================================================
echo  TEST 4: Create a second note, then GET, PUT, DELETE it
echo ============================================================
for /f "tokens=*" %%A in ('curl -s -X POST %BASE% -H "Content-Type: application/json" -H "Authorization: %ALICE%" -d "{\"title\": \"Update Me\", \"content\": \"Original content.\"}"') do set RESP=%%A
echo %RESP%

for /f %%I in ('powershell -command "('%RESP%' | ConvertFrom-Json).id"') do set NOTE_ID=%%I
echo.
echo Captured Note ID: %NOTE_ID%

echo.
curl -s -w "\nHTTP_STATUS: %%{http_code}\n" -X GET %BASE%/%NOTE_ID% ^
  -H "Authorization: %ALICE%"

echo.
curl -s -w "\nHTTP_STATUS: %%{http_code}\n" -X GET %BASE%/%NOTE_ID% ^
  -H "Authorization: %BOB%"

echo.
curl -s -w "\nHTTP_STATUS: %%{http_code}\n" -X PUT %BASE%/%NOTE_ID% ^
  -H "Content-Type: application/json" ^
  -H "Authorization: %ALICE%" ^
  -d "{\"title\": \"Updated Title\", \"content\": \"New encrypted content after update.\"}"

echo.
curl -s -w "\nHTTP_STATUS: %%{http_code}\n" -X PUT %BASE%/%NOTE_ID% ^
  -H "Content-Type: application/json" ^
  -H "Authorization: %BOB%" ^
  -d "{\"content\": \"Bob tries to edit.\"}"

echo.
curl -s -w "\nHTTP_STATUS: %%{http_code}\n" -X GET %BASE%/%NOTE_ID% ^
  -H "Authorization: %ALICE%"

echo.
curl -s -w "\nHTTP_STATUS: %%{http_code}\n" -X DELETE %BASE%/%NOTE_ID% ^
  -H "Authorization: %ALICE%"

echo.
curl -s -w "\nHTTP_STATUS: %%{http_code}\n" -X GET %BASE%/%NOTE_ID% ^
  -H "Authorization: %ALICE%"

echo.
echo ============================================================
echo  ALL TESTS COMPLETE
echo ============================================================
