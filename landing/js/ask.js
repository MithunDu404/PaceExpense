import { $, $$, CATS, ENTRIES, MONTHS, catKey, catTones, clamp, digits, job, lerp, money, motion, onScreen, onSettle, onTheme, tween } from './lib.js';

/* Every expense in the sample is a dot whose area is its amount. The same lookup as in the app picks and
   adds them (src/features/assistant/context.ts); the sentence is what a model would make of the result. */
const field = $('[data-ask-field]'), canvas = $('[data-ask-canvas]'), ctx = canvas.getContext('2d');
const labels = $('[data-ask-labels]'), tip = $('[data-ask-tip]'), lookupEl = $('[data-ask-lookup]'), say = $('[data-ask-say]');
const chips = $$('[data-ask]', $('[data-ask-chips]')), word = $('[data-ask-word]');
const START = Date.UTC(2026, 6, 1), END = Date.UTC(2026, 11, 31);
const dots = ENTRIES.filter(e => !e.income).map(e => {
    const [y, m, d] = e.date.split('-').map(Number);
    return { ...e, cat: catKey(e.category), day: d, month: m - 1, at: (Date.UTC(y, m - 1, d) - START) / (END - START), root: Math.sqrt(e.amount), x: 0, y: 0, r: 0, a: 0, vx: 0, vy: 0, vr: 0, tx: 0, ty: 0, tr: 0, ta: 0, hold: 0, stiff: 46 + Math.random() * 44, seed: Math.random() };
});
const sum = list => list.reduce((s, d) => s + d.amount, 0);
let w = 0, h = 0, asked = 'all', colors = {}, picked = null;

/** Places circles as near to the line `y0` as they fit without touching, largest first. */
function swarm(list, y0, up) {
    const placed = [];
    for (const d of [...list].sort((a, b) => b.tr - a.tr)) {
        const near = placed.filter(o => Math.abs(o.tx - d.tx) < o.tr + d.tr + 1.2);
        const free = y => near.every(o => (o.tx - d.tx) ** 2 + (o.ty - y) ** 2 >= (o.tr + d.tr + 1.15) ** 2);
        const spots = [up ? y0 - d.tr : y0];
        for (const o of near) {
            const rise = Math.sqrt(Math.max(0, (o.tr + d.tr + 1.2) ** 2 - (o.tx - d.tx) ** 2));
            spots.push(o.ty - rise);
            if (!up) spots.push(o.ty + rise);
        }
        d.ty = spots.filter(y => (!up || y <= y0 - d.tr + 0.01) && free(y)).sort((a, b) => Math.abs(a - y0) - Math.abs(b - y0))[0];
        placed.push(d);
    }
}
/** Everything the question isn't about sinks to the floor of the field. */
function settle(chosen) {
    const inside = new Set(chosen);
    for (const d of dots) {
        d.ta = inside.has(d) ? 1 : 0.2;
        if (inside.has(d)) continue;
        d.tr = Math.min(3.2, d.root * 0.1);
        d.tx = 6 + d.at * (w - 12);
        d.ty = h - 5 - d.seed * 9;
    }
}
const span = (cls, x, y, text, i) => `<span class="${cls}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;--dl:${260 + i * 60}ms">${text}</span>`;

