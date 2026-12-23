import { $, $$, motion, onLayout, painter, root, themeChanged, tween, view, wake } from './lib.js';
import { light } from './sky.js';

/* ───────── Nav: a veil over the skies, solid over the page, and it knows where you are ───────── */
const nav = $('[data-nav]'), progress = $('[data-progress]');
const links = $$('.nav__links a').map(a => ({ a, target: $(a.getAttribute('href')) }));
let menuOpen = false, current = null, room = 1, dayTop = 0;
onLayout(() => {
    for (const l of links) l.top = l.target.getBoundingClientRect().top + scrollY;
    dayTop = $('.day').getBoundingClientRect().top + scrollY;
    room = Math.max(1, root.scrollHeight - view.h);
});
painter(() => {
    const { y } = view, { opening, rim } = light;
    const inOpening = opening && y < opening.top + opening.len + view.h * 0.5;
    const inRim = rim && y > rim.top - 64 && y < rim.top + rim.len;
    nav.classList.toggle('is-day', motion ? !!rim && (light.turn > 0.52 || y > rim.top + rim.len) : dayTop - y < 40);
    nav.classList.toggle('is-solid', menuOpen || (y > 8 && !inOpening && !inRim));
    nav.classList.toggle('is-veiled', !menuOpen && !!((inOpening && y > view.h * 0.3) || inRim));
    progress.style.transform = `scaleX(${Math.min(1, y / room).toFixed(4)})`;
    let here = null;
    for (const l of links) if (l.top - y < view.h * 0.5) here = l.a;
    if (rim && y > rim.top - 64) here = null;
    if (here === current) return;
    current?.removeAttribute('aria-current');
    here?.setAttribute('aria-current', 'true');
    current = here;
});
{
    const btn = $('[data-menu-btn]'), menu = $('[data-menu]');
    const setOpen = open => {
        menuOpen = open;
        menu.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
        wake();
    };
    btn.addEventListener('click', () => setOpen(menu.hidden));
    menu.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen) { setOpen(false); btn.focus(); } });
    addEventListener('pointerdown', e => { if (menuOpen && !nav.contains(e.target)) setOpen(false); });
}

/* ───────── Headings are uncovered once, as they come on screen; for someone passing fast they are simply there ───────── */
{
    const shown = new Set();
    const seen = new IntersectionObserver(entries => {
        for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); shown.add(e.target); seen.unobserve(e.target); }
    }, { rootMargin: '0px 0px -5% 0px' });
    painter(() => {
        if (view.pace <= 0.7) return;
        for (const node of shown) node.classList.add('is-now');
        shown.clear();
    });
    for (const node of $$('[data-wipe]')) seen.observe(node);
    /* A wrapped line's box is as wide as the page; the edge that uncovers it should stop at the words. */
    const lines = $$('[data-wipe] .line');
    onLayout(() => {
        for (const line of lines) line.style.width = '';
        const widths = lines.map(line => {
            const words = document.createRange();
            words.selectNodeContents(line.firstElementChild);
            const rects = [...words.getClientRects()];
            return Math.max(...rects.map(r => r.right)) - Math.min(...rects.map(r => r.left));
        });
        lines.forEach((line, i) => { line.style.width = `${Math.ceil(widths[i]) + 1}px`; });
    });
}

/** Swaps the page's look behind a circle that opens from `from`. */
function change(from, apply) {
    const r = from.getBoundingClientRect();
    root.style.setProperty('--vt-x', `${r.left + r.width / 2}px`);
    root.style.setProperty('--vt-y', `${r.top + r.height / 2}px`);
    if (document.startViewTransition && motion) document.startViewTransition(apply);
    else apply();
}

/* ───────── Hide amounts, page-wide ───────── */
{
    const button = $('[data-hide-toggle]'), shots = $$('.phone--tour img');
    button.addEventListener('click', () => change(button, () => {
        const hidden = root.dataset.amounts !== 'hidden';
        root.dataset.amounts = hidden ? 'hidden' : 'shown';
        button.setAttribute('aria-pressed', String(hidden));
        $('[data-hide-label]').textContent = hidden ? 'Show every amount' : 'Hide every amount on this page';
        for (const img of shots) img.src = `assets/shots/${hidden ? 'hidden' : 'home'}-${img.classList.contains('shot--light') ? 'light' : 'dark'}.webp`;
    }));
}

/* ───────── Theme ───────── */
{
    const btn = $('[data-theme-toggle]'), meta = $('meta[name=theme-color]');
    const apply = theme => {
        root.dataset.theme = theme;
        meta.content = theme === 'light' ? '#eeebe5' : '#0e1011';
        btn.setAttribute('aria-label', theme === 'light' ? 'Switch to the dark theme' : 'Switch to the light theme');
        themeChanged();
    };
    btn.addEventListener('click', () => change(btn, () => {
        const next = root.dataset.theme === 'light' ? 'dark' : 'light';
        localStorage.setItem('pace-landing-theme', next);
        apply(next);
    }));
    apply(root.dataset.theme === 'light' ? 'light' : 'dark');
}

/* ───────── The ruler at the end uses the visitor's own date ───────── */
{
    const now = new Date(), day = now.getDate(), n = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const ruler = $('[data-ruler]'), needle = $('[data-ruler-needle]'), count = $('[data-today-n]');
    ruler.style.setProperty('--n', n);
    const ticks = Array.from({ length: n }, (_, i) => {
        const s = document.createElement('span');
        s.dataset.d = String(i + 1).padStart(2, '0');
        s.style.setProperty('--i', i);
        if (i % 7 === 0) s.classList.add('is-week');
        ruler.insertBefore(s, needle);
        return s;
    });
    needle.classList.toggle('is-late', day > n - 3);
    const place = at => {
        const first = ticks[0].offsetLeft, step = (ticks[n - 1].offsetLeft - first) / (n - 1);
        needle.style.transform = `translateX(${(first + (at - 1) * step).toFixed(1)}px)`;
        ticks.forEach((t, i) => t.classList.toggle('is-past', i + 1 <= Math.round(at)));
        count.textContent = String(Math.round(at));
    };
    place(motion ? 1 : day);
    let done = !motion;
    const seen = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return;
        seen.disconnect();
        ruler.classList.add('is-in');
        tween(1, day, 500 + day * 55, at => { place(at); done = at === day; }, k => 1 - Math.pow(1 - k, 3));
    }, { threshold: 0.35 });
    seen.observe(ruler);
    addEventListener('resize', () => { if (done) place(day); });
}
