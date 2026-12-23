import { $, $$, BUDGETED, CATS, DAYS_LEFT, LEFT, catKey, clamp, digits, icon, job, money, motion, onSettle, rollMoney, rowHtml, sleep, svg } from './lib.js';

const box = $('[data-sandbox]'), finger = $('[data-finger]'), amountEl = $('[data-sb-amount]'), save = $('[data-sb-save]');
const chips = $$('[data-sb-chips] .chip'), pad = $$('[data-sb-keys] button'), recent = $('[data-sb-recent]');
const leftEl = $('[data-sb-left]'), dailyEl = $('[data-sb-daily]');
const watch = $('[data-stopwatch]'), time = $('[data-sw-time]'), note = $('[data-sw-note]');
const symbolOf = b => b.dataset.key ?? b.textContent.trim();
for (const c of chips) if (!c.dataset.repeat) { c.style.setProperty('--c', CATS[c.dataset.cat].color); c.insertAdjacentHTML('afterbegin', icon(c.dataset.cat)); }
const START = BUDGETED.slice(-3).map(e => ({ cat: catKey(e.category), title: e.name, sub: `${e.category} · Today`, amount: e.amount }));
function addRow(row, fresh) {
    const li = document.createElement('li');
    li.innerHTML = rowHtml(row);
    if (fresh) li.className = 'is-new';
    recent.prepend(li);
    while (recent.children.length > 5) recent.lastElementChild.remove();
}

/* ───────── The watch around the phone: a hundred ticks are ten seconds ───────── */
const ring = [];
for (let i = 0; i < 100; i++) {
    const ten = i % 10 === 0;
    ring.push(svg('line', { y1: -(ten ? 352 : 364), y2: -376, class: ten ? 'is-ten' : '', transform: `rotate(${i * 3.6})` }, $('[data-watch-ticks]')));
    if (!ten) continue;
    const a = (i * 3.6 * Math.PI) / 180;
    svg('text', { x: Math.sin(a) * 334, y: -Math.cos(a) * 334 }, $('[data-watch-ticks]')).textContent = String(i / 10);
}
const hand = $('[data-watch-hand]');
let lit = 0;
function drawWatch(seconds) {
    time.textContent = seconds.toFixed(1);
    hand.setAttribute('transform', `rotate(${(seconds * 36).toFixed(2)})`);
    const upTo = Math.min(100, Math.floor(seconds * 10) + (seconds > 0 ? 1 : 0));
    if (upTo === lit) return;
    ring.forEach((t, i) => t.classList.toggle('is-on', i < upTo));
    lit = upTo;
}

const s = { amount: '', cat: null, desc: null, started: 0, left: LEFT, busy: false, saves: 0, demo: motion };
const value = () => Number(s.amount || 0);
function render(typed) {
    const [whole, frac] = s.amount.split('.');
    const text = s.amount ? digits(Number(whole)) + (frac === undefined ? '' : `.${frac}`) : '0';
    amountEl.innerHTML = typed && s.amount ? `${text.slice(0, -1)}<span class="is-typed">${text.at(-1)}</span>` : text;
    save.disabled = !(value() > 0 && s.cat);
    save.textContent = value() > 0 ? `Save ${money(value())}` : 'Save';
    for (const c of chips) if (!c.dataset.repeat) c.setAttribute('aria-pressed', String(c.dataset.cat === s.cat));
}
function reset() {
    Object.assign(s, { amount: '', cat: null, desc: null, started: 0, busy: false });
    box.classList.remove('is-saving');
    watch.classList.remove('is-running');
    render();
}
function startClock() {
    if (s.started) return;
    const mine = s.started = performance.now();
    watch.classList.add('is-running');
    job(t => {
        if (s.started !== mine || s.busy) return false;
        drawWatch(Math.max(0, t - mine) / 1000);
    });
}
function shake() {
    const line = amountEl.parentElement;
    line.classList.remove('is-shake');
    void line.offsetWidth;
    line.classList.add('is-shake');
}
function press(symbol) {
    if (s.busy) return;
    startClock();
    if (symbol === 'back') s.amount = s.amount.slice(0, -1);
    else if (symbol === '.') { if (!s.amount.includes('.')) s.amount = `${s.amount || '0'}.`; }
    else {
        const [whole, frac] = s.amount.split('.');
        if (frac?.length >= 2 || (frac === undefined && whole.length >= 6)) { shake(); return; }
        s.amount = s.amount === '0' ? symbol : s.amount + symbol;
    }
    s.desc = null;
    render(symbol !== 'back');
}
function pick(chip) {
    if (s.busy) return;
    startClock();
    if (chip.dataset.repeat) { s.amount = chip.dataset.repeat; s.desc = chip.dataset.desc; }
    s.cat = chip.dataset.cat;
    render(!!chip.dataset.repeat);
}
async function commit() {
    if (save.disabled || s.busy) return;
    s.busy = true;
    const mine = ++s.saves;
    const seconds = (performance.now() - s.started) / 1000, amount = value(), before = s.left;
    drawWatch(seconds);
    watch.classList.remove('is-running');
    note.innerHTML = s.demo
        ? `<span class="amt">${money(amount)}</span> logged in ${seconds.toFixed(1)} s. Tap a key and beat it.`
        : `You logged <span class="amt">${money(amount)}</span> in ${seconds.toFixed(1)} s. The clock restarts on your next tap.`;
    box.classList.add('is-saving');
    await sleep(motion ? 160 : 0);
    if (mine !== s.saves) return;
    addRow({ cat: s.cat, title: s.desc ?? CATS[s.cat].name, sub: `${CATS[s.cat].name} · Today`, amount }, true);
    s.left = Math.max(0, s.left - amount);
    rollMoney(leftEl, before, s.left, 900);
    rollMoney(dailyEl, Math.round(before / DAYS_LEFT), Math.round(s.left / DAYS_LEFT), 900);
    await sleep(motion ? 2300 : 700);
    if (mine === s.saves) reset();
}

