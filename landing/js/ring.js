import { $, $$, BUDGETED, catKey, catTones, clamp, cssColor, easeInOut, job, lerp, motion, onScreen, onTheme } from './lib.js';

/* The ring is the visitor's browser. A gate opens in it only for a connection that is switched on;
   the bank has no line to it at all. */
const box = $('[data-ring]'), canvas = $('[data-ring-canvas]'), ctx = canvas.getContext('2d'), core = $('.ring__core', box), say = $('[data-ring-say]');
const nodes = Object.fromEntries($$('[data-node]', box).map(n => [n.dataset.node, n]));
const switches = $$('[data-switch]');
const on = Object.fromEntries(switches.map(s => [s.dataset.switch, s.getAttribute('aria-checked') === 'true']));
const TAU = Math.PI * 2, TICKS = 62, GATE = 0.34;
const links = {
    account: { open: 0, cut: 0, held: 0, next: 0, every: 300, bend: -0.16 },
    ai: { open: 0, cut: 0, held: 0, next: 0, every: 900, bend: 0.16 },
};
const live = key => on[key] && on.signal;
const inside = BUDGETED.concat(BUDGETED.slice(0, 14)).map((e, i) => ({
    cat: catKey(e.category), r: clamp(Math.sqrt(e.amount) * 0.17, 1.8, 7), rho: 0.4 + 0.46 * ((i * 0.618) % 1), a: i * 2.399, spin: (0.05 + 0.09 * ((i * 0.37) % 1)) * (i % 3 ? 1 : -0.6), sway: i * 1.7,
}));
const copies = inside.slice(0, 13), bank = Array.from({ length: 9 }, (_, i) => ({ a: i * 2.4, rho: 0.2 + 0.55 * ((i * 0.618) % 1), r: 1.6 + (i % 3) * 0.8 }));
let w = 0, h = 0, R = 0, small = 0, unit = 1, colors = {}, ink = '', faint = '', line = '', accent = '', travellers = [];
const at = { ring: [0, 0], bank: [0, 0], account: [0, 0], ai: [0, 0] };

function measure() {
    w = box.offsetWidth;
    h = box.offsetHeight;
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    unit = clamp(w / 600, 0.68, 1.1);
    R = w * 0.27;
    small = w * 0.066;
    at.ring = [w * 0.47, h * 0.53];
    const under = n => n.offsetTop + n.offsetHeight + small + 12;
    at.bank = [small + 4, under(nodes.bank)];
    at.ai = [w - small - 4, under(nodes.ai)];
    at.account = [w - small - 4, nodes.account.offsetTop - small - 12];
    core.style.left = `${at.ring[0]}px`;
    core.style.top = `${at.ring[1]}px`;
    for (const [key, l] of Object.entries(links)) {
        const [cx, cy] = at.ring, [x, y] = at[key];
        l.angle = Math.atan2(y - cy, x - cx);
        const far = Math.hypot(x - cx, y - cy) - small, dir = [Math.cos(l.angle), Math.sin(l.angle)];
        l.from = [cx + dir[0] * R * 0.6, cy + dir[1] * R * 0.6];
        l.to = [cx + dir[0] * far, cy + dir[1] * far];
        l.edge = (R * 0.4) / (far - R * 0.6);
        const mid = [(l.from[0] + l.to[0]) / 2, (l.from[1] + l.to[1]) / 2], len = far - R * 0.6;
        l.via = [mid[0] - dir[1] * len * l.bend, mid[1] + dir[0] * len * l.bend];
    }
    if (!motion) frame(0, 0);
}
const along = (l, t) => [0, 1].map(i => (1 - t) ** 2 * l.from[i] + 2 * (1 - t) * t * l.via[i] + t * t * l.to[i]);
function circle(x, y, r, color, alpha, fill = true) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    if (fill) { ctx.fillStyle = color; ctx.fill(); } else { ctx.strokeStyle = color; ctx.stroke(); }
}
const dot = (x, y, r, color, alpha) => { circle(x, y, r, color, alpha * (r < 2.6 ? 0.85 : 0.35)); ctx.lineWidth = 1.2; circle(x, y, r, color, alpha, false); };

