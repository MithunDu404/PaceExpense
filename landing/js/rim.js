import { $, clamp, easeInOut, easeOut, lerp, motion, onScreen, onTheme, painter, playhead, range, root, scene, tween, view } from './lib.js';
import { horizon, light } from './sky.js';

/* The phones stand on the horizon from the opening. The scroll picks a phone and the wheel turns to it in its own
   time; halfway round, the sun comes up (it goes down for a visitor in the light theme) and every screen changes. */
const SCREENS = [
    ['home', 'Home', "Today's number, and what is about to go over."],
    ['add', 'Add', 'The amount first, then your usual categories.'],
    ['spend', 'Spend', 'Every entry, with the filters behind one button.'],
    ['plan', 'Plan', 'Each budget measured against its own pace.'],
    ['goals', 'Goals', 'What you are saving for, and how far along it is.'],
    ['insights', 'Insights', 'This month against the same days of the last one.'],
];
const LAST = SCREENS.length - 1, FOOT = 5;
const section = $('[data-rim]'), pin = $('[data-rim-pin]'), wheel = $('[data-rim-wheel]'), captions = $('[data-rim-captions]');
const before = $('[data-rim-before]'), after = $('[data-rim-after]');
onTheme(() => {
    const titles = ['Calm in the dark.', 'Clear by day.'];
    [before.textContent, after.textContent] = root.dataset.theme === 'light' ? titles.reverse() : titles;
});
const names = document.createElement('div');
names.className = 'rim__names';
captions.append(names);
/* The first phone was already up while the stage came in, so it gets a shorter stretch than the rest. */
const STRETCH = 5.6, phoneAt = p => Math.min(LAST, Math.floor(p * STRETCH + 0.4));
const visit = i => { asked = performance.now() + 2500; scrollTo({ top: light.rim.top + (light.rim.len * (i + 0.1)) / STRETCH }); };
let asked = 0;
const phones = SCREENS.map(([, name, text], i) => {
    const phone = document.createElement('div');
    phone.className = 'phone rim__phone';
    phone.innerHTML = `<span class="phone__body" aria-hidden="true"></span><div class="phone__screen">${['night', 'dawn'].map(when => ['dark', 'light'].map(look => `<img class="shot shot--${look} ${when}" width="640" height="1385" alt="${when === 'night' && look === 'dark' ? `Pace, the ${name} page.` : ''}">`).join('')).join('')}</div>`;
    phone.addEventListener('click', () => { if (light.rim) visit(i); });
    wheel.append(phone);
    const caption = document.createElement('p'), button = document.createElement('button');
    caption.textContent = text;
    captions.append(caption);
    button.type = 'button';
    button.textContent = name;
    button.addEventListener('click', () => visit(i));
    names.append(button);
    return phone;
});
onScreen(section, near => {
    if (!near) return;
    phones.forEach((phone, i) => {
        for (const img of phone.querySelectorAll('img:not([src])')) img.src = `assets/shots/${SCREENS[i][0]}-${img.classList.contains('shot--light') ? 'light' : 'dark'}-sm.webp`;
    });
}, { rootMargin: '250% 0px' });

