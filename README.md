# 進銷存大師（Inventory Master）

這是一個 **純前端（靜態網站）** 的進銷存小工具：
- 資料儲存在瀏覽器 LocalStorage（不會上傳到伺服器）
- 可 Excel 匯入/匯出、JSON 備份/還原
- AI 報告（Gemini）是「使用者在自己的裝置輸入 API Key」才會啟用

---

## 1. 本機執行（電腦）

### 先安裝
- Node.js 18+（建議 LTS）

### 指令
```bash
npm install
npm run dev
```
開啟：
- 電腦：`http://localhost:3000`
- 手機（同 Wi-Fi）：`http://<你的電腦區網IP>:3000`

> 找電腦 IP：Windows 可在 CMD 輸入 `ipconfig` 查看 IPv4。

---

## 2. 部署成「手機可開的 HTTPS 網址」（推薦）

你要的「手機能用」其實就是：**部署成一個 HTTPS 靜態網站**。

### 步驟 A：建置（Build）
```bash
npm install
npm run build
```
會產生 `dist/` 資料夾（這就是要上傳的成品）。

### 步驟 B：把 `dist/` 部署到任一靜態網站平台
你可以選：
- **Vercel**（最簡單）
- **Netlify**
- **GitHub Pages**

部署完成後你會拿到一個 HTTPS 網址，手機直接開就能用。

---

## 3. 手機使用方式

1. 用手機瀏覽器打開你的 HTTPS 網址
2. （可選）加入主畫面：
   - iPhone Safari：分享 → 加到主畫面
   - Android Chrome：右上選單 → 安裝應用程式 / 加到主畫面

---

## 4. AI 功能（Gemini）注意事項

- 第一次按「產生報告」時，系統會跳出視窗請你輸入 **Gemini API Key**。
- Key 只會存到該手機/電腦的瀏覽器 LocalStorage。
- 如果 Key 無效或權限不足，系統會自動清除，讓你下次重新輸入。

> 重要：因為本專案是純前端靜態網站，**不要把「共用的 API Key」寫死在前端再公開給不特定人使用**，否則有外洩風險。

