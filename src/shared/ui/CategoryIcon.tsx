import {
    Baby, Banknote, Bike, BookOpen, Briefcase, Building2, Bus, Car, Clapperboard, Coffee, CreditCard,
    Dumbbell, Fuel, Gamepad2, Gift, GraduationCap, HandHeart, HeartPulse, Hotel, House, Laptop, Music,
    PawPrint, PiggyBank, Pill, Plane, Receipt, Repeat, Scissors, Shield, Shirt, ShoppingBag, ShoppingBasket,
    Smartphone, Sofa, Tag, TrendingUp, Undo2, Utensils, Wifi, Wine, Wrench, Zap, Landmark, type LucideIcon,
} from 'lucide-react';
import { categoryIconKey, categoryTone, type CategoryIconKey } from '@/shared/lib/categoryIcon';

const ICONS: Record<CategoryIconKey, LucideIcon> = {
    groceries: ShoppingBasket,
    coffee: Coffee,
    drinks: Wine,
    food: Utensils,
    fuel: Fuel,
    transit: Bus,
    car: Car,
    bike: Bike,
    travel: Plane,
    stay: Hotel,
    clothes: Shirt,
    shopping: ShoppingBag,
    subscriptions: Repeat,
    games: Gamepad2,
    music: Music,
    entertainment: Clapperboard,
    medicine: Pill,
    health: HeartPulse,
    fitness: Dumbbell,
    debt: CreditCard,
    'personal-care': Scissors,
    internet: Wifi,
    phone: Smartphone,
    utilities: Zap,
    bills: Receipt,
    home: House,
    furniture: Sofa,
    repairs: Wrench,
    education: GraduationCap,
    books: BookOpen,
    kids: Baby,
    pets: PawPrint,
    gifts: Gift,
    charity: HandHeart,
    insurance: Shield,
    taxes: Landmark,
    salary: Briefcase,
    freelance: Laptop,
    business: Building2,
    investments: TrendingUp,
    savings: PiggyBank,
    refunds: Undo2,
    cash: Banknote,
    other: Tag,
};

export function CategoryIcon({ iconKey, className, strokeWidth = 1.5 }: { iconKey: CategoryIconKey; className?: string; strokeWidth?: number }) {
    const Icon = ICONS[iconKey];
    return <Icon aria-hidden="true" className={className} strokeWidth={strokeWidth} />;
}

/** A category's icon from its stored key or name, in the category colour;
 * nothing when neither suggests one. */
export function CategoryGlyph({ icon, name, color, className }: { icon?: string; name?: string; color?: string; className?: string }) {
    const key = categoryIconKey({ icon, name });
    if (!key) return null;
    return (
        <span className="inline-flex shrink-0" style={{ color: categoryTone(color) }}>
            <CategoryIcon iconKey={key} strokeWidth={1.75} className={className} />
        </span>
    );
}
