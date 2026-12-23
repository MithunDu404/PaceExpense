import { ENTRIES } from './entries.js';

export { ENTRIES };

export const root = document.documentElement;
/** Set before first paint; without it (reduced motion, a phone on its side, no script) the page is a plain, unpinned document. */
export const motion = root.classList.contains('motion');
matchMedia('(orientation: landscape) and (max-height: 539px)').addEventListener('change', () => { if (!document.activeElement?.matches('input[type=text]')) location.reload(); });
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const svgNS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, parent) {
    const node = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
}

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const range = (v, a, b) => clamp((v - a) / (b - a));
export const smooth = t => t * t * (3 - 2 * t);
export const easeOut = t => 1 - Math.pow(1 - t, 4);
export const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const sleep = ms => new Promise(r => setTimeout(r, ms));

const whole = new Intl.NumberFormat('en-IN'), cents = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const digits = n => (Number.isInteger(n) ? whole : cents).format(n);
export const money = (n, sign = '') => `${sign}₹${digits(Math.abs(n))}`;
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const ordinal = n => `${n}${['st', 'nd', 'rd'][((n + 90) % 100 - 10) % 10 - 1] ?? 'th'}`;

/* The sample month behind the screenshots (16 Dec 2026). Rent sits outside the budgets, as in the app. */
export const SAMPLE = { y: 2026, m: 11, n: 31, today: 16, budget: 27500 };
export const DECEMBER = ENTRIES.filter(e => e.date.startsWith('2026-12') && !e.income);
export const BUDGETED = DECEMBER.filter(e => e.category !== 'Rent & Housing');
export const SPENT = BUDGETED.reduce((sum, e) => sum + e.amount, 0);
export const LEFT = SAMPLE.budget - SPENT;
export const DAYS_LEFT = SAMPLE.n - SAMPLE.today + 1;
export const TODAY = Math.round(LEFT / DAYS_LEFT);

