import { $, $$, BUDGETED, DAYS_LEFT, LEFT, SAMPLE, SPENT, TODAY, clamp, easeInOut, easeOut, job, lerp, money, motion, playhead, range, root, scene, smooth, svg, tween, view } from './lib.js';
import { horizon, light, openingLimb, skyReady } from './sky.js';

/* One pinned shot in beats: 0 the headline, 1–4 the parts of the phone, 5 the number on its own, 6 the sum worked out.
   The scroll picks the beat at these points along the section; the clock plays the way there. */
const BEATS = [0.06, 0.194, 0.327, 0.461, 0.594], NUMBER = 5, SUM = 6;
const beatAt = p => { const i = BEATS.filter(at => p >= at).length; return i === NUMBER ? SUM : i; };
const hero = $('[data-hero]'), count = $('[data-count]'), pin = $('[data-opening-pin]');

/* ───────── The month on the horizon ───────── */
const horizonSvg = $('[data-horizon]'), tickGroup = $('[data-horizon-ticks]'), arm = $('[data-horizon-arm]');
let theta = 0.5, today = 1;
const angleOf = day => -theta + ((day - 1) / (SAMPLE.n - 1)) * 2 * theta;
function buildHorizon() {
    const { w } = view, h = pin.offsetHeight;
    const cta = $('.hero__cta', hero).getBoundingClientRect().bottom - pin.getBoundingClientRect().top;
    horizon.R = Math.max(w * 0.78, 560);
    horizon.limb = Math.min(Math.max(h * 0.8, cta + 104), h * 0.9);
    const { R } = horizon;
    theta = Math.asin(clamp((w / 2 * 0.88) / (R + 60), 0.18, 0.64));
    tickGroup.replaceChildren();
    for (let d = 1; d <= SAMPLE.n; d++) {
        const g = svg('g', { transform: `rotate(${(angleOf(d) * 180) / Math.PI})` }, tickGroup);
        const week = (d - 1) % 7 === 0;
        svg('line', { y1: -R - 8, y2: -R - (week ? 46 : 28), class: week ? 'is-week' : '' }, g);
        if (week || d === SAMPLE.n) svg('text', { y: -R - 58, 'text-anchor': 'middle' }, g).textContent = String(d).padStart(2, '0');
    }
    const line = $('line', arm), head = $('rect', arm), text = $('text', arm);
    const up = clamp(horizon.limb - cta - 44, 26, 84);
    line.setAttribute('y1', -R + 40);
    line.setAttribute('y2', -R - up);
    head.setAttribute('y', -R - up - 14);
    text.setAttribute('y', -R - up - 26);
    text.style.display = up < 60 ? 'none' : '';
    setToday(today);
}
function placeHorizon() {
    const at = `translate(${view.w / 2} ${(openingLimb() + horizon.R).toFixed(1)})`;
    tickGroup.setAttribute('transform', at);
    arm.setAttribute('transform', `${at} rotate(${((angleOf(today) * 180) / Math.PI).toFixed(3)})`);
}
function setToday(day) {
    today = day;
    placeHorizon();
    $('text', arm).textContent = `DAY ${String(Math.round(day)).padStart(2, '0')}`;
    [...tickGroup.children].forEach((g, i) => g.firstChild.classList.toggle('is-past', i + 1 <= day + 0.01));
}

