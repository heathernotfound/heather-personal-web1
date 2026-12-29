# Heather · Personal Pack

Heather 的 3D 交互式个人主页：一只经典红万宝路风格的翻盖烟盒（品牌字换成 **Heather**），盒里装着 20 个卷起来的纸筒；点开纸筒，它会被抽出来展开成一幅竖长的「立体书」挂轴，折纸标题和内容卡片从纸面上弹起。

- **作品（红）**：一个小型作品集 —— 第一层是主版块（视频 / 图文 / 工具，可继续加）；点进版块是作品卡片；点卡片弹出详情纸卡，能翻看图集、播视频（B 站 / YouTube / 本地 mp4）、打开外部链接。本地开发时可在页面里直接增删改作品并写回 `src/works.json`。
- **爱好（金）**：同样是两层小站，首页是三个主板块（阅读 / 观影 / 饮酒，可继续加）；点进板块后每条内容按主题做成不同造型：阅读是**一本书**（书名印在封面上，点开看读后感）、观影是一盘**录音磁带**（片名印在标签上，点开看观后感）、饮酒是**一杯酒**（可选杯型和酒液颜色，点开看配方 + 做法 + 饮后感）。本地 `?edit=1` 时可在页面里增删改并写回 `src/hobbies.json`。
- **生活（青）**：一面「生活手帐」条目墙（不分板块），每条可选造型：**拍立得**（相纸 + 照片 + 标题）、**撕页日历**（大号日期数字 + 标题）、**票根**（编号 + 印章 + 标题）；不填照片的拍立得会自动画一张简笔风景。本地 `?edit=1` 时可在页面里添加 / 修改 / 删除并写回 `src/life.json`。
- **留言板（藏蓝）**：一面立体便签墙 —— 点「写一张便签」写文字、留署名，还能用画板画签名 / 小涂鸦；可以选择**公开**（谁都能看到）或**悄悄话**（只有留言人和站主能看到，提交后拿到 6 位取件码，凭码回看）。便签存在项目的轻量 Node 后端里（`server/data/guestbook.json`），站主点留言板角落的小锁输入主人口令，可以看到全部便签（含悄悄话）、设为公开或删除。
- 其余 16 个纸筒是「敬请期待」占位。

## 运行

```bash
npm install
npm run dev      # 开发：http://localhost:5173（自带作品 / 爱好 / 生活保存接口 + 留言板接口）
npm run build    # 打包到 dist/
npm start        # 生产：node server.js，http://localhost:4173（伺服 dist/ + 留言板接口）
```

需要 Node 18+。**编辑模式（`?edit=1`）只在本地 `npm run dev` 下存在**；留言板在 `npm run dev` 和 `npm start` 下都能用。

> 「作品 / 爱好 / 生活」的页面内编辑写回 `src/*.json`，只在本机 `npm run dev` 有效；「留言板」是唯一需要后端的部分——具体见下面「后端与部署」。如果把打包结果只丢到纯静态托管（GitHub Pages 之类），留言板会显示离线提示和 3 张示例便签，不能留言。

## 怎么玩

- **点击烟盒**：盒盖向后翻开（再点合上）
- **点击纸筒**：纸筒飞出、在烟盒右前方展开成竖幅挂轴
- **作品纸筒**：
  - 首页是版块折页（视频 / 图文 / 工具…），点一个进版块；版块里是作品卡片，点卡片弹出详情纸卡
  - 版块页左下「← 全部版块」返回；一页最多 6 个，超过出现「‹ 上一页 / 下一页 ›」
  - 详情纸卡：图集可点左右箭头 / 缩略图翻看；视频直接播；「打开链接 ↗」在新标签页打开外部链接
  - 点空白纸面、「卷起纸卷」或按 Esc 卷回；**Esc 逐层退**：先关纸卡 → 再回版块首页 → 再卷回纸筒
