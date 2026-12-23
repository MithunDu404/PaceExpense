import { $, BUDGETED, CATS, DAYS, MONTHS, SAMPLE, catKey, clamp, easeInOut, icon, job, lerp, money, motion, onSettle, ordinal, svg, tween } from './lib.js';

const { n, today } = SAMPLE;
const byDay = Array.from({ length: n + 1 }, () => []);
for (const e of BUDGETED) byDay[+e.date.slice(8)].push(e);
const cum = [0];
for (let d = 1; d <= today; d++) cum[d] = cum[d - 1] + byDay[d].reduce((s, e) => s + e.amount, 0);

const plot = $('[data-dial-plot]'), range = $('[data-dial-range]'), needle = $('[data-dial-needle]');
const clip = $('[data-dial-clip]'), list = $('[data-dial-day]'), verdict = $('[data-dial-verdict]'), step = $('[data-dial-step]');
const ticks = [];
let budget = SAMPLE.budget, day = today, at = motion ? 0 : today;
const x = d => (d / n) * 1000;
const y = v => 300 - (v / budget) * 260;

for (let d = 1; d <= n; d++) {
    const week = (d - 1) % 7 === 0;
    ticks.push({ line: svg('line', { x1: x(d - 0.5), x2: x(d - 0.5), y1: 300 }, $('[data-dial-ticks]')), base: week ? 28 : 13 });
    if (!week) continue;
    const s = document.createElement('span');
    s.style.left = `${((d - 0.5) / n) * 100}%`;
    s.textContent = String(d).padStart(2, '0');
    $('[data-dial-labels]').append(s);
}

function drawPaths() {
    const pace = budget / n;
    let d = `M0 ${y(0)}`, over = '';
    for (let i = 1; i <= today; i++) {
        d += ` L${x(i - 1)} ${y(cum[i - 1])} L${x(i - 1)} ${y(cum[i])}`;
        if (cum[i] <= pace * (i - 1)) continue;
        const start = `M${x(i - 1)} ${y(pace * (i - 1))} L${x(i - 1)} ${y(cum[i])}`;
        over += cum[i] > pace * i ? `${start} L${x(i)} ${y(cum[i])} L${x(i)} ${y(pace * i)} Z` : `${start} L${x(cum[i] / pace)} ${y(cum[i])} Z`;
    }
    d += ` L${x(today)} ${y(cum[today])}`;
    for (const line of [$('[data-dial-trace]'), $('[data-dial-ghost]')]) line.setAttribute('d', d);
    $('[data-dial-area]').setAttribute('d', `${d} L${x(today)} 300 L0 300 Z`);
    $('[data-dial-over]').setAttribute('d', over);
    $('[data-dial-guide]').setAttribute('d', `M0 300 L1000 ${y(budget)}`);
}
/** Ticks near the needle stand up, so the hand reads as moving through them. */
function drawNeedle() {
    needle.style.transform = `translateX(${((at / n) * 100).toFixed(3)}cqw)`;
    clip.setAttribute('width', x(clamp(at, 0, today)).toFixed(1));
    ticks.forEach((t, i) => {
        const near = Math.exp(-((i + 0.5 - at) ** 2) / 5);
        t.line.setAttribute('y2', (300 - t.base - near * 26).toFixed(1));
        t.line.classList.toggle('is-past', i + 0.6 <= at);
    });
}
let shown = 0;
function drawReadout() {
    const spent = cum[Math.min(day, today)], pace = Math.round((budget * day) / n), diff = pace - spent;
    const date = new Date(SAMPLE.y, SAMPLE.m, day);
    $('[data-dial-date]').textContent = `${DAYS[date.getDay()]} ${day} ${MONTHS[SAMPLE.m]} · DAY ${day}/${n}${day > today ? ' · NO ENTRIES YET' : day === today ? ' · TODAY' : ''}`.toUpperCase();
    $('[data-dial-spent]').textContent = money(spent);
    $('[data-dial-pace]').textContent = money(pace);
    verdict.classList.toggle('is-over', diff < 0);
    verdict.innerHTML = `<span class="mark"></span><span class="amt">${money(diff)}</span> ${diff < 0 ? 'over pace' : 'under pace'}${day > today ? ` by the ${ordinal(day)}, if nothing else is spent` : ''}`;
    range.value = String(day);
    range.setAttribute('aria-valuetext', `${ordinal(day)} December, ${money(spent)} spent, ${verdict.textContent.trim()}`);
    step.setAttribute('d', day <= today && cum[day] > cum[day - 1] ? `M${x(day - 1)} ${y(cum[day - 1])} V${y(cum[day])} H${x(day)}` : '');
    if (shown === day) return;
    shown = day;
    const entries = byDay[day];
    list.innerHTML = entries.length
        ? entries.map((e, i) => `<li style="--c:${CATS[catKey(e.category)].color};--dl:${i * 40}ms">${icon(catKey(e.category))}<span>${e.name}</span><span class="amt">−${money(e.amount)}</span></li>`).join('')
        : `<li class="is-empty">${day > today ? 'Still to come.' : 'Nothing spent.'}</li>`;
}

