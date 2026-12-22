// The whole voice agent path except Neon itself: MCP requests over HTTP → the
// server → the real db/schema.sql on an in-memory Postgres.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { test } from 'vitest';
import { agent } from '@/agent';
import { createHandler, type Rpc } from './mcp.ts';
import { createOAuth } from './oauth.ts';

// Monday 14 December 2026, 01:30 in India: still the 13th in UTC.
const NOW = new Date('2026-12-13T20:00:00Z');
const KEY = 'pace_test';
const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const SCHEMA = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');

async function database() {
  const db = await PGlite.create();
  // What Neon sets up when the Data API is turned on: generous with tables, while `auth` stays its own.
  await db.exec(`
    create role anonymous; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public to authenticated, anonymous;
    alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
  `);
  await db.exec(SCHEMA);
  return db;
}

const CATS = {
  food: 'aaaaaaaa-0000-4000-8000-000000000001',
  transport: 'aaaaaaaa-0000-4000-8000-000000000002',
  salary: 'aaaaaaaa-0000-4000-8000-000000000003',
  other: 'aaaaaaaa-0000-4000-8000-000000000004',
};

const fresh = database();

async function setup() {
  const db = await (await fresh).clone() as PGlite;
  await db.exec(`
    insert into settings (user_id, currency, currency_symbol, monthly_income_goal) values ('${ME}', 'INR', '₹', 50000);
    insert into categories (id, user_id, name, icon, color, type) values
      ('${CATS.food}', '${ME}', 'Food & Dining', 'food', '#111111', 'expense'),
      ('${CATS.transport}', '${ME}', 'Transport', 'car', '#222222', 'expense'),
      ('${CATS.salary}', '${ME}', 'Salary', 'salary', '#333333', 'income'),
      ('${CATS.other}', '${ME}', 'Other', 'other', '#444444', 'both');
    insert into budgets (id, user_id, name, category_ids, amount, month) values
      ('bbbbbbbb-0000-4000-8000-000000000001', '${ME}', 'Food', '{${CATS.food}}', 6000, '2026-12');
    insert into transactions (user_id, amount, type, category_id, description, date) values
      ('${ME}', 450.50, 'expense', '${CATS.food}', 'Swiggy dinner', '2026-12-10'),
      ('${ME}', 300, 'expense', '${CATS.food}', 'Swiggy lunch', '2026-11-05'),
      ('${ME}', 120, 'expense', '${CATS.transport}', 'Uber', '2026-12-02'),
      ('${ME}', 60000, 'income', '${CATS.salary}', 'Salary', '2026-12-01'),
      ('${OTHER}', 99999, 'expense', '${CATS.food}', 'Not mine', '2026-12-10');
    insert into agent_keys (user_id, name, key_hash) values ('${ME}', 'Claude', hash_key('${KEY}'));
  `);
  let calls = 0;
  const rpc: Rpc = async (name, args) => {
    calls++;
    const names = Object.keys(args);
    const values = Object.values(args).map((v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v));
    return await db.transaction(async (tx) => {
      await tx.exec('set local role anonymous');
      const { rows } = await tx.query<{ r: unknown }>(`select public.${name}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`, values);
      return rows[0].r;
    });
  };
  const reading: Promise<unknown>[] = [];
  const handler = createHandler(agent, rpc, { now: () => NOW, later: (work) => reading.push(work) });

  const send = (method: string, params: unknown, headers: Record<string, string> = { authorization: `Bearer ${KEY}` }) =>
    handler(new Request('https://x.test/api/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    }));
  const read = async (res: Response) => {
    const body = await res.text();
    const line = body.split('\n').find((l) => l.startsWith('data:'));
    return JSON.parse(line ? line.slice(5) : body);
  };
  const ask = async (name: string, args: unknown = {}) => {
    const { result, error } = await read(await send('tools/call', { name, arguments: args }));
    if (error) throw new Error(JSON.stringify(error));
    return result;
  };
  /** What the model reads. */
  const call = async (name: string, args: unknown = {}): Promise<string> => {
    const result = await ask(name, args);
    if (result.isError) throw new Error(`refused: ${result.content[0].text}`);
    return result.content[0].text;
  };
  const refusal = async (name: string, args: unknown = {}): Promise<string> => {
    const result = await ask(name, args);
    assert.ok(result.isError, `${name} should be refused`);
    return result.content[0].text;
  };
  const idOf = async (text: string) => (await call('search_entries', { text, limit: 1 })).match(/^[0-9a-f]{8}/m)![0];
  const asMe = <T>(sql: string, params: unknown[] = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role authenticated; set local "request.jwt.claim.sub" = '${ME}'`);
      return (await tx.query<T>(sql, params)).rows;
    });
  return { db, rpc, send, read, ask, call, refusal, idOf, asMe, rpcCalls: () => calls, settled: () => Promise.all(reading) };
}

test('connects, lists its tools, and refuses a wrong or missing key', async () => {
  const { send, read } = await setup();
  const init = await read(await send('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }));
  assert.equal(init.result.serverInfo.name, 'pace');
  assert.match(init.result.instructions, /undo/);
  const { result } = await read(await send('tools/list', {}));
  assert.equal(result.tools.length, agent.tools.length);
  for (const t of result.tools) assert.equal(t.inputSchema.type, 'object', t.name);

  assert.equal((await send('tools/list', {}, { 'x-api-key': KEY })).status, 200);
  assert.equal((await send('tools/list', {}, {})).status, 401);
  assert.equal((await send('tools/call', { name: 'get_overview', arguments: {} }, { authorization: 'Bearer pace_wrong' })).status, 401);
});

test('shows what was saved on a card, at no cost to the model', async () => {
  const { send, read, ask, refusal } = await setup();
  const { result: { tools } } = await read(await send('tools/list', {}));
  const metaOf = (name: string) => tools.find((t: { name: string }) => t.name === name)._meta?.ui;
  const uri = metaOf('add_entries').resourceUri;
  assert.equal(metaOf('update_entries').resourceUri, uri);
  assert.deepEqual(metaOf('entry_card'), { visibility: ['app'] });
  assert.equal(metaOf('get_overview'), undefined);
  const { result: page } = await read(await send('resources/read', { uri }));
  assert.equal(page.contents[0].mimeType, 'text/html;profile=mcp-app');
  assert.match(page.contents[0].text, /^<!DOCTYPE html>/);

  const added = await ask('add_entries', { entries: [{ amount: 90, description: 'Chai', kind: 'food' }] });
  assert.equal(added.structuredContent, undefined, 'some clients hand structuredContent to the model');
  const [entry] = added._meta.card.entries;
  assert.deepEqual([entry.shown, entry.category, entry.day], ['₹90', 'Food & Dining', 'today']);
  assert.ok(!added.content[0].text.includes('Salary'));

  // What the card's own buttons do: edit, look again, delete, put back.
  await ask('update_entries', { ids: [entry.id], amount: 95, date: '2026-12-13' });
  const card = async () => (await ask('entry_card', { ids: [entry.id] })).structuredContent.entries;
  assert.deepEqual((await card()).map((e: typeof entry) => [e.amount, e.day]), [[95, 'yesterday']]);
  const gone = await ask('delete', { what: 'entries', ids: [entry.id], confirm: true });
  assert.deepEqual(await card(), []);
  await ask('undo', { change: gone._meta.change });
  assert.equal((await card())[0].amount, 95);
  assert.match(await refusal('add_entries', { entries: [{ amount: 'ten', description: 'Chai' }] }), /don't fit/);
});

test('overview: exact figures, the user’s own date, nobody else’s data', async () => {
  const { call } = await setup();
  const o = await call('get_overview');
  assert.match(o, /^today: 2026-12-14, Monday$/m);
  assert.match(o, /^spent: 570.5$/m);
  assert.match(o, /^income: 60000$/m);
  assert.match(o, /^kept: 59429.5$/m);
  assert.match(o, /^Food \| 6000 \| 450.5 \| 5549.5/m);
  assert.ok(!o.includes('Not mine'));
});

test('adds an entry, ignores the retry, and undoes it', async () => {
  const { call, refusal, asMe } = await setup();
  const args = { entries: [{ amount: 200, description: 'Swiggy snacks' }, { amount: 80, description: 'auto to office', date: 'yesterday' }] };
  const added = await call('add_entries', args);
  assert.match(added, /^added: ₹200 Swiggy snacks \[\w{8}\] \(Food & Dining, today\); ₹80 auto to office \[\w{8}\] \(Transport, yesterday\)\nbudgets: Food budget: ₹5,349.50 left of ₹6,000$/);

  const again = await call('add_entries', args);
  assert.match(again, /^alreadySaved: .*Swiggy snacks/);
  const rows = await asMe<{ n: number }>(`select count(*)::int as n from transactions where date >= '2026-12-13'`);
  assert.equal(rows[0].n, 2);

  await call('add_entries', { ...args, repeat: true });
  assert.equal((await asMe<{ n: number }>(`select count(*)::int as n from transactions where date >= '2026-12-13'`))[0].n, 4);

  await call('undo');
  await call('undo');
  assert.equal((await asMe<{ n: number }>(`select count(*)::int as n from transactions where date >= '2026-12-13'`))[0].n, 0);
  assert.match(await refusal('undo'), /nothing to undo/);
});

test('two copies of one request sent together save once', async () => {
  const { call, asMe } = await setup();
  const args = { entries: [{ amount: 75, description: 'Chai' }] };
  const both = await Promise.all([call('add_entries', args), call('add_entries', args)]);
  assert.equal(both.filter((r) => r.startsWith('added')).length, 1);
  assert.equal((await asMe<{ n: number }>(`select count(*)::int as n from transactions where amount = 75`))[0].n, 1);
});

test('changes, deletes, and puts both back', async () => {
  const { call, idOf, asMe } = await setup();
  const id = await idOf('uber');
  await call('update_entries', { ids: [id], amount: 150, category: 'food' });
  const [after] = await asMe<{ amount: string; category_id: string }>(`select amount, category_id from transactions where description = 'Uber'`);
  assert.equal(Number(after.amount), 150);
  assert.equal(after.category_id, CATS.food);

  assert.match(await call('delete', { what: 'entries', ids: [id] }), /^done: Deleted ₹150 Uber/);
  assert.equal((await asMe(`select 1 from transactions where description = 'Uber'`)).length, 0);

  await call('undo');
  await call('undo');
  const [back] = await asMe<{ amount: string; category_id: string }>(`select amount, category_id from transactions where description = 'Uber'`);
  assert.equal(Number(back.amount), 120);
  assert.equal(back.category_id, CATS.transport);
});

test('undo keeps later edits to other fields and refuses when its own field changed', async () => {
  const { call, refusal, idOf, asMe } = await setup();
  const id = await idOf('uber');
  await call('update_entries', { ids: [id], amount: 150 });
  await asMe(`update transactions set notes = 'edited in the app' where description = 'Uber'`);
  assert.match(await call('undo'), /^undone: .*Uber/);
  const [row] = await asMe<{ amount: string; notes: string }>(`select amount, notes from transactions where description = 'Uber'`);
  assert.equal(Number(row.amount), 120);
  assert.equal(row.notes, 'edited in the app');

  await call('update_entries', { ids: [id], amount: 175 });
  await asMe(`update transactions set amount = 180 where description = 'Uber'`);
  assert.match(await refusal('undo'), /edited since/);
  assert.equal(Number((await asMe<{ amount: string }>(`select amount from transactions where description = 'Uber'`))[0].amount), 180);
});

test('budgets: make, change, remove with a pinned entry, undo', async () => {
  const { call, idOf, asMe } = await setup();
  const made = await call('save_budgets', { budgets: [{ name: 'Transport', amount: 2000 }, { name: 'food', amount: 7000 }] });
  assert.match(made, /New budget Transport: ₹2,000 for December 2026, Changed budget Food: ₹7,000/);
  await call('update_entries', { ids: [await idOf('uber')], budget: 'food' });
  assert.match(await call('get_budgets'), /^Food \| 7000 \| 570.5 /m);

  assert.match(await call('delete', { what: 'budget', name: 'food' }), /^confirm: /);
  await call('delete', { what: 'budget', name: 'food', confirm: true });
  assert.equal((await asMe(`select 1 from budgets where name = 'Food'`)).length, 0);
  await call('undo');
  const [uber] = await asMe<{ budget_id: string }>(`select budget_id from transactions where description = 'Uber'`);
  assert.equal(uber.budget_id, 'bbbbbbbb-0000-4000-8000-000000000001');
});

test('goals: start, add money once, finish, delete, undo', async () => {
  const { call, refusal, asMe } = await setup();
  await call('save_goal', { name: 'Goa trip', target: 20000, deadline: '2027-06-01' });
  await call('save_goal', { name: 'goa', addAmount: 5000 });
  assert.match(await call('save_goal', { name: 'goa', addAmount: 5000 }), /^alreadySaved/);
  assert.match(await refusal('save_goal', { name: 'goa', addAmount: -6000 }), /Only ₹5,000/);
  assert.match(await call('save_goal', { name: 'goa', addAmount: 15000 }), /status reached/);
  await call('delete', { what: 'goal', name: 'goa', confirm: true });
  await call('undo');
  const [g] = await asMe<{ current_amount: string; status: string }>(`select current_amount, status from goals`);
  assert.equal(Number(g.current_amount), 20000);
  assert.equal(g.status, 'completed');
});

test('categories: delete moves entries and budgets, undo brings all of it back', async () => {
  const { call, refusal, asMe } = await setup();
  assert.match(await refusal('delete', { what: 'category', name: 'food' }), /2 entries/);
  await call('delete', { what: 'category', name: 'food', moveTo: 'other', confirm: true });
  assert.equal((await asMe(`select 1 from transactions where category_id = '${CATS.food}'`)).length, 0);
  assert.deepEqual((await asMe<{ category_ids: string[] }>(`select category_ids from budgets`))[0].category_ids, [CATS.other]);
  await call('undo');
  assert.equal((await asMe(`select 1 from transactions where category_id = '${CATS.food}'`)).length, 2);
  assert.deepEqual((await asMe<{ category_ids: string[] }>(`select category_ids from budgets`))[0].category_ids, [CATS.food]);

  await call('save_category', { name: 'Pets' });
  await call('add_entries', { entries: [{ amount: 500, description: 'Vet', category: 'pets' }] });
  const pets = (await call('recent_changes')).match(/^(\S+) \| New category Pets/m)![1];
  assert.match(await refusal('undo', { change: pets }), /now use that category/);
});

test('month start moves this month’s budgets with it, keeps the PIN, and can be undone', async () => {
  const { db, call, asMe } = await setup();
  await db.exec(`update settings set income_pin_enabled = true, income_pin_hash = 'secret' where user_id = '${ME}'`);
  await call('save_settings', { monthStartDay: 25 });
  const state = () => asMe<{ d: number; m: string; p: string }>(`select cycle_start_day as d, income_pin_hash as p, (select month from budgets limit 1) as m from settings`);
  assert.deepEqual((await state())[0], { d: 25, p: 'secret', m: '2026-11' });
  await call('undo');
  assert.deepEqual((await state())[0], { d: 1, p: 'secret', m: '2026-12' });
});

test('income switched off hides it everywhere', async () => {
  const { db, call, refusal } = await setup();
  await call('add_entries', { entries: [{ amount: 7777, description: 'Salary bonus', type: 'income' }] });
  await db.exec(`update agent_keys set show_income = false`);
  for (const [name, args] of [['get_overview', {}], ['search_entries', { text: 'salary' }], ['compare_periods', {}], ['get_budgets', {}], ['recent_changes', {}]] as const) {
    const text = await call(name, args);
    assert.ok(!/60000|67777|7777|50000/.test(text), `${name}: ${text}`);
  }
  assert.match(await refusal('search_entries', { type: 'income' }), /turned income off/);
  assert.match(await refusal('undo'), /nothing to undo/);
});

test('income switched off never leaves the database, nor can it be changed', async () => {
  const { db, rpc, call, asMe } = await setup();
  const [{ id }] = await asMe<{ id: string }>(`select id from transactions where type = 'income'`);
  await call('update_entries', { ids: [id.slice(0, 8)], notes: 'December pay' });
  await db.exec(`update agent_keys set show_income = false`);
  const sent = JSON.stringify(await rpc('agent_snapshot', { p_key: KEY, p_known: null }));
  assert.match(sent, /Swiggy dinner/);
  assert.ok(!/60000|50000|2026-12-01|December pay/.test(sent), sent);

  const commit = (changes: unknown[]) => rpc('agent_commit', { p_key: KEY, p_tool: 'x', p_summary: 'x', p_changes: changes });
  for (const after of [{ amount: 1 }, { type: 'expense' }, null]) await assert.rejects(commit([{ table: 'transactions', id, after }]), /hidden/);
  await assert.rejects(commit([{ table: 'settings', id: ME, after: { monthly_income_goal: 1 } }]), /hidden/);
  assert.deepEqual(await rpc('agent_undo', { p_key: KEY }), { status: 'nothing' });

  // Deleting a category still takes its hidden entries along, untouched otherwise.
  await call('delete', { what: 'category', name: 'salary', moveTo: 'other', confirm: true });
  const [pay] = await asMe<{ amount: string; description: string; category_id: string }>(`select amount, description, category_id from transactions where type = 'income'`);
  assert.deepEqual({ ...pay, amount: Number(pay.amount) }, { amount: 60000, description: 'Salary', category_id: CATS.other });

  await call('get_overview');
  await db.exec(`update agent_keys set show_income = true`);
  assert.match(await call('get_overview'), /^income: 60000$/m);
});

test('two changes at the same moment both count', async () => {
  const { call, idOf, asMe } = await setup();
  await call('save_goal', { name: 'Goa trip', target: 20000, deadline: '2027-06-01' });
  await Promise.all([call('save_goal', { name: 'goa', addAmount: 100 }), call('save_goal', { name: 'goa', addAmount: 250 })]);
  assert.equal(Number((await asMe<{ a: string }>('select current_amount as a from goals'))[0].a), 350);

  const id = await idOf('uber');
  await Promise.all([call('update_entries', { ids: [id], amount: 150 }), call('update_entries', { ids: [id], notes: 'airport' })]);
  const [row] = await asMe<{ amount: string; notes: string }>(`select amount, notes from transactions where description = 'Uber'`);
  assert.deepEqual([Number(row.amount), row.notes], [150, 'airport']);
});

test('undo leaves what it added alone once a tag or a budget category was added to it', async () => {
  const { call, refusal, asMe } = await setup();
  await call('add_entries', { entries: [{ amount: 90, description: 'Chai', kind: 'food', tags: ['work'] }] });
  await asMe(`update transactions set tags = '{work,client}' where description = 'Chai'`);
  assert.match(await refusal('undo'), /edited since/);
  await call('save_budgets', { budgets: [{ name: 'Transport', amount: 2000 }] });
  await asMe(`update budgets set category_ids = category_ids || '${CATS.other}'::uuid where name = 'Transport'`);
  assert.match(await refusal('undo'), /edited since/);
});

test('a backup from another account goes in whole, and leaves that account alone', async () => {
  const { db, asMe } = await setup();
  const [{ d }] = await asMe<{ d: Record<string, unknown[]> }>(`select jsonb_build_object(
    'categories', (select jsonb_agg(to_jsonb(c) - 'user_id') from categories c),
    'budgets', (select jsonb_agg(to_jsonb(b) - 'user_id') from budgets b),
    'transactions', (select jsonb_agg(to_jsonb(t) - 'user_id' || jsonb_build_object('budget_id', 'bbbbbbbb-0000-4000-8000-000000000001')) from transactions t),
    'goals', '[]'::jsonb, 'settings', (select jsonb_agg(to_jsonb(s) - 'user_id') from settings s)) as d`);
  await db.transaction(async (tx) => {
    await tx.exec(`set local role authenticated; set local "request.jwt.claim.sub" = '${OTHER}'`);
    await tx.query('select restore_user_data($1)', [JSON.stringify(d)]);
  });
  const { rows } = await db.query(`select t.description, c.name as category, b.name as budget, c.id = any (b.category_ids) as counted
    from transactions t join categories c on c.id = t.category_id and c.user_id = t.user_id join budgets b on b.id = t.budget_id and b.user_id = t.user_id
    where t.user_id = '${OTHER}' order by t.amount`);
  assert.deepEqual(rows, [
    { description: 'Uber', category: 'Transport', budget: 'Food', counted: false },
    { description: 'Swiggy lunch', category: 'Food & Dining', budget: 'Food', counted: true },
    { description: 'Swiggy dinner', category: 'Food & Dining', budget: 'Food', counted: true },
    { description: 'Salary', category: 'Salary', budget: 'Food', counted: false },
  ]);
  assert.equal((await asMe('select 1 from transactions')).length, 4);

  // Into the same account, ids stay.
  await asMe('select restore_user_data($1)', [JSON.stringify(d)]);
  const ids = await asMe<{ id: string }>('select id from transactions');
  assert.deepEqual(ids.map((r) => r.id).sort(), (d.transactions as { id: string }[]).map((t) => t.id).sort());
});

test('deleting or changing several entries is all or nothing, and only mine', async () => {
  const { db, asMe } = await setup();
  const { rows } = await db.query<{ id: string }>('select id from transactions');
  const mine = await asMe<{ t: { id: string; description: string } }>(`select to_jsonb(t) - 'user_id' as t from transactions t`);
  const renamed = mine.map(({ t }) => ({ ...t, description: 'New name' }));
  await assert.rejects(asMe('select change_entries($1)', [JSON.stringify([...renamed, { ...renamed[0], id: ME }])]), /deleted somewhere else/);
  assert.equal((await asMe(`select 1 from transactions where description = 'New name'`)).length, 0);
  await asMe('select change_entries($1)', [JSON.stringify(renamed)]);
  assert.equal((await asMe(`select 1 from transactions where description = 'New name'`)).length, 4);

  await asMe('select delete_entries($1)', [rows.map((r) => r.id)]);
  assert.deepEqual((await db.query('select description from transactions')).rows, [{ description: 'Not mine' }]);
});

test('a bad change in a batch saves nothing', async () => {
  const { db } = await setup();
  const before = await db.query('select * from transactions order by id');
  await assert.rejects(db.query(`select agent_commit($1, 'x', 'x', $2)`, [KEY, JSON.stringify([
    { table: 'transactions', id: '99999999-0000-4000-8000-000000000001', after: { id: '99999999-0000-4000-8000-000000000001', amount: 5, type: 'expense', category_id: CATS.food, date: '2026-12-01' } },
    { table: 'transactions', id: '99999999-0000-4000-8000-000000000002', after: null },
  ])]));
  assert.deepEqual((await db.query('select * from transactions order by id')).rows, before.rows);
});

test('signed-in users reach only their own rows, and never the agent’s functions', async () => {
  const { db, asMe, call } = await setup();
  await call('add_entries', { entries: [{ amount: 10, description: 'Mine' }] });
  const asOther = <T>(sql: string) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role authenticated; set local "request.jwt.claim.sub" = '${OTHER}'`);
      return (await tx.query<T>(sql)).rows;
    });
  assert.equal((await asOther(`select * from agent_keys`)).length, 0);
  assert.equal((await asOther(`select * from agent_changes`)).length, 0);
  assert.deepEqual((await asOther<{ r: { status: string } }>(`select undo_agent_change('${ME}') as r`))[0].r, { status: 'nothing' });
  await assert.rejects(asMe(`select agent_snapshot('x')`), /permission denied/);
  await assert.rejects(asMe(`insert into data_revisions values ('${ME}', 1)`), /permission denied/);
  await assert.rejects(asMe(`delete from agent_changes`), /permission denied/);
  const [own] = await asMe<{ id: string }>(`select id from agent_changes`);
  assert.equal((await asMe<{ r: { status: string } }>(`select undo_agent_change('${ME}', '${own.id}') as r`))[0].r.status, 'ok');
  await assert.rejects(asOther(`select put_user_row('${OTHER}', 'categories', '{"id":"${CATS.food}","name":"x","icon":"","color":"#fff","type":"expense"}')`));
});

