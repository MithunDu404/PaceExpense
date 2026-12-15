import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCaptureTextLocally } from '@/features/capture/captureParse';
import type { Category, Transaction } from '@/shared/types';

const categories: Category[] = [
    { id: 'food', name: 'Food', icon: '🍔', color: '#000', type: 'expense' },
    { id: 'salary', name: 'Salary', icon: '💰', color: '#000', type: 'income' },
];

const history: Transaction[] = [
    { id: '1', amount: 40, type: 'expense', categoryId: 'food', description: 'chai stall', date: '2026-12-01' },
    { id: '2', amount: 50, type: 'expense', categoryId: 'food', description: 'chai stall', date: '2026-12-02' },
];

describe('parseCaptureTextLocally', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 11, 10, 12));
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('resolves a repeat merchant fully, so no AI call is needed', () => {
        const result = parseCaptureTextLocally('chai stall 45 yesterday', { categories, transactions: history });
        expect(result.allHighConfidence).toBe(true);
        expect(result.drafts[0]).toMatchObject({ amount: 45, type: 'expense', categoryId: 'food', date: '2026-12-09' });
    });

    it('reads currency-prefixed amounts with separators and credit keywords', () => {
        const result = parseCaptureTextLocally('Salary credited Rs. 1,20,000.50 today', { categories, transactions: [] });
        expect(result.drafts[0]).toMatchObject({ amount: 120000.5, type: 'income', categoryId: 'salary', date: '2026-12-10' });
    });

    it('marks a line with no known category as low confidence', () => {
        const result = parseCaptureTextLocally('random thing 99', { categories, transactions: [] });
        expect(result.allHighConfidence).toBe(false);
        expect(result.drafts[0].confidence).toBe('low');
    });

    it('produces one draft per non-empty line', () => {
        const result = parseCaptureTextLocally('chai stall 40 today\n\nchai stall 60 yesterday', { categories, transactions: history });
        expect(result.drafts).toHaveLength(2);
    });

    it('returns nothing for empty input', () => {
        expect(parseCaptureTextLocally('   ', { categories, transactions: [] })).toEqual({ drafts: [], allHighConfidence: false, categoryOnly: [] });
    });

    const lived: Transaction[] = ['Lunch', 'Lunch', 'Auto', 'Auto', 'Petrol', 'Petrol', 'Swiggy', 'Swiggy', 'Chai', 'Chai'].map((description, i) => ({
        id: `h${i}`, amount: 100, type: 'expense', categoryId: 'food', description, date: '2026-12-01',
    }));
    const read = (text: string) => {
        const r = parseCaptureTextLocally(text, { categories, transactions: lived });
        return { sure: r.allHighConfidence, rows: r.drafts.map(d => [d.amount, d.description, d.date.slice(5)]) };
    };

    it('needs no date to be sure: a plain note is today', () => {
        expect(read('lunch 250')).toEqual({ sure: true, rows: [[250, 'Lunch', '12-10']] });
        expect(read('spent 60 on chai yesterday')).toEqual({ sure: true, rows: [[60, 'Chai', '12-09']] });
    });

    it('splits several payments and never drops one', () => {
        expect(read('lunch 250 and auto 80')).toEqual({ sure: true, rows: [[250, 'Lunch', '12-10'], [80, 'Auto', '12-10']] });
        expect(read('lunch 250 auto 80').rows).toEqual([[250, 'Lunch', '12-10'], [80, 'Auto', '12-10']]);
        expect(read('250 lunch, 80 auto').rows).toEqual([[250, 'Lunch', '12-10'], [80, 'Auto', '12-10']]);
        // One date for two payments could mean either, so the AI (or the user) decides.
        expect(read('lunch 250, auto 80 yesterday')).toEqual({ sure: false, rows: [[250, 'Lunch', '12-09'], [80, 'Auto', '12-09']] });
        expect(read('bread and butter 50').rows).toEqual([[50, 'Bread and butter', '12-10']]);
    });

    it('reads amounts the way people write them', () => {
        expect(read('swiggy 1,250.50').rows[0][0]).toBe(1250.5);
        expect(read('petrol 1.5k').rows[0][0]).toBe(1500);
        expect(read('rent 1,00,000').rows[0][0]).toBe(100000);
        expect(read('auto 80rs').rows[0]).toEqual([80, 'Auto', '12-10']);
        expect(read('chai 8').rows[0][0]).toBe(8);
    });

    it('does not take quantities or dates for money', () => {
        expect(read('lunch 2 plates 250').rows).toEqual([[250, 'Lunch 2 plates', '12-10']]);
        expect(read('petrol 10 litres 1050').rows[0][0]).toBe(1050);
        expect(read('auto 80 on 5 dec').rows).toEqual([[80, 'Auto', '12-05']]);
        expect(read('market 20').rows).toEqual([[20, 'Market', '12-10']]);
        expect(read('lunch 250 day before yesterday').rows[0][2]).toBe('12-08');
        expect(read('12 idli 84').sure).toBe(false);
    });

    it('leaves splits, word numbers and future dates to the AI', () => {
        for (const text of ['lunch 250 split with Rahul', 'lunch two fifty', 'petrol 500 tomorrow', 'lunch 250 31/02/2026', 'lunch 250 12/12/2027']) {
            expect(read(text).sure, text).toBe(false);
        }
    });

    it('reads bank messages: the payee, the direction and not the balance', () => {
        const one = (text: string) => parseCaptureTextLocally(text, { categories, transactions: lived }).drafts;
        expect(one('Rs.500.00 debited from A/c XX1234 on 08-12-26 to Swiggy. Avl Bal Rs.10,000')).toMatchObject([{ amount: 500, type: 'expense', description: 'Swiggy', date: '2026-12-08', categoryId: 'food', confidence: 'high' }]);
        expect(one('ICICI Bank Acct XX123 debited for Rs 250.00 on 09-Dec-26; ZOMATO LTD credited. UPI:412345678901.')).toMatchObject([{ amount: 250, type: 'expense', description: 'Zomato Ltd', date: '2026-12-09' }]);
        expect(one('Sent Rs.250 from HDFC Bank A/c XX12 to BIG BAZAAR STORE on 08-12-26. Not you? Call 1800')).toMatchObject([{ amount: 250, description: 'Big Bazaar Store' }]);
        expect(one('Rs 700 credited to a/c XX99 on 09-12-26 by VPA ravi.k@okaxis')).toMatchObject([{ amount: 700, type: 'income', description: 'Ravi K' }]);
        expect(one('Your a/c XX12 is debited\nby Rs 90 on 09-12-26 to VPA chai@ybl\nAvl Bal Rs 900\nRs 120 spent at UBER on 08-12-26').map(d => d.amount)).toEqual([90, 120]);
    });

    it('keeps OTP messages out', () => {
        expect(parseCaptureTextLocally('123456 is your OTP for Rs 500 at Amazon', { categories, transactions: [] }).drafts).toEqual([]);
    });
});
