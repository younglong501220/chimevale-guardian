// 手機虛擬搖桿與動作按鈕：把觸控轉成鍵盤事件送給遊戲，只在觸控裝置上出現。
// 左下角是搖桿（對應方向鍵／WASD），右下角是動作按鈕。

export interface PadKey {
  key: string;
  code: string;
}

export interface PadButton extends PadKey {
  label: string;
  /** 按鈕下方的小字，例如「衝刺」 */
  sub?: string;
  /** 主要按鈕會畫得比較大 */
  primary?: boolean;
  color?: string;
}

export interface PadConfig {
  joystick?: { up: PadKey; down: PadKey; left: PadKey; right: PadKey };
  buttons: PadButton[];
  /** 只在這個函式回傳 true 時顯示（例如遊戲進行中），每 0.25 秒檢查一次 */
  visibleWhen?: () => boolean;
  /** 離螢幕底部的距離（px）；也可給函式，例如避開底部導覽列 */
  bottomOffset?: number | (() => number);
}

const ARROWS = {
  up: { key: 'ArrowUp', code: 'ArrowUp' },
  down: { key: 'ArrowDown', code: 'ArrowDown' },
  left: { key: 'ArrowLeft', code: 'ArrowLeft' },
  right: { key: 'ArrowRight', code: 'ArrowRight' },
};

function send(type: 'keydown' | 'keyup', k: PadKey) {
  const ev = new KeyboardEvent(type, { key: k.key, code: k.code, bubbles: true, cancelable: true });
  (document.body || window).dispatchEvent(ev);
}

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
}

export function mountVirtualPad(cfg: PadConfig): () => void {
  if (!isTouchDevice() || typeof document === 'undefined') return () => {};
  const joy = cfg.joystick ?? ARROWS;
  const bottomOf = () => (typeof cfg.bottomOffset === 'function' ? cfg.bottomOffset() : cfg.bottomOffset ?? 16);

  const root = document.createElement('div');
  root.className = 'vpad-root';
  const style = document.createElement('style');
  style.textContent = `
    .vpad-root{position:fixed;inset:0;pointer-events:none;z-index:2147482000;-webkit-user-select:none;user-select:none;
      -webkit-touch-callout:none;font-family:system-ui,-apple-system,"Noto Sans TC",sans-serif}
    .vpad-root.vpad-hidden{display:none}
    .vpad-joy{position:absolute;left:max(16px,env(safe-area-inset-left));bottom:calc(var(--vpad-b,16px) + env(safe-area-inset-bottom));
      width:128px;height:128px;border-radius:50%;background:rgba(15,23,42,.35);border:2px solid rgba(255,255,255,.35);
      pointer-events:auto;touch-action:none}
    .vpad-knob{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;
      background:rgba(255,255,255,.55);box-shadow:0 2px 8px rgba(0,0,0,.35);transition:transform .05s}
    .vpad-btns{position:absolute;right:max(16px,env(safe-area-inset-right));bottom:calc(var(--vpad-b,16px) + env(safe-area-inset-bottom));
      display:flex;flex-wrap:wrap-reverse;justify-content:flex-end;align-items:flex-end;gap:10px;max-width:220px;pointer-events:none}
    .vpad-btn{pointer-events:auto;touch-action:none;width:60px;height:60px;border-radius:50%;border:2px solid rgba(255,255,255,.55);
      background:var(--c,rgba(30,41,59,.55));color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;
      font-weight:800;font-size:15px;line-height:1.05;box-shadow:0 3px 10px rgba(0,0,0,.35);padding:0}
    .vpad-btn small{font-size:10px;font-weight:600;opacity:.9;margin-top:2px}
    .vpad-btn.vpad-primary{width:76px;height:76px;font-size:18px}
    .vpad-btn.vpad-on{filter:brightness(1.45);transform:scale(.94)}
  `;

  // ---- 搖桿 ----
  const base = document.createElement('div');
  base.className = 'vpad-joy';
  base.setAttribute('aria-label', '移動搖桿');
  const knob = document.createElement('div');
  knob.className = 'vpad-knob';
  base.appendChild(knob);
  const held: Record<'up' | 'down' | 'left' | 'right', boolean> = { up: false, down: false, left: false, right: false };
  const setDir = (dir: keyof typeof held, on: boolean) => {
    if (held[dir] === on) return;
    held[dir] = on;
    send(on ? 'keydown' : 'keyup', joy[dir]);
  };
  let joyPointer: number | null = null;
  const updateJoy = (clientX: number, clientY: number) => {
    const r = base.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let dx = (clientX - cx) / (r.width / 2);
    let dy = (clientY - cy) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    knob.style.transform = `translate(${dx * 36}px, ${dy * 36}px)`;
    const T = 0.38;
    setDir('left', dx < -T);
    setDir('right', dx > T);
    setDir('up', dy < -T);
    setDir('down', dy > T);
  };
  const releaseJoy = () => {
    joyPointer = null;
    knob.style.transform = '';
    (Object.keys(held) as (keyof typeof held)[]).forEach((d) => setDir(d, false));
  };
  base.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    joyPointer = e.pointerId;
    base.setPointerCapture?.(e.pointerId);
    updateJoy(e.clientX, e.clientY);
  });
  base.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointer) return;
    e.preventDefault();
    updateJoy(e.clientX, e.clientY);
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) =>
    base.addEventListener(t, (e) => { if ((e as PointerEvent).pointerId === joyPointer) releaseJoy(); }),
  );

  // ---- 動作按鈕 ----
  const btnWrap = document.createElement('div');
  btnWrap.className = 'vpad-btns';
  const releaseAll: (() => void)[] = [releaseJoy];
  cfg.buttons.forEach((b) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'vpad-btn' + (b.primary ? ' vpad-primary' : '');
    if (b.color) el.style.setProperty('--c', b.color);
    el.innerHTML = `<span>${b.label}</span>${b.sub ? `<small>${b.sub}</small>` : ''}`;
    el.setAttribute('aria-label', b.sub ? `${b.label} ${b.sub}` : b.label);
    let down = false;
    const press = (e: Event) => {
      e.preventDefault();
      if (down) return;
      down = true;
      el.classList.add('vpad-on');
      send('keydown', b);
    };
    const release = () => {
      if (!down) return;
      down = false;
      el.classList.remove('vpad-on');
      send('keyup', b);
    };
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture?.(e.pointerId); press(e); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => el.addEventListener(t, release));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    releaseAll.push(release);
    btnWrap.appendChild(el);
  });

  root.append(base, btnWrap);
  const mount = () => { document.head.appendChild(style); document.body.appendChild(root); };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  // 依遊戲狀態顯示／隱藏；隱藏時放開所有按鍵，避免卡鍵
  const check = () => {
    root.style.setProperty('--vpad-b', `${Math.max(0, bottomOf())}px`);
    if (!cfg.visibleWhen) return;
    const show = !!cfg.visibleWhen();
    if (!show && !root.classList.contains('vpad-hidden')) releaseAll.forEach((f) => f());
    root.classList.toggle('vpad-hidden', !show);
  };
  check();
  const timer = window.setInterval(check, 250);
  const onBlur = () => releaseAll.forEach((f) => f());
  window.addEventListener('blur', onBlur);

  return () => {
    window.clearInterval(timer);
    window.removeEventListener('blur', onBlur);
    releaseAll.forEach((f) => f());
    root.remove();
    style.remove();
  };
}