function layoutAll() {
    const k = Math.min(w / 1240, 1) ** 0.6 * 0.36;
    for (const d of dots) { d.ta = 1; d.tr = Math.max(1.5, d.root * k); d.tx = lerp(d.tr, w - d.tr, d.at); }
    swarm(dots, h * 0.46, false);
    return [6, 7, 8, 9, 10, 11].map((m, i) => span('is-axis', (w * (i + 0.5)) / 6, h - 34, MONTHS[m].toUpperCase(), i)).join('');
}
/** Grows or shrinks the dots until the tallest pile fills the field, or they are as large as `most`. */
function fill(groups, most, place) {
    const all = groups.flat(), floor = h - 62, room = floor - 40, cap = most / Math.max(...all.map(d => d.root));
    let k = cap;
    for (let i = 0; i < 6; i++) {
        for (const d of all) d.tr = Math.max(1.4, d.root * k);
        place(k);
        for (const group of groups) swarm(group, floor, true);
        const tall = floor - Math.min(...all.map(d => d.ty - d.tr));
        if (tall <= room && (tall > room * 0.9 || k === cap)) break;
        k = Math.min(cap, k * clamp((room * 0.96) / tall, 0.6, 1.5) ** 0.7);
    }
    return floor;
}
function layoutMonths(list) {
    const col = w / 6, byMonth = [6, 7, 8, 9, 10, 11].map(m => list.filter(d => d.month === m)), spread = Math.min(col * 0.78, 150);
    const floor = fill(byMonth.filter(g => g.length), Math.min(col * 0.43, 40), () => {
        for (const d of list) d.tx = col * (d.month - 5.5) + ((d.day - 1) / 30 - 0.5) * 2 * Math.max(0, spread / 2 - d.tr);
    });
    return byMonth.map((group, i) => {
        const x = col * (i + 0.5), top = Math.min(floor, ...group.map(d => d.ty - d.tr));
        return span('is-axis', x, h - 48, MONTHS[6 + i].toUpperCase(), i) + (group.length ? span('is-top amt', x, top - 8, money(sum(group)), i) : '');
    }).join('');
}
function layoutCategories(list) {
    const groups = Object.entries(Object.groupBy(list, d => d.cat)).map(([cat, all]) => ({ cat, all: all.sort((a, b) => b.amount - a.amount), total: sum(all) })).sort((a, b) => b.total - a.total);
    const small = w < 640, x0 = small ? 112 : 190, x1 = w - (small ? 70 : 110), room = h - 34, gap = small ? 1.4 : 3;
    let k = Math.min(0.36, (room * 0.17) / 128.5);
    const wide = g => g.all.reduce((s, d) => s + Math.max(1.6, d.root * k) * 2 + gap, 0);
    while (k > 0.14 && groups.some(g => wide(g) > x1 - x0)) k *= 0.96;
    const tall = groups.map(g => Math.max(small ? 34 : 38, g.all[0].root * k * 2 + 12)), scale = Math.min(1, room / tall.reduce((a, b) => a + b, 0));
    let y = 0;
    return groups.map((g, i) => {
        const mid = y + (tall[i] * scale) / 2;
        y += tall[i] * scale;
        let x = x0;
        for (const d of g.all) { d.tr = Math.max(1.6, d.root * k); d.tx = x + d.tr; x += d.tr * 2 + gap; }
        swarm(g.all, mid, false);
        return (i ? span('is-rule', 0, y - tall[i] * scale, '', i) : '') + span('', 0, mid, small ? CATS[g.cat].name.split(' & ')[0] : CATS[g.cat].name, i) + span('is-end amt', w, mid, money(g.total), i);
    }).join('');
}
function layoutDays(list) {
    fill([list], Math.min(w / 17, 46), () => { for (const d of list) d.tx = clamp(((d.day - 0.5) / 30) * w, d.tr, w - d.tr); });
    return [1, 8, 15, 22, 29].map((d, i) => span('is-axis', clamp(((d - 0.5) / 30) * w, 24, w - 24), h - 48, `${String(d).padStart(2, '0')} NOV`, i)).join('');
}

const entriesOf = n => `${digits(n)} ${n === 1 ? 'entry' : 'entries'}`;
const amt = n => `<span class="amt">${money(n)}</span>`;
const QUESTIONS = {
    all: () => ({ list: dots, draw: layoutAll, looked: ['every expense', '1 Jul – 16 Dec'], answer: null }),
    word() {
        const words = word.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        if (!words.length) return QUESTIONS.all();
        const list = dots.filter(d => words.every(part => d.name.toLowerCase().includes(part)));
        const looked = [`text “${words.join(' ').replace(/[<>&]/g, '')}”`, '1 Jul – 16 Dec'];
        if (!list.length) return { list, draw: () => '', looked, answer: 'Nothing in this sample says that. Try rent, biryani or Uber.' };
        const months = [6, 7, 8, 9, 10, 11].map(m => ({ m, total: sum(list.filter(d => d.month === m)) })).sort((a, b) => b.total - a.total);
        const full = ['July', 'August', 'September', 'October', 'November', 'December'];
        return {
            list, looked, draw: () => layoutMonths(list),
            answer: `${amt(sum(list))} across ${entriesOf(list.length)}.${months[1].total && months[0].total > months[1].total ? ` ${full[months[0].m - 6]} was the most, at ${amt(months[0].total)}.` : ''}`,
        };
    },
    december() {
        const list = dots.filter(d => d.month === 11), of = cat => sum(list.filter(d => d.cat === cat));
        return { list, draw: () => layoutCategories(list), looked: ['by category', '1 – 16 Dec'], answer: `${amt(sum(list))} so far. Rent is ${amt(of('home'))} of it, and food comes next at ${amt(of('food'))}.` };
    },
    food() {
        const list = dots.filter(d => d.month === 10 && d.cat === 'food'), top = [...list].sort((a, b) => b.amount - a.amount)[0];
        return { list, draw: () => layoutDays(list), looked: ['Food & Dining', '1 – 30 Nov'], answer: `${amt(sum(list))} in November, across ${entriesOf(list.length)}. The largest was ${top.name}, ${amt(top.amount)} on the ${top.day}th.` };
    },
};

let stopCount = null;
function ask(next, { quick = false } = {}) {
    asked = next;
    const { list, draw, looked, answer } = QUESTIONS[next]();
    settle(list);
    labels.innerHTML = draw();
    const from = motion && !quick ? 1 : 0;
    for (const d of dots) d.hold = from * (d.seed * 260 + (d.tx / w) * 220);
    for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.ask === next));
    word.closest('label').classList.toggle('is-on', next === 'word');
    stopCount?.();
    const total = sum(list);
    stopCount = tween(0, 1, 800, k => { lookupEl.innerHTML = `Lookup · ${looked.join(' · ')} · ${entriesOf(Math.round(list.length * k))} · ${amt(Math.round(total * k))}`; });
    say.innerHTML = (answer ?? 'Pick a question, change the word, or tap any dot.').replace(/(<span class="amt">[^<]*<\/span>[.,]?)|[^\s<]+/g, part => `<span class="w">${part}</span>`);
    $$('.w', say).forEach((node, i) => node.style.setProperty('--i', i + (quick ? 0 : 12)));
    tip.hidden = true;
    picked = null;
    run();
}