/* The needle chases the chosen day on a spring; the replay moves it along the month instead. */
let speed = 0, chasing = false, stop = null;
function chase() {
    if (!motion) { at = day; drawNeedle(); return; }
    if (chasing) return;
    chasing = true;
    job((_, dt) => {
        if (!chasing) return false;
        const s = dt / 1000;
        speed += ((day - at) * 420 - speed * 34) * s;
        at += speed * s;
        if (Math.abs(day - at) < 0.002 && Math.abs(speed) < 0.01) { at = day; speed = 0; chasing = false; }
        drawNeedle();
        return chasing;
    });
}
function setDay(next) {
    stop?.();
    stop = null;
    if (next !== day) { day = next; drawReadout(); }
    chase();
}
function replay() {
    stop?.();
    chasing = false;
    speed = 0;
    stop = tween(0, today, 4400, v => {
        at = v;
        const d = clamp(Math.ceil(v), 1, today);
        if (d !== day) { day = d; drawReadout(); }
        drawNeedle();
        if (v === today) stop = null;
    }, k => lerp(k, easeInOut(k), 0.35));
}

range.addEventListener('input', () => setDay(+range.value));
const dayAt = clientX => { const r = plot.getBoundingClientRect(); return clamp(Math.ceil(((clientX - r.left) / r.width) * n), 1, n); };
let drag = null;
const letGo = () => { drag = null; plot.classList.remove('is-dragging'); };
const grab = e => { drag.live = true; plot.setPointerCapture(e.pointerId); plot.classList.add('is-dragging'); };
plot.addEventListener('pointerdown', e => {
    drag = { id: e.pointerId, x: e.clientX, live: false };
    if (e.pointerType === 'mouse') { grab(e); setDay(dayAt(e.clientX)); }
});
plot.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.live && Math.abs(e.clientX - drag.x) > 6) grab(e);
    if (drag.live) setDay(dayAt(e.clientX));
});
plot.addEventListener('pointerup', e => { if (drag?.id === e.pointerId) { setDay(dayAt(e.clientX)); letGo(); } });
plot.addEventListener('pointercancel', letGo);

const slider = $('[data-budget-range]');
const fill = () => slider.style.setProperty('--fill', `${((budget - slider.min) / (slider.max - slider.min)) * 100}%`);
slider.addEventListener('input', () => {
    budget = +slider.value;
    $('[data-budget-out]').textContent = money(budget);
    fill();
    drawPaths();
    drawReadout();
});
fill();

const again = $('[data-dial-replay]');
again.hidden = !motion;
again.addEventListener('click', replay);
if (motion) {
    day = 1;
    let played = false;
    onSettle(plot, on => { if (on && !played) { played = true; if (at === 0) replay(); } }, { threshold: 0.75 });
}
drawPaths();
drawReadout();
drawNeedle();