test('without an agent key the server’s own role gets nothing', async () => {
  const { db } = await setup();
  const asAnonymous = (sql: string) =>
    db.transaction(async (tx) => {
      await tx.exec('set local role anonymous');
      return (await tx.query<{ r: unknown }>(sql)).rows;
    });
  for (const table of ['transactions', 'categories', 'budgets', 'goals', 'settings', 'agent_keys', 'agent_changes', 'data_revisions']) {
    await assert.rejects(asAnonymous(`select * from ${table}`), /permission denied/, table);
  }
  for (const call of [`user_data('${ME}')`, 'my_data()', `put_user_row('${ME}', 'settings', '{}')`, `undo_agent_change('${ME}')`]) {
    await assert.rejects(asAnonymous(`select ${call}`), /permission denied/, call);
  }
  // Not even with what the database keeps of the key.
  const { rows: [{ key_hash }] } = await db.query<{ key_hash: string }>('select key_hash from agent_keys');
  for (const key of ['pace_wrong', key_hash]) {
    assert.equal((await asAnonymous(`select agent_key_valid('${key}') as r`))[0].r, false);
    assert.equal((await asAnonymous(`select agent_snapshot('${key}') as r`))[0].r, null);
    assert.deepEqual((await asAnonymous(`select agent_commit('${key}', 'x', 'x', '[]') as r`))[0].r, { status: 'unauthorized' });
    assert.deepEqual((await asAnonymous(`select agent_undo('${key}') as r`))[0].r, { status: 'unauthorized' });
  }
});

