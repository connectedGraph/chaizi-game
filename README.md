# 拆字大王（chaizi-game）

浏览器端汉字拆字游戏：玩家在扑克牌式字卡上点选大字里的笔画，拼出藏在其中的汉字。v1 提供 3 章 12 关梗词关卡与 9 关加练池（共 21 句、180 个可收集汉字），并具备计时与连击计分、三星评价、三级提示、字库收集册、12 项成就、每日一题与在线排行榜、PWA 离线运行。

**在线试玩**：<https://connectedgraph.github.io/chaizi-game/>　|　**仓库**：<https://github.com/connectedGraph/chaizi-game>

技术栈：npm workspaces 单仓库；核心判题与计分为纯 TypeScript 包；Web 端为 Vite 7 + React 19 + React Router 7 + Zustand 5 + 自研 SVG 笔画层 + vite-plugin-pwa；排行榜 API 为 Node 24 原生 TypeScript 运行的 `node:http` + `node:sqlite`，零第三方依赖；关卡数据由 Python 离线管线生成。

## 截图

| 首页 | 关卡 | 游戏中 | 过关结算 | 每日一题 |
| --- | --- | --- | --- | --- |
| <img src="docs/screenshots/home.png" width="180"> | <img src="docs/screenshots/levels.png" width="180"> | <img src="docs/screenshots/game.png" width="180"> | <img src="docs/screenshots/win.png" width="180"> | <img src="docs/screenshots/daily.png" width="180"> |
| **每日结算** | **排行榜** | **字库** | **字详情** | **成就** |
| <img src="docs/screenshots/daily_win.png" width="180"> | <img src="docs/screenshots/leaderboard.png" width="180"> | <img src="docs/screenshots/collection.png" width="180"> | <img src="docs/screenshots/collection_detail.png" width="180"> | <img src="docs/screenshots/achievements.png" width="180"> |

截图由 `npm run shots` 在 390×844 @2x 视口下自动生成（需 API 与 preview 已启动，排行榜数据为演示数据）。

## 仓库结构

| 路径 | 说明 |
| --- | --- |
| `packages/core` | `@chaizi/core`：类型、笔画键与答案匹配、指针命中检测、计分与星级、每日题哈希、成就定义 |
| `packages/data` | `@chaizi/data`：关卡、字形、字库元信息的 JSON 数据与加载入口 |
| `apps/web` | `@chaizi/web`：游戏前端（Vite + React），路由 `#/`、`#/levels`、`#/play/:id`、`#/daily`、`#/collection`、`#/achievements` |
| `apps/api` | `@chaizi/api`：排行榜服务，默认 `127.0.0.1:8686` |
| `tools` | 关卡生成与复核管线（Python），原始数据缓存于 `tools/.cache`（不入库，由 `fetch_data.sh` 下载） |
| `tests` | 端到端与视觉巡检脚本（puppeteer-core 驱动系统 Chrome），截图输出到 `tests/shots` |
| `docs/design.md` | 玩法数值、数据管线、API 契约、状态模型与后续路线 |

## 快速开始

```bash
./install.sh              # 检查 Node 24+，安装依赖，类型检查，单元测试，构建 Web 与 PWA
npm run dev:api           # 终端 1：API，http://127.0.0.1:8686
npm run dev               # 终端 2：Web 开发服，http://127.0.0.1:5280（/api 代理到 8686）
```

生产预览：`npm run build && npm run preview`（同样监听 5280，代理 `/api`）。

默认端口：Web 开发/预览 5280，排行榜 API 8686；可通过 `PORT`、`CHAIZI_DB` 与 Vite `--port` 覆盖。

## 功能一览

### 核心玩法强化
- 与单文件原型一致的牌面布局（A♥ 角标、9/10 列答案格、叉线空格），升级为 React 组件：`Tiles` 与 `Board`。
- 倒计时（剩余 20 秒变红并发出滴答声）、连击计分、过关结算（得分、用时、最高连击、1–3 星）。
- 三级提示：拼音 → 笔画高亮 → 直接选中；「重置」清空当前选择；故事关可「跳过」解锁下一关但不计星。
- 音效全部由 Web Audio 实时合成（选笔、选中、找到、答错、过关、失败、倒计时），震动可开关。
- 进度与设置写入 `localStorage`（键 `chaizi-game-v1`），刷新与离线不丢。
- PWA：`manifest.webmanifest` 与 Workbox Service Worker 预缓存全部静态资源，可安装、可离线打开。

### 关卡
- 第 1 章「怀旧老梗」：鸡你太美、奥利给、蓝瘦香菇、真香定律
- 第 2 章「互联网嘴替」：疯狂星期四、雨女无瓜、耗子尾汁、不讲武德
- 第 3 章「热梗速递」：尊嘟假嘟、泰裤辣、显眼包、绝绝子
- 加练池（仅进入每日一题题池与字库）：精神内耗、打工人、干饭人、破防了、我太难了、整活、内卷、躺平、家人们
- 关卡按顺序解锁；每关答案数 7–27，使用 9 列答案格；超过 27 个自动改为 10 列。