const ICONS = {
    food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    transport: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2M9 17h6"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
    shop: '<path d="M16 10a4 4 0 0 1-8 0M3.1 6h17.8M3.4 5.5A2 2 0 0 0 3 6.7V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.7a2 2 0 0 0-.4-1.2l-2-2.7A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z"/>',
    fun: '<path d="m12.3 3.5 3 3.9M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3zM3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM6.2 5.3l3.1 3.9"/>',
    health: '<path d="M2 9.5a5.5 5.5 0 0 1 9.6-3.7.6.6 0 0 0 .8 0A5.5 5.5 0 0 1 22 9.5c0 2.3-1.5 4-3 5.5l-5.5 5.3a2 2 0 0 1-3 0L5 15c-1.5-1.5-3-3.2-3-5.5M3.2 13h6.3l.5-1 2 4.5 2-7 1.5 3.5h5.3"/>',
    bills: '<path d="M4 14a1 1 0 0 1-.8-1.6l9.9-10.2a.5.5 0 0 1 .9.4l-2 6.1A1 1 0 0 0 13 10h7a1 1 0 0 1 .8 1.6l-9.9 10.2a.5.5 0 0 1-.9-.4l2-6.1A1 1 0 0 0 11 14z"/>',
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8M3 10a2 2 0 0 1 .7-1.5l7-6a2 2 0 0 1 2.6 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    travel: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    care: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 12 12M20 4 8.1 15.9M14.8 14.8 20 20"/>',
    salary: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
};
export const CATS = {
    food: { name: 'Food & Dining', color: '#f97316' },
    transport: { name: 'Transport', color: '#3b82f6' },
    shop: { name: 'Shopping', color: '#ec4899' },
    fun: { name: 'Entertainment', color: '#8b5cf6' },
    health: { name: 'Health & Medical', color: '#ef4444' },
    bills: { name: 'Bills & Utilities', color: '#eab308' },
    home: { name: 'Rent & Housing', color: '#84cc16' },
    travel: { name: 'Travel', color: '#14b8a6' },
    care: { name: 'Personal Care', color: '#f43f5e' },
    salary: { name: 'Salary', color: '#22c55e' },
};
const KEY_OF = Object.fromEntries(Object.entries(CATS).map(([key, c]) => [c.name, key]));
export const catKey = category => KEY_OF[category];
export const icon = cat => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[cat]}</svg>`;
export function rowHtml({ cat, title, sub, amount, income = false }) {
    return `<span class="cat-mark" style="--c:${CATS[cat].color}">${icon(cat)}</span>`
        + `<span class="row__t"><b>${title}</b><small>${sub}</small></span>`
        + `<span class="amt row__a${income ? ' pos' : ''}">${money(amount, income ? '+' : '−')}</span>`;
}

/* ───────── One loop for the page. `view.s` trails the real scroll a little, so a mouse wheel's
   steps read as one movement; it only drives drawing, the scroll itself is never touched. `view.pace` is how
   fast the visitor has been going lately, in screens a second, and `view.leap` marks a frame that landed somewhere else at once (a reload, a restored tab). ───────── */
export const view = { w: innerWidth, h: innerHeight, y: scrollY, s: scrollY, pace: 0, leap: true };
const jobs = new Set(), scenes = [], painters = [], layouts = [], visits = [];
let raf = 0, last = 0, loops = 0;
export function wake() { if (!raf) raf = requestAnimationFrame(loop); }
/** Runs every frame until it returns false. */
export function job(fn) { jobs.add(fn); wake(); return () => jobs.delete(fn); }
/** Runs last in every frame the loop is awake. */
export function painter(fn) { painters.push(fn); wake(); }
/** Runs now and after every new layout: read positions here, because reading them while scrolling makes the browser lay the page out again. */
export function onLayout(fn) { layouts.push(fn); fn(); }
/** `update(p)` gets 0–1 along a pinned section, or `measure`'s own mapping of the scroll position. */
export function scene(node, { pin, update, onMeasure }) {
    const s = { node, pin, update, onMeasure, top: 0, len: 1, p: -1 };
    scenes.push(s);
    measureScene(s);
    wake();
    return s;
}
function measureScene(s) {
    const r = s.node.getBoundingClientRect();
    s.top = r.top + scrollY;
    s.len = s.pin ? Math.max(1, r.height - s.pin.offsetHeight) : r.height + view.h;
    if (!s.pin) s.top -= view.h;
    s.onMeasure?.(s);
    s.p = -1;
}
function loop(t) {
    raf = 0;
    const dt = clamp(t - last, 1, 50);
    last = t;
    const y = scrollY, moved = Math.abs(y - view.y) / view.h, gap = y - view.s;
    view.leap = !loops++ || moved > 1;
    view.pace += ((view.leap ? 0 : (moved / dt) * 1000) - view.pace) * (1 - Math.exp(-dt / 600));
    if (view.pace < 0.05) view.pace = 0;
    view.y = y;
    view.s = motion && !view.leap && Math.abs(gap) > 0.4 ? view.s + gap * (1 - Math.exp(-dt / 80)) : y;
    for (const s of scenes) {
        const p = clamp((view.s - s.top) / s.len);
        if (p === s.p) continue;
        s.p = p;
        s.update(p);
    }
    for (const v of visits) {
        if (!v.on || (v.calm ? view.pace < 0.5 : view.pace > 0.2)) continue;
        v.calm = !v.calm;
        v.fn(v.calm);
    }
    for (const fn of jobs) if (fn(t, dt) === false) jobs.delete(fn);
    for (const fn of painters) fn(t, dt);
    if (jobs.size || view.s !== view.y || view.pace) wake();
}
function measure() {
    view.w = innerWidth;
    view.h = innerHeight;
    for (const s of scenes) measureScene(s);
    for (const fn of layouts) fn();
    wake();
}
addEventListener('scroll', wake, { passive: true });
let queued = false;
new ResizeObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; measure(); });
}).observe(document.body);
let resizeTimer = 0;
const touch = matchMedia('(pointer: coarse)').matches;
addEventListener('resize', () => {
    /* A phone's address bar sliding away is not a new layout: the page is sized in svh. */
    if (touch && innerWidth === view.w && Math.abs(innerHeight - view.h) < 160) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(measure, 100);
});
document.fonts.ready.then(measure);

/** Calls back as `node` enters and leaves the screen. */
export function onScreen(node, fn, options = {}) {
    new IntersectionObserver(entries => fn(entries.at(-1).isIntersecting), options).observe(node);
}
/** Calls back with true once the visitor has stopped at `node`, and with false when they hurry on or it leaves the screen, so nothing plays to someone passing by. */
export function onSettle(node, fn, options) {
    const v = { on: false, calm: false, fn };
    visits.push(v);
    onScreen(node, on => {
        v.on = on;
        if (on) wake();
        else if (v.calm) { v.calm = false; fn(false); }
    }, options);
}
/** Plays a pinned scene by the clock. The scroll only says which beat to be at (`go`); every move takes its own
    time however fast the scroll was, and a beat that was reached is held before the next one starts.
    `ms(from, to)` is the length of a move, `next(at, aim)` the beat to go to next, `hold(at, aim)` how long to stay. */
export function playhead({ ms, next, hold, draw, ease = () => 1 }) {
    const head = { at: 0, aim: 0 };
    let from = 0, to = 0, k = 1, until = 0, give = 0, busy = false;
    const play = (t, dt) => {
        if (k === 1) {
            if (head.aim === to) {
                busy = to === 0 && Math.abs(give - head.at) > 0.001;
                if (busy) draw(head.at += (give - head.at) * (1 - Math.exp(-dt / 70)), 0);
                return busy;
            }
            if (t < until && head.aim > to) return true;
            from = head.at;
            to = next(to, head.aim);
            k = 0;
        } else if ((head.aim - from) * (to - from) <= 0) [from, to, k] = [to, Math.round(from), 1 - k];
        k = Math.min(1, k + dt / ms(from, to));
        head.at = lerp(from, to, lerp(k, smooth(k), ease(from, to)));
        draw(head.at, to);
        if (k === 1) until = t + hold(to, head.aim);
        return true;
    };
    const start = () => { if (!busy) { busy = true; job(play); } };
    head.go = aim => { head.aim = aim; if (aim !== to || k < 1) start(); };
    /** Shows a beat at once, for when nobody saw the way there. */
    head.jump = aim => { from = to = head.aim = head.at = aim; k = 1; until = 0; draw(aim, aim); };
    head.redraw = () => draw(head.at, to);
    /** How far the first beat gives way before it lets go, so that even the smallest scroll is answered. */
    head.give = v => { give = v; if (to === 0 && k === 1) start(); };
    return head;
}
/** Eases a number to its target over `ms`; a new call takes over from where it is. */
export function tween(from, to, ms, draw, ease = easeOut) {
    if (!motion || from === to) { draw(to); return () => {}; }
    let start = 0;
    return job(t => {
        start ||= t;
        const k = clamp((t - start) / ms);
        draw(k === 1 ? to : lerp(from, to, ease(k)));
        return k < 1;
    });
}
export const rollMoney = (node, from, to, ms = 700) => tween(from, to, ms, v => { node.textContent = money(Math.round(v)); });

/** Colours as the browser paints them, for canvas and WebGL. */
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
export function cssColor(name) {
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = getComputedStyle(root).getPropertyValue(name).trim();
    probe.fillRect(0, 0, 1, 1);
    return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3);
}
/** The category colours nudged toward ink, as the app does, so they read on both themes. */
export function catTones() {
    const ink = cssColor('--ink');
    return Object.fromEntries(Object.entries(CATS).map(([key, { color }]) => [key, `rgb(${ink.map((v, i) => Math.round(parseInt(color.slice(i * 2 + 1, i * 2 + 3), 16) * 0.84 + v * 0.16)).join()})`]));
}
const themeListeners = [];
export function onTheme(fn) { themeListeners.push(fn); fn(); }
export function themeChanged() { for (const fn of themeListeners) fn(); wake(); }