test('restore replaces everything, or changes nothing', async () => {
  const { asMe } = await setup();
  const t = (id: string, amount: number) => ({ id, amount, type: 'expense', category_id: CATS.food, description: `n${id.slice(-2)}`, date: '2026-12-01' });
  const settings = [{ currency: 'INR', currency_symbol: '₹', monthly_income_goal: 1, cycle_start_day: 5 }];
  const bad = { categories: [], budgets: [], goals: [], settings, transactions: [t('cccccccc-0000-4000-8000-000000000001', 5), t('cccccccc-0000-4000-8000-000000000002', -5)] };
  await assert.rejects(asMe(`select restore_user_data($1)`, [JSON.stringify(bad)]));
  assert.equal((await asMe(`select 1 from transactions`)).length, 4);

  const many = Array.from({ length: 5000 }, (_, i) => t(`cccccccc-0000-4000-8000-${String(i).padStart(12, '0')}`, i + 1));
  const started = performance.now();
  await asMe(`select restore_user_data($1)`, [JSON.stringify({ ...bad, transactions: many })]);
  console.log(`restored 5000 entries in ${Math.round(performance.now() - started)}ms`);
  assert.equal((await asMe(`select 1 from transactions`)).length, 5000);
  assert.equal((await asMe<{ d: number }>(`select cycle_start_day as d from settings`))[0].d, 5);
});