/* ───────── The finger: plays until someone touches the keypad ───────── */
const hit = b => { b.classList.add('is-hit'); setTimeout(() => b.classList.remove('is-hit'), 130); };
let visible = false, playing = false;
const spot = { x: 0, y: 0 };
async function tapOn(target) {
    const r = target.getBoundingClientRect(), o = box.getBoundingClientRect();
    const to = { x: r.left - o.left + r.width * (0.4 + Math.random() * 0.2), y: r.top - o.top + r.height * (0.45 + Math.random() * 0.2) };
    const far = Math.hypot(to.x - spot.x, to.y - spot.y), ms = clamp(150 + far * 0.75, 170, 420);
    const via = `translate(${(spot.x + to.x) / 2 + far * 0.08}px, ${(spot.y + to.y) / 2 - far * 0.05}px)`;
    finger.animate({ transform: [`translate(${spot.x}px, ${spot.y}px)`, via, `translate(${to.x}px, ${to.y}px)`] }, { duration: ms, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' });
    Object.assign(spot, to);
    await sleep(ms);
    finger.animate({ scale: [1, 0.78, 1] }, { duration: 190, easing: 'ease-out' });
    await sleep(60);
    if (!s.demo) return false;
    hit(target);
    return true;
}
const RUNS = [['2', '4', '0', 'food'], ['repeat'], ['9', '0', 'transport'], ['4', '5', '0', 'fun']];
const targetOf = step => pad.find(b => symbolOf(b) === step) ?? chips.find(c => (step === 'repeat' ? c.dataset.repeat : !c.dataset.repeat && c.dataset.cat === step));
function rewind() {
    recent.replaceChildren();
    for (const row of START) addRow(row);
    rollMoney(leftEl, s.left, LEFT, 500);
    rollMoney(dailyEl, Math.round(s.left / DAYS_LEFT), Math.round(LEFT / DAYS_LEFT), 500);
    s.left = LEFT;
}
async function demo() {
    if (playing) return;
    playing = true;
    for (let i = 0; s.demo && visible; i = (i + 1) % RUNS.length) {
        if (i === 0) rewind();
        drawWatch(0);
        note.textContent = 'Starts on the first tap.';
        Object.assign(spot, { x: box.offsetWidth * 0.8, y: box.offsetHeight * 0.96 });
        finger.animate({ opacity: 1 }, { duration: 240, fill: 'forwards' });
        await sleep(500);
        for (const step of RUNS[i]) {
            const target = targetOf(step);
            if (!s.demo || !(await tapOn(target))) break;
            if (/^\d$/.test(step)) press(step); else pick(target);
        }
        if (!s.demo || !(await tapOn(save))) break;
        const saving = commit();
        finger.animate({ opacity: 0 }, { duration: 260, fill: 'forwards' });
        await saving;
        await sleep(700);
    }
    finger.animate({ opacity: 0 }, { duration: 160, fill: 'forwards' });
    playing = false;
}
/** The first real tap ends the show and starts from a clean keypad. */
function takeOver() {
    if (!s.demo) return;
    s.demo = false;
    amountEl.parentElement.setAttribute('aria-live', 'polite');
    s.saves++;
    reset();
    drawWatch(0);
}

box.addEventListener('pointerdown', takeOver);
$('[data-sb-keys]').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { takeOver(); press(symbolOf(b)); } });
$('[data-sb-chips]').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { takeOver(); pick(b); } });
save.addEventListener('click', commit);
onSettle(box, on => { visible = on; if (on && s.demo) demo(); }, { threshold: 0.45 });
addEventListener('keydown', e => {
    if (!visible || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input:not([type=range])')) return;
    if (e.key === 'Enter') {
        if (s.demo || save.disabled || e.target.closest?.('a, button')) return;
        e.preventDefault();
        commit();
        return;
    }
    const symbol = /^[0-9.]$/.test(e.key) ? e.key : e.key === 'Backspace' ? 'back' : null;
    if (!symbol) return;
    e.preventDefault();
    takeOver();
    press(symbol);
    hit(targetOf(symbol));
});
for (const row of START) addRow(row);
drawWatch(0);
render();
