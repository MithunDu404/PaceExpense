import { type LucideIcon } from 'lucide-react';

interface NavLinkProps {
    icon: LucideIcon;
    label: string;
    active: boolean;
    onClick: () => void;
}

export function NavLink({ icon: Icon, label, active, onClick }: NavLinkProps) {
    return (
        <button
            onClick={onClick}
            aria-current={active ? 'page' : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-body font-medium transition-colors duration-150 group ${active
                ? 'bg-raised text-ink'
                : 'text-ink-dim hover:bg-raised hover:text-ink'
                }`}
        >
            <div className={`w-8 h-8 rounded-sm flex items-center justify-center transition-colors ${active
                ? 'text-ink'
                : 'text-ink-faint group-hover:text-ink-dim'
                }`}>
                <Icon className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <span>{label}</span>
            {active && (
                <div className="ml-auto w-1.5 h-1.5 rounded-[1px] bg-accent" aria-hidden="true" />
            )}
        </button>
    );
}