/* ───────── Springs, drawn only while something moves ───────── */
let running = false, visible = false;
function step(dt) {
    const s = Math.min(dt, 34) / 1000 / 2;
    let busy = false;
    for (const d of dots) {
        if (d.hold > 0) { d.hold -= dt; busy = true; continue; }
        const damp = 1.5 * Math.sqrt(d.stiff);
        for (let i = 0; i < 2; i++) {
            d.vx += ((d.tx - d.x) * d.stiff - d.vx * damp) * s;
            d.vy += ((d.ty - d.y) * d.stiff - d.vy * damp) * s;
            d.vr += ((d.tr - d.r) * d.stiff - d.vr * damp) * s;
            d.x += d.vx * s;
            d.y += d.vy * s;
            d.r = Math.max(0, d.r + d.vr * s);
        }
        d.a += (d.ta - d.a) * Math.min(1, dt / 180);
        if (Math.abs(d.vx) + Math.abs(d.vy) > 1.2 || Math.abs(d.tx - d.x) + Math.abs(d.ty - d.y) > 0.4 || Math.abs(d.ta - d.a) > 0.01) busy = true;
    }
    return busy;
}
function paint() {
    ctx.clearRect(0, 0, w, h);
    for (const lead of [false, true]) {
        for (const d of dots) {
            if ((d.ta === 1) !== lead || d.a < 0.01 || d.r < 0.2) continue;
            const c = colors[d.cat];
            ctx.beginPath();
            ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
            ctx.globalAlpha = d.a * (d === picked ? 1 : d.r < 4 ? 0.85 : 0.3);
            ctx.fillStyle = c;
            ctx.fill();
            ctx.globalAlpha = d.a;
            ctx.strokeStyle = c;
            ctx.lineWidth = d === picked ? 2.5 : 1.3;
            if (d.r > 2) ctx.stroke();
        }
    }
    ctx.globalAlpha = 1;
}
function run() {
    if (!motion) { for (const d of dots) Object.assign(d, { x: d.tx, y: d.ty, r: d.tr, a: d.ta }); paint(); return; }
    if (running) return;
    running = true;
    job((_, dt) => {
        if (!visible) { running = false; return false; }
        running = step(dt);
        paint();
        return running;
    });
}
function measure() {
    if (field.offsetWidth === w && field.offsetHeight === h) return;
    w = field.offsetWidth;
    h = field.offsetHeight;
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!dots[0].tx) for (const d of dots) Object.assign(d, { x: w * (0.5 + (d.at - 0.5) * 0.5), y: h + 40 + d.seed * 160 });
    ask(asked, { quick: true });
}
onTheme(() => {
    colors = catTones();
    if (w) paint();
});

/* ───────── Asking ───────── */
let shown = false, touched = false;
new ResizeObserver(measure).observe(field);
/* The dots gather just before they come into view, so the field is never empty. */
onScreen(field, on => { visible = on; if (on) run(); }, { rootMargin: '35% 0px' });
if (motion) onSettle(field, on => {
    if (!on || shown) return;
    shown = true;
    setTimeout(() => { if (!touched) ask('word'); }, 1600);
}, { threshold: 0.35 });
const choose = (next, options) => { touched = true; ask(next, options); };
for (const c of chips) c.addEventListener('click', () => choose(c.dataset.ask === asked ? 'all' : c.dataset.ask));
word.addEventListener('input', () => choose('word', { quick: true }));
word.addEventListener('focus', () => { word.select(); choose('word'); });
word.addEventListener('keydown', e => { if (e.key === 'Enter') word.blur(); });

function dotAt(e) {
    const box = field.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    let best = null, gap = e.pointerType === 'touch' ? 18 : 7;
    for (const d of dots) {
        const far = Math.hypot(d.x - x, d.y - y) - d.r;
        if (far < gap && (d.ta === 1 || !best)) { best = d; gap = far; }
    }
    return best;
}
field.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    const d = dotAt(e);
    if (d === picked) return;
    picked = d;
    field.style.cursor = d ? 'pointer' : '';
    tip.hidden = !d;
    if (d) {
        tip.innerHTML = `${d.name} · <span class="amt">${money(d.amount)}</span> · ${d.day} ${MONTHS[d.month]}`;
        tip.style.transform = `translate(${clamp(d.x - tip.offsetWidth / 2, 0, w - tip.offsetWidth)}px, ${d.y - d.r - tip.offsetHeight - 8 < 0 ? d.y + d.r + 8 : d.y - d.r - tip.offsetHeight - 8}px)`;
    }
    if (!running) paint();
});
field.addEventListener('pointerleave', () => { tip.hidden = true; picked = null; if (!running) paint(); });
field.addEventListener('click', e => {
    const d = dotAt(e);
    if (!d) return;
    word.value = d.name.split(',')[0];
    choose('word');
});
measure();