- **爱好纸筒**：
  - 首页是主板块折页（阅读 / 观影 / 饮酒…），折页上印着「02 本 / 02 部 / 02 杯」；点进去是条目：书、磁带、酒杯
  - 点书 / 磁带 / 酒杯弹出详情纸卡：读后感 / 观后感；酒杯的详情里还有「配方」清单和「做法」
  - 返回、翻页、Esc 分层与作品纸筒一样
- **生活纸筒**：
  - 打开就是一面条目墙：拍立得 / 日历页 / 票根混排，每页最多 6 条，超过出现翻页小纸条
  - 点任意一条弹出详情纸卡（造型标签、日期、地点、短句、照片、随笔）；Esc 逐层退出与前面一样
- **留言板纸筒**：
  - 纸面是一面便签墙（2 列 × 2 行，每页 4 张，超过出现翻页小纸条），便签带胶带和翘角，淡黄 / 粉 / 蓝 / 绿 / 蜜桃色随机
  - 下方操作条：**✎ 写一张便签**（文字 + 署名 + 公开/悄悄话 + 画板）、**我的悄悄话**、右下角小锁 **🔒 主人入口**
  - 写悄悄话提交后会弹出一个 **6 位取件码**（同时当前浏览器会自动记住）；之后在「我的悄悄话」里输入取件码、或直接点本机记住的列表，就能取回；取回后悄悄话会带红色「悄悄话」封蜡标出现在你自己的纸面上
  - 站主点 🔒 输入主人口令 → 主人模式：纸面上显示全部便签（含悄悄话和取件码）；点任意一张可「设为公开 / 改回悄悄话」或「删除」（两段式确认）；点操作条上的「退出主人模式」回到普通视角
  - 点任意一张便签可以打开详情纸卡看全文和涂鸦大图
- **其他纸筒**：再点纸面 / 点「卷起纸卷」/ 按 Esc 卷回
- **拖拽**旋转查看，滚轮 / 双指缩放；空格 / 回车开合烟盒

## 作品怎么加 / 改

### 方式一：页面内编辑（推荐，仅本地）

1. 在项目目录运行 `npm run dev`
2. 浏览器打开 **http://localhost:5173/?edit=1**（右上角出现「编辑模式」徽标）
3. 打开烟盒 → 点「作品」纸筒：
   - 首页多出「＋ 添加版块」；版块页多出「＋ 添加作品」「✎ 编辑版块」
   - 点作品卡片 → 详情纸卡里多出「编辑」「删除」
   - 表单里填好点保存，会由本地开发服务器写进 **`src/works.json`**，页面就地刷新，不会整页重载
4. 改完去掉地址里的 `?edit=1`（或点徽标上的「退出」）就是普通访客看到的浏览模式；`npm run build` 打包上线后所有访客都能看到

> 删除操作要连点两次确认。打包后的静态站点没有保存接口，也没有任何编辑入口。

### 图片和视频放哪里

- 把图片 / 视频文件放进 **`public/works/`** 文件夹，表单里填 `works/文件名`（例如 `works/my-video.mp4`、`works/cover.jpg`）；也可以直接填 `https://…` 的外链图片
- **视频**一栏支持：
  - B 站视频页完整链接（含 `BV…` 号，如 `https://www.bilibili.com/video/BV1xx411c7mD`）
  - YouTube 链接（`youtube.com/watch?v=…` 或 `youtu.be/…`）
  - 直接的视频文件地址（`.mp4` / `.webm` 结尾，含本地 `works/xxx.mp4`）
- 封面图会画在作品卡片上半部分（按 16:9 裁切）；不填封面会自动用版块颜色画占位图

### 方式二：直接改 `src/works.json`

