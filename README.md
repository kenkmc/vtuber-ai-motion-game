# JCMKEC 校園 VTuber 互動廣播台（AI 即時表情與手勢動態捕捉遊戲）

一款專為校園開放日、學生集會與校內互動展示打造的 **純瀏覽器端 MediaPipe AI 臉部／多元手勢即時動態捕捉 3D VTuber 互動應用程式**。所有影像推論完全在客戶端 WebGL / WebAssembly 執行，鏡頭畫面絕不上傳伺服器，保障師生隱私安全並相容 **Vercel** 無伺服器部署。

---

## ✨ 核心功能特色

1. **1:1 真實全身與五指即時 3D 動捕驅動（非預設罐頭動作）**
   - 整合 `@mediapipe/tasks-vision` 三大視覺模型（`FaceLandmarker` + `PoseLandmarker` + `HandLandmarker`），將捕捉到的 3D 空間座標以四元數運動學（Quaternion Kinematics + 2-Bone Analytical IK）直接 1:1 映射至 VRM 骨骼：
     - **上半身與雙臂 3D 連動**：即時追蹤雙肩聳肩、軀幹左右側傾／轉身／前傾鞠躬，以及上臂與前臂的真實 3D 空間指向（近景未拍到手肘時自動切換雙骨逆運動學 IK 連續跟隨手腕位置，不再播放固定罐頭揮手動畫）。
     - **手腕 3D 翻掌與五指 15 關節獨立彎曲**：由手掌法線與橫軸建立 3D 正交旋轉基底（支援正反翻掌、手腕傾斜與 45% 解剖學前臂旋前／旋後扭轉分配），並連續解算大拇指對掌收合與食、中、無名、小指各三節關節的真實彎曲角與分指開合角（無論比 1、2、3、4、5、✌️ V 字、👍 比讚、👌 OK、☝️ 單指、🤘 搖滾、🤙 六六手勢或逐指活動皆即時同步）。
     - **五官虹膜視線與五母音嘴型**：支援左右獨立眨眼、真實眼球虹膜視線跟隨、`aa / ih / ou / ee / oh` 五母音嘴型、挑眉與 3D 頭部旋轉／遠近位移。
   - 內建幀率無關四元數球面插值（Slerp）與指數阻尼濾波，兼顧低延遲與零抖動。

2. **三款 3D 校園舞台場景 + 校園互動挑戰模式**
   - **🏫 三大校園舞台一鍵切換**：內建 **「🏫 陽光教室廣播台」**（3D 粉筆黑板、木紋講台與窗邊日光）、**「🏀 校慶禮堂大舞台」**（紅絲絨布幕、楓木體育館地板與校慶榮譽背板）與 **「✨ 星光才藝晚會」**。
   - **🎮 校園主持挑戰模式**：75 秒限時完成手勢互動、表情挑戰與校園禮儀 14 種隨機任務，搭配正向健康的 **校園師生互動留言板** 與 **⭐ 校園榮譽應援星章** 獎勵機制！

3. **開箱即玩「JCMKEC 運動服男女同學 (VRoid × Blender)」+ 多角色切換與自訂 `.vrm` 上傳**
   - 內建使用 **Blender 5.3 + VRoid Studio VRM 1.0 基底** 打造的兩位專屬校園角色：
     - **「🏃‍♀️ JCMKEC 女同學」**（`public/models/jcmkec-girl.vrm`：深黑高馬尾 `VRMC_springBone` 物理飄動、中分八字瀏海、JCMKEC 紅白插肩 V 領運動服、雙紅線黑色束口長運動褲與黑邊白帆布鞋）。
     - **「🏃‍♂️ JCMKEC 男同學」**（`public/models/jcmkec-boy.vrm`：清爽微旁分黑色層次短髮、濃眉與陽光少年體態、同款 JCMKEC 紅白運動服、雙紅線黑長褲與白帆布鞋）。
   - 控制列內建 **5 款角色快速切換選單**（JCMKEC 女同學 ／ JCMKEC 男同學 ／ 天音露娜 ／ 星宮亞莉亞 ／ 星野愛莉絲），並支援一鍵 **「下載 VRM」** 或拖放上傳任意自訂 **VRM 0.x / VRM 1.0** 模型！

4. **🎬 螢幕／舞台錄影與 QR Code 即時傳送至手機**
   - **雙模式高清錄影 + 紀念拍照**：支援免彈窗一鍵 **「🎬 舞台直錄」**（自動合成 720p HD 3D 舞台、校園廣播台浮水印與即時挑戰分數）與 **「🖥️ 全螢幕錄製」**（`getDisplayMedia` 錄製完整網頁／桌面與音效），並可開啟 **🎙️ 麥克風同步收音** 或一鍵 **📸 拍攝紀念照**。優先輸出 iOS / Android 原生相容之 **`.mp4`** 格式。
   - **📱 掃描 QR Code 點對點直傳手機**：錄影或拍照完成後自動彈出本地產生的 QR Code，透過 **WebRTC DataChannel (`PeerJS`)** 點對點加密直傳（搭配 10 分鐘自動銷毀之 HTTPS 備援通道），無須安裝 App 或登入帳號，支援多部手機同時掃碼下載，並整合 iOS / Android **Web Share API** 一鍵直接存入「相片」App 或透過 AirDrop / WhatsApp / IG 分享！

5. **🤖 OpenRouter 免費模型 (:free) 校園 AI 互動中心**
   - 嚴格鎖定呼叫 `openrouter/free` 與各大 `:free` 零費用模型（Gemma 3 27B、Llama 3.3 70B、DeepSeek V3、Qwen 2.5 72B 等，內建多模型自動備援），支援設定 Vercel 環境變數 `OPENROUTER_API_KEY` 或於網頁直接貼上免費金鑰：
     - **📚 AI 黑板出題 × 肢體動捕搶答**：輸入任意學科主題，AI 直接把題目與選項以粉筆字寫在身後的 **3D 教室黑板** 上，學生對鏡頭比出 **✌️=A、👍=B、👌=C** 即可動捕作答！
     - **🎙️ AI 校園學長姊語音對話＋自動對嘴**：支援廣東話／國語語音或文字發問，3D 角色自動張嘴對嘴朗讀回答並更新黑板重點。
     - **🎬 AI 15 秒短片提詞機**：一鍵佈置黑板標題並產生頂部極簡單行提詞條，方便學生邊看稿邊錄製短片掃碼傳回手機。

6. **完整權限防護與免鏡頭「模擬測試模式（Demo Mode）」**
   - 友善處理瀏覽器攝影機權限拒絕或無鏡頭裝置情境。
   - 內建 **模擬測試模式** 與「模擬動作快捷面板」，即使沒有攝影機也能一鍵觸發所有表情與揮手動作完成遊戲挑戰。

---

## 🛠️ 技術架構

- **前端框架**：Next.js (App Router) + TypeScript + Tailwind CSS
- **3D 渲染與角色驅動**：Three.js + `@react-three/fiber` + `@react-three/drei` + `@pixiv/three-vrm`
- **AI 視覺動捕**：`@mediapipe/tasks-vision` (`FaceLandmarker` + `PoseLandmarker` + `HandLandmarker` 3D World Landmarks)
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