function drawRing(t) {
    const [cx, cy] = at.ring;
    for (let i = 0; i < TICKS; i++) {
        let a = (i / TICKS) * TAU - Math.PI / 2 + t * 0.00001;
        let near = 0;
        for (const l of Object.values(links)) {
            const off = Math.atan2(Math.sin(a - l.angle), Math.cos(a - l.angle));
            if (Math.abs(off) > GATE) continue;
            a = l.angle + Math.sign(off || 1) * (Math.abs(off) + (GATE - Math.abs(off)) * l.open * 0.62);
            near = l.open;
        }
        const week = i % 14 === 0, len = (week ? 20 : 11) * unit;
        ctx.globalAlpha = 1;
        ctx.strokeStyle = near > 0.2 ? accent : week ? ink : line;
        ctx.lineWidth = near > 0.2 ? 2.4 : 1.7;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        ctx.lineTo(cx + Math.cos(a) * (R + len), cy + Math.sin(a) * (R + len));
        ctx.stroke();
    }
    for (const d of inside) {
        const a = d.a + t * 0.001 * d.spin, rho = d.rho + Math.sin(t * 0.0004 + d.sway) * 0.035;
        dot(cx + Math.cos(a) * rho * R, cy + Math.sin(a) * rho * R, d.r * unit, colors[d.cat], 1);
    }
}
function drawLink(key, l) {
    const strength = Math.max(l.open, l.held * 0.5);
    if (strength < 0.02) return;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = line;
    ctx.globalAlpha = strength;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
        const t = lerp(l.edge, 1, i / 40), [x, y] = along(l, t);
        if (i === 0 || Math.abs(i / 40 - 0.5) < l.cut * 0.16) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    if (l.cut < 0.05) return;
    const [x, y] = along(l, lerp(l.edge, 1, 0.5)), s = 5 * unit * l.cut;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s);
    ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s);
    ctx.stroke();
}
function send(key, l, t) {
    if (!live(key) || l.open < 0.6 || t < l.next) return;
    l.next = t + l.every * (0.7 + Math.random() * 0.6);
    const back = key === 'account' && Math.random() < 0.36, d = inside[Math.floor(Math.random() * inside.length)];
    travellers.push({ key, at: 0, back, cat: d.cat, r: clamp(d.r, 2.2, 5), fade: 1 });
}
function drawTravellers(dt) {
    for (const p of travellers) {
        const l = links[p.key];
        if (live(p.key)) p.at += dt / (p.key === 'ai' ? 1050 : 1500); else p.fade -= dt / 320;
        const t = easeInOut(clamp(p.at)), k = p.back ? 1 - t : t, [x, y] = along(l, k), seen = clamp(Math.min(k * 6, (1 - k) * 8)) * clamp(p.fade);
        if (p.key === 'account') { dot(x, y, p.r * unit, colors[p.cat], seen); continue; }
        const [x2, y2] = along(l, clamp(k + 0.055));
        ctx.globalAlpha = seen;
        ctx.strokeStyle = p.back ? accent : ink;
        ctx.lineWidth = 3 * unit;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        if (p.at >= 1 && !p.back) travellers.push({ key: 'ai', at: 0, back: true, fade: 1 });
    }
    travellers = travellers.filter(p => p.at < 1 && p.fade > 0);
}
function drawNodes(t) {
    ctx.lineWidth = 1.4;
    circle(...at.bank, small, line, 0.9, false);
    for (const d of bank) circle(at.bank[0] + Math.cos(d.a + t * 0.0002) * d.rho * small, at.bank[1] + Math.sin(d.a + t * 0.0002) * d.rho * small, d.r * unit, faint, 0.55);
    for (const [key, l] of Object.entries(links)) {
        const [x, y] = at[key];
        ctx.lineWidth = 1.4;
        circle(x, y, small, l.open > 0.5 ? ink : line, lerp(0.35, 1, l.open), false);
        if (key === 'account') for (const [i, d] of copies.entries()) {
            const a = d.a + t * 0.0003;
            dot(x + Math.cos(a) * d.rho * small * 0.9, y + Math.sin(a) * d.rho * small * 0.9, d.r * unit * 0.52, colors[d.cat], Math.max(l.open, l.held * 0.35) * clamp(l.held * copies.length - i));
        } else if (l.open > 0.05) {
            ctx.globalAlpha = l.open;
            ctx.strokeStyle = accent;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(x, y, small * 0.55, t * 0.004, t * 0.004 + 1.5);
            ctx.stroke();
        }
    }
}
function frame(t, dt) {
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round';
    for (const [key, l] of Object.entries(links)) {
        const ease = motion ? 1 - Math.exp(-dt / 170) : 1;
        l.open += ((live(key) ? 1 : 0) - l.open) * ease;
        l.held += ((on[key] ? 1 : 0) - l.held) * (motion ? 1 - Math.exp(-dt / 520) : 1);
        l.cut += ((on[key] && !on.signal ? 1 : 0) - l.cut) * ease;
        drawLink(key, l);
        if (motion) send(key, l, t);
    }
    if (motion) drawTravellers(dt);
    drawRing(t);
    drawNodes(t);
    ctx.globalAlpha = 1;
}
function words() {
    if (!on.signal) return on.account
        ? 'No signal. Pace still opens from the copy on this device. Saving something new needs the connection back.'
        : 'No signal, no difference. The offline version keeps everything in this one browser.';
    if (on.account && on.ai) return 'Your entries sync through your account. What you ask, and the totals it needs, go straight from your browser to the provider, on your key.';
    if (on.account) return 'Signed in, your entries sync through your own account, so phone and laptop agree.';
    if (on.ai) return 'No account. Only what you ask, and the totals it needs, leaves this browser, straight to the provider you chose.';
    return 'No account, and nothing leaves. This is the offline version, which you build from the source.';
}
for (const s of switches) s.addEventListener('click', () => {
    const key = s.dataset.switch;
    on[key] = !on[key];
    s.setAttribute('aria-checked', String(on[key]));
    if (links[key]) links[key].next = 0;
    say.textContent = words();
    for (const name of Object.keys(links)) nodes[name].classList.toggle('is-off', !live(name));
    if (!motion) frame(0, 0);
});
nodes.ai.classList.toggle('is-off', !live('ai'));
nodes.account.classList.toggle('is-off', !live('account'));
onTheme(() => {
    const css = name => `rgb(${cssColor(name).join()})`;
    [ink, faint, line, accent] = ['--ink', '--faint', '--line-strong', '--accent'].map(css);
    colors = catTones();
    if (w && !motion) frame(0, 0);
});
new ResizeObserver(measure).observe(box);
let visible = false;
if (motion) onScreen(box, seen => {
    if (seen && !visible) job((t, dt) => { if (visible) frame(t, dt); return visible; });
    visible = seen;
});