```jsonc
{
  "sections": [
    {
      "id": "video",              // 版块唯一 id（英文小写）
      "label": "视频",            // 中文名（折页大标题下面那行，也用作纸幅大标题）
      "en": "VIDEO",              // 英文名（Grenze 哥特体大字）
      "accent": "#C8102E",        // 版块主色
      "desc": "剪过的一些片子",    // 一句简介
      "works": [
        {
          "id": "v1",             // 作品唯一 id
          "title": "作品标题",     // 必填
          "date": "2026.11",      // 可选
          "summary": "一句话介绍", // 显示在卡片上
          "tags": ["剪辑", "短片"],// 最多 6 个
          "cover": "works/cover.jpg",   // 封面图，可留空
          "body": "详情里的说明文字（可留空）",
          "link": "https://…",          // 「打开链接」按钮，仅 http(s)
          "images": ["works/a.jpg", "works/b.jpg"], // 多张可在详情里翻看
          "video": ""                   // 视频地址（填了视频时详情里优先显示视频）
        }
      ]
    }
  ]
}
```

加减版块 / 作品只动这里即可；页面内编辑写的也是这份文件。每页最多展示 6 个（3 列 × 2 行），超过自动分页。

## 爱好怎么加 / 改

和作品完全一样的用法：本地 `npm run dev` 后打开 **http://localhost:5173/?edit=1**，点「爱好」纸筒 → 首页多「＋ 添加版块」，板块页多「＋ 添加一本 / 一部 / 一杯」「✎ 编辑版块」，点书 / 磁带 / 酒杯的详情里有「编辑」「删除」。保存会写进 **`src/hobbies.json`**。

- 每个板块有一个**造型**（`kind`），决定板块里每条内容长什么样、表单有哪些字段：
  - `book`（书，单位「本」）：书名、作者、日期、评分、标签、一句话短评、**读后感**、封面图（可选，放到 `public/hobbies/`，填 `hobbies/文件名`）
  - `tape`（磁带，单位「部」）：片名、导演、日期、评分、标签、一句话短评、**观后感**
  - `glass`（酒杯，单位「杯」）：酒名、主调、日期、评分、标签、一句话短评、**杯型**（古典杯 / 高球杯 / 马天尼杯 / 葡萄酒杯）、**酒液颜色**（6 个预设色点）、**配方**（每行一种配料）、**做法**、**饮后感**
- 新增板块时可以选造型（以后想加「音乐」做成磁带、加「美食」做成书都可以）；已有板块换造型会改变里面条目的展示样式。
- 直接改 `src/hobbies.json` 也可以，字段同上：`sections[].kind` 是 `book / tape / glass`；`items[]` 的公共字段是 `id / title / creator / date / rating(0–5) / tags / summary / body / link`，酒杯另有 `recipe / method / glass(rocks|highball|martini|wine) / tint(#RRGGBB)`，书另有 `cover`。

## 生活怎么加 / 改

同样用 **http://localhost:5173/?edit=1**：点「生活」纸筒，板面上方多出「＋ 添加一条」，点任意一条的详情里有「编辑」「删除」。保存写进 **`src/life.json`**。

- 每条可选一种**造型**（`shape`），只是样子不同，文字内容通用：
  - `polaroid`（拍立得）：照片 + 白色相纸边 + 标题；照片放进 `public/life/`，表单填 `life/文件名`，不填会自动画简笔风景（日落 / 海边 / 夜晚）
  - `calendar`（日历页）：大号日期数字 + 月份，来自「日期」一栏（`2026.12.21` → 21 / DECEMBER）
  - `ticket`（票根）：主券写标题 / 日期 / 地点 / 短句，副券盖小印章和编号
- `src/life.json` 是平铺的 `{ "items": [...] }`，每条字段：`id / shape / title / date / place / tags[] / summary / body / image / link`。

## 后端与部署（留言板）

留言板是唯一不在前端打包里的部分。同一套接口逻辑（`server/guestbookCore.js`）配了三种存储，按部署方式选用：

