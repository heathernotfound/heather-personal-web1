// ─────────────────────────────────────────────────────────────
//  content.js —— 盒内纸筒的内容都在这里改
//
//  每个纸筒 = 一条 content：{ id, category, title, en, subtitle, blocks }
//  blocks 是纸幅上的“版面积木”：
//    { type: 'cards',  caption, items: [{ no, title, meta, text, tags }] }        → 一排 3 张立体卡片
//    { type: 'rows',   caption, items: [{ label, title, text }] }                 → 3 张横条纸签
//    { type: 'notes',  caption }                                                  → 留言板（数据来自 guestbook.js）
//    { type: 'notice', text }                                                     → 占位纸筒用
// ─────────────────────────────────────────────────────────────

// 分类：决定纸筒色带 / 螺旋顶圈 / 纸幅主色
export const CATEGORIES = {
  works: { key: 'works', label: '作品', en: 'WORKS', accent: '#C8102E' },
  hobbies: { key: 'hobbies', label: '爱好', en: 'HOBBIES', accent: '#B9852B' },
  life: { key: 'life', label: '生活', en: 'LIFE', accent: '#2E6F6A' },
  guestbook: { key: 'guestbook', label: '留言板', en: 'GUESTBOOK', accent: '#2F3E5C' },
  reserved: { key: 'reserved', label: '敬请期待', en: 'COMING SOON', accent: '#A99D8D' },
};

// 留言板示例便签：只在留言板接口连不上（纯静态托管等）时兜底显示
export const guestbookSamples = [
  { id: 'sample1', text: '这个烟盒也太酷了，根本舍不得关。', author: '第一位访客', date: '2026.12.28', isPublic: true, doodle: '' },
  { id: 'sample2', text: '祝你的小世界越装越满。', author: '路过的人', date: '2026.12.28', isPublic: true, doodle: '' },
  { id: 'sample3', text: '点开每一个纸筒都像拆礼物。', author: '匿名朋友', date: '2026.12.28', isPublic: true, doodle: '' },
];

// ── 首批 4 条内容（示例占位，TODO: 换成你的真实内容）──────────
export const tubeContents = [
  {
    // 「作品」纸筒是一个小站：内容全部来自 src/works.json（版块 + 作品），
    // 点进去可以按版块浏览，本地 ?edit=1 时还能在页面里添加 / 修改作品
    id: 'works',
    category: 'works',
    title: '作品',
    en: 'WORKS',
    worksHub: true,
  },
  {
    // 「爱好」纸筒也是一个小站：内容来自 src/hobbies.json（阅读 / 观影 / 饮酒 等板块 + 条目），
    // 本地 ?edit=1 时可以在页面里添加 / 修改；每个板块的条目按造型显示成书 / 磁带 / 酒杯
    id: 'hobbies',
    category: 'hobbies',
    title: '爱好',
    en: 'HOBBIES',
    hobbiesHub: true,
  },
  {
    // 「生活」纸筒是一面条目墙：内容来自 src/life.json，不分板块；
    // 每条可选造型（拍立得 / 撕页日历 / 票根），本地 ?edit=1 时可以添加 / 修改
    id: 'life',
    category: 'life',
    title: '生活',
    en: 'LIFE',
    lifeHub: true,
  },
  {
    // 「留言板」纸筒：便签墙，数据来自服务器（server/guestbookCore.js → server/data/guestbook.json）
    // 公开便签谁都能看；悄悄话只有留言人（凭 6 位取件码）和站主（凭主人口令）能看到
    id: 'guestbook',
    category: 'guestbook',
    title: '留言板',
    en: 'GUESTBOOK',
    guestbookHub: true,
  },
];

// ── 占位纸筒（16 个）──────────────────────────────────────────
export const reservedContent = {
  id: 'reserved',
  category: 'reserved',
  title: '',
  en: 'COMING SOON',
  subtitle: 'STILL ON THE WAY · 这个纸筒还在路上',
  ornament: 'MORE TO COME · 之后见',
  blocks: [{ type: 'notice', text: '这里以后会装新的内容，先留个空位。' }],
};

// ── 盒内 20 个槽位：7 + 6 + 7 三排错位 ────────────────────────
// filled 指明前排（z 最大、最靠近观众）哪几个位置放 tubeContents，按顺序一一对应
export const TUBE_ROWS = [
  { n: 7, z: 0.615, filled: [2, 3, 4, 5] },
  { n: 6, z: 0 },
  { n: 7, z: -0.615 },
];

export const TUBE_PITCH = 0.715;

// 返回 20 个槽位：{ index, x, z, content, filled }
export function assignTubes() {
  const slots = [];
  let k = 0;
  for (const row of TUBE_ROWS) {
    for (let i = 0; i < row.n; i++) {
      const filled = Array.isArray(row.filled) && row.filled.includes(i);
      slots.push({
        index: slots.length,
        x: (i - (row.n - 1) / 2) * TUBE_PITCH,
        z: row.z,
        filled,
        content: filled ? tubeContents[k++] : reservedContent,
      });
    }
  }
  return slots;
}