/* ───────── The dial inside the headline ───────── */
{
    const box = $('[data-inline-dial]'), needle = $('.inline-dial__needle', box);
    for (let i = 0; i < 13; i++) svg('line', { x1: 8 + i * 8.66, x2: 8 + i * 8.66, y1: 38, y2: i % 4 === 0 ? 31 : 34 }, $('.inline-dial__ticks', box));
    const steps = [0, 2, 3, 6, 7, 10, 11, 13, 15, 17, 18];
    const end = 8 + (steps.length - 1) * 6.2;
    let d = 'M8 34';
    steps.forEach((v, i) => { const x = (8 + i * 6.2).toFixed(1); d += ` L${x} ${34 - (steps[i - 1] ?? 0) * 1.25} L${x} ${34 - v * 1.25}`; });
    const trace = $('.inline-dial__trace', box);
    trace.setAttribute('d', d);
    trace.setAttribute('pathLength', 1);
    const place = x => { needle.setAttribute('x1', x); needle.setAttribute('x2', x); };
    trace.style.strokeDasharray = '1 1';
    trace.style.strokeDashoffset = motion ? 1 : 0;
    place(8);
    setTimeout(() => tween(0, 1, 1500, k => { place(lerp(8, end, k)); trace.style.strokeDashoffset = 1 - k; }), motion ? 900 : 0);
    box.closest('h1').addEventListener('pointermove', e => {
        const r = box.getBoundingClientRect();
        if (e.clientY > r.top - 40 && e.clientY < r.bottom + 40) place(clamp(((e.clientX - r.left) / r.width) * 120, 8, 112));
    });
}

/* ───────── The phone, taken apart ───────── */
const phone = $('[data-tour-phone]'), slabs = $$('[data-slab]'), sockets = [];
const tour = $('[data-tour]'), stops = $$('li', tour), marks = stops.map(() => ({ y: 0, sx: 0, sy: 0 })), copy = $$('.hero__title .line'), lower = $$('.hero__copy > :not(h1)');
const leader = $('path', $('[data-leader]')), dot = $('circle', $('[data-leader]')), leaderSvg = $('[data-leader]');
const fly = $('[data-fly]'), mark = $('[data-slab-mark]'), figure = $('[data-count-figure]'), screenEl = $('.phone__screen', phone);
if (motion) {
    for (let i = 1; i <= 7; i++) {
        const edge = document.createElement('span');
        edge.className = 'phone__edge';
        edge.style.transform = `translateZ(${-i * 1.7}px)`;
        phone.prepend(edge);
    }
    for (const slab of slabs) {
        const socket = document.createElement('span');
        socket.className = 'socket';
        socket.style.cssText = slab.style.cssText;
        screenEl.append(socket);
        sockets.push(socket);
    }
}
const CAMERA = [
    { rx: 20, ry: -34, rz: 8, zoom: 1.1 },
    { rx: 15, ry: -27, rz: 5, zoom: 1.16 },
    { rx: 9, ry: -35, rz: 4, zoom: 1.16 },
    { rx: 7, ry: -20, rz: 2, zoom: 1.24 },
];
const slabMiddle = slabs.map(s => (+s.style.getPropertyValue('--y') + +s.style.getPropertyValue('--h') / 2) / 844);
const target = { x: 0, y: 0, size: 100 };
let wide = true, pw = 320, ph = 660, flyW = 1;

