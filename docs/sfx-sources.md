# 遊戲音效來源（全部 CC0 公眾領域，可商用、免標示）

來源：BigSoundBank.com（Joseph Sardin），授權 CC0 1.0：https://bigsoundbank.com/licenses.html
下載日期：2026-11-28。由 Claude 在本機裁切長度、淡出、音量標準化後放進 app/public/sfx/。

| 遊戲檔名 | 原始音檔 | 原始檔（下載網址） |
|---|---|---|
| drum_down.mp3 | Medium tom, #1 (#2333) | https://bigsoundbank.com/UPLOAD/mp3/2333.mp3 |
| drum_up.mp3 | High pitched tom, #1 (#2329) | https://bigsoundbank.com/UPLOAD/mp3/2329.mp3 |
| drum_big.mp3 | Bass Tom, #1 (#2338) | https://bigsoundbank.com/UPLOAD/mp3/2338.mp3 |
| block.mp3 | Block "Meinl" in wood (#466) 第一下 | https://bigsoundbank.com/block-meinl-in-wood-s0466.html |
| gong_small.mp3 | Gong, sweet (#1482) | https://bigsoundbank.com/UPLOAD/mp3/1482.mp3 |
| gong_big.mp3 | Gong, very strong (#1485) | https://bigsoundbank.com/UPLOAD/mp3/1485.mp3 |
| cymbal.mp3 | Cymbale 8" #3 (#2322) | https://bigsoundbank.com/UPLOAD/mp3/2322.mp3 |
| firecracker.mp3 | Exploding bang-snaps (#550) | https://bigsoundbank.com/UPLOAD/mp3/0550.mp3 |
| sticks.mp3 | Drumsticks #1 (#1488) | https://bigsoundbank.com/UPLOAD/mp3/1488.mp3 |

# 背景音樂 v3（原創「電音廟會」，半拍電音）

旋律、和弦、節奏、編曲全部由 Claude 為本專案原創，不取用任何現有歌曲的片段。一小節＝一下深蹲（播放速度 1.0 時 3.0 秒）：第 1 拍大鼓＝蹲，第 3 拍拍手＝起。
- 電子音色（大鼓、拍手、碎拍、貝斯、主音）：程式即時合成（compose3.py）。
- 二胡：Freesound CC0 單音錄音 467479、467478、467477、467476、467482、569840，移調後演奏原創旋律。
- 鑼鼓、木魚、鈸、鞭炮：上表 BigSoundBank CC0 錄音。
- 產生程式：美術/音效/compose3.py。

| 檔案 | 用途 | 長度 |
|---|---|---|
| music/map_ambient.mp3 | 地圖畫面環境音（風聲、遠處鑼鼓），可無縫循環 | 30.5 秒 |
| music/jingle_clear.mp3 | 過關蓋章 | 4.5 秒 |
| music/jingle_allclear.mp3 | 三站全破 | 6.5 秒 |
| music/jingle_ko.mp3 | 出局 | 3.6 秒 |

## 闖關曲（2026-11-28 改用 AI 生成，取代上面的合成版）

music/stop1.mp3、stop2.mp3、stop3.mp3 由 Google Lyria 3.5（Gemini API，付費帳號）生成，純音樂、無人聲。Google 的 Gemini API 條款寫明不主張生成內容的所有權；音檔內含 Google 的 SynthID 浮水印，標示為 AI 生成。
提示詞（英文）要求：台灣電音廟會風格、80 BPM 半拍、每小節第 1 拍大鼓、第 3 拍拍手；第 2 站陣頭遊行感，第 3 站夜晚魔王、小調五聲。產生程式 美術/音效/gen.py，原始檔在 美術/音效/AI原始檔/。
後製（align.py）：量出原曲速度（81.0／80.0／82.0 BPM），用 ffmpeg atempo 調到剛好 80 BPM（不改音高），把第一個重拍對到 0 秒，loudnorm −15 LUFS。驗證：每小節大鼓落點與 k×3.0 秒的誤差中位數 22–29 ms。

| 檔案 | 用途 | 長度 |
|---|---|---|
| music/stop1.mp3 | 第 1 站 | 122.6 秒 |
| music/stop2.mp3 | 第 2 站、雙人扛轎 | 127.3 秒 |
| music/stop3.mp3 | 第 3 站魔王 | 127.8 秒 |
