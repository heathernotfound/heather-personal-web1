// ─────────────────────────────────────────────────────────────
//  Heather · Personal Pack —— 所有可调内容集中在这里
//  改文案、配色、尺寸、动画节奏都不需要动其他文件
// ─────────────────────────────────────────────────────────────

export const config = {
  // 品牌字：烟盒正面 / 背面 / 盒盖顶面 / 盒底都用它
  name: 'Heather',

  // ── 盒面文案 ──────────────────────────────────────────────
  // 目前是占位符，TODO: 换成你自己的句子
  copy: {
    // 正面（雪佛龙下方两行 + 底部小字）
    frontLine1: 'A LITTLE WORLD OF MY OWN',
    frontLine2: 'HEATHER · PERSONAL PACK',
    frontSmall: 'OPEN · DRAG · EXPLORE',

    // 背面
    backLine1: 'KEEP A LITTLE CURIOSITY',
    backLine2: 'TWENTY LITTLE STORIES INSIDE',
    backSmall: 'EST. 2026 · MADE WITH CARE',

    // 左右侧面（竖排文字：盒身 + 盒盖各一段）
    sideLeft: 'OPEN · DRAG · EXPLORE',
    sideLeftLid: 'EST. 2026',
    sideRight: 'TWENTY LITTLE STORIES',
    sideRightLid: 'HEATHER',

    // 盒盖顶面 / 盒底
    lidTopSub: 'PERSONAL PACK',
    bottomLine: 'EST. 2026',
  },

  // ── 配色 ──────────────────────────────────────────────────
  colors: {
    red: '#C8102E', // 经典万宝路红
    white: '#F7F4EE',
    ink: '#161412',
    cardboard: '#ECE4D6', // 切口 / 盒盖内衬的纸板色
    collar: '#F2EDE3', // 内衬框
    gold: '#C9A24B',
    foil: '#ECEAE5', // 锡纸
    paper: '#F6F1E7', // 纸筒 / 长卷的纸色
    paperInk: '#3a332d',
    paperSoft: '#7b6f62',
  },

  // ── 尺寸（1 单位 = 1cm，接近真实硬盒 55 × 88 × 23mm）──────
  dimensions: {
    width: 5.5,
    height: 8.8,
    depth: 2.3,
    radius: 0.05,
    lidHeight: 2.2, // 盒盖高（含顶板）
    wall: 0.07, // 盒盖板材厚度
    hingeGap: 0.01, // 盒盖与盒身之间的缝
  },

  // ── 开合动画 ──────────────────────────────────────────────
  animation: {
    openAngle: (112 * Math.PI) / 180, // 盒盖翻开角度
    openDuration: 0.95, // 秒
    closeDuration: 0.8,
    overshoot: 0.05, // 盒盖到位前的轻微过冲（约 2°）
    bundleRise: 0.42, // 打开时烟束上浮高度
    bundleDelay: 0.08, // 烟束比盒盖晚启动的进度比例
    bundleBack: 1.4, // 纸筒束上浮的回弹力度
  },

  // ── 长卷（纸筒展开后的竖幅挂轴）──────────────────────────
  spread: {
    width: 6.8, // 纸幅宽 = 纸筒长度
    length: 14.4, // 纸幅长（展开后竖直方向的长度）
    segments: 150, // 卷轴沿长度的分段数
    rollRadius: 0.375, // 卷起时的半径（= 纸筒半径）
    // 挂轴悬在烟盒右前方（镜头在右、挂轴在前，视差会让烟盒出现在画面左侧）；
    // focusX 是镜头注视点相对挂轴中心的偏移，让烟盒和挂轴一起入画；竖屏时收窄到只看挂轴
    stage: { x: 9.0, y: 0.25, z: 4.9, lean: -0.1, focusX: -1.9, focusXNarrow: -0.15, focusY: 0.15 },
  },

  // ── 抽筒 / 展开 / 收起动画（秒）──────────────────────────
  animationSpread: {
    extract: 0.9, // 纸筒飞到位
    unroll: 1.35, // 纸幅展开 + 折卡弹起
    fold: 0.45, // 折卡折回
    roll: 0.95, // 纸幅卷回纸筒
    return: 0.9, // 飞回盒中
    cameraFly: 0.95, // 镜头飞近 / 飞回
    popBack: 1.35, // 折卡弹起的回弹力度
  },

  // ── 留言板（便签存在服务器 server/data/guestbook.json）──────
  guestbook: {
    perPage: 4, // 纸幅上每页 2 列 × 2 行，共 4 张便签
    maxLength: 200, // 单张便签最多字数
    authorMax: 20, // 署名最多字数
    maxDoodleBytes: 300 * 1024, // 涂鸦 PNG 上限
    pickupLength: 6, // 悄悄话取件码长度
    mineKey: 'heather.guestbook.mine.v1', // 本机记住的悄悄话（只存 id 与取件码）
    tokenKey: 'heather.guestbook.token', // 主人模式 token（sessionStorage）
    doodleColors: [
      { name: '墨黑', color: '#2c2520' },
      { name: '藏蓝', color: '#2F3E5C' },
      { name: '红', color: '#C8102E' },
      { name: '青', color: '#2E6F6A' },
    ],
  },

  // ── 作品页（数据在 src/works.json）────────────────────────
  works: {
    perPage: 6, // 每页最多几个版块 / 几件作品（3 列 × 2 行）
    sectionColors: ['#C8102E', '#B9852B', '#2E6F6A', '#2F3E5C', '#3E6B4F', '#8A8378'],
    accent: '#C8102E', // 作品首页的主色（各版块用自己在 works.json 里的 accent）
  },

  // ── 爱好页（数据在 src/hobbies.json）──────────────────────
  hobbies: {
    perPage: 6, // 每页最多几个板块 / 几条内容（3 列 × 2 行）
    accent: '#B9852B', // 爱好首页的主色（各板块用自己在 hobbies.json 里的 accent）
    sectionColors: ['#7A4A2B', '#2F3E5C', '#3E6B4F', '#C8102E', '#B9852B', '#2E6F6A'],
    // 板块造型（kind）：决定条目长什么样、单位、表单和详情的文案
    kinds: {
      book: { label: '阅读', unit: '本', titleLabel: '书名', creatorLabel: '作者', bodyLabel: '读后感', addTab: '＋ 添加一本' },
      tape: { label: '观影', unit: '部', titleLabel: '片名', creatorLabel: '导演', bodyLabel: '观后感', addTab: '＋ 添加一部' },
      glass: { label: '饮酒', unit: '杯', titleLabel: '酒名', creatorLabel: '主调', bodyLabel: '饮后感', addTab: '＋ 添加一杯' },
    },
    glasses: [
      { id: 'rocks', label: '古典杯' },
      { id: 'highball', label: '高球杯' },
      { id: 'martini', label: '马天尼杯' },
      { id: 'wine', label: '葡萄酒杯' },
    ],
    tints: [
      { id: 'amber', label: '琥珀', color: '#D08A2E' },
      { id: 'pink', label: '粉', color: '#F2A9B8' },
      { id: 'clear', label: '清透', color: '#DCE8E4' },
      { id: 'red', label: '红', color: '#A8323E' },
      { id: 'green', label: '绿', color: '#B9D49A' },
      { id: 'cream', label: '奶白', color: '#F1E2C4' },
    ],
  },

  // ── 生活页（数据在 src/life.json，一面条目墙，不分板块）──────
  life: {
    perPage: 6, // 每页最多几条（3 列 × 2 行）
    accent: '#2E6F6A',
    // 每条可选造型（shape）：拍立得 / 撕页日历 / 票根
    shapes: {
      polaroid: { label: '拍立得', addTab: '＋ 添加一条' },
      calendar: { label: '日历页', addTab: '＋ 添加一条' },
      ticket: { label: '票根', addTab: '＋ 添加一条' },
    },
  },

  // ── 页面文字 ──────────────────────────────────────────────
  ui: {
    brandSub: 'PERSONAL PACK · VOL. 01',
    hintClosed: '点击烟盒打开 · 拖拽旋转',
    hintOpen: '点击纸筒展开 · 拖拽旋转',
    hintHoverTube: '展开「{name}」',
    hintSpread: '点击纸面卷回去 · 可拖拽换个角度',
    rollBtn: '卷起纸卷',
    // 作品页 / 爱好页的小纸条
    tabBack: '← 全部版块',
    tabAddWork: '＋ 添加作品',
    tabEditSection: '✎ 编辑版块',
    tabAddSection: '＋ 添加版块',
    tabAddHobbySection: '＋ 添加版块',
    tabAddLife: '＋ 添加一条',
    tabPrev: '‹ 上一页',
    tabNext: '下一页 ›',
    // 留言板
    gbWrite: '✎ 写一张便签',
    gbMine: '我的悄悄话',
    gbOwner: '主人',
    gbExit: '退出',
    gbNoteInput: '↓ 在这里写便签 ↓',
    gbEmpty: '还没有便签，来贴第一张吧',
    gbOffline: '留言板暂时连不上服务器',
    editBadge: '编辑模式 · 保存会写入 src/works.json · hobbies.json · life.json',
  },
};
