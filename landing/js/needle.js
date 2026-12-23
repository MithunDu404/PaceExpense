import { $, clamp, lerp, motion, onLayout, painter, range, smooth, view } from './lib.js';
import { light } from './sky.js';

/* Today's slice leaves the gauge, becomes the dial's needle, then the watch's hand. Every position is
   read live and depends only on the scroll, so it runs backwards too. */
if (motion) {
    const block = $('[data-needle]'), hand = $('[data-watch-hand]');
    const count = $('[data-count]');
    const slice = { node: $('.gauge__slice.is-today'), turn: () => 4, ready: () => count.dataset.stage === '4' && getComputedStyle(count).opacity === '1' };
    const dial = { node: $('.dial__head'), turn: () => 0, ready: () => true };
    const watch = { node: $('rect', hand), turn: () => parseFloat(hand.getAttribute('transform')?.slice(7) ?? 0), ready: () => view.w >= 960 };
    /* How far up the screen a needle must be to leave, and where the next one takes over. The slice waits until its scene lets go. */
    const held = y => y - Math.min(0, light.opening.top + light.opening.len - view.y);
    const hops = [[slice, dial, y => Math.min(view.h * 0.4, held(y)), 0.74], [dial, watch, () => view.h * 0.12, 0.55]], away = new Set();
    const middle = r => [r.left + r.width / 2, r.top + r.height / 2];
    const setAway = (dock, off) => {
        if (away.has(dock) === off) return;
        away[off ? 'add' : 'delete'](dock);
        dock.node.style.visibility = off ? 'hidden' : '';
    };
    let first = 0, last = 0;
    onLayout(() => {
        first = light.opening.top + light.opening.len * 0.9;
        last = $('#log').getBoundingClientRect().top + scrollY + view.h;
    });
    painter(() => {
        const { h, y: at } = view, hidden = new Set();
        let shown = false;
        for (const [from, to, leave, land] of at > first && at < last ? hops : []) {
            if (!from.ready() || !to.ready()) continue;
            const a = from.node.getBoundingClientRect(), b = to.node.getBoundingClientRect();
            const [ax, ay] = middle(a), [bx, by] = middle(b), gap = by - ay;
            const t = range(ay, leave(ay), h * land - gap);
            if (t > 0 && t < 1) {
                shown = true;
                hidden.add(from).add(to);
                const k = smooth(t), x = lerp(ax, bx, 1 - (1 - k) ** (view.w < 760 ? 7 : 4)) - Math.min(1, 1.6 * Math.sin(Math.PI * k)) * clamp(bx - 9, 0, 56), y = lerp(ay, by, k ** 1.5);
                const size = lerp(Math.min(a.width, a.height), 14, k) / 14;
                block.style.transform = `translate(${(x - 7).toFixed(1)}px, ${(y - 9).toFixed(1)}px) rotate(${lerp(from.turn(), to.turn() + 360, k).toFixed(1)}deg) scale(${size.toFixed(3)}, ${lerp(size, 1, k).toFixed(3)})`;
            } else if (t === 0 && by < h * 1.5) hidden.add(to);
        }
        block.style.opacity = shown ? 1 : 0;
        for (const dock of [slice, dial, watch]) setAway(dock, hidden.has(dock));
    });
}
