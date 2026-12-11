const STOP_WORDS = new Set(['and', 'of', 'the']);
const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

function candidates(name: string): string[] {
    const words = name
        .toUpperCase()
        .split(/[^A-Z0-9]+/)
        .filter(w => w && !STOP_WORDS.has(w.toLowerCase()));
    if (words.length === 0) return ['··'];
    const first = words[0][0];
    const list: string[] = [];
    if (words.length > 1) list.push(first + words[1][0]);
    const rest = words.join('').slice(1).split('');
    for (const letter of rest.filter(l => !VOWELS.has(l))) list.push(first + letter);
    for (const letter of rest.filter(l => VOWELS.has(l))) list.push(first + letter);
    return list.length ? list : [first + first];
}

/** Two-letter codes that stand in for category icons ("Food & Dining" → FD,
 * "Transport" → TR, "Travel" → TV). Assigned in the given order so codes stay
 * unique and stable as long as category order is stable. */
export function categoryCodes(categories: { id: string; name: string }[]): Map<string, string> {
    const taken = new Set<string>();
    const codes = new Map<string, string>();
    for (const category of categories) {
        const options = candidates(category.name);
        const code = options.find(c => !taken.has(c)) ?? options[0];
        taken.add(code);
        codes.set(category.id, code);
    }
    return codes;
}