function drawHero(s) {
    const p = s < 1 ? s * 0.34 : s > 4 ? lerp(0.85, 1, s - 4) : 0.6;
    const { w } = view, h = pin.offsetHeight;
    light.open = p;
    const limb = openingLimb();
    placeHorizon();
    horizonSvg.style.opacity = dawn * (1 - range(p, 0.2, 0.32));

    const out = range(p, 0.01, 0.17);
    copy.forEach((line, i) => {
        const away = easeInOut(range(p, 0.01 + i * 0.012, 0.16 + i * 0.012));
        line.style.transform = `translate(${[-16, 0, 16][i] * away * (wide ? 1 : 1.6)}vw, ${-away * 9}vh)`;
        line.style.opacity = 1 - range(away, 0.25, 0.8);
    });
    for (const node of lower) { node.style.opacity = 1 - range(out, 0, 0.5); node.style.translate = `0 ${-out * 60}px`; }
    $('.hero__copy', hero).style.visibility = out === 1 ? 'hidden' : '';

    const rise = easeInOut(range(p, 0.02, 0.27)), apart = easeInOut(range(p, 0.14, 0.32)), close = range(p, 0.885, 1);
    const seg = clamp(s - 1, 0, 3);
    const cam = lerpCam(seg), i0 = Math.floor(seg), focus = lerp(slabMiddle[i0], slabMiddle[Math.min(3, i0 + 1)], seg - i0);
    const zoomIn = easeInOut(close), settle = 1 - easeInOut(range(p, 0.875, 0.95));
    const turn = apart * settle;
    const scale = lerp(1, wide ? cam.zoom : 1.02, apart) * (1 + zoomIn * 3.2);
    const restY = limb - ph * 0.06 + ph / 2;
    let x = lerp(w / 2, wide ? w * 0.7 : w / 2, rise), y = lerp(restY, wide ? h * 0.53 : h * (h < 600 ? 0.7 : 0.66), rise);
    y += (0.5 - focus) * ph * (wide ? 0.42 : 0.3) * apart * (1 - zoomIn);
    x = lerp(x, target.x + pw * 0.381 * scale, zoomIn);
    y = lerp(y, target.y + ph * 0.1672 * scale, zoomIn);
    const tilt = 1 - zoomIn;
    phone.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(4)}) rotateX(${(cam.rx * turn + light.leanY * 4 * tilt).toFixed(2)}deg) rotateY(${(cam.ry * turn * (wide ? 1 : 0.8) + light.lean * 6 * tilt).toFixed(2)}deg) rotateZ(${(cam.rz * turn).toFixed(2)}deg)`;
    phone.style.opacity = (intro * (1 - range(close, 0.3, 0.72))).toFixed(3);
    hero.classList.toggle('is-apart', apart > 0);
    screenEl.style.setProperty('--shade', (apart * settle).toFixed(3));

    slabs.forEach((slab, i) => {
        const near = clamp(1 - Math.abs(seg - i));
        const lift = turn * (0.26 + 0.74 * smooth(near));
        slab.style.transform = `translateZ(${(lift * pw * 0.36).toFixed(1)}px)`;
        slab.style.setProperty('--lift', lift.toFixed(3));
        slab.style.opacity = apart > 0.001 ? 1 : 0;
        slab.firstElementChild.style.opacity = lerp(1, 0.42 + 0.58 * near, turn).toFixed(3);
        sockets[i].style.opacity = apart > 0.001 && settle > 0 ? 1 : 0;
        stops[i].style.setProperty('--near', near.toFixed(3));
    });
    tour.style.opacity = (range(p, 0.24, 0.32) * (1 - range(p, 0.87, 0.92))).toFixed(3);
    tour.style.setProperty('--mark', `${lerp(marks[i0].y, marks[Math.min(3, i0 + 1)].y, seg - i0).toFixed(1)}px`);
    drawLeader(p, seg, turn);

    fly.style.opacity = close > 0.02 ? 1 : 0;
    mark.style.opacity = close > 0.02 ? 1 : 0;
    if (close > 0) {
        const r = mark.getBoundingClientRect(), box = pin.getBoundingClientRect();
        const k = smooth(range(close, 0.25, 0.96));
        const s = lerp(r.width / flyW, 1, k);
        const home = smooth(range(zoomIn, 0.75, 1));
        const fx = lerp(r.left + r.width / 2, target.x, home), fy = lerp(r.top - box.top + r.height / 2, target.y, home);
        fly.style.transform = `translate(${fx.toFixed(1)}px, ${fy.toFixed(1)}px) scale(${s.toFixed(4)}) translate(-50%, -50%)`;
        fly.style.setProperty('--z', k.toFixed(3));
    }
}
function lerpCam(seg) {
    const i = Math.floor(seg), a = CAMERA[i], b = CAMERA[Math.min(3, i + 1)], t = seg - i;
    return { rx: lerp(a.rx, b.rx, t), ry: lerp(a.ry, b.ry, t), rz: lerp(a.rz, b.rz, t), zoom: lerp(a.zoom, b.zoom, t) };
}
function drawLeader(p, seg, turn) {
    const near = 1 - Math.abs(seg - Math.round(seg)) * 5;
    const on = wide ? clamp(near) * range(turn, 0.75, 1) * (1 - range(p, 0.85, 0.87)) : 0;
    leaderSvg.style.opacity = on.toFixed(3);
    if (!on) return;
    const i = Math.round(seg), box = pin.getBoundingClientRect(), r = slabs[i].firstElementChild.getBoundingClientRect();
    const { sx, sy } = marks[i], ex = r.left - box.left + r.width * 0.05, ey = r.top - box.top + r.height * 0.5;
    const elbow = Math.max(sx + 16, ex - Math.abs(ey - sy) * 0.6 - 24);
    const full = Math.abs(elbow - sx) + Math.hypot(ex - elbow, ey - sy);
    leader.setAttribute('d', `M${sx} ${sy} H${elbow.toFixed(1)} L${ex.toFixed(1)} ${ey.toFixed(1)}`);
    leader.style.strokeDasharray = `${full * on} ${full}`;
    dot.setAttribute('cx', ex.toFixed(1));
    dot.setAttribute('cy', ey.toFixed(1));
}

/* ───────── The gauge: budget, minus spent, over the days left, is today ───────── */
const gauge = $('[data-gauge]'), entry = $('[data-gauge-entry]'), terms = $$('[data-sum] span');
const share = SPENT / SAMPLE.budget, slice = (1 - share) / DAYS_LEFT;
const polar = (r, t) => [-r * Math.cos(Math.PI * t), -r * Math.sin(Math.PI * t)];
const slices = Array.from({ length: DAYS_LEFT }, (_, k) => {
    const gap = 0.0026, a = share + k * slice + gap, b = share + (k + 1) * slice - (k === DAYS_LEFT - 1 ? 0 : gap);
    const pts = [polar(187.5, a), polar(187.5, b), polar(172.5, b), polar(172.5, a)].map(v => v.map(n => n.toFixed(2)).join(' '));
    const node = svg('path', { d: `M${pts[0]} A187.5 187.5 0 0 1 ${pts[1]} L${pts[2]} A172.5 172.5 0 0 0 ${pts[3]} Z`, class: `gauge__slice${k ? '' : ' is-today'}` }, $('[data-gauge-slices]'));
    const mid = (a + b) / 2;
    return { node, dir: polar(1, mid), at: polar(180, mid) };
});
const running = [];
BUDGETED.reduce((sum, e) => { running.push({ ...e, to: sum + e.amount }); return sum + e.amount; }, 0);

/** What the gauge shows at `q`, 0–1 along the sum. */
function poseAt(q) {
    const spent = range(q, 0.19, 0.43), day = range(q, 0.68, 0.84);
    return {
        spent, day, split: range(q, 0.47, 0.64), shown: motion ? range(q, 0.03, 0.13) : 1, heat: Math.max(1 - range(q, 0.01, 0.13), easeOut(day)),
        value: q < 0.17 ? lerp(TODAY, SAMPLE.budget, easeInOut(range(q, 0.02, 0.15))) : day > 0 ? lerp(LEFT, TODAY, easeOut(day)) : SAMPLE.budget - SPENT * spent,
    };
}
let pose = poseAt(0), cut = null;
/** The sum is worked out step by step. Someone leaving gets its result instead: the picture goes straight to the end. */
function drawSum(q, to) {
    if (cut?.to !== to) cut = to === 0 || (cut || leaving) ? { to, from: pose, q } : null;
    if (cut) {
        const end = poseAt(to), k = cut.q === to ? 1 : smooth(clamp((q - cut.q) / (to - cut.q)));
        pose = Object.fromEntries(Object.keys(end).map(key => [key, lerp(cut.from[key], end[key], k)]));
    } else pose = poseAt(q);
    drawCount(pose, cut ? to : q, !cut);
    if (q === to) cut = null;
}
function drawCount({ spent, split, day, shown, heat, value }, q, naming) {
    gauge.style.opacity = shown;
    count.style.setProperty('--spent', (share * spent).toFixed(4));
    const text = money(Math.round(value));
    if (figure.textContent !== text) figure.textContent = text;
    const stage = q < 0.06 ? 0 : q < 0.19 ? 1 : q < 0.47 ? 2 : q < 0.68 ? 3 : 4;
    if (count.dataset.stage !== String(stage)) count.dataset.stage = stage;
    [0.12, 0.2, 0.42, 0.48, 0.7].forEach((at, i) => terms[i].classList.toggle('is-on', !motion || q >= at));

    slices.forEach(({ node, dir, at }, k) => {
        const into = range(split * 1.5 - k * 0.032, 0, 0.5);
        const pop = Math.sin(into * Math.PI) * 13 + easeOut(into) * 3;
        const off = k ? pop * (1 - day) : lerp(pop, 9, easeOut(day));
        const s = k ? 1 : 1 + easeOut(day) * 0.75;
        node.setAttribute('transform', `translate(${(dir[0] * off).toFixed(2)} ${(dir[1] * off).toFixed(2)}) translate(${at[0].toFixed(2)} ${at[1].toFixed(2)}) scale(${s.toFixed(3)}) translate(${(-at[0]).toFixed(2)} ${(-at[1]).toFixed(2)})`);
        node.style.opacity = into * (k ? lerp(0.85, 0.4, day) : 1);
    });

    naming &&= spent > 0 && spent < 1;
    entry.style.opacity = naming ? 1 : 0;
    if (naming) {
        const e = running.find(r => r.to >= SPENT * spent) ?? running.at(-1);
        const [x, y] = polar(1, share * spent), side = x < -0.24 ? 'end' : x > 0.24 ? 'start' : 'middle';
        const [name, amount] = $$('text', entry);
        name.textContent = e.name;
        amount.textContent = `−${money(e.amount)}`;
        const inside = view.w < 760;
        const [tx, ty] = inside ? [0, -134] : [x * 214, y * 214 - (side === 'middle' ? 4 : 0)];
        for (const [node, dy] of [[name, 0], [amount, 13]]) {
            node.setAttribute('text-anchor', inside ? 'middle' : side);
            node.setAttribute('x', tx);
            node.setAttribute('y', ty + dy * (inside ? 1.4 : 1) - (inside ? 0 : side === 'middle' ? 14 : 3));
        }
        const line = $('line', entry);
        for (const [k, v] of Object.entries({ x1: x * 191, y1: y * 191, x2: x * 206, y2: y * 206 })) line.setAttribute(k, v);
    }
    if (motion) light.heat = heat;
}

/* ───────── Putting it together ───────── */
let intro = motion ? 0 : 1, dawn = intro;
let leaving = false, linked = 0, stale = true;
const head = playhead({
    ms(from, to) {
        const quick = head.aim > 4 ? (performance.now() < linked ? 3 : 1.25) : 1;
        if (to === SUM) return leaving || cut ? 420 : 5600;
        if (from === SUM) return 320;
        const [low, high] = from < to ? [from, to] : [to, from];
        return (low < 1 ? 1500 * (1 - low) : high === NUMBER ? 1200 : 720 + 90 * (high - low)) / quick;
    },
    /* One step at a time while the visitor is close; further behind, one move past the parts instead of a rush through them. */
    next(at, aim) {
        if (aim < at) return at > 4 ? at - 1 : at - aim > 2 ? Math.max(1, aim) : at - 1;
        return at < 1 || at > 3 ? at + 1 : aim - at > 2 ? Math.min(4, aim) : at + 1;
    },
    hold: (at, aim) => (at === 0 || at === NUMBER ? 0 : aim - at > 2 ? 260 : 700),
    ease: (from, to) => (Math.min(from, to) >= 1 && Math.max(from, to) <= 4 ? 1 : 0),
    draw(s, to) {
        hero.classList.toggle('is-gone', s >= NUMBER);
        count.classList.toggle('is-off', s < NUMBER);
        pin.classList.remove('is-cut');
        if (s < NUMBER) { drawHero(s); light.heat = range(s, 4.2, 5); return; }
        light.open = 1;
        drawSum(s - NUMBER, Math.max(to, NUMBER) - NUMBER);
    },
});
/** For someone too far ahead of the clock: the picture dissolves into the beat they are at. */
function cutTo(beat) {
    const { heat } = light;
    head.jump(beat);
    pin.classList.add('is-cut');
    tween(heat, light.heat, 420, v => { light.heat = v; }, smooth);
}
const redrawHero = () => { if (head.at < NUMBER) drawHero(head.at); };
light.leanY = 0;
function layout(s) {
    wide = view.w >= 900;
    pw = phone.offsetWidth;
    ph = phone.offsetHeight;
    gauge.setAttribute('viewBox', view.w < 760 ? '-196 -200 392 224' : '-230 -222 460 246');
    buildHorizon();
    for (const a of $$('[data-anchor]')) a.style.top = `${(+a.dataset.anchor * s.len).toFixed(0)}px`;
    const held = figure.textContent;
    figure.textContent = fly.textContent;
    const r = figure.getBoundingClientRect(), box = pin.getBoundingClientRect();
    figure.textContent = held;
    target.x = r.left - box.left + r.width / 2;
    target.y = r.top - box.top + r.height / 2;
    fly.style.fontSize = getComputedStyle(figure).fontSize;
    flyW = fly.offsetWidth;
    const list = tour.getBoundingClientRect();
    stops.forEach((stop, i) => {
        const r = $('h2', stop).getBoundingClientRect(), line = parseFloat(getComputedStyle($('h2', stop)).lineHeight);
        marks[i] = { y: r.top - list.top + line / 2, sx: r.right - box.left + 18, sy: r.top - box.top + line / 2 };
    });
    stale = true;
}
if (motion) {
    light.opening = scene($('[data-opening]'), {
        pin,
        onMeasure: layout,
        update(p) {
            /* Whatever was missed on the way, the last stretch always shows the finished sum. */
            const beat = beatAt(p);
            leaving = p > 0.84;
            head.give(range(p, 0, BEATS[0]) * 0.2);
            if (view.leap) head.jump(beat);
            else if ((leaving && head.at < NUMBER) || (beat === 0 && head.at > 1.5)) cutTo(beat);
            else head.go(beat);
            if (stale) head.redraw();
            stale = false;
        },
    });
    addEventListener('click', e => { if (e.target.closest?.('a[href^="#"]')) linked = performance.now() + 2500; });
    skyReady.then(() => tween(0, 1, 2600, k => { light.ignite = k; }, smooth));
    tween(0, 1, 900, k => { dawn = k; redrawHero(); }, smooth);
    tween(1, SAMPLE.today, 2100, setToday, easeInOut);
    const screenshot = $$('img', phone).find(img => getComputedStyle(img).display !== 'none');
    Promise.allSettled([screenshot.decode()]).then(() => tween(0, 1, 1250, k => {
        intro = k;
        $('.stage3d', hero).style.transform = `translateY(${((1 - k) * 26).toFixed(2)}vh)`;
        redrawHero();
    }));

    const aim = { x: 0, y: 0 };
    let leaning = false;
    if (matchMedia('(hover: hover)').matches) {
        addEventListener('pointermove', e => {
            aim.x = (e.clientX / view.w) * 2 - 1;
            aim.y = (e.clientY / view.h) * 2 - 1;
            if (leaning || view.y > light.opening.top + light.opening.len) return;
            leaning = true;
            job((_, dt) => {
                const k = 1 - Math.exp(-dt / 160);
                light.lean += (aim.x - light.lean) * k;
                light.leanY += (-aim.y - light.leanY) * k;
                redrawHero();
                leaning = Math.abs(aim.x - light.lean) > 0.002 || Math.abs(-aim.y - light.leanY) > 0.002;
                return leaning;
            });
        }, { passive: true });
    }
} else {
    scene(hero, {
        onMeasure() { horizon.limb = Math.max(view.h * 0.8, $('.hero__cta', hero).getBoundingClientRect().bottom + scrollY + 40); },
        update() {},
    });
    drawCount(poseAt(1), 1);
    root.style.setProperty('--spent', share);
}