test('stays quick and short with 5,000 entries', async () => {
  const { db, call, rpcCalls, settled } = await setup();
  await db.exec(`insert into transactions (user_id, amount, type, category_id, description, date)
    select '${ME}', 50 + i % 900, 'expense', case when i % 2 = 0 then '${CATS.food}' else '${CATS.transport}' end::uuid, 'Shop ' || i % 150, date '2026-12-14' - i / 5
    from generate_series(1, 5000) i`);
  for (const [name, args] of [['get_overview', {}], ['search_entries', { text: 'shop 12', period: 'this_year' }], ['compare_periods', {}], ['get_budgets', {}], ['add_entries', { entries: [{ amount: 12, description: 'Shop 3' }] }]] as const) {
    await settled();
    const from = rpcCalls();
    const started = performance.now();
    const text = await call(name, args);
    console.log(`${name}: ${Math.round(performance.now() - started)}ms, ${text.length} characters, ${rpcCalls() - from} database calls`);
    assert.ok(text.length < 1500, `${name} reply is ${text.length} characters`);
    assert.ok(rpcCalls() - from <= (name === 'add_entries' ? 3 : 1), `${name} takes ${rpcCalls() - from} database calls`);
  }
});

test('the app deletes a category and its entries and budgets follow', async () => {
  const { db, asMe } = await setup();
  await asMe('select delete_category($1, $2)', [CATS.food, CATS.other]);
  const { rows: moved } = await db.query(`select 1 from transactions where user_id = '${ME}' and category_id = '${CATS.other}'`);
  assert.equal(moved.length, 2);
  const { rows: [b] } = await db.query<{ category_ids: string[] }>(`select category_ids from budgets where user_id = '${ME}'`);
  assert.deepEqual(b.category_ids, [CATS.other]);
  const { rows: others } = await db.query(`select 1 from transactions where user_id = '${OTHER}' and category_id = '${CATS.other}'`);
  assert.equal(others.length, 0);

  await asMe('select delete_category($1)', [CATS.other]);
  const { rows: left } = await db.query(`select 1 from transactions where user_id = '${ME}'`);
  assert.equal(left.length, 4, 'entries stay, uncategorised');
  const { rows: [after] } = await db.query<{ category_ids: string[] }>(`select category_ids from budgets where user_id = '${ME}'`);
  assert.deepEqual(after.category_ids, []);
  await assert.rejects(asMe('select delete_category($1, $2)', [CATS.transport, CATS.food]), /not there any more/);
});