### 字库收集册与成就
- 字库收录全部 180 个可收集字符：常用字与部件（金边标记、稀有）两类；支持按全部 / 已收录 / 未收录 / 部件筛选；详情展示拼音、拆解来源、出现关卡、英文释义与收录日期。
- 12 项成就覆盖通关、星数、连击、收录量、每日连胜、零提示通关与累计找出数，结算时自动解锁并在过关面板提示。

### 每日一题与排行榜
- 每日题目由日期哈希决定（同一天所有玩家同题），本地 0 点刷新；展示今日最佳与连胜天数。
- 完成后自动向 `apps/api` 提交成绩并返回名次；排行榜支持查看当日前 20 名、高亮本人、刷新；离线提交失败会进入本地队列自动重试。
- 昵称可在每日页或过关面板修改（最多 12 字，默认「无名侠」）。

## API 摘要

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | `{"ok":true,"service":"chaizi-api"}` |
| GET | `/api/leaderboard?date=YYYY-MM-DD&limit=20&clientId=...` | 当日榜单与本人名次 |
| POST | `/api/leaderboard` | 提交成绩（`date, clientId, name?, score, found, total, timeMs, stars, comboMax?`），同日同设备只保留更优成绩 |

环境变量：`PORT`（默认 8686）、`HOST`（默认 127.0.0.1）、`CHAIZI_DB`（默认 `apps/api/data/leaderboard.db`）。校验规则与限流见 `docs/design.md`。前端通过 `VITE_API_BASE`（默认空，即同源 `/api`）指定 API 地址。

## 部署

- GitHub Pages：`.github/workflows/deploy.yml` 在推送到 `main` 时执行类型检查、37 项单元测试与 `npm run build`，将 `apps/web/dist` 发布到 Pages。线上地址 <https://connectedgraph.github.io/chaizi-game/>。
- Pages 为纯静态托管，排行榜 API 不在该站点运行：每日一题、字库、成就与关卡进度全部可用；排行榜区域显示不可用，提交的成绩进入本地队列，联网且接入 API 后自动补交。
- 启用在线排行榜：将 `apps/api` 部署到具备 HTTPS 的服务器，构建前端时设置 `VITE_API_BASE=https://your-api.example.com` 后重新发布即可。

## 测试

```bash
npm run typecheck         # 4 个 workspace 全部类型检查
npm test                  # core 6 项 + data 4 项 + api 27 项，共 37 项单元测试
# 端到端（需 API 与 preview 已启动）
npm run e2e               # 真实浏览器完成第 1 关、每日一题、排行榜、字库、成就、持久化、PWA
npm run tour              # 3 字 / 5 字关卡排版、锁定关卡重定向、375×667 小屏适配
npm run shots             # 重新生成 README 截图到 docs/screenshots（需 API 与 preview 已启动）
```

## 关卡数据与重新生成

```bash
bash tools/fetch_data.sh          # 下载四份原始数据到 tools/.cache（已存在则跳过）
python3 tools/contact_sheet.py    # 生成复核对照图到 tools/review/sheet-<短语>.png
python3 tools/emit_data.py        # 生成 packages/data/data/*.json
npm run build                     # 数据内联进前端产物
```

管线细节、相似度验证与横画规则见 `docs/design.md`。依赖：Python 3、Pillow、pypinyin。

## 数据来源与许可

| 数据 | 来源 | 许可 / 说明 |
| --- | --- | --- |
| 笔画轮廓、中线、拼音、部件拆分、英文释义 | [skishore/makemeahanzi](https://github.com/skishore/makemeahanzi)（`graphics.txt`、`dictionary.txt`） | 图形部分源自文鼎字体，Arphic Public License；词典部分源自 Unihan / CJKlib |
| IDS 序列 | [cjkvi/cjkvi-ids](https://github.com/cjkvi/cjkvi-ids)（`ids.txt`） | 基于 CHISE IDS Database，分发前自行核对 |
| IDS 备选序列与变体拆法 | [yi-bai/ids](https://github.com/yi-bai/ids)（`ids_lv1.txt`） | MIT，见 `packages/data/licenses/LICENSE-yi-bai-ids.txt` |

项目源代码以 MIT 许可发布，见 `LICENSE`。`packages/data/data` 中的字形轮廓、拼音、部件拆分与英文释义派生自上表上游数据，沿用其各自许可，许可原文见 `packages/data/licenses/`。

## 已知限制

- 答案仅覆盖 IDS 拆分树内、书写顺序连续的部件；交叠结构中不连续的子字形无法表达。
- 相似度验证为几何近似，边界个案依赖 `tools/build_data.py` 的 `BLOCK` 表人工否决。
- 排行榜为单机 SQLite 轻服务，无账号体系，防作弊仅做分数上界与字段校验。
- 进度保存在浏览器本地，不支持跨设备同步。
