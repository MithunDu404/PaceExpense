const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const svgNS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
    const node = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const easeOut = t => 1 - Math.pow(1 - t, 4);

const grouping = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const money = (n, sign = '') => `${sign}₹${grouping.format(Math.abs(n))}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();


/* Everything above the finale shows the sample month from the screenshots (16 Dec 2026), so every
   figure agrees; the finale and the footer ruler use the visitor's own date. */
const SAMPLE = { y: 2026, m: 11, n: 31, today: 16 };
const now = new Date();
const today = { y: now.getFullYear(), m: now.getMonth(), d: now.getDate(), n: daysIn(now.getFullYear(), now.getMonth()) };
for (const node of $$('[data-today-n]')) node.textContent = String(today.d);

/* ───────── Hero horizon: one tick per day of the month, the needle sweeps to day 16 ───────── */
const horizon = $('[data-horizon]');
const horizonState = { theta: 0.62, current: 1 };
function angleFor(day) {
    const { theta } = horizonState;
    return -theta + ((day - 1) / (SAMPLE.n - 1)) * 2 * theta;
}
function buildHorizon() {
    const box = horizon.getBoundingClientRect();
    const scale = Math.max(box.width / 2000, box.height / 640);
    const half = box.width / 2 / scale;
    horizonState.theta = Math.asin(clamp((half * 0.86) / 1060, 0.18, 0.64));
    const ticks = $('.horizon__ticks', horizon);
    ticks.replaceChildren();
    const fontSize = 11.5 / scale;
    for (let d = 1; d <= SAMPLE.n; d++) {
        const a = angleFor(d);
        const week = (d - 1) % 7 === 0;
        const len = week ? 46 : 24;
        const sin = Math.sin(a), cos = Math.cos(a);
        el('line', {
            x1: 1006 * sin, y1: -1006 * cos, x2: (1006 + len) * sin, y2: -(1006 + len) * cos,
            class: `${week ? 'is-week ' : ''}${d <= horizonState.current ? 'is-past' : ''}`, 'data-d': d,
        }, ticks);
        if (week || d === SAMPLE.n) {
            const r = 1006 + 46 + fontSize * 1.6;
            const t = el('text', {
                x: r * sin, y: -r * cos, 'text-anchor': 'middle',
                transform: `rotate(${(a * 180) / Math.PI} ${r * sin} ${-r * cos})`,
                'font-size': fontSize,
            }, ticks);
            t.textContent = String(d).padStart(2, '0');
        }
    }
    const label = $('.horizon__needle text', horizon) ?? el('text', { 'text-anchor': 'middle', class: 'horizon__label' }, $('.horizon__needle-arm', horizon));
    label.setAttribute('font-size', fontSize);
    label.setAttribute('y', -1112 - fontSize * 0.2);
    label.textContent = `TODAY ${SAMPLE.today}`;
    $('.horizon__needle line', horizon).setAttribute('y1', -960);
    setNeedle(horizonState.current);
    $('.hero__stage').style.setProperty('--rim', `${(140 * scale).toFixed(1)}px`);
}
function setNeedle(day) {
    horizonState.current = day;
    const deg = (angleFor(day) * 180) / Math.PI;
    $('.horizon__needle-arm', horizon).setAttribute('transform', `rotate(${deg})`);
    for (const line of $$('.horizon__ticks line', horizon)) line.classList.toggle('is-past', +line.dataset.d <= Math.floor(day));
}
function sweepNeedle() {
    if (reduced.matches) return setNeedle(SAMPLE.today);
    const start = performance.now(), dur = 1700, delay = 350;
    const tick = t => {
        const k = clamp((t - start - delay) / dur, 0, 1);
        setNeedle(1 + (SAMPLE.today - 1) * easeOut(k));
        if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}
buildHorizon();
sweepNeedle();

/* ───────── Inline dial inside the headline ───────── */
{
    const svg = $('[data-inline-dial] svg');
    const ticks = $('.inline-dial__ticks', svg);
    for (let i = 0; i < 13; i++) el('line', { x1: 8 + i * 8.66, x2: 8 + i * 8.66, y1: 38, y2: i % 4 === 0 ? 31 : 34 }, ticks);
    const steps = [0, 2, 3, 6, 7, 10, 11, 13, 15, 17, 18];
    let d = 'M8 34';
    steps.forEach((v, i) => {
        const x = 8 + i * 6.2, y = 34 - v * 1.25;
        d += ` L${x.toFixed(1)} ${(34 - (steps[i - 1] ?? 0) * 1.25).toFixed(1)} L${x.toFixed(1)} ${y.toFixed(1)}`;
    });
    $('.inline-dial__trace', svg).setAttribute('d', d);
    const needle = $('.inline-dial__needle', svg);
    const place = x => { needle.setAttribute('x1', x); needle.setAttribute('x2', x); };
    const endX = 8 + (steps.length - 1) * 6.2;
    if (reduced.matches) place(endX);
    else {
        const t0 = performance.now();
        const run = t => {
            const k = clamp((t - t0 - 900) / 1200, 0, 1);
            place(8 + (endX - 8) * easeOut(k));
            if (k < 1) requestAnimationFrame(run);
        };
        place(8);
        requestAnimationFrame(run);
    }
    const pill = $('[data-inline-dial]');
    pill.closest('h1').addEventListener('pointermove', e => {
        const r = pill.getBoundingClientRect();
        if (e.clientY < r.top - 40 || e.clientY > r.bottom + 40) return;
        place(clamp(((e.clientX - r.left) / r.width) * 120, 8, 112));
    });
}

/* ───────── Nav state and the gauge scene ─────────
   Parallax, the sunrise and the wall run on CSS scroll timelines. Here, positions are measured
   only when the page's size changes, so a scroll frame reads scrollY and nothing else. */
const nav = $('[data-nav]');
const dawn = $('.dawn');
const scene = $('[data-count-scene]');
for (const node of $$('[data-depth]')) node.style.setProperty('--d', node.dataset.depth);

const geo = { vh: innerHeight };
function measure() {
    const y = scrollY;
    const box = node => { const r = node.getBoundingClientRect(); return { top: r.top + y, h: r.height }; };
    geo.vh = innerHeight;
    geo.dawn = box(dawn);
    geo.scene = box(scene);
    frame();
}
let ticking = false;
function frame() {
    ticking = false;
    const y = scrollY;
    nav.classList.toggle('is-solid', y > 8 || nav.classList.contains('is-open'));
    const dawnTop = geo.dawn.top - y;
    nav.classList.toggle('is-dawn', dawnTop <= 64 && dawnTop + geo.dawn.h > 32);
    const top = geo.scene.top - y;
    if (top < geo.vh && top + geo.scene.h > 0) setGauge(clamp(-top / (geo.scene.h - geo.vh), 0, 1));
}
function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(frame);
}
addEventListener('scroll', onScroll, { passive: true });
let measureQueued = false;
new ResizeObserver(() => {
    if (measureQueued) return;
    measureQueued = true;
    requestAnimationFrame(() => { measureQueued = false; measure(); });
}).observe(document.body);

/* ───────── One number: budget, minus spent, over the days left, is today ───────── */
const BUDGET = 27500, SPENT = 13961, LEFT = BUDGET - SPENT, DAYS_LEFT = SAMPLE.n - SAMPLE.today + 1, TODAY = Math.round(LEFT / DAYS_LEFT);
const gaugeFigure = $('[data-count-figure]');
const gaugeState = {};
function setVar(prop, value) {
    if (gaugeState[prop] === value) return;
    gaugeState[prop] = value;
    scene.style.setProperty(prop, value);
}
{
    const fs = SPENT / BUDGET, slice = (1 - fs) / DAYS_LEFT;
    scene.style.setProperty('--fs', fs.toFixed(4));
    scene.style.setProperty('--slice', slice.toFixed(4));
    const g = $('[data-gauge-slices]');
    for (let k = 1; k < DAYS_LEFT; k++) {
        const a = Math.PI * (1 - (fs + k * slice));
        const c = Math.cos(a), sn = Math.sin(a);
        el('line', { x1: 168 * c, y1: -168 * sn, x2: 192 * c, y2: -192 * sn, style: `--i:${k - 1}` }, g);
    }
}
function setGauge(q) {
    const s1 = clamp((q - 0.1) / 0.26, 0, 1);
    const s2 = clamp((q - 0.4) / 0.2, 0, 1);
    const s3 = clamp((q - 0.64) / 0.2, 0, 1);
    setVar('--spent', ((SPENT / BUDGET) * s1).toFixed(4));
    setVar('--s2', s2.toFixed(3));
    setVar('--s3', s3.toFixed(3));
    const value = s3 > 0 ? LEFT - (LEFT - TODAY) * easeOut(s3) : BUDGET - SPENT * s1;
    const text = money(Math.round(value));
    if (gaugeFigure.textContent !== text) gaugeFigure.textContent = text;
    const stage = String(q < 0.1 ? 0 : q < 0.4 ? 1 : q < 0.64 ? 2 : 3);
    if (scene.dataset.stage !== stage) scene.dataset.stage = stage;
}
setGauge(0);
measure();

/* ───────── Section menu (phones and tablets) ───────── */
{
    const btn = $('[data-menu-btn]');
    const menu = $('[data-menu]');
    const setOpen = open => {
        menu.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
        nav.classList.toggle('is-open', open);
        frame();
    };
    btn.addEventListener('click', () => setOpen(menu.hidden));
    menu.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
    addEventListener('keydown', e => {
        if (e.key === 'Escape' && !menu.hidden) { setOpen(false); btn.focus(); }
    });
    addEventListener('pointerdown', e => { if (!menu.hidden && !nav.contains(e.target)) setOpen(false); });
}

/* ───────── Things that play once when they come into view ───────── */
const onSeen = new Map();
const seen = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) {
        e.target.classList.add('is-in');
        onSeen.get(e.target)?.();
        seen.unobserve(e.target);
    }
}, { rootMargin: '0px 0px -8% 0px' });
for (const node of $$('[data-split], .ruler')) seen.observe(node);

/* ───────── The dial: the sample December from the screenshots, drawn live ───────── */
const SPENT_BY_DAY = { 1: 956, 2: 20, 3: 358, 4: 947, 5: 931, 6: 456, 7: 329, 9: 1132, 10: 2007, 11: 240, 12: 2893, 13: 372, 14: 200, 15: 1579, 16: 1541 };
const cum = [0];
for (let d = 1; d <= SAMPLE.today; d++) cum[d] = cum[d - 1] + (SPENT_BY_DAY[d] ?? 0);
const dial = {
    budget: 27500,
    day: SAMPLE.today,
    x: d => (d / SAMPLE.n) * 1000,
    y(v) { return 300 - (v / this.budget) * 260; },
};
function renderDialPaths() {
    let d = `M0 ${dial.y(0)}`;
    for (let day = 1; day <= SAMPLE.today; day++) d += ` L${dial.x(day - 1)} ${dial.y(cum[day - 1])} L${dial.x(day - 1)} ${dial.y(cum[day])}`;
    d += ` L${dial.x(SAMPLE.today)} ${dial.y(cum[SAMPLE.today])}`;
    $('[data-dial-trace]').setAttribute('d', d);
    $('[data-dial-area]').setAttribute('d', `${d} L${dial.x(SAMPLE.today)} 300 L0 300 Z`);
    $('[data-dial-guide]').setAttribute('d', 'M0 300 L1000 40');
    const rate = cum[SAMPLE.today] / SAMPLE.today;
    const cap = dial.budget * 1.12;
    const endDay = Math.min(SAMPLE.n, cap / rate);
    $('[data-dial-ghost]').setAttribute('d', `${d} L${dial.x(endDay)} ${dial.y(rate * endDay)}`);
}
function renderDialTicks() {
    const g = $('[data-dial-ticks]');
    const labelBox = $('[data-dial-labels]');
    g.replaceChildren();
    labelBox.replaceChildren();
    for (let d = 1; d <= SAMPLE.n; d++) {
        const week = (d - 1) % 7 === 0;
        el('line', { x1: dial.x(d - 0.5), x2: dial.x(d - 0.5), y1: 300, y2: week ? 270 : 286, class: `${week ? 'is-week' : ''} ${d <= dial.day ? 'is-past' : ''}` }, g);
        if (week) {
            const s = document.createElement('span');
            s.style.left = `${((d - 0.5) / SAMPLE.n) * 100}%`;
            s.textContent = String(d).padStart(2, '0');
            labelBox.appendChild(s);
        }
    }
}
function renderDialReadout() {
    const { day, budget } = dial;
    const date = new Date(SAMPLE.y, SAMPLE.m, day);
    const known = Math.min(day, SAMPLE.today);
    const spent = cum[known];
    const pace = Math.round((budget * day) / SAMPLE.n);
    const diff = pace - spent;
    $('[data-dial-date]').textContent = `${DAYS[date.getDay()]} ${day} ${MONTHS[SAMPLE.m]} · DAY ${day}/${SAMPLE.n}${day > SAMPLE.today ? ' · NO ENTRIES YET' : day === SAMPLE.today ? ' · TODAY' : ''}`.toUpperCase();
    $('[data-dial-spent]').textContent = money(spent);
    $('[data-dial-pace]').textContent = money(pace);
    const verdict = $('[data-dial-verdict]');
    verdict.classList.toggle('is-over', diff < 0);
    const when = day > SAMPLE.today ? ` by the ${day}${['st', 'nd', 'rd'][((day + 90) % 100 - 10) % 10 - 1] ?? 'th'}, if nothing else is spent` : '';
    verdict.innerHTML = `<span class="mark"></span><span class="amt">${money(Math.abs(diff))}</span> ${diff < 0 ? 'over pace' : 'under pace'}${when}`;
    $('[data-dial-needle]').style.setProperty('--k', (day / SAMPLE.n).toFixed(4));
    $$('[data-dial-ticks] line').forEach((line, i) => line.classList.toggle('is-past', i + 1 <= day));
    revealTo(dial.x(Math.min(day, SAMPLE.today)));
}
const dialClip = $('[data-dial-clip]');
let clipX = 1000, clipRaf = 0;
function revealTo(x, instant = false) {
    cancelAnimationFrame(clipRaf);
    if (instant || reduced.matches) { clipX = x; dialClip.setAttribute('width', x); return; }
    const from = clipX, t0 = performance.now();
    const step = t => {
        const k = clamp((t - t0) / 320, 0, 1);
        clipX = from + (x - from) * easeOut(k);
        dialClip.setAttribute('width', clipX.toFixed(1));
        if (k < 1) clipRaf = requestAnimationFrame(step);
    };
    clipRaf = requestAnimationFrame(step);
}
function setFill(input) {
    input.style.setProperty('--fill', `${((input.value - input.min) / (input.max - input.min)) * 100}%`);
}
{
    const range = $('[data-dial-range]');
    const needle = $('[data-dial-needle]');
    const plot = $('.dial__plot');
    const dialBox = $('[data-dial]');
    const setDay = day => {
        if (day === dial.day) return;
        dial.day = day;
        range.value = String(day);
        dialBox.classList.add('is-touched');
        renderDialReadout();
    };
    range.addEventListener('input', () => setDay(+range.value));
    const dayAt = x => {
        const r = plot.getBoundingClientRect();
        return clamp(Math.round(((x - r.left) / r.width) * SAMPLE.n), 1, SAMPLE.n);
    };
    let drag = null;
    plot.addEventListener('pointerdown', e => {
        drag = { id: e.pointerId, x: e.clientX, live: e.pointerType === 'mouse' };
        if (drag.live) {
            plot.setPointerCapture(e.pointerId);
            needle.classList.add('is-dragging');
            setDay(dayAt(e.clientX));
        }
    });
    plot.addEventListener('pointermove', e => {
        if (!drag || e.pointerId !== drag.id) return;
        if (!drag.live && Math.abs(e.clientX - drag.x) > 6) {
            drag.live = true;
            plot.setPointerCapture(e.pointerId);
            needle.classList.add('is-dragging');
        }
        if (drag.live) setDay(dayAt(e.clientX));
    });
    const end = e => {
        if (!drag || e.pointerId !== drag.id) return;
        if (e.type === 'pointerup') setDay(dayAt(e.clientX));
        drag = null;
        needle.classList.remove('is-dragging');
    };
    plot.addEventListener('pointerup', end);
    plot.addEventListener('pointercancel', () => { drag = null; needle.classList.remove('is-dragging'); });
    const budget = $('[data-budget-range]');
    budget.addEventListener('input', () => {
        dial.budget = +budget.value;
        $('[data-budget-out]').textContent = money(dial.budget);
        setFill(budget);
        renderDialPaths();
        renderDialReadout();
    });
    setFill(budget);
    renderDialPaths();
    renderDialTicks();
    renderDialReadout();
    revealTo(0, true);
    onSeen.set(dialBox, () => revealTo(dial.x(SAMPLE.today)));
    seen.observe(dialBox);
}

/* ───────── Logging sandbox ───────── */
const ICONS = {
    food: '<path d="M7 3v8a3 3 0 0 0 3 3v7M10 3v6M4 3v6a3 3 0 0 0 3 3M17 21V3a4 4 0 0 0-4 4v6h4"/>',
    transport: '<path d="M5 17h14M6 17l1.5-6h9L18 17M8 11l1-4h6l1 4"/><circle cx="8" cy="17" r="2"/><circle cx="16" cy="17" r="2"/>',
    fun: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M3 8l3-5h3L6 8M10 8l3-5h3l-3 5M17 8l3-5"/>',
    bills: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
    shop: '<path d="M5 7h14l-1 14H6L5 7Z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
    salary: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4M18 10v4"/>',
};
const CATS = {
    food: { name: 'Food & Dining', color: 'var(--cat-food)' },
    transport: { name: 'Transport', color: 'var(--cat-transport)' },
    fun: { name: 'Entertainment', color: 'var(--cat-fun)' },
    bills: { name: 'Bills & Utilities', color: 'var(--cat-bills)' },
    shop: { name: 'Shopping', color: 'var(--cat-shop)' },
    salary: { name: 'Salary', color: 'var(--cat-salary)' },
};
for (const g of $$('.glyph[data-icon]')) {
    g.innerHTML = ICONS[g.dataset.icon];
    g.style.setProperty('--c', CATS[g.dataset.icon].color);
}
function rowHtml({ cat, title, sub, amount, income = false }) {
    return `<span class="cat-mark" style="--c:${CATS[cat].color}"><svg viewBox="0 0 24 24">${ICONS[cat]}</svg></span>`
        + `<span class="row__t"><b>${title}</b><small>${sub}</small></span>`
        + `<span class="amt row__a${income ? ' pos' : ''}">${money(amount, income ? '+' : '−')}</span>`;
}
function rollTo(node, from, to, dur = 700) {
    if (reduced.matches || from === to) { node.textContent = money(to); return; }
    const t0 = performance.now();
    const step = t => {
        const k = clamp((t - t0) / dur, 0, 1);
        node.textContent = money(Math.round(from + (to - from) * easeOut(k)));
        if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}
{
    const box = $('[data-sandbox]');
    const amountEl = $('[data-sb-amount]');
    const save = $('[data-sb-save]');
    const chips = $$('[data-sb-chips] .chip:not(.chip--repeat)');
    const recent = $('[data-sb-recent]');
    const leftEl = $('[data-sb-left]');
    const dailyEl = $('[data-sb-daily]');
    const sw = $('[data-stopwatch]');
    const swTime = $('[data-sw-time]');
    const swNote = $('[data-sw-note]');
    $('[data-sb-day]').textContent = `${DAYS[new Date(SAMPLE.y, SAMPLE.m, SAMPLE.today).getDay()]} ${SAMPLE.today} ${MONTHS[SAMPLE.m]} · DAY ${SAMPLE.today}/${SAMPLE.n}`.toUpperCase();
    const s = { amount: '', cat: null, desc: null, started: 0, raf: 0, left: 13539, busy: false };

    const value = () => Number(s.amount || 0);
    function render() {
        amountEl.textContent = s.amount ? grouping.format(Number(s.amount)) + (s.amount.endsWith('.') ? '.' : '') : '0';
        const ok = value() > 0 && s.cat;
        save.disabled = !ok;
        save.textContent = value() > 0 ? `Save ${money(value())}` : 'Save';
        for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.cat === s.cat));
    }
    function startClock() {
        if (s.started) return;
        s.started = performance.now();
        sw.classList.add('is-running');
        sw.classList.remove('is-done');
        swNote.textContent = 'Running…';
        const tick = t => {
            swTime.textContent = ((t - s.started) / 1000).toFixed(1);
            s.raf = requestAnimationFrame(tick);
        };
        s.raf = requestAnimationFrame(tick);
    }
    function press(key) {
        if (s.busy) return;
        startClock();
        if (key === 'back') s.amount = s.amount.slice(0, -1);
        else if (key === '.') { if (!s.amount.includes('.')) s.amount = (s.amount || '0') + '.'; }
        else {
            const [whole, frac] = s.amount.split('.');
            if (frac !== undefined && frac.length >= 2) return shake();
            if (frac === undefined && whole.length >= 6) return shake();
            s.amount = s.amount === '0' ? key : s.amount + key;
        }
        s.desc = null;
        render();
    }
    function shake() {
        amountEl.parentElement.classList.remove('is-shake');
        void amountEl.parentElement.offsetWidth;
        amountEl.parentElement.classList.add('is-shake');
    }
    async function commit() {
        if (save.disabled || s.busy) return;
        s.busy = true;
        cancelAnimationFrame(s.raf);
        const secs = ((performance.now() - s.started) / 1000).toFixed(1);
        swTime.textContent = secs;
        sw.classList.remove('is-running');
        sw.classList.add('is-done');
        const amount = value();
        swNote.textContent = `You logged ${money(amount)} in ${secs} s. The clock restarts on your next tap.`;
        box.classList.add('is-saving');
        const li = document.createElement('li');
        li.className = 'is-new';
        li.innerHTML = rowHtml({ cat: s.cat, title: s.desc ?? CATS[s.cat].name, sub: `${CATS[s.cat].name} · Today`, amount });
        await sleep(reduced.matches ? 0 : 260);
        recent.prepend(li);
        while (recent.children.length > 4) recent.lastElementChild.remove();
        const before = s.left;
        s.left = Math.max(0, s.left - amount);
        rollTo(leftEl, before, s.left);
        rollTo(dailyEl, Math.round(before / 16), Math.round(s.left / 16));
        await sleep(reduced.matches ? 600 : 1800);
        box.classList.remove('is-saving');
        Object.assign(s, { amount: '', cat: null, desc: null, started: 0, busy: false });
        render();
    }
    $('[data-sb-keys]').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (b) press(b.dataset.key ?? b.textContent.trim());
    });
    $('[data-sb-chips]').addEventListener('click', e => {
        const b = e.target.closest('.chip');
        if (!b || s.busy) return;
        startClock();
        if (b.dataset.repeat) { s.amount = b.dataset.repeat; s.desc = b.dataset.desc; }
        s.cat = b.dataset.cat;
        render();
    });
    save.addEventListener('click', commit);
    let visible = false;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.4 }).observe(box);
    addEventListener('keydown', e => {
        if (!visible || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.target.closest('input, textarea, select')) return;
        const keyBtn = k => $$('[data-sb-keys] button').find(b => (b.dataset.key ?? b.textContent.trim()) === k);
        let key = null;
        if (/^[0-9.]$/.test(e.key)) key = e.key;
        else if (e.key === 'Backspace') key = 'back';
        else if (e.key === 'Enter' && !save.disabled) { e.preventDefault(); return commit(); }
        if (!key) return;
        e.preventDefault();
        press(key);
        const b = keyBtn(key);
        if (b) { b.classList.add('is-hit'); setTimeout(() => b.classList.remove('is-hit'), 120); }
    });
    render();
}

/* ───────── Tell Pace ───────── */
{
    const root_ = $('[data-tell]');
    const input = $('[data-tell-input]');
    const rows = $('[data-tell-rows]');
    const status = $('[data-tell-status]');
    const count = $('[data-tell-count]');
    const foot = $('[data-tell-foot]');
    const tabs = $$('[role=tab]', root_);
    const ink = $('[data-tell-ink]');
    let run = 0, auto = true, visible = false, mode = 'type', started = false;
    const fast = () => reduced.matches;
    const wait = async (ms, id) => { await sleep(fast() ? Math.min(ms, 60) : ms); return id === run; };

    const pad = () => parseFloat(getComputedStyle(tabs[0]).paddingLeft);
    function moveInk(btn) {
        const p = pad();
        ink.style.transform = `translateX(${btn.offsetLeft + p}px) scaleX(${(btn.offsetWidth - 2 * p) / 100})`;
    }
    const panel = $('.tell__body', root_);
    panel.setAttribute('role', 'tabpanel');
    panel.id = 'tell-panel';
    for (const t of tabs) { t.id = `tell-tab-${t.dataset.mode}`; t.setAttribute('aria-controls', panel.id); }
    async function addRows(list, id) {
        for (const r of list) {
            if (!(await wait(150, id))) return false;
            const li = document.createElement('li');
            li.innerHTML = rowHtml(r);
            rows.appendChild(li);
        }
        return true;
    }
    const MODES = {
        async type(id) {
            foot.textContent = 'Pace\'s own parser read this on the phone. No AI model was needed.';
            input.innerHTML = '<p class="typed"><span data-t></span><span class="caret"></span></p>';
            const t = $('[data-t]', input);
            const text = 'chai 40, auto 120 and groceries 840 yesterday';
            for (let i = 1; i <= text.length; i++) {
                t.textContent = text.slice(0, i);
                if (!(await wait(fast() ? 0 : 34 + (text[i - 1] === ' ' ? 40 : 0), id))) return;
            }
            $('.caret', input).remove();
            if (!(await wait(300, id))) return;
            const kinds = { chai: 'word', auto: 'word', groceries: 'word', '40': 'amt', '120': 'amt', '840': 'amt', yesterday: 'when' };
            t.innerHTML = text.split(/(\s+|,)/).map(w => kinds[w] ? `<span class="tok" data-k="${kinds[w]}">${w}</span>` : w).join('');
            for (const tok of $$('.tok', t)) {
                tok.classList.add(`is-${tok.dataset.k}`);
                if (!(await wait(90, id))) return;
            }
            status.textContent = '3 entries to check';
            if (!(await addRows([
                { cat: 'food', title: 'Chai', sub: 'Food & Dining · Yesterday', amount: 40 },
                { cat: 'transport', title: 'Auto', sub: 'Transport · Yesterday', amount: 120 },
                { cat: 'food', title: 'Groceries', sub: 'Food & Dining · Yesterday', amount: 840 },
            ], id))) return;
            return true;
        },
        async voice(id) {
            foot.textContent = 'Heard by your browser, or by Deepgram or Gemini on your own key.';
            const bars = Array.from({ length: 36 }, (_, i) => `<i style="--h:${20 + Math.round(Math.abs(Math.sin(i * 1.7) * 70 + Math.cos(i * 0.6) * 10))};--dl:${(i * 47) % 600}ms"></i>`).join('');
            input.innerHTML = `<div><p class="mic unit"><span class="dot"></span>Listening</p><div class="wave">${bars}</div><p class="voice-text" data-v></p></div>`;
            const v = $('[data-v]', input);
            const words = 'paid twelve hundred for electricity and six forty nine for netflix'.split(' ');
            for (let i = 1; i <= words.length; i++) {
                v.innerHTML = `<b>${words.slice(0, i).join(' ')}</b>`;
                if (!(await wait(240, id))) return;
            }
            if (!(await wait(400, id))) return;
            $('.wave', input).classList.add('is-quiet');
            $('.mic', input).innerHTML = 'Heard';
            v.innerHTML = '<b>paid 1,200 for electricity and 649 for Netflix</b>';
            status.textContent = '2 entries to check';
            if (!(await addRows([
                { cat: 'bills', title: 'Electricity', sub: 'Bills & Utilities · Today', amount: 1200 },
                { cat: 'fun', title: 'Netflix', sub: 'Entertainment · Today', amount: 649 },
            ], id))) return;
            return true;
        },
        async photo(id) {
            foot.textContent = 'The photo goes to the vision model you picked, on your own key.';
            input.innerHTML = `<div class="receipt"><span class="scan"></span>
              <p class="c t" data-hit>CTR · MALLESHWARAM</p><p class="c">16-12-2026 · 09:12</p><hr>
              <p><span>2 × Benne masala dosa</span><span>180.00</span></p>
              <p><span>2 × Filter coffee</span><span>60.00</span></p><hr>
              <p class="t" data-hit><span>TOTAL</span><span>₹240.00</span></p>
              <p class="c">Thank you · visit again</p></div>`;
            if (!(await wait(500, id))) return;
            $('.scan', input).classList.add('is-on');
            if (!(await wait(700, id))) return;
            $$('[data-hit]', input)[0].classList.add('hit');
            if (!(await wait(800, id))) return;
            $$('[data-hit]', input)[1].classList.add('hit');
            status.textContent = '1 entry, the bill\'s total';
            if (!(await addRows([{ cat: 'food', title: 'CTR Malleshwaram', sub: 'Food & Dining · Today', amount: 240 }], id))) return;
            return true;
        },
        async csv(id) {
            foot.textContent = 'Read in code. A model sees only the descriptions, with long numbers blanked.';
            const lines = [
                ['12/12', 'UPI/DR/434812765123/SWIGGY/YESB', '412.00'],
                ['13/12', 'UPI/DR/434901238847/BESCOM/HDFC', '1,412.00'],
                ['14/12', 'POS 482190007712 DECATHLON SPORTS', '2,499.00'],
                ['15/12', 'NEFT/CR/NORTHWIND LABS/SALARY', '+68,000.00'],
            ];
            input.innerHTML = `<table class="csv"><thead><tr><th>Date</th><th>Narration</th><th>Amount</th></tr></thead><tbody>${lines.map(l => `<tr><td>${l[0]}</td><td>${l[1].replace(/(\d{9,})/g, '<span data-num>$1</span>')}</td><td>${l[2]}</td></tr>`).join('')}</tbody></table>`;
            if (!(await wait(700, id))) return;
            for (const num of $$('[data-num]', input)) {
                num.classList.add('blank');
                num.textContent = '•'.repeat(6) + num.textContent.slice(-2);
                if (!(await wait(240, id))) return;
            }
            status.textContent = '4 entries, sorted by your history';
            const out = [
                { cat: 'food', title: 'Swiggy', sub: 'Food & Dining · 12 Dec', amount: 412 },
                { cat: 'bills', title: 'BESCOM', sub: 'Bills & Utilities · 13 Dec', amount: 1412 },
                { cat: 'shop', title: 'Decathlon Sports', sub: 'Shopping · 14 Dec', amount: 2499 },
                { cat: 'salary', title: 'Northwind Labs', sub: 'Salary · 15 Dec', amount: 68000, income: true },
            ];
            const trs = $$('tbody tr', input);
            for (let i = 0; i < out.length; i++) {
                trs.forEach((tr, j) => tr.classList.toggle('is-on', i === j));
                if (!(await addRows([out[i]], id))) return;
                if (!(await wait(120, id))) return;
            }
            trs.forEach(tr => tr.classList.remove('is-on'));
            return true;
        },
    };
    const order = ['type', 'voice', 'photo', 'csv'];
    async function play(next) {
        mode = next;
        const id = ++run;
        tabs.forEach(t => {
            const on = t.dataset.mode === next;
            t.setAttribute('aria-selected', String(on));
            t.tabIndex = on ? 0 : -1;
        });
        panel.setAttribute('aria-labelledby', `tell-tab-${next}`);
        moveInk(tabs.find(t => t.dataset.mode === next));
        rows.replaceChildren();
        count.textContent = '';
        status.textContent = 'Reading';
        const done = await MODES[next](id);
        if (!done || id !== run) return;
        if (auto && visible) {
            if (!(await wait(3600, id))) return;
            if (auto && visible) play(order[(order.indexOf(mode) + 1) % order.length]);
        }
    }
    tabs.forEach(t => t.addEventListener('click', () => { auto = false; started = true; play(t.dataset.mode); }));
    root_.addEventListener('keydown', e => {
        if (!e.target.matches('[role=tab]') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        const i = tabs.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : -1);
        const next = tabs[(i + tabs.length) % tabs.length];
        next.focus();
        auto = false;
        started = true;
        play(next.dataset.mode);
    });
    new IntersectionObserver(([e]) => {
        visible = e.isIntersecting;
        if (visible && !started) { started = true; play('type'); }
        else if (visible && auto) play(mode);
    }, { threshold: 0.35 }).observe(root_);
    addEventListener('resize', () => moveInk(tabs.find(t => t.dataset.mode === mode)));
    moveInk(tabs[0]);
}

/* ───────── Hide amounts, page-wide ───────── */
{
    const buttons = $$('[data-hide-toggle]');
    const heroShots = $$('.phone--hero img');
    function apply(hidden) {
        root.dataset.amounts = hidden ? 'hidden' : 'shown';
        for (const b of buttons) b.setAttribute('aria-pressed', String(hidden));
        for (const l of $$('[data-hide-label]')) l.textContent = hidden ? 'Show every amount' : 'Hide every amount on this page';
        heroShots.forEach(img => {
            const theme = img.classList.contains('shot--light') ? 'light' : 'dark';
            img.src = `assets/shots/${hidden ? 'hidden' : 'home'}-${theme}.webp`;
        });
    }
    for (const b of buttons) b.addEventListener('click', () => {
        const hidden = root.dataset.amounts !== 'hidden';
        if (document.startViewTransition && !reduced.matches) {
            root.style.setProperty('--vt-x', '50%');
            root.style.setProperty('--vt-y', '50%');
            document.startViewTransition(() => apply(hidden));
        } else apply(hidden);
    });
}

/* ───────── Theme ───────── */
{
    const btn = $('[data-theme-toggle]');
    const meta = $('meta[name=theme-color]');
    function apply(theme) {
        root.dataset.theme = theme;
        meta.content = theme === 'light' ? '#eeebe5' : '#141517';
        btn.setAttribute('aria-label', theme === 'light' ? 'Switch to the dark theme' : 'Switch to the light theme');
        localStorage.setItem('pace-landing-theme', theme);
    }
    btn.addEventListener('click', () => {
        const next = root.dataset.theme === 'light' ? 'dark' : 'light';
        const r = btn.getBoundingClientRect();
        root.style.setProperty('--vt-x', `${r.left + r.width / 2}px`);
        root.style.setProperty('--vt-y', `${r.top + r.height / 2}px`);
        if (document.startViewTransition && !reduced.matches) document.startViewTransition(() => apply(next));
        else apply(next);
    });
    apply(root.dataset.theme === 'light' ? 'light' : 'dark');
}

/* ───────── Footer ruler ───────── */
{
    const ruler = $('[data-ruler]');
    ruler.style.setProperty('--n', today.n);
    for (let d = 1; d <= today.n; d++) {
        const s = document.createElement('span');
        s.dataset.d = String(d).padStart(2, '0');
        s.style.setProperty('--i', d);
        if ((d - 1) % 7 === 0) s.classList.add('is-week');
        if (d === today.d) s.classList.add('is-today');
        ruler.appendChild(s);
    }
}

/* ───────── Privacy line: words light up as it crosses the screen ───────── */
{
    const say = $('[data-say]');
    const words = say.textContent.trim().split(/\s+/);
    say.textContent = '';
    words.forEach((word, i) => {
        const w = document.createElement('span');
        w.className = 'w';
        w.style.setProperty('--i', i);
        w.textContent = word;
        say.append(w, i < words.length - 1 ? ' ' : '');
    });
}

/* ───────── Privacy diagram: packets move only while it is on screen ───────── */
{
    const flow = $('.flow');
    const svg = $('svg', flow);
    new IntersectionObserver(([e]) => {
        flow.classList.toggle('is-live', e.isIntersecting);
        if (e.isIntersecting && !reduced.matches) svg.unpauseAnimations();
        else svg.pauseAnimations();
    }).observe(flow);
}

let resizeTimer = 0;
addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        buildHorizon();
        measure();
    }, 120);
});