test('a new month start saves with the budgets it moves, or not at all', async () => {
  const { db, asMe } = await setup();
  const [{ s }] = await asMe<{ s: Record<string, unknown> }>('select to_jsonb(settings) as s from settings');
  const [{ b }] = await asMe<{ b: Record<string, unknown> }>('select to_jsonb(budgets) as b from budgets');
  const save = (budget: unknown) => asMe('select save_cycle_start($1, $2)', [JSON.stringify({ ...s, cycle_start_day: 25 }), JSON.stringify([budget])]);
  const now = async () => (await db.query(`select cycle_start_day, month from settings join budgets using (user_id) where user_id = '${ME}'`)).rows[0];

  await assert.rejects(save({ ...b, month: '2026-11', amount: -5 }));
  assert.deepEqual(await now(), { cycle_start_day: 1, month: '2026-12' });
  await save({ ...b, month: '2026-11' });
  assert.deepEqual(await now(), { cycle_start_day: 25, month: '2026-11' });
});

test('sees a change made in the app at once, and only re-reads after one', async () => {
  const { db, call, asMe, settled } = await setup();
  const known = async () => Number((await db.query<{ r: string }>(`select revision as r from data_revisions where user_id = '${ME}'`)).rows[0].r);
  const size = async (revision: number | null) =>
    JSON.stringify((await db.query<{ r: unknown }>(`select user_data('${ME}', $1) as r`, [revision])).rows[0].r).length;

  const spent = async () => Number((await call('get_overview')).match(/^spent: (.+)$/m)![1]);
  assert.equal(await spent(), 570.5);
  await settled();
  const before = await known();
  assert.equal(await size(before), JSON.stringify({ revision: before }).length);

  await asMe(`update transactions set amount = 100 where description = 'Uber'`);
  assert.equal(await spent(), 550.5);
  await asMe(`delete from transactions where description = 'Uber'`);
  assert.equal(await spent(), 450.5);
  await asMe(`update budgets set amount = 7000`);
  assert.match(await call('get_overview'), /^Food \| 7000 /m);
  await asMe(`update settings set cycle_start_day = 5`);
  assert.match(await call('get_overview'), /^month: .*5 Dec/m);
  assert.ok((await known()) >= before + 4);
  await call('get_overview');
  assert.equal(await size(null) > 500, true);
});

