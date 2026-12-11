/** Category icons are stored as one of these keys in the category's `icon`
 * column. `match` lets a category without a key (older data held emoji there)
 * get an icon from its name; the first rule that matches wins, so specific
 * words sit above general ones ("groceries" before "food"). */
const RULES = [
    { key: 'groceries', label: 'Groceries', match: /grocer|supermarket|kirana|vegetable|bigbasket|blinkit|zepto/ },
    { key: 'coffee', label: 'Coffee', match: /coffee|cafe|caf[eé]|chai|\btea\b|snack/ },
    { key: 'drinks', label: 'Drinks', match: /drink|\bbar\b|pub|alcohol|beer|wine|liquor/ },
    { key: 'food', label: 'Food', match: /food|dining|restaurant|meal|lunch|dinner|breakfast|\beat|swiggy|zomato|takeaway/ },
    { key: 'fuel', label: 'Fuel', match: /fuel|petrol|diesel|\bgas\b|\bcng\b|\bev\b|charging/ },
    { key: 'transit', label: 'Transit', match: /\bbus\b|metro|train|rail|transit|commute/ },
    { key: 'car', label: 'Car', match: /transport|\bcar\b|\bcabs?\b|taxi|uber|\bola\b|auto|vehicle|parking|toll|ride/ },
    { key: 'bike', label: 'Bike', match: /bike|cycle|scooter|rapido/ },
    { key: 'travel', label: 'Travel', match: /travel|flight|trip|holiday|vacation|airfare/ },
    { key: 'stay', label: 'Stay', match: /hotel|stay|lodging|airbnb|hostel/ },
    { key: 'clothes', label: 'Clothes', match: /cloth|apparel|fashion|shoe|wear/ },
    { key: 'shopping', label: 'Shopping', match: /shop|amazon|flipkart|myntra|purchase|order/ },
    { key: 'subscriptions', label: 'Subscriptions', match: /subscri|membership|netflix|spotify|prime|ott/ },
    { key: 'games', label: 'Games', match: /gam(e|ing)|playstation|xbox|steam/ },
    { key: 'music', label: 'Music', match: /music|concert|song/ },
    { key: 'entertainment', label: 'Entertainment', match: /entertain|movie|cinema|theat|film|show|\bfun\b|leisure|hobby|outing/ },
    { key: 'medicine', label: 'Medicine', match: /medicine|pharma|chemist|drug|pill/ },
    { key: 'health', label: 'Health', match: /health|medical|doctor|hospital|clinic|dental/ },
    { key: 'fitness', label: 'Fitness', match: /gym|fitness|sport|yoga|workout/ },
    { key: 'gifts', label: 'Gifts', match: /gift|present|birthday|wedding/ },
    { key: 'debt', label: 'Loans & cards', match: /loan|\bemis?\b|credit|card|debt|interest paid/ },
    { key: 'personal-care', label: 'Personal care', match: /personal|salon|grooming|beauty|haircut|spa|cosmetic|self.?care/ },
    { key: 'internet', label: 'Internet', match: /internet|broadband|wi-?fi|fiber|fibre/ },
    { key: 'phone', label: 'Phone', match: /phone|mobile|recharge|airtel|\bjio\b|\bvi\b/ },
    { key: 'utilities', label: 'Utilities', match: /utilit|electric|power|water|\bgas bill|energy/ },
    { key: 'bills', label: 'Bills', match: /bill|invoice|due/ },
    { key: 'home', label: 'Home', match: /rent|hous|home|mortgage|flat|apartment|society|maintenance/ },
    { key: 'furniture', label: 'Furniture', match: /furniture|decor|appliance|household/ },
    { key: 'repairs', label: 'Repairs', match: /repair|service|plumb|electrician|fix/ },
    { key: 'education', label: 'Education', match: /educat|school|college|course|tuition|class|fees|exam|universit/ },
    { key: 'books', label: 'Books', match: /book|kindle|reading|stationery/ },
    { key: 'kids', label: 'Kids', match: /kid|child|baby|daycare|toy/ },
    { key: 'pets', label: 'Pets', match: /\bpet|dog|cat\b|vet/ },
    { key: 'charity', label: 'Charity', match: /charit|donat|temple|church|mosque|zakat|tithe/ },
    { key: 'insurance', label: 'Insurance', match: /insur|policy|premium|lic\b/ },
    { key: 'taxes', label: 'Taxes', match: /tax|gst|govern|fine|penalt/ },
    { key: 'salary', label: 'Salary', match: /salary|wage|payroll|paycheck|stipend|job|income/ },
    { key: 'freelance', label: 'Freelance', match: /freelanc|contract|consult|client|\bside\b/ },
    { key: 'business', label: 'Business', match: /business|sales|shop income|revenue/ },
    { key: 'investments', label: 'Investments', match: /invest|stock|share|dividend|mutual|\bsip\b|crypto|trading|return/ },
    { key: 'savings', label: 'Savings', match: /saving|deposit|\bfd\b|\brd\b|piggy/ },
    { key: 'refunds', label: 'Refunds', match: /refund|cashback|reimburse|rebate/ },
    { key: 'cash', label: 'Cash', match: /cash|atm|withdraw/ },
    { key: 'other', label: 'Other', match: /other|misc|general|uncategor/ },
] as const;

export type CategoryIconKey = (typeof RULES)[number]['key'];

export const CATEGORY_ICONS: { key: CategoryIconKey; label: string }[] = RULES.map(({ key, label }) => ({ key, label }));

const KEYS = new Set<string>(RULES.map(r => r.key));

export function isCategoryIconKey(value: string | undefined | null): value is CategoryIconKey {
    return !!value && KEYS.has(value);
}

/** The icon key a name suggests, or null when nothing fits. */
export function guessCategoryIcon(name: string): CategoryIconKey | null {
    const text = name.toLowerCase();
    return RULES.find(r => r.match.test(text))?.key ?? null;
}

/** The stored key when there is one, otherwise a guess from the name. */
export function categoryIconKey(category: { icon?: string; name?: string }): CategoryIconKey | null {
    if (isCategoryIconKey(category.icon)) return category.icon;
    return category.name ? guessCategoryIcon(category.name) : null;
}

/** A category colour made legible as a line on either theme: mixed toward ink,
 * which is dark in light mode and light in dark mode. */
export function categoryTone(color: string | undefined, share = 72): string {
    return color ? `color-mix(in oklab, ${color} ${share}%, var(--color-ink))` : 'var(--color-ink-dim)';
}