| 运行方式 | 存储 | 说明 |
| --- | --- | --- |
| `npm run dev` / 不配数据库的 `npm start` | 本地文件 `server/data/guestbook.json` | 零配置；主人口令在 `server/data/admin-key.txt`（首次启动自动生成 8 位，终端也会打印） |
| **Cloudflare Pages**（推荐） | **Cloudflare D1**（SQLite） | 免费、不用另外注册数据库；Pages Function `functions/api/guestbook/[[path]].js` + 绑定名 `DB`；首次访问自动建表并放入 3 条示例公开便签 |
| Vercel（或配了 `DATABASE_URL` 的 `npm start`） | Postgres（Neon / Supabase 等） | Vercel Function `api/guestbook/[[...path]].js`；首次访问自动建表 + 示例便签 |

### 部署到 Cloudflare Pages + D1（推荐）

1. **推到 GitHub**（`.gitignore` 已排除 `node_modules/`、`dist/`、`server/data/`、`.env*`，本地便签数据和主人口令不会上传）：
   ```bash
   git init
   git add .
   git commit -m "Heather personal web"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
2. **建 D1 数据库**：Cloudflare 后台 → Storage & Databases（或 Workers & Pages 菜单里的 D1）→ **Create database**，名字例如 `heather-guestbook`。不用手动建表。
3. **建 Pages 项目**：Workers & Pages → Create → **Pages** → Connect to Git → 选仓库；构建配置：Framework preset 选 **Vite**（或手动填 Build command `npm run build`、Output directory `dist`）。先点一次 Deploy。
4. **绑定 D1**：进入刚建的 Pages 项目 → Settings → **Bindings**（旧版在 Settings → Functions → D1 database bindings）→ Add → 类型 D1 database，**Variable name 填 `DB`**（必须叫 `DB`），选 `heather-guestbook`；Production 和 Preview 都加。
5. **设主人口令**：Settings → **Variables and Secrets**（旧版叫 Environment variables）→ Add → 名字 `GUESTBOOK_ADMIN_KEY`，值是你自己的主人口令（建议 8 位以上字母数字，Production / Preview 都加）。
6. **开兼容标志**：Settings → **Functions → Compatibility flags** 里给 Production（和 Preview）加上 `nodejs_compat`（后端用到了 `node:crypto` / `node:buffer`；Compatibility date 保持默认或填较新日期即可）。
7. **重新部署**：Deployments → 最新一次部署右侧 `…` → **Retry deployment**（让第 4–6 步的绑定和标志生效）。
8. 打开 `https://<你的项目>.pages.dev/` → 点留言板，应该能看到 3 张示例便签（首次请求自动建表）；点 🔒 输入你的主人口令进入主人模式。想用自己的域名：Pages 项目 → **Custom domains** 添加域名（域名 DNS 托管在 Cloudflare 时会自动配好 HTTPS）。
9. 以后改内容：作品 / 爱好 / 生活在本地 `npm run dev` 的 `?edit=1` 里改 → 提交推送，Cloudflare 自动重新构建；留言板数据在 D1 里（Cloudflare 后台 → D1 → `heather-guestbook` → Console 可查看/改表）。

> 注意：`nodejs_compat` 没开时页面会显示“留言板暂时连不上服务器”（看 Pages 部署的 Functions 日志能看到 node:crypto 报错）；`DB` 没绑会提示“留言板还没有连上 D1 数据库”。
>
> 国内访问提醒：`*.pages.dev` 在大陆不太稳定/常打不开，绑自己的域名会好一些但仍看线路；主要给海外朋友或自己用比较合适。

### 备选：Vercel + Neon / Supabase

之前为 Vercel 准备的 `api/`、`vercel.json` 和 Postgres 存储都保留着，不影响 Cloudflare。想用 Vercel 时：建 Neon（复制 Pooled connection string）或 Supabase（Database → Connection string → URI）→ Vercel 导入 GitHub 仓库（Vite 自动识别）→ 环境变量填 `DATABASE_URL` + `GUESTBOOK_ADMIN_KEY` → Deploy 即可。`*.vercel.app` 国内同样基本打不开。