test('a key stops working the moment it is removed, or its income is switched off', async () => {
  const { call, send, asMe } = await setup();
  assert.match(await call('get_overview'), /^income: 60000$/m);
  await asMe(`update agent_keys set show_income = false`);
  assert.match(await call('get_overview'), /^income: hidden by the user$/m);
  await asMe(`delete from agent_keys`);
  assert.equal((await send('tools/call', { name: 'get_overview', arguments: {} })).status, 401);
  assert.equal((await send('tools/list', {})).status, 401);
});

test('the app reads its own data in one request, and nobody else’s', async () => {
  const { asMe } = await setup();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [{ d }] = await asMe<{ d: any }>('select my_data() as d');
  assert.deepEqual(d.transactions.description, ['Swiggy dinner', 'Uber', 'Salary', 'Swiggy lunch']);
  assert.deepEqual(d.transactions.amount, [450.5, 120, 60000, 300]);
  assert.equal(d.categories.length, 4);
  assert.ok('income_pin_hash' in d.settings);
  const [{ again }] = await asMe<{ again: unknown }>('select my_data($1) as again', [d.revision]);
  assert.deepEqual(again, { revision: d.revision });
  const [{ theirs }] = await asMe<{ theirs: { transactions: { id: string[] } } }>(`select user_data('${OTHER}') as theirs`);
  assert.deepEqual(theirs.transactions.id, []);
  await assert.rejects(asMe('update data_revisions set revision = 0'), /permission denied/);
});

