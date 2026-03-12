@echo off
chcp 65001 >nul
echo 启动发票识别服务（百度 OCR）...
echo.
start http://localhost:3000
node server.js