if (motion) {
    /* The whole sunrise happens between the third phone and the fourth. The page after it is in daylight, so at the
       very end the scroll pulls the sun up if the clock hasn't yet, and back down at the start on the way up. */
    const SUN = [0, 0.14, 0.28, 0.74, 0.87, 1], DUSK = 2, DAWN = 3;
    let step = 0.3, reach = 40, drawn = '', along = 0, current = null;
    const head = playhead({
        ms: (from, to) => ((from === DUSK && to === DAWN) || (from === DAWN && to === DUSK) ? 1200 : 560 + 120 * Math.abs(to - from)) / (performance.now() < asked ? 1.8 : along === 1 ? 1.5 : 1),
        next(at, aim) {
            const way = Math.sign(aim - at), [near, far] = way > 0 ? [DUSK, DAWN] : [DAWN, DUSK];
            if (Math.abs(aim - at) <= 2 || at === near) return at + way;
            return (near - at) * way > 0 ? near : (at - far) * way >= 0 ? aim : at + way;
        },
        hold: (at, aim) => (aim - at > 2 ? 160 : 340),
        ease: () => 1,
        draw() {},
    });
    const draw = () => {
        const i = Math.min(LAST - 1, Math.floor(head.at));
        light.turn = clamp(lerp(SUN[i], SUN[i + 1], head.at - i), along < 0.86 ? 0 : lerp(0.28, 0.74, range(along, 0.86, 1)), along > 0.14 ? 1 : lerp(0.28, 1, along / 0.14));
        const p = light.turn, at = head.at - (1 - easeOut(light.enter)) * 1.6;
        const key = `${at.toFixed(4)} ${p.toFixed(4)} ${step}`;
        if (key === drawn) return;
        drawn = key;
        light.rot = -at * step;
        const up = easeInOut(range(p, 0.42, 0.62));
        wheel.style.setProperty('--day', up.toFixed(4));
        phones.forEach((phone, n) => {
            const angle = (n - at) * step, seen = Math.abs(angle) < 1.15;
            phone.style.visibility = seen ? '' : 'hidden';
            if (seen) phone.style.transform = `translateY(var(--stand)) rotate(${angle.toFixed(4)}rad)`;
            const caption = captions.children[n + 1];
            caption.style.opacity = clamp(1.5 - Math.abs(n - at) * 3.4) * range(light.enter, 0.6, 0.95);
            caption.style.transform = `translateX(${((n - at) * 60).toFixed(1)}px)`;
        });
        captions.classList.toggle('is-day', p > 0.52);
        names.style.opacity = range(light.enter, 0.6, 0.95);
        const here = names.children[clamp(Math.round(at), 0, LAST)];
        if (here !== current) { current?.removeAttribute('aria-current'); here.setAttribute('aria-current', 'true'); current = here; }
        const late = root.dataset.theme === 'light' ? 0.05 : 0;
        const turned = easeInOut(range(p, 0.44 + late, 0.58 + late)), swap = turned === 0 ? 0 : turned === 1 ? 100 : lerp(50 - reach, 50 + reach, turned);
        before.style.clipPath = `inset(-20% -5% -20% ${swap.toFixed(2)}%)`;
        after.style.clipPath = `inset(-20% ${(100 - swap).toFixed(2)}% -20% -5%)`;
        pin.style.setProperty('--edge', `${swap.toFixed(2)}%`);
        pin.classList.toggle('is-turning', swap > 0 && swap < 100);
    };
    light.rim = scene(section, {
        pin,
        onMeasure() {
            const { w } = view, h = pin.offsetHeight, title = $('#rim-title');
            const limb = h - clamp(h * 0.15, 126, 150), top = title.offsetTop + title.offsetHeight + clamp(h * 0.03, 14, 34);
            const ph = Math.min(limb - top - FOOT, w * 0.7 * 2.073), pw = ph / 2.073;
            const R = Math.max(w * 0.95, 760);
            step = (pw * (w < 700 ? 1.34 : 1.62)) / (R + ph * 0.32);
            horizon.rim = { limb, R, tick: step / 7 };
            wheel.style.setProperty('--pw', `${pw.toFixed(1)}px`);
            wheel.style.setProperty('--stand', `${(limb - ph - FOOT).toFixed(1)}px`);
            wheel.style.setProperty('--origin', `${(ph + FOOT + R).toFixed(1)}px`);
            reach = Math.max(...[before, after].map(node => { const words = document.createRange(); words.selectNodeContents(node); return (words.getBoundingClientRect().width / w) * 50 + 1.5; }));
            drawn = '';
        },
        update(p) {
            along = p;
            if (view.leap) head.jump(phoneAt(p)); else head.go(phoneAt(p));
        },
    });
    painter(() => {
        const past = view.y - light.rim.top - light.rim.len > view.h;
        if ((past || light.enter === 0) && head.at !== head.aim) head.jump(head.aim);
        if (light.enter > 0) draw(); else light.turn = 0;
    });

    /* ───────── The laptop opens as it comes up the page ───────── */
    const lid = $('[data-laptop-lid]');
    const openTo = k => {
        lid.style.transform = `rotateX(${lerp(-88, 0, easeInOut(k)).toFixed(2)}deg)`;
        lid.style.setProperty('--on', range(k, 0.42, 0.85).toFixed(3));
    };
    let opened = false;
    openTo(0);
    onScreen($('[data-laptop]'), on => {
        if (!on || opened) return;
        opened = true;
        if (view.pace > 0.7) openTo(1); else tween(0, 1, 1300, openTo, k => k);
    }, { threshold: 0.3 });
}