// ─── Signing in (OAuth), as Gemini does it ─────────────────────────────────
const BACK = 'https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-1-x_test';
const VERIFIER = 'v'.repeat(43);
const hex = (text: string) => createHash('sha256').update(text).digest('hex');

async function signingIn() {
  const pace = await setup();
  const oauth = createOAuth(pace.rpc);
  const at = (path: string, init?: RequestInit) => oauth(new Request(`https://x.test/api/oauth?path=${path}`, init));
  const register = (body: unknown) => at('register', { method: 'POST', body: JSON.stringify(body) });
  const post = (path: string, form: Record<string, string>, headers: Record<string, string> = {}) =>
    at(path, { method: 'POST', body: new URLSearchParams(form), headers });
  /** What the approval page writes when the user taps Allow. */
  const approve = (code: string, client: string, showIncome = true) => pace.asMe(
    `insert into agent_codes (code_hash, name, client_id, redirect_uri, challenge, show_income, timezone) values ($1, 'Gemini', $2, $3, $4, $5, 'Asia/Kolkata')`,
    [hex(code), client, BACK, createHash('sha256').update(VERIFIER).digest('base64url'), showIncome],
  );
  const swap = (code: string, client: string, change: Record<string, string> = {}) =>
    post('token', { grant_type: 'authorization_code', code, client_id: client, redirect_uri: BACK, code_verifier: VERIFIER, ...change });
  return { ...pace, at, register, post, approve, swap };
}

