// ─────────────────────────────────────────────────────────────
//  guestbookSheet.js —— 留言板的 DOM 纸卡（复用 sheet.js 外壳）
//   · 写便签：文字 + 署名 + 公开/悄悄话 + 画板（签名 / 涂鸦）
//   · 悄悄话：取件码结果卡、我的悄悄话（输入取件码 / 本机记住的）
//   · 主人：口令登录 / 退出；便签详情（含涂鸦大图、设为公开、删除）
// ─────────────────────────────────────────────────────────────
import { config } from './config.js';
import { createSheetShell, el } from './sheet.js';
import { createDoodlePad } from './doodlePad.js';

const ACCENT = config.guestbookAccent || '#2F3E5C';

function splitCode(code) {
  return [...String(code || '')].join(' ');
}

export function createGuestbookSheet({ guestbook } = {}) {
  const S = createSheetShell();
  const { card, open, close, isOpen, begin, toast, head, field, input, textarea, armConfirm } = S;
  const cfg = config.guestbook;
  const ui = config.ui;

  // ── 写一张便签 ──────────────────────────────────────────────
  function openCompose() {
    if (guestbook.isOffline() && guestbook.viewer() !== 'owner') {
      toast(ui.gbOffline);
      return;
    }
    begin('compose');
    head(ACCENT, '写一张便签');

    const form = el('form', 'wd-form gb-form');
    form.noValidate = true;

    const fText = textarea('', '写点什么吧…（最多 200 字，可以空一行分段）', 4);
    fText.maxLength = cfg.maxLength;
    const counter = el('span', 'gb-count', `0 / ${cfg.maxLength}`);
    const textWrap = field('便签内容 *', fText);
    textWrap.appendChild(counter);
    fText.addEventListener('input', () => {
      counter.textContent = `${fText.value.length} / ${cfg.maxLength}`;
    });

    const fAuthor = input('', '署名（可不填，默认「访客」）', cfg.authorMax);

    // 公开 / 悄悄话
    let isPublic = true;
    const seg = el('div', 'gb-seg');
    const bPub = el('button', 'gb-seg-btn', '公开');
    const bPriv = el('button', 'gb-seg-btn', '悄悄话 🙈');
    bPub.type = 'button';
    bPriv.type = 'button';
    const visHint = el('div', 'gb-vis-hint');
    const syncVis = () => {
      bPub.classList.toggle('is-on', isPublic);
      bPriv.classList.toggle('is-on', !isPublic);
      visHint.textContent = isPublic
        ? '公开：贴上去以后，所有打开留言板的人都能看到这张便签。'
        : '悄悄话：只有你和站主能看到。提交后会给你一个 6 位取件码，换设备也能凭它回看。';
    };
    bPub.addEventListener('click', () => {
      isPublic = true;
      syncVis();
    });
    bPriv.addEventListener('click', () => {
      isPublic = false;
      syncVis();
    });
    syncVis();
    seg.append(bPub, bPriv);
    const visWrap = field('谁能看到', seg);
    visWrap.appendChild(visHint);

    // 画板
    const pad = createDoodlePad();
    const padWrap = el('div', 'wd-field gb-doodle-field');
    padWrap.appendChild(el('span', 'wd-field-label', '画个签名 / 涂鸦（可选）'));
    padWrap.appendChild(pad.el);
    padWrap.appendChild(el('span', 'wd-hint', '用鼠标或手指直接画；贴上去以后字和画会一起印在立体便签上，不能再改'));

    const err = el('div', 'wd-error');
    err.setAttribute('role', 'alert');

    const actions = el('div', 'wd-actions');
    const cancel = el('button', 'wd-btn wd-btn-ghost', '取消');
    cancel.type = 'button';
    cancel.addEventListener('click', () => {
      pad.destroy();
      close();
    });
    const save = el('button', 'wd-btn wd-btn-primary', '贴上去');
    save.type = 'submit';
    actions.append(cancel, save);

    form.append(textWrap, field('署名', fAuthor), visWrap, padWrap, err, actions);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const text = fText.value.trim();
      if (!text) {
        err.textContent = '便签内容不能为空';
        fText.focus();
        return;
      }
      if ([...text].length > cfg.maxLength) {
        err.textContent = `便签最多 ${cfg.maxLength} 个字`;
        fText.focus();
        return;
      }
      const doodle = pad.isEmpty() ? '' : pad.toDataURL();
      if (doodle && (doodle.length - 22) * 0.75 > cfg.maxDoodleBytes) {
        err.textContent = '涂鸦太大了，少画一点再贴';
        return;
      }
      save.disabled = true;
      cancel.disabled = true;
      save.textContent = '正在贴…';
      try {
        const res = await guestbook.submit({
          text,
          author: fAuthor.value.trim().slice(0, cfg.authorMax),
          isPublic,
          doodle,
        });
        pad.destroy();
        if (res.pickup) {
          openPickupResult({ pickup: res.pickup });
        } else {
          close();
          toast(isPublic ? '便签已贴上去' : '悄悄话已贴好');
        }
      } catch (ex) {
        err.textContent = (ex && ex.message) || '贴上去失败了';
        save.disabled = false;
        cancel.disabled = false;
        save.textContent = '贴上去';
      }
    });

    card.appendChild(form);
    open();
    setTimeout(() => fText.focus({ preventScroll: true }), 80);
  }

  // ── 悄悄话取件码结果卡 ──────────────────────────────────────
  function openPickupResult({ pickup }) {
    begin('pickup');
    head(ACCENT, '悄悄话已贴好');
    const box = el('div', 'gb-pickup');
    box.appendChild(el('div', 'gb-pickup-label', '你的取件码'));
    const code = el('div', 'gb-code', splitCode(pickup));
    code.setAttribute('aria-label', `取件码 ${pickup}`);
    box.appendChild(code);
    box.appendChild(
      el(
        'p',
        'gb-tip',
        '当前这台设备已经记住这张悄悄话，下次点留言板上的「我的悄悄话」就能直接看到；换设备或清过浏览器，就凭这个 6 位取件码回看。'
      )
    );
    box.appendChild(el('p', 'gb-tip gb-tip-soft', '除了留悄悄话的你和站主，别人看不到这张便签，取件码也只显示这一次。'));
    card.appendChild(box);

    const foot = el('div', 'wd-foot');
    const copy = el('button', 'wd-btn wd-btn-ghost', '复制取件码');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pickup);
        toast('取件码已复制');
      } catch {
        // 旧浏览器 / 非安全上下文：手动选中
        const range = document.createRange();
        range.selectNodeContents(code);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        toast('已选中取件码，按 Ctrl+C 复制');
      }
    });
    const ok = el('button', 'wd-btn wd-btn-primary', '知道了');
    ok.type = 'button';
    ok.addEventListener('click', close);
    foot.append(copy, ok);
    card.appendChild(foot);
    open();
  }

  // ── 我的悄悄话 ──────────────────────────────────────────────
  function openMine() {
    begin('mine');
    head(ACCENT, '我的悄悄话');

    const form = el('form', 'wd-form gb-form');
    form.noValidate = true;
    const fCode = input('', '输入 6 位取件码，如 7K3M9P', 12);
    fCode.classList.add('gb-code-input');
    fCode.autocapitalize = 'characters';
    fCode.addEventListener('input', () => {
      fCode.value = fCode.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, cfg.pickupLength);
    });
    const err = el('div', 'wd-error');
    err.setAttribute('role', 'alert');
    const actions = el('div', 'wd-actions');
    const cancel = el('button', 'wd-btn wd-btn-ghost', '取消');
    cancel.type = 'button';
    cancel.addEventListener('click', close);
    const go = el('button', 'wd-btn wd-btn-primary', '查看');
    go.type = 'submit';
    actions.append(cancel, go);
    form.append(field('6 位取件码', fCode), err, actions);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const code = fCode.value.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
      if (code.length !== cfg.pickupLength) {
        err.textContent = `取件码是 ${cfg.pickupLength} 位字母数字`;
        fCode.focus();
        return;
      }
      go.disabled = true;
      cancel.disabled = true;
      go.textContent = '查找中…';
      try {
        const notes = await guestbook.lookup({ code });
        close();
        toast(`已取回 ${notes.length} 张悄悄话`);
      } catch (ex) {
        err.textContent = (ex && ex.message) || '没有找到';
        go.disabled = false;
        cancel.disabled = false;
        go.textContent = '查看';
      }
    });
    card.appendChild(form);

    const records = guestbook.mineRecords();
    card.appendChild(el('h3', 'wd-subhead', '这台设备记住的悄悄话'));
    if (!records.length) {
      card.appendChild(el('p', 'gb-tip', '还没有。提交悄悄话后会自动记在这台设备上，也会给你 6 位取件码。'));
    } else {
      const list = el('div', 'gb-mine-list');
      for (const rec of records) {
        const b = el('button', 'gb-mine-item');
        b.type = 'button';
        const d = rec.createdAt ? new Date(rec.createdAt) : null;
        const dateStr = d ? `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}` : '';
        b.append(el('span', 'gb-mine-code', rec.pickup || '——'), el('span', 'gb-mine-date', dateStr), el('span', 'gb-mine-go', '取回 ›'));
        b.addEventListener('click', async () => {
          err.textContent = '';
          b.disabled = true;
          try {
            const notes = await guestbook.lookup({ ids: [rec.id] });
            if (notes.length) {
              close();
              toast(`已取回 ${notes.length} 张悄悄话`);
            } else {
              toast('这张悄悄话已经不在了');
            }
          } catch (ex) {
            err.textContent = (ex && ex.message) || '取回失败';
          } finally {
            b.disabled = false;
          }
        });
        list.appendChild(b);
      }
      card.appendChild(list);
    }
    open();
  }

  // ── 主人登录 / 退出 ─────────────────────────────────────────
  function openAdmin() {
    if (guestbook.viewer() === 'owner') {
      begin('owner');
      head(ACCENT, '主人模式');
      card.appendChild(el('p', 'gb-tip', '你正在主人模式：纸面上显示全部便签（含悄悄话和取件码）。点任意一张便签，可以把它设为公开、改回悄悄话或删除。'));
      const actions = el('div', 'wd-actions');
      const stay = el('button', 'wd-btn wd-btn-ghost', '继续看');
      stay.type = 'button';
      stay.addEventListener('click', close);
      const exit = el('button', 'wd-btn wd-btn-primary', '退出主人模式');
      exit.type = 'button';
      exit.addEventListener('click', async () => {
        exit.disabled = true;
        await guestbook.exitViewer();
        close();
        toast('已退出主人模式');
      });
      actions.append(stay, exit);
      card.appendChild(actions);
      open();
      return;
    }

    begin('admin');
    head(ACCENT, '站主入口');
    const form = el('form', 'wd-form gb-form');
    form.noValidate = true;
    const fPw = document.createElement('input');
    fPw.type = 'password';
    fPw.className = 'wd-input';
    fPw.placeholder = '输入主人口令';
    fPw.autocomplete = 'current-password';
    const err = el('div', 'wd-error');
    err.setAttribute('role', 'alert');
    const actions = el('div', 'wd-actions');
    const cancel = el('button', 'wd-btn wd-btn-ghost', '取消');
    cancel.type = 'button';
    cancel.addEventListener('click', close);
    const go = el('button', 'wd-btn wd-btn-primary', '进入主人模式');
    go.type = 'submit';
    actions.append(cancel, go);
    form.append(
      field('主人口令', fPw, '口令在项目的 server/data/admin-key.txt 里；启动 npm run dev 或 npm start 时终端也会显示'),
      err,
      actions
    );
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      const pw = fPw.value.trim();
      if (!pw) {
        err.textContent = '请输入口令';
        fPw.focus();
        return;
      }
      go.disabled = true;
      cancel.disabled = true;
      go.textContent = '验证中…';
      try {
        const n = await guestbook.loginAdmin(pw);
        close();
        toast(`主人模式 · 已看到全部 ${n} 张便签`);
      } catch (ex) {
        err.textContent = (ex && ex.message) || '口令不对';
        go.disabled = false;
        cancel.disabled = false;
        go.textContent = '进入主人模式';
        fPw.select();
      }
    });
    card.appendChild(form);
    open();
    setTimeout(() => fPw.focus({ preventScroll: true }), 80);
  }

  // ── 便签详情 ────────────────────────────────────────────────
  function openDetail(note) {
    const fresh = guestbook.findNote(note.id) || note;
    const isOwner = guestbook.viewer() === 'owner';
    const n = fresh;
    begin('detail');
    head(ACCENT, '留言板 · GUESTBOOK');

    const meta = el('div', 'wd-meta');
    const badge = el('span', n.isPublic !== false ? 'wd-tag' : 'wd-tag gb-tag-private', n.isPublic !== false ? '公开' : '悄悄话 🙈');
    meta.appendChild(badge);
    if (n.date) meta.appendChild(el('span', 'wd-date', n.date));
    meta.appendChild(el('span', 'wd-date', `— ${n.author || '访客'}`));
    card.appendChild(meta);

    card.appendChild(el('p', 'gb-note-text', n.text || ''));

    if (n.doodle && /^data:image\/png;base64,/.test(n.doodle)) {
      const fig = el('div', 'wd-media gb-doodle-frame');
      const img = document.createElement('img');
      img.className = 'wd-shot';
      img.alt = '便签上的签名 / 涂鸦';
      img.src = n.doodle;
      fig.appendChild(img);
      card.appendChild(fig);
    }

    if (n.isPublic === false) {
      const code = isOwner ? n.pickup || '' : guestbook.pickupFor(n.id);
      const tip = el('div', 'gb-code-hint');
      if (code) {
        tip.appendChild(el('span', 'gb-pickup-label', '取件码'));
        tip.appendChild(el('span', 'gb-code-small', splitCode(code)));
      }
      tip.appendChild(el('span', 'gb-tip', isOwner ? '悄悄话：只有留言人和站主能看到' : '悄悄话：只有写下它的你和站主能看到'));
      card.appendChild(tip);
    }

    if (isOwner) {
      const foot = el('div', 'wd-foot');
      const toggle = el('button', 'wd-btn wd-btn-primary', n.isPublic !== false ? '改回悄悄话' : '设为公开');
      toggle.type = 'button';
      toggle.addEventListener('click', async () => {
        toggle.disabled = true;
        try {
          const updated = await guestbook.setPublic(n.id, n.isPublic === false);
          toast(updated.isPublic ? '已设为公开，现在所有人都能看到' : '已改回悄悄话');
          openDetail(updated);
        } catch (ex) {
          toast('操作失败：' + ((ex && ex.message) || '未知错误'));
          toggle.disabled = false;
        }
      });
      const del = el('button', 'wd-btn wd-btn-ghost wd-btn-danger', '删除');
      del.type = 'button';
      del.addEventListener('click', () =>
        armConfirm(del, '删除', '再点一次：删除这张便签', async () => {
          await guestbook.removeNote(n.id);
          close();
          toast('便签已删除');
        })
      );
      foot.append(toggle, del);
      card.appendChild(foot);
    }
    open();
  }

  return { openCompose, openPickupResult, openMine, openAdmin, openDetail, close, isOpen, toast };
}
