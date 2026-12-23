import { $, $$, CATS, clamp, job, motion, onSettle, rowHtml, sleep } from './lib.js';

const box = $('[data-tell]'), panel = $('[data-tell-panel]'), input = $('[data-tell-input]'), rows = $('[data-tell-rows]');
const status = $('[data-tell-status]'), add = $('[data-tell-add]'), foot = $('[data-tell-foot]');
const tabs = $$('[data-mode]'), ink = $('[data-tell-ink]'), dwell = $('i', ink);
const STOP = Symbol('stopped');
/* Until someone stops to look, the panel shows the finished reading; `lively` is when it is acted out. */
let run = 0, auto = motion, lively = false, count = 0;
/** Waits, then stops the script it runs in if another one has started. */
async function wait(ms, id) {
    if (lively) await sleep(ms);
    if (id !== run) throw STOP;
}

/** A copy of `from` travels to `to`, which stays unseen until it lands. X and Y ease apart, so the path bends. */
async function fly(from, to, sign = '') {
    if (!lively) return;
    from.classList.add('is-lifted');
    to.style.visibility = 'hidden';
    const o = box.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect(), look = getComputedStyle(from);
    const node = document.createElement('span'), inner = document.createElement('span');
    node.className = 'flyer';
    if (from.classList.contains('amt') || sign) inner.className = 'amt';
    inner.style.cssText = `font: ${getComputedStyle(to).fontWeight} ${look.fontSize}/1.2 ${look.fontFamily}; letter-spacing: ${look.letterSpacing}; color: ${look.color}`;
    inner.textContent = to.textContent;
    if (sign) inner.innerHTML = `<i>${sign}</i>${to.textContent.slice(sign.length)}`;
    node.append(inner);
    box.append(node);
    const { width, height } = inner.getBoundingClientRect(), k = b.width / width;
    const x0 = (sign ? a.right - width : a.left) - o.left, y0 = a.top + (a.height - height) / 2 - o.top;
    const x1 = b.left - o.left, y1 = b.top + (b.height - height * k) / 2 - o.top;
    const timing = { duration: clamp(440 + Math.hypot(x1 - x0, y1 - y0) * 0.55, 520, 900), fill: 'both' };
    node.animate({ transform: [`translateX(${x0}px)`, `translateX(${x1}px)`] }, { ...timing, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' });
    const flight = inner.animate({ transform: [`translateY(${y0}px) scale(1)`, `translateY(${y1}px) scale(${k})`], color: [look.color, getComputedStyle(to).color] }, { ...timing, easing: 'cubic-bezier(0.25, 0.1, 0.1, 1)' });
    if (sign) inner.firstChild.animate({ opacity: [0, 1] }, { ...timing, easing: 'ease-in' });
    await flight.finished;
    node.remove();
    to.style.visibility = '';
}
function addRow({ when, ...entry }) {
    const li = document.createElement('li');
    li.innerHTML = rowHtml({ ...entry, sub: `${CATS[entry.cat].name} · <span data-when>${when}</span>` });
    rows.append(li);
    count++;
    return { title: $('.row__t b', li), amount: $('.row__a', li), when: $('[data-when]', li), sign: entry.income ? '+₹' : '−₹' };
}
async function file(entry, from, amount, id) {
    const row = addRow(entry);
    const landed = [fly(from, row.title), lively ? sleep(110).then(() => fly(amount, row.amount, row.sign)) : fly(amount, row.amount, row.sign)];
    row.landed = Promise.all(landed);
    await wait(330, id);
    return row;
}
const tok = (kind, text) => `<span class="tok${kind === 'amt' ? ' amt' : ''}" data-k="${kind}">${text}</span>`;

const MODES = {
    async type(id) {
        foot.textContent = "Pace's own parser read this on the phone. No AI model was needed.";
        const kinds = { chai: 'word', auto: 'word', groceries: 'word', 40: 'amt', 120: 'amt', 840: 'amt', yesterday: 'when' };
        const text = 'chai 40, auto 120 and groceries 840 yesterday';
        input.innerHTML = `<p class="typed">${text.split(/(\s+|,)/).map(w => (kinds[w] ? tok(kinds[w], w.replace(/./g, '<u>$&</u>')) : w.replace(/\S/g, '<u>$&</u>'))).join('')}<span class="caret"></span></p>`;
        const line = $('.typed', input), caret = $('.caret', input), letters = $$('u', input);
        const after = el => { caret.style.transform = `translate(${el.offsetLeft + el.offsetWidth}px, ${el.offsetTop}px)`; };
        if (lively) {
            await wait(260, id);
            for (const [i, letter] of letters.entries()) {
                letter.classList.add('is-on');
                after(letter);
                await wait(letters[i + 1] && letter.nextSibling === null ? 88 : 30 + Math.random() * 34, id);
            }
            caret.classList.add('is-idle');
            await wait(420, id);
        }
        caret.remove();
        line.classList.add('is-read');
        status.textContent = '3 entries to check';
        await wait(420, id);
        const words = $$('[data-k=word]', line), amounts = $$('[data-k=amt]', line), when = $('[data-k=when]', line), made = [];
        for (const [i, entry] of [{ cat: 'food', title: 'Chai', amount: 40 }, { cat: 'transport', title: 'Auto', amount: 120 }, { cat: 'food', title: 'Groceries', amount: 840 }].entries()) {
            made.push(await file({ ...entry, when: 'Yesterday' }, words[i], amounts[i], id));
            if (lively) made[i].when.style.visibility = 'hidden';
        }
        await wait(240, id);
        await Promise.all(made.flatMap(row => [row.landed, fly(when, row.when)]));
        await wait(0, id);
    },
    async voice(id) {
        foot.textContent = 'Heard by your browser, or by Deepgram or Gemini on your own key.';
        const bars = 44, levels = Array(bars).fill(0.03);
        input.innerHTML = `<div><div class="wave" aria-hidden="true">${'<i></i>'.repeat(bars)}</div><p class="voice-text"></p></div>`;
        const said = $('.voice-text', input), wave = $$('.wave i', input);
        const words = 'paid twelve hundred for electricity and six forty nine for netflix'.split(' ');
        if (lively) {
            let loud = 0, level = 0, next = 0;
            job(t => {
                if (id !== run) return false;
                loud *= 0.93;
                level += (loud - level) * 0.4;
                if (t < next) return true;
                next = t + 42;
                levels.push(clamp(0.03 + level * (0.45 + Math.random() * 0.75), 0.03, 1));
                levels.shift();
                wave.forEach((bar, i) => { bar.style.transform = `scaleY(${levels[i].toFixed(3)})`; });
                return true;
            });
            await wait(420, id);
            for (const word of words) {
                loud = 0.75 + Math.random() * 0.3;
                said.insertAdjacentHTML('beforeend', `<span class="heard">${word}</span> `);
                await wait(120 + word.length * 26, id);
                if (word.length > 7) loud = 0.8;
                await wait(90, id);
            }
            await wait(520, id);
        }
        said.innerHTML = `paid ${tok('amt', '1,200')} for ${tok('word', 'electricity')} and ${tok('amt', '649')} for ${tok('word', 'Netflix')}`;
        said.classList.add('is-read');
        status.textContent = '2 entries to check';
        await wait(520, id);
        const names = $$('[data-k=word]', said), amounts = $$('[data-k=amt]', said);
        const first = await file({ cat: 'bills', title: 'Electricity', when: 'Today', amount: 1200 }, names[0], amounts[0], id);
        const second = await file({ cat: 'fun', title: 'Netflix', when: 'Today', amount: 649 }, names[1], amounts[1], id);
        await Promise.all([first.landed, second.landed]);
        await wait(0, id);
    },
    async photo(id) {
        foot.textContent = 'The photo goes to the vision model you picked, on your own key.';
        input.innerHTML = `<div class="receipt-stage"><div class="receipt">
            <p class="c t"><span data-hit>CTR · MALLESHWARAM</span></p><p class="c">16-12-2026 · 09:12</p><hr>
            <p><span>2 × Benne masala dosa</span><span class="amt">180.00</span></p>
            <p><span>2 × Filter coffee</span><span class="amt">60.00</span></p><hr>
            <p class="t"><span>TOTAL</span><span class="amt" data-hit>₹240.00</span></p>
            <p class="c">Thank you · visit again</p><span class="scan"></span></div></div>`;
        const [shop, total] = $$('[data-hit]', input), paper = $('.receipt', input);
        if (lively) {
            await wait(820, id);
            const ms = 1500, depth = el => (el.offsetTop + el.offsetHeight) / paper.offsetHeight;
            $('.scan', input).animate([{ translate: '0 -100%', opacity: 1 }, { translate: '0 0', opacity: 1, offset: 0.9 }, { translate: '0 0', opacity: 0 }], { duration: ms, easing: 'linear' });
            await wait(ms * 0.9 * depth(shop), id);
            shop.classList.add('hit');
            await wait(ms * 0.9 * (depth(total) - depth(shop)), id);
        }
        shop.classList.add('hit');
        total.classList.add('hit');
        status.textContent = "1 entry, the bill's total";
        await wait(560, id);
        const row = await file({ cat: 'food', title: 'CTR Malleshwaram', when: 'Today', amount: 240 }, shop, total, id);
        await row.landed;
        await wait(0, id);
    },
    async csv(id) {
        foot.textContent = 'Read in code. A model sees only the descriptions, with long numbers blanked.';
        const lines = [
            ['12/12', 'UPI/DR/434812765123/', 'SWIGGY', '/YESB', '412.00', { cat: 'food', title: 'Swiggy', when: '12 Dec', amount: 412 }],
            ['13/12', 'UPI/DR/434901238847/', 'BESCOM', '/HDFC', '1,412.00', { cat: 'bills', title: 'BESCOM', when: '13 Dec', amount: 1412 }],
            ['14/12', 'POS 482190007712 ', 'DECATHLON SPORTS', '', '2,499.00', { cat: 'shop', title: 'Decathlon Sports', when: '14 Dec', amount: 2499 }],
            ['15/12', 'NEFT/CR/', 'NORTHWIND LABS', '/SALARY', '+68,000.00', { cat: 'salary', title: 'Northwind Labs', when: '15 Dec', amount: 68000, income: true }],
        ];
        input.innerHTML = `<table class="csv"><thead><tr><th>Date</th><th>Narration</th><th>Amount</th></tr></thead><tbody>${lines.map(([date, before, name, rest, amount], i) => `<tr style="--i:${i}"><td>${date}</td><td>${before.replace(/\d{9,}/, '<span data-num>$&</span>')}<span class="name">${name}</span>${rest}</td><td><span class="amt">${amount}</span></td></tr>`).join('')}</tbody></table>`;
        await wait(900, id);
        const numbers = $$('[data-num]', input);
        for (let i = 0; i < 12; i++) {
            for (const n of numbers) { n.classList.add('blank'); n.textContent = '•'.repeat(i + 1) + n.textContent.slice(i + 1); }
            await wait(34, id);
        }
        status.textContent = '4 entries, sorted by your history';
        await wait(320, id);
        const landing = [];
        for (const [i, tr] of $$('tbody tr', input).entries()) {
            tr.classList.add('is-on');
            const row = await file(lines[i][5], $('.name', tr), $('.amt', tr), id);
            landing.push(row.landed.then(() => { tr.classList.replace('is-on', 'is-done'); }));
        }
        await Promise.all(landing);
        await wait(0, id);
    },
};

function moveInk(tab) {
    ink.style.transform = `translateX(${tab.offsetLeft + parseFloat(getComputedStyle(tab).paddingLeft)}px) scaleX(${(tab.offsetWidth - parseFloat(getComputedStyle(tab).paddingLeft) - parseFloat(getComputedStyle(tab).paddingRight)) / 100})`;
}
let mode = 'type';
async function play(next) {
    const id = ++run;
    mode = next;
    for (const t of tabs) {
        const on = t.dataset.mode === next;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        if (on) { moveInk(t); panel.setAttribute('aria-labelledby', t.id); }
    }
    for (const a of dwell.getAnimations()) a.cancel();
    for (const f of $$('.flyer', box)) f.remove();
    add.classList.remove('is-on', 'is-pressed');
    add.disabled = true;
    try {
        if (rows.children.length) {
            for (const el of [input, rows]) el.animate({ opacity: [1, 0] }, { duration: lively ? 180 : 0, fill: 'forwards' });
            await wait(180, id);
        }
        rows.replaceChildren();
        for (const el of [input, rows]) for (const a of el.getAnimations()) a.cancel();
        count = 0;
        status.textContent = 'Reading';
        await MODES[next](id);
        add.textContent = `Add ${count} ${count === 1 ? 'entry' : 'entries'}`;
        add.classList.add('is-on');
        add.disabled = false;
        if (!auto || !lively) return;
        await dwell.animate({ transform: ['scaleX(0)', 'scaleX(1)'] }, { duration: 3400, fill: 'forwards' }).finished;
        if (id !== run) return;
        press();
        await wait(760, id);
        play(tabs[(tabs.findIndex(t => t.dataset.mode === mode) + 1) % tabs.length].dataset.mode);
    } catch (e) {
        if (e !== STOP && e.name !== 'AbortError') throw e;
    }
}
function press() {
    add.classList.add('is-pressed');
    add.disabled = true;
    status.textContent = `Added ${count} ${count === 1 ? 'entry' : 'entries'}`;
    [...rows.children].forEach((li, i) => { li.style.setProperty('--dl', `${i * 60}ms`); li.classList.add('is-saved'); });
}
function choose(next) {
    auto = false;
    lively = motion;
    status.setAttribute('aria-live', 'polite');
    play(next);
}
for (const [i, t] of tabs.entries()) {
    t.id = `tell-tab-${t.dataset.mode}`;
    t.setAttribute('aria-controls', panel.id);
    t.addEventListener('click', () => choose(t.dataset.mode));
    t.addEventListener('keydown', e => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!step) return;
        const next = tabs[(i + step + tabs.length) % tabs.length];
        next.focus();
        choose(next.dataset.mode);
    });
}
add.addEventListener('click', () => { auto = false; for (const a of dwell.getAnimations()) a.cancel(); press(); });
addEventListener('resize', () => moveInk(tabs.find(t => t.dataset.mode === mode)));
document.fonts.ready.then(() => moveInk(tabs.find(t => t.dataset.mode === mode)));
play('type');
if (motion) onSettle(status, on => {
    if (!auto || lively === on) return;
    lively = on;
    play(mode);
}, { rootMargin: '0px 0px -35% 0px' });