test('sign-in: from the bare address to a working key, and out again', async () => {
  const { send, at, register, post, approve, swap, asMe } = await signingIn();
  const bare = await send('initialize', {}, {});
  assert.equal(bare.status, 401);
  assert.equal(bare.headers.get('www-authenticate'), 'Bearer resource_metadata="https://x.test/.well-known/oauth-protected-resource/api/mcp"');
  const resource = await (await at('oauth-protected-resource')).json();
  assert.deepEqual([resource.resource, resource.authorization_servers], ['https://x.test/api/mcp', ['https://x.test']]);
  const server = await (await at('oauth-authorization-server')).json();
  assert.equal(server.issuer, 'https://x.test');
  assert.equal(server.registration_endpoint, 'https://x.test/api/oauth/register');

  const made = await register({ client_name: 'Gemini', redirect_uris: [BACK], token_endpoint_auth_method: 'none' });
  assert.equal(made.status, 201);
  const { client_id } = await made.json();
  await approve('code-1', client_id, false);
  const res = await swap('code-1', client_id);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const { access_token, refresh_token, token_type } = await res.json();
  assert.equal(token_type, 'Bearer');

  const as = { authorization: `Bearer ${access_token}` };
  const overview = await (await send('tools/call', { name: 'get_overview', arguments: {} }, as)).text();
  assert.match(overview, /income: hidden by the user/);
  assert.equal((await (await post('token', { grant_type: 'refresh_token', refresh_token, client_id })).json()).access_token, access_token);

  assert.equal((await post('revoke', { token: access_token })).status, 200);
  assert.equal((await send('tools/call', { name: 'get_overview', arguments: {} }, as)).status, 401);
  assert.equal((await post('token', { grant_type: 'refresh_token', refresh_token, client_id })).status, 400);
  assert.equal((await asMe('select 1 from agent_keys')).length, 1, 'the other key stays');
});

test('sign-in: a client with a secret must show it, either way it may send it', async () => {
  const { register, post, approve, swap } = await signingIn();
  const { client_id: id, client_secret: secret } = await (await register({ redirect_uris: [BACK] })).json();
  await approve('a', id);
  assert.equal((await swap('a', id)).status, 401);
  assert.equal((await swap('a', id, { client_secret: 'wrong' })).status, 401);
  assert.equal((await swap('a', id, { client_secret: secret })).status, 200);
  await approve('b', id);
  const form = { grant_type: 'authorization_code', code: 'b', redirect_uri: BACK, code_verifier: VERIFIER };
  assert.equal((await post('token', form, { authorization: `Basic ${btoa(`${id}:${secret}`)}` })).status, 200);
});

test('sign-in: an approval works once, soon, and only for whoever asked', async () => {
  const { db, rpc, register, approve, swap, asMe } = await signingIn();
  const refused = async (res: Response) => assert.deepEqual([res.status, (await res.json()).error], [400, 'invalid_grant']);
  await approve('once', 'me');
  assert.equal((await swap('once', 'me')).status, 200);
  await refused(await swap('once', 'me'));
  await refused(await swap('never made', 'me'));

  const changes: Record<string, string>[] = [{ code_verifier: 'w'.repeat(43) }, { redirect_uri: `${BACK}2` }, { client_id: 'other' }];
  for (const [i, change] of changes.entries()) {
    await approve(`wrong-${i}`, 'me');
    await refused(await swap(`wrong-${i}`, 'me', change));
    await refused(await swap(`wrong-${i}`, 'me'));
  }
  await approve('late', 'me');
  await db.exec(`update agent_codes set expires_at = now() - interval '1 second'`);
  await refused(await swap('late', 'me'));

  await approve('direct', 'me');
  assert.equal(await rpc('agent_exchange', { p_code: 'direct', p_client_id: 'me', p_redirect_uri: BACK, p_verifier: null }), null);
  assert.equal((await asMe('select 1 from agent_keys')).length, 2);
  await assert.rejects(asMe(`insert into agent_codes (code_hash, user_id, name, client_id, redirect_uri, challenge, show_income, timezone) values ('x', '${OTHER}', 'x', 'x', 'x', 'x', true, 'UTC')`), /row-level security/);

  assert.equal((await register({ redirect_uris: ['https://evil.test/back'] })).status, 400);
  assert.equal((await register('nonsense')).status, 400);
});

test('the script for a live database makes what schema.sql has', async () => {
  const schema = SCHEMA.replaceAll('\r\n', '\n');
  const script = fs.readFileSync(new URL('../db/2026-12-agent-sign-in.sql', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  for (const part of script.match(/^create (?:table|function)[\s\S]*?(?:^\);|^\$\$;)$/gm)!) assert.ok(schema.includes(part), part.slice(0, 60));

  const { db, approve, swap } = await signingIn();
  await db.exec('drop table agent_codes; drop function agent_exchange; drop function agent_sign_out;');
  await db.exec(script);
  await approve('after', 'me');
  assert.equal((await swap('after', 'me')).status, 200);
  await assert.rejects(db.transaction(async (tx) => {
    await tx.exec('set local role anonymous');
    await tx.query('select * from agent_codes');
  }), /permission denied/);
});

test('the script with the December fixes makes what schema.sql has', async () => {
  const db = await (await fresh).clone() as PGlite;
  const functions = async () => (await db.query(`select p.oid::regprocedure::text as name, replace(pg_get_functiondef(p.oid), chr(13), '') as code, proacl::text as rights
    from pg_proc p where pronamespace = 'public'::regnamespace order by 1`)).rows;
  const wanted = await functions();
  await db.exec(fs.readFileSync(new URL('../db/2026-12-safer-changes.sql', import.meta.url), 'utf8'));
  assert.deepEqual(await functions(), wanted);
});
