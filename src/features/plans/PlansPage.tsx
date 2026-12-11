import { Segmented } from '@/shared/ui/Segmented';
import { BudgetsPage } from '@/features/plans/budgets/BudgetsPage';
import { GoalsPage } from '@/features/plans/goals/GoalsPage';

interface PlansPageProps {
    activeTab: 'budgets' | 'goals';
    onTabChange: (tab: 'budgets' | 'goals') => void;
}

/** Thin shell merging Budgets and Goals into one mobile destination — both
 * are "targets over time". #budgets and #goals stay independently valid
 * routes; this just picks which one is showing. Content redesign for each
 * tab happens where BudgetsPage/GoalsPage are themselves touched. */
export function PlansPage({ activeTab, onTabChange }: PlansPageProps) {
    return (
        <div className="space-y-6 mx-auto max-w-[1120px] lg:px-4">
            <div className="space-y-2">
                <h1 className="text-title-lg font-semibold text-ink">Plan</h1>
                <div className="border-b border-line">
                    <Segmented
                        aria-label="Plans view"
                        variant="tabs"
                        size="sm"
                        value={activeTab}
                        onChange={onTabChange}
                        options={[
                            { value: 'budgets', label: 'Budgets' },
                            { value: 'goals', label: 'Goals' },
                        ]}
                    />
                </div>
            </div>
            {activeTab === 'budgets' ? <BudgetsPage /> : <GoalsPage />}
        </div>
    );
}
