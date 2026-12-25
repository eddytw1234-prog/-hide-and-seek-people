# 人物躲貓貓 — 網頁 3D 連機原型

依 `SPEC.md`（v2）實作的遊玩原型。玩家混在大量 NPC 之中，找出其他玩家並擊殺，最後存活者獲勝。

## 啟動

```bash
npm install
npm start
```

開啟 <http://localhost:3000>。同一個網頁可以開多個分頁／多台電腦連到同一個伺服器（用不同名字）。
可用環境變數 `PORT` 換埠號。

## 放到雲端（Render）

專案附 `render.yaml`，可部署到 [Render](https://render.com) 的免費 Web Service，讓不同網路的玩家用同一個網址連線。

1. 把整個專案上傳到 GitHub（`.gitignore` 已排除 `node_modules/`、`data/`）。
2. 登入 Render → **New** → **Blueprint** → 選擇這個 GitHub 儲存庫。
3. 確認服務後按 **Deploy**。完成後會得到網址，例如 `https://hide-and-seek-people.onrender.com`。
4. 把網址給玩家，大家用瀏覽器開啟即可。

Render 注意事項：

- 免費方案 15 分鐘沒流量會休眠，下一位連線者要等約 1 分鐘喚醒。
- 免費方案的磁碟是暫時的：重新部署或服務重啟後，`data/meta.json` 的場外金幣與收藏會重置。需要長期保存時，改用付費方案加 Persistent Disk，或把資料改存資料庫。
- 伺服器已用 `process.env.PORT`，Render 會自動指定埠號，不需手動設定。

## 操作

| 按鍵 | 功能 |
|---|---|
| 點擊畫面 | 鎖定滑鼠 |
| WASD / 方向鍵 | 移動 |
| Shift | 奔跑 |
| 滑鼠 | 轉視角 |
| 左鍵 | 開槍 |
| E | 與附近任務 NPC 對話、打開商人商店 |
| V | 切換第一／第三人稱 |
| Esc | 關閉彈窗／解除滑鼠鎖定 |

## 已實作（對照規格）

- **對局**：3 張地圖（郊區街區 60×60、市中心慶典 68×68、古堡防線 54×54，單層）、入場費 = 權重 100／500／1000、名次獎金 ×3／×2／×1、最多 10 人、全員敵對、自由切換第一／第三人稱、可奔跑、初始子彈 ⌊人數/2⌋+1（單人測試局固定 20 發）。郊區街區：中央小廣場與十字道路、南北與西側民宅、院子矮圍欄、路邊停放汽車與路障、草坪樹木；市中心慶典：商業大樓與摩天大樓環繞、中央廣場攤傘與慶典旗幟、街道汽車；古堡防線：城堡石牆外牆與四象限隔間迷宮、方形與圓形防禦塔、攻城武器與弩砲、水晶與石塊、外圍樹木。三張地圖中央都保留起始區與通往東／北出口的通道，所有可走區域都連通。
- **NPC**：每人 8 個對應 NPC 完全複製開局外貌、有目標地走動、部分會奔跑、任務 NPC 8 位（頭頂「?」）、商人 NPC 額外 4 位、擊中 NPC 只扣子彈並讓附近 NPC 顯示「!」逃跑 1 秒、6 分鐘後每分鐘離場剩餘一般 NPC 的 20%（波次開局前決定、分層抽樣維持外貌比例）、走向出口離場。
- **僵局**：6 分鐘後，子彈為 0 的玩家每 30 秒自動 +1。
- **外貌與時裝**：20 個常見外貌（各對應一個 Kenney Mini Characters 角色模型，含待機／走／跑／倒地動畫）、8 件時裝（SSR 3、SR 5，各使用不同的特殊角色模型區分剪影）、每局隨機或使用已擁有外貌／時裝、抽到的外貌可設為往後預設。
- **戰鬥與道具**：子彈（10）、線索卡（20，快照、排除死亡玩家）、防彈衣（20，可疊加、他人看不到）、隱形卡（20，3 秒、可移動奔跑、不能開槍）、更換容貌卡（10，複製場上一般 NPC 外貌、不影響對應 NPC）。
- **任務**：對談型 2 組（A↔B）、站點型 2 位（站 5 秒）、往返型 2 位、都要回原 NPC 提交、同一任務可重複接、每人每局最多完成 6 個、每個 +10 局內金幣。
- **結算與場外**：抽獎盤 500 金幣（SSR 1%／SR 9%／R 30%／N 60%）、重複轉換 SSR 1500／SR 500／R 200／N 100、場外金幣存在伺服器 `data/meta.json`。
- **死亡與旁觀**：死亡後自由移動旁觀、看不到自己的行動按鈕、可看到所有存活玩家位置、房主可開關旁觀功能（開局前設定）；房主離開由下一位接任；中途離場不退費、不給獎勵、活著的角色轉為 NPC 並保留其 8 個對應 NPC。
- **介面**：登入先輸入名字，再進入選擇地圖介面（可更換名字）；頭頂 ?／!、線索卡正背面、商店、任務對話框與進度面板、子彈／金幣／計時器／準心／擊殺提示、結算畫面、抽獎盤、地圖選擇與大廳。關閉局內面板後自動重新鎖定滑鼠，不必再點畫面。第三人稱時角色位於準星正下方，準星改為由角色射向瞄準方向的射擊線；第一人稱維持原準星與武器。

## 原型與規格的差異（取捨）

- 規格人數 3–10 人；原型允許 1–10 人開局，單人房主可按「結束單人測試對局」結算。
- NPC 離場只套用在一般（複製）NPC；任務 NPC 與商人 NPC 留場，避免功能消失。
- 新玩家起始場外金幣 600（規格未定）。場外資料以「名字（不分大小寫）」識別，沒有帳號密碼，僅供本機原型使用。
- 模型上不加額外配件或裝飾幾何（避免不跟隨骨架移動）；時裝只用不同角色模型區分。第一人稱武器與角色使用 Kenney Mini Characters 模型；地圖使用 5 個 Kenney 場景素材包（Castle Kit、Car Kit、Tower Defense Kit、City Kit Suburban、City Kit Commercial）：民宅、商業大樓、摩天大樓、汽車、路障、城堡石牆、防禦塔、攻城武器、旗幟、帳傘、樹木與石塊；出口拱門與地面道路仍是程式生成幾何。每張地圖只載入該局用到的模型。
- 音效（規格 11.4）已加入：槍聲、腳步（草地／室內）、中彈、擊殺、死亡、金幣、倒數、NPC 驚嚇逃跑、抽獎、隱形與介面按鈕。背景音樂在對局開始前 6 分鐘循環播放 `thin-ocarina`，超過 6 分鐘改為循環播放節奏較快的 `full-ensemble`；右上角按鈕可關閉全部音效與音樂；瀏覽器規定需先點畫面才會開始播音。
- 角色移動由用戶端計算後回報，伺服器負責命中判定、NPC、任務、商店、結算等邏輯；正式連機應改為伺服器權威移動。
- 每張地圖一個公開房間；對局結束後房間自動回到大廳。

## 檔案

- `server.js`：Node 伺服器（靜態檔案、WebSocket、房間與遊戲邏輯）。
- `render.yaml`：Render 雲端部署設定。
- `public/shared.js`：共用資料（外貌、時裝、道具、地圖生成、碰撞）。
- `public/main.js`：Three.js 用戶端（3D 場景、角色、控制、介面邏輯）。
- `public/index.html`、`public/style.css`：畫面與樣式。
- `public/assets/`：遊戲素材（`characters/`：Kenney Mini Characters 角色、第一人稱武器；`map/castle/`、`map/car/`、`map/commercial/`、`map/suburban/`、`map/defense/`：5 個 Kenney 場景素材包的模型與貼圖；`audio/sfx/`、`audio/music/`：音效與背景音樂；`ui/`：Kenney Fantasy UI Borders 面板邊框）。
- `tools/smoke.mjs`：伺服器流程自動測試（需先啟動伺服器，`SMOKE_URL` 指定網址）。
- `tools/browser-check.mjs`、`tools/browser-ui.mjs`：Chrome 實際開網頁的檢查（需 `puppeteer-core` 與本機 Chrome，`BASE_URL` 指定網址；截圖在 `tools/shots/`）。

## 素材授權

- 角色、配件、武器：[Kenney Mini Characters 2.0](https://kenney.nl/assets/mini-characters)（Kenney，CC0）。
- 場景模型（5 個素材包，皆為 Kenney，CC0）：[Castle Kit](https://kenney.nl/assets/castle-kit)、[Car Kit](https://kenney.nl/assets/car-kit)、[Tower Defense Kit](https://kenney.nl/assets/tower-defense-kit)、[City Kit Suburban](https://kenney.nl/assets/city-kit-suburban)、[City Kit Commercial](https://kenney.nl/assets/city-kit-commercial)。
- 腳步與碰撞音效：[Kenney Impact Sounds](https://kenney.nl/assets/impact-sounds)（Kenney，CC0）。
- 介面邊框：[Kenney Fantasy UI Borders](https://kenney.nl/assets/fantasy-ui-borders)（Kenney，CC0）。
- 槍聲、中彈、金幣、抽獎等音效：[Shapeforms Audio Free Sound Effects](https://shapeforms.itch.io/shapeforms-audio-free-sfx)（Shapeforms，免費／可商用，不可單獨轉售音效本身）。
- 背景音樂：專案內 `s/` 資料夾的三首曲目。

原始素材包資料夾保留在專案根目錄（已加進 `.gitignore`），只有實際用到的檔案複製到 `public/assets/`。