### 本机 / 普通 Node 服务器

- `npm run dev`：Vite 插件直接挂载留言板接口（文件存储），不用另开进程
- `npm run build && PORT=8080 npm start`：`server.js` 用 Node 内置 http 伺服 `dist/` + 同一套 `/api/guestbook*`；不配数据库就用 `server/data/` 文件，配了 `DATABASE_URL` 就用 Postgres。想用域名 + HTTPS 前面套 Nginx / Caddy
- **纯静态托管**（GitHub Pages 等，没有 `/api/guestbook`）：留言板自动进入离线状态，只展示 3 张示例便签，「写便签 / 我的悄悄话」不可用
- **主人口令**：本机文件模式在 `server/data/admin-key.txt`（首次生成，终端打印）；也可以用环境变量 `GUESTBOOK_ADMIN_KEY` 指定。在页面上点留言板的 🔒 输入它进入主人模式
- **隐私边界**：悄悄话在接口层面只有带取件码 / 本机记住的 id、或主人 token 才能取到；公开列表永远不返回悄悄话和取件码。不过数据库 / 文件里是明文保存的（你自己在 Cloudflare D1 控制台或打开文件也能看）。公开便签会直接展示，请勿填写敏感信息
- **防滥用**：单条便签 ≤ 200 字、署名 ≤ 20 字、涂鸦 PNG ≤ 300KB、最多 500 张；同一 IP 写便签 10 分钟最多 20 次、输取件码 10 分钟最多 30 次（Serverless 下按实例内存计数，是近似限流）；单次请求体上限 512KB
- **接口一览**：`GET /api/guestbook`（公开列表）、`POST /api/guestbook`（写便签）、`POST /api/guestbook/private`（按取件码 / id 取悄悄话）、`POST /api/guestbook/admin/login`（主人登录，返回 HMAC 签名 token，12 小时有效、多实例通用）、`GET /api/guestbook/admin/notes`、`PATCH /api/guestbook/notes/:id`、`DELETE /api/guestbook/notes/:id`
- **表结构**（自动创建）：`guestbook_notes(id text pk, text text, author text, date text, is_public boolean/int, doodle text, created_at bigint/int, pickup text unique)`

## 想改其他东西改哪里

