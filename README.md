# VTuber Live! AI 即時鏡頭動態捕捉互動遊戲

一款結合 **純瀏覽器端 MediaPipe AI 臉部／手部即時動作捕捉** 與 **VTuber 實況主互動挑戰** 的 Web 3D 遊戲應用程式。所有 AI 影像推論完全在客戶端 WebGL / WebAssembly 執行，鏡頭畫面絕不上傳伺服器，兼顧低延遲互動與隱私安全，並針對 **Vercel** 無伺服器部署最佳化。

---

## ✨ 核心功能特色

1. **即時 3D VTuber 動態捕捉驅動**
   - 使用 `@mediapipe/tasks-vision`（`FaceLandmarker` + `HandLandmarker`）即時偵測：
     - **臉部表情**：左右眼獨立眨眼（Wink）、張嘴說話、微笑／大笑臉紅、嘟嘴、挑眉驚訝。
     - **頭部 3D 姿態**：點頭（Pitch）、左右轉頭（Yaw）、左右歪頭賣萌（Roll）。
     - **手部動作**：舉手與左右揮手打招呼（Wave）即時連動手臂骨骼。
   - 內建幀率無關指數阻尼平滑濾波（Exponential Damping / Lerp），大幅消除鏡頭微抖動。

2. **雙模式遊玩體驗**
   - **🎮 挑戰遊戲模式（實況主限時挑戰）**：
     - 75 秒實況挑戰！系統隨機派發觀眾點菜任務（眨右眼、眨左眼、燦爛大笑 2 秒、張大嘴巴、左右歪頭、驚喜挑眉、嘟嘴飛吻、揮手打招呼）。
     - AI 即時計算表情吻合度與維持進度，成功觸發 **Combo 連擊加成、3D 舞台粒子爆發特效、Web Audio 合成音效、同接觀眾暴增與 SuperChat 抖內特效**！
     - 超時失敗會扣除直播間熱度值（Hype），局末提供 S+ ~ B 實況等級結算報告，並透過 `LocalStorage` 永久保存本地最高分紀錄。
   - **🎥 自由展示模式（Free Cam）**：
     - 自由測試表情捕捉、滑鼠拖曳調整 3D 舞台視角、與模擬聊天室觀眾發送彈幕及抖內互動。

3. **開箱即玩「JCMKEC 運動服男女同學 (VRoid × Blender)」+ 多角色切換與自訂 `.vrm` 上傳**
   - 內建使用 **Blender 5.3 + VRoid Studio VRM 1.0 基底** 打造的兩位專屬校園角色：
     - **「🏃‍♀️ JCMKEC 女同學」**（`public/models/jcmkec-girl.vrm`：深黑高馬尾 `VRMC_springBone` 物理飄動、中分八字瀏海、JCMKEC 紅白插肩 V 領運動服、雙紅線黑色束口長運動褲與黑邊白帆布鞋）。
     - **「🏃‍♂️ JCMKEC 男同學」**（`public/models/jcmkec-boy.vrm`：清爽微旁分黑色層次短髮、濃眉與陽光少年體態、同款 JCMKEC 紅白運動服、雙紅線黑長褲與白帆布鞋）。
   - 控制列內建 **5 款角色快速切換選單**（JCMKEC 女同學 ／ JCMKEC 男同學 ／ 天音露娜 ／ 星宮亞莉亞 ／ 星野愛莉絲），並支援一鍵 **「下載 VRM」** 或拖放上傳任意自訂 **VRM 0.x / VRM 1.0** 模型！

4. **完整權限防護與免鏡頭「模擬測試模式（Demo Mode）」**
   - 友善處理瀏覽器攝影機權限拒絕或無鏡頭裝置情境。
   - 內建 **模擬測試模式** 與「模擬動作快捷面板」，即使沒有攝影機也能一鍵觸發所有表情與揮手動作完成遊戲挑戰。

---

## 🛠️ 技術架構

- **前端框架**：Next.js (App Router) + TypeScript + Tailwind CSS
- **3D 渲染與角色驅動**：Three.js + `@react-three/fiber` + `@react-three/drei` + `@pixiv/three-vrm`
- **AI 視覺動捕**：`@mediapipe/tasks-vision` (FaceLandmarker Blendshapes & Transformation Matrix + HandLandmarker)
- **音效系統**：Web Audio API 純程式碼即時合成器（零外部音檔依賴）

---

## 🚀 本地啟動與開發指令

確認環境已安裝 **Node.js 18.18+**（建議 Node.js 20 LTS 以上版本）：

```bash
# 1. 安裝套件依賴
npm install

# 2. 啟動本地開發伺服器
npm run dev
```

啟動後於瀏覽器開啟 [http://localhost:3000](http://localhost:3000) 即可開始遊玩！

```bash
# 驗證正式環境建置（TypeScript 與 Next.js 編譯檢查）
npm run build

# 啟動正式環境伺服器
npm run start
```

---

## 🎭 如何替換或上傳自訂 `.vrm` 模型

本專案提供兩種方式使用您自己的 `.vrm`（例如 VRoid Studio 匯出的角色模型）：

### 方式一：網頁介面即時上傳／拖放（推薦）
1. 開啟遊戲網頁後，點擊下方控制列的 **「上傳 .VRM」** 按鈕選擇本機 `.vrm` 檔案；
2. 或直接將 `.vrm` 檔案 **拖曳放開（Drag & Drop）** 至網頁畫面任意處，即可立即換裝並套用 AI 動態捕捉！
3. 點擊 **「切回預設角色」** 可隨時還原為內建 3D 角色。

### 方式二：設定專案預設靜態 `.vrm` 模型
若希望部署後開啟網頁直接載入指定的 `.vrm` 檔案：
1. 將您的模型檔案（例如 `my-avatar.vrm`）放入專案的 `public/models/` 資料夾中（路徑為 `public/models/my-avatar.vrm`）。
2. 在專案根目錄建立 `.env.local`（或在 Vercel 專案設定 Environment Variables）加入：
   ```env
   NEXT_PUBLIC_DEFAULT_VRM_URL=/models/my-avatar.vrm
   ```
3. 重新啟動或部署後，系統便會自動載入該 VRM 模型作為預設角色（若載入失敗亦會自動安全降級回內建 3D 角色）。

---

## ☁️ 部署至 Vercel

本專案採純客戶端 WebGL + WebAssembly AI 運算架構，無需額外後端 GPU 伺服器，可直接一鍵部署至 Vercel：

```bash
npx vercel --prod
```
