import { describe, expect, it } from 'vitest';
import { guessColumns, parseAmount, parseCsv, pickDateFormat, readStatement } from '@/features/capture/statement';

const hdfc = `HDFC BANK Ltd.,,,,,,
Statement of account,,,,,,
Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance
01/12/26,"UPI-SWIGGY-SWIGGY@YBL-YESB0YBLUPI-412345678901-PAYMENT",0000412345678901,01/12/26,"1,250.00",,"48,750.00"
03/12/26,SALARY DEC 2026 ACME PVT LTD,0000000000000001,03/12/26,,"85,000.00","1,33,750.00"
05/12/26,POS 4123XXXXXXXX1234 BIG BAZAAR,0000000000000002,05/12/26,640.50,,"1,33,109.50"
,,,,,,
STATEMENT SUMMARY,,,,,,`;

const read = (csv: string) => {
    const rows = parseCsv(csv);
    return readStatement(rows, guessColumns(rows)!).entries.map(e => [e.date, e.description, e.amount, e.type]);
};

describe('statement layouts', () => {
    it('reads card purchases as spending and "Cr" as money back', () => {
        expect(read('Date,Transaction Description,Amount (in Rs.)\n01/12/2026,AMAZON,"1,299.00"\n05/12/2026,PAYMENT RECEIVED,5000.00 Cr')).toEqual([
            ['2026-12-01', 'AMAZON', 1299, 'expense'], ['2026-12-05', 'PAYMENT RECEIVED', 5000, 'income'],
        ]);
    });

    it('reads signed amounts by their sign', () => {
        expect(read('Date,Description,Amount\n2026-12-01,Coffee,-120\n2026-12-02,Refund,50')).toEqual([
            ['2026-12-01', 'Coffee', 120, 'expense'], ['2026-12-02', 'Refund', 50, 'income'],
        ]);
    });

    it('reads a "Debit/Credit" column as the direction, not as an amount', () => {
        expect(read('Date,Description,Amount,Debit/Credit\n01/12/2026,Coffee,120,Debit\n02/12/2026,Salary,500,Credit')).toEqual([
            ['2026-12-01', 'Coffee', 120, 'expense'], ['2026-12-02', 'Salary', 500, 'income'],
        ]);
    });

    it('reads amounts with a decimal comma', () => {
        expect(read('Date;Description;Amount\n01/12/2026;Rent;-1.234,50\n02/12/2026;Coffee;-3,20\n03/12/2026;Salary;2.500,00')).toEqual([
            ['2026-12-01', 'Rent', 1234.5, 'expense'], ['2026-12-02', 'Coffee', 3.2, 'expense'], ['2026-12-03', 'Salary', 2500, 'income'],
        ]);
        expect(read('Date;Description;Debit;Credit\n01/12/2026;Rent;1.200;\n02/12/2026;Coffee;3,2;')).toEqual([
            ['2026-12-01', 'Rent', 1200, 'expense'], ['2026-12-02', 'Coffee', 3.2, 'expense'],
        ]);
        expect(read('Date,Description,Debit,Credit\n01/12/2026,Rent,"1,200",\n02/12/2026,Bike,"12,500",')).toEqual([
            ['2026-12-01', 'Rent', 1200, 'expense'], ['2026-12-02', 'Bike', 12500, 'expense'],
        ]);
    });

    it('reads tab-separated files and spelled-out dates', () => {
        expect(read('Txn Date\tDescription\tDebit\tCredit\n1 Dec 2026\tUPI/SWIGGY\t250.00\t ')).toEqual([['2026-12-01', 'UPI/SWIGGY', 250, 'expense']]);
        expect(read('Date,Particulars,Withdrawals,Deposits\n"01 Dec, 2026",ATM,500,')).toEqual([['2026-12-01', 'ATM', 500, 'expense']]);
    });
});

describe('statement import', () => {
    it('reads quoted CSV with commas inside amounts', () => {
        const rows = parseCsv(hdfc);
        expect(rows[3][1]).toBe('UPI-SWIGGY-SWIGGY@YBL-YESB0YBLUPI-412345678901-PAYMENT');
        expect(rows[3][4]).toBe('1,250.00');
    });

    it('finds the header and columns by their names', () => {
        expect(guessColumns(parseCsv(hdfc))).toEqual({ headerRow: 2, date: 0, description: 1, amount: null, debit: 4, credit: 5, drCr: null });
    });

    it('turns rows into entries and skips footers', () => {
        const rows = parseCsv(hdfc);
        const { entries, skipped, dateFormat } = readStatement(rows, guessColumns(rows)!);
        expect(dateFormat).toBe('dd/MM/yy');
        expect(entries.map(e => [e.date, e.amount, e.type])).toEqual([
            ['2026-12-01', 1250, 'expense'],
            ['2026-12-03', 85000, 'income'],
            ['2026-12-05', 640.5, 'expense'],
        ]);
        expect(skipped).toBe(1);
    });

    it('handles one amount column with a Dr/Cr flag, and semicolons', () => {
        const csv = 'Transaction Date;Description;Amount;Dr/Cr\n2026-11-02;Amazon;499;DR\n2026-11-04;Refund Amazon;499;CR';
        const rows = parseCsv(csv);
        const map = guessColumns(rows)!;
        expect(map).toMatchObject({ amount: 2, drCr: 3 });
        expect(readStatement(rows, map).entries.map(e => e.type)).toEqual(['expense', 'income']);
    });

    it('reads amounts and dates the way banks write them', () => {
        expect([parseAmount('1,234.50'), parseAmount('(500)'), parseAmount('450 Dr'), parseAmount('₹ 99'), parseAmount('Rs. 1,500'), parseAmount('')]).toEqual([1234.5, -500, -450, 99, 1500, null]);
        expect(pickDateFormat(['03/04/2026', '15/04/2026'])).toBe('dd/MM/yyyy');
        expect(pickDateFormat(['05-Dec-2026'])).toBe('dd-MMM-yyyy');
    });

    it('returns null when there is no recognisable header', () => {
        expect(guessColumns([['a', 'b'], ['1', '2']])).toBeNull();
    });

    it('tells a card (payments negative) from a bank (spending negative)', () => {
        const types = (csv: string) => read(csv).map(e => e[3]);
        expect(types('Date,Description,Amount\n2026-12-01,SWIGGY,450\n2026-12-02,AMAZON,900\n2026-12-03,PAYMENT RECEIVED,-5000')).toEqual(['expense', 'expense', 'income']);
        expect(types('Date,Description,Amount\n2026-12-01,SWIGGY,450\n2026-12-02,AMAZON,900\n2026-12-03,NEFT 88,-5000')).toEqual(['expense', 'expense', 'income']);
        expect(types('Date,Description,Amount\n2026-12-01,SALARY,50000\n2026-12-02,Interest credited,12\n2026-12-03,Rent,-9000')).toEqual(['income', 'income', 'expense']);
        expect(types('Date,Description,Amount\n2026-12-01,Coffee,120.00 Dr\n2026-12-02,Transfer,500.00 Cr')).toEqual(['expense', 'income']);
    });
});