| 想改什么 | 文件 |
| --- | --- |
| **作品内容与版块**（视频 / 图文 / 工具…） | `src/works.json`（或页面内编辑）；示例图片在 `public/works/` |
| **爱好内容与板块**（阅读 / 观影 / 饮酒…） | `src/hobbies.json`（或页面内编辑）；示例书封在 `public/hobbies/` |
| **生活内容**（拍立得 / 日历页 / 票根） | `src/life.json`（或页面内编辑）；示例照片在 `public/life/` |
| **留言板便签数据 / 主人口令 / 假数据** | 本机：`server/data/guestbook.json`、`server/data/admin-key.txt`；Cloudflare：D1 数据库（绑定 `DB`）里的 `guestbook_notes` 表 + 环境变量 `GUESTBOOK_ADMIN_KEY`；Vercel：Postgres 表 `guestbook_notes` + 环境变量 |
| 哪几个槽位放内容纸筒、离线示例便签 | `src/content.js` |
| 名字、盒面文案、配色、开合与展开动画节奏、留言板上限、各按钮文字、作品 / 爱好每页数量、杯型与酒色预设 | `src/config.js` |
| 烟盒版面、纸筒、长卷底图、各类卡片 / 书 / 磁带 / 酒杯 / 小纸条的画法 | `src/textures.js` |
| 烟盒尺寸、盒盖结构、内衬框、锡纸、纸筒排布 | `src/pack.js` |
| 纸幅展开数学（卷轴 → 摊平） | `src/ribbon.js` |
| 长卷版面积木、折卡弹起、内容缓存、封面异步贴图 | `src/spread.js` |
| 抽筒 → 展开 → 收起 → 飞回、作品 / 爱好页层级切换 | `src/director.js` |
| 相机机位、飞镜、自适应取景 | `src/camera.js` |
| 点击 / 悬停 / 键盘分发 | `src/interaction.js` |
| 留言板前端：状态、取件码、操作条、视图 | `src/guestbook.js` |
| 留言板纸卡：写便签、画板、取件码、主人模式、详情 | `src/guestbookSheet.js` + `src/doodlePad.js` |
| 留言板后端：存储、校验、限流、主人口令、接口 | `server/guestbookCore.js`（核心）+ `guestbookFileStore.js` / `guestbookPg.js`（Postgres）/ `guestbookD1.js`（Cloudflare D1）+ `server.js`（Node 入口）+ `functions/api/guestbook/[[path]].js`（Cloudflare Pages Function）+ `api/guestbook/[[...path]].js`（Vercel 函数） |
| 作品详情纸卡 / 表单 | `src/worksheet.js` |
| 爱好详情纸卡 / 表单（读后感、配方、杯型与酒色） | `src/hobbiesheet.js` |
| 生活详情纸卡 / 表单（拍立得 / 日历页 / 票根） | `src/lifesheet.js` |
| 生活数据读写、视图生成 | `src/life.js` + `src/lifeSchema.js` |
| 纸卡外壳 / 通用表单控件 / 图集媒体区 / 编辑徽标 | `src/sheet.js` |
| 作品数据读写、视频链接解析、视图生成 | `src/works.js` + `src/worksSchema.js` |
| 爱好数据读写、视图生成、造型元数据 | `src/hobbies.js` + `src/hobbiesSchema.js` |
| 通用文档仓库（保存 / 版本 / 编辑探测）与地址工具 | `src/store.js` + `src/media.js` |
| 灯光、背景、渲染循环、调试钩子 | `src/main.js` |
| 本地保存接口（仅 dev） | `vite.config.js` |
| 页面样式 | `src/style.css` |

所有贴图都是运行时用 Canvas 画的，没有图片素材（`public/works/` 里的示例封面是手写 SVG）；英文标题字体 `Grenze Gotisch` 通过 npm 本地打包（离线可用），中文用系统黑体。

## 调试 / 截图参数

- `?open=1` 以打开状态加载；`?still=1` 只渲染需要的帧（无头截图用）
- `?spread=works` 直接展开作品纸筒；可加 `&view=section:video`（或 `home`）、`&page=1`、`&work=v1`（直接弹出某件作品的详情纸卡）
- `?spread=hobbies` 直接展开爱好纸筒；可加 `&view=section:reading`（或 `film` / `drink` / `home`）、`&page=1`、`&entry=b1`（直接弹出某条内容的详情纸卡）
- `?spread=life` 直接展开生活纸筒（可加 `&page=1`、`&moment=l1` 直接弹出某条详情）；`?spread=guestbook` 直接展开留言板（可加 `&page=1`）；`?spread=reserved` 直接展开占位纸筒；`&u=0.45&v=0.3` 停在半展开 / 半弹起状态
- `?edit=1` 编辑模式（仅 dev）；`?az=24&pol=77&dist=20.5` 首页机位；`?saz=20&spol=64&sdist=` 立体书机位
- 控制台：`__pack.openTube('works')`、`__pack.section('video')`、`__pack.worksBack()`、`__pack.worksPage(1)`、`__pack.openWork('v1')`、`__pack.entry('b1')`、`__pack.moment('l1')`、`__pack.note('seed1')`、`__pack.guestbook`、`__pack.snapSpread('hobbies', { view: { kind: 'section', sid: 'reading' } })`、`__pack.view(az, pol, dist)`、`__pack.stageView(az, pol, dist)`、`__pack.hobbiesState`、`__pack.lifeState`

## 目录

```
index.html
vite.config.js            构建配置 + dev 下的 /api/works、/api/hobbies、/api/life 保存接口 + /api/guestbook 留言板接口
vercel.json               Vercel 构建配置（Vite → dist；用 Cloudflare 时可以忽略）
server.js                 普通 Node 生产入口：伺服 dist/ + 留言板接口（npm start；配了 DATABASE_URL 自动用 Postgres）
functions/api/guestbook/[[path]].js  Cloudflare Pages Function：/api/guestbook*（D1 存储，需 nodejs_compat）
api/guestbook/[[...path]].js  Vercel Serverless Function：/api/guestbook*（Postgres 存储，备选）
server/
  guestbookCore.js        留言板后端核心：校验、限流、主人口令、签名 token、接口路由（存储无关）
  guestbookFileStore.js   文件存储 + 本机主人口令文件（本地 dev / 单机 npm start）
  guestbookPg.js          Postgres 存储（Vercel / Neon / Supabase，自动建表 + 示例便签）
  guestbookD1.js          Cloudflare D1 存储（SQLite，自动建表 + 示例便签）
  data/                   本机运行时数据：guestbook.json（便签）、admin-key.txt（主人口令）——不提交 Git
public/works/             作品图片 / 封面 / 视频（示例为 SVG）
public/hobbies/           爱好图片（示例书封 SVG）
public/life/              生活照片（示例 SVG）
src/
  main.js                 场景、灯光、渲染循环、UI 状态、调试钩子
  config.js               所有可调参数与界面文字
  content.js              非小站纸筒的内容与槽位分配
  works.json              作品数据：版块 + 作品
  worksSchema.js          works.json 的校验与规范化（前后端共用）
  works.js                作品数据仓库、视频链接解析、版块/翻页视图生成
  worksheet.js            作品详情纸卡、添加/编辑表单
  hobbies.json            爱好数据：板块 + 条目（书 / 磁带 / 酒杯）
  hobbiesSchema.js        hobbies.json 的校验与规范化（前后端共用）
  hobbies.js              爱好数据仓库、板块/翻页视图生成
  hobbiesheet.js          爱好详情纸卡（读后感 / 配方）、条目与板块表单
  life.json               生活数据：条目墙（拍立得 / 日历页 / 票根）
  lifeSchema.js           life.json 的校验与规范化（前后端共用）
  life.js                 生活数据仓库、视图生成
  lifesheet.js            生活详情纸卡、添加 / 编辑表单
  guestbook.js            留言板前端：接口客户端、浏览者状态（公开 / 我的悄悄话 / 主人）、操作条、视图生成
  guestbookSheet.js       留言板纸卡：写便签、取件码结果、我的悄悄话、主人登录、便签详情
  doodlePad.js            签名 / 涂鸦画板（笔色、橡皮、撤销、清空、导出 PNG）
  sheet.js                DOM 纸卡外壳、通用表单控件、媒体区、编辑徽标、toast
  store.js                通用文档仓库：保存到本地接口、版本号、编辑模式探测
  media.js                地址工具：resolveAsset / safeMediaUrl / safeHref / loadImage
  textures.js             Canvas 贴图：烟盒 / 纸筒 / 长卷 / 卡片 / 版块折页 / 作品卡 / 书 / 磁带 / 酒杯 / 拍立得 / 日历 / 票根 / 便签 / 小纸条
  pack.js                 烟盒建模：盒身、中空盒盖、内衬框、锡纸、20 个纸筒
  ribbon.js               卷轴展开的纯数学（可在 Node 里单测）
  spread.js               立体书：版面规划、折卡弹起、卷轴与挂轴舞台、内容缓存
  director.js             流程状态机：开盒 / 抽筒 / 展开 / 小站页层级 / 收起 / 卷回
  camera.js               相机与 OrbitControls：首页机位、立体书机位、飞镜
  animate.js              盒盖开合动画
  interaction.js          点击 / 悬停 / 键盘分发
  guestbook.js            留言板：localStorage 读写 + 输入纸条
  style.css               页面样式
```
