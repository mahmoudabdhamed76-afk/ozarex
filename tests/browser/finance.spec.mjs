/* 5.12 · «التحليل المالي» — «محتاج قسم جديد قوي لتحليل البيانات والقوايم المالية … ليا انا بس، عدّي المكن أصول ثابتة».
   The numbers: a small business by hand (a sale, a return-free month, rent, a machine bought and recorded as an expense,
   a purchase, a supplier payment, opening cash and bank) → the income statement, the depreciation by the day, the
   machine moved from running costs to equipment, the balance sheet that balances, the cash flow that matches the
   change in cash + bank. The page: admin only (sidebar, userPages, the server never sends settings._finance to
   anyone else), every tab renders, a line opens the records behind it, a machine added from the form shows in the
   balance sheet and the income statement, Excel = 7 sheets, nothing in the business data changes. */
import { test, expect, watchErrors, SALES } from './fixtures.mjs';
import { adminLogin, login, data } from '../helpers/api.mjs';

const BOOK = {
  products: [{ id: 'fp1', name: 'A4 Photo', unit: 'علبة', quantity: 50, cost: 100, price: 150 }, { id: 'fp2', name: 'Film 14x17', unit: 'علبة', quantity: 0, cost: 20, price: 30 }],
  customers: [{ id: 'fc1', name: 'مركز النور', balance: 3000 }, { id: 'fc2', name: 'مركز الشفاء', balance: -200 }],
  issuances: [
    { id: 'fi1', date: '2026-10-05', customerId: 'fc1', productId: 'fp1', productName: 'A4 Photo', quantity: 10, unitPrice: 150, total: 1500 },
    { id: 'fi2', date: '2026-10-10', customerId: 'fc2', productId: 'fp2', productName: 'Film 14x17', quantity: 5, unitPrice: 30, total: 150 }],
  invoices: [],
  payments: [{ id: 'fy1', customerId: 'fc1', amount: 1000, date: '2026-10-12', method: 'نقدي' }, { id: 'fy2', customerId: 'fc2', amount: 500, date: '2026-10-20', method: 'تحويل بنكي' }],
  expenses: [
    { id: 'fe1', date: '2026-10-03', category: 'إيجار', amount: 400, paymentMethod: 'نقدي' },
    { id: 'fe2', date: '2026-10-15', category: 'صيانة', description: 'مكنة Epson L1800', amount: 6000, paymentMethod: 'نقدي' },
    { id: 'fe3', date: '2026-10-02', kind: 'purchase', supplierId: 'fs1', amount: 2000 }],
  suppliers: [{ id: 'fs1', name: 'مورد الورق', openingBalance: 0 }],
  supplierPayments: [{ id: 'fsp1', supplierId: 'fs1', supplierName: 'مورد الورق', amount: 1500, date: '2026-10-25', method: 'نقدي' }],
  stockMoves: [], bankTransfers: [],
  settings: { _finance: { assets: [{ id: 'fa1', name: 'Epson L1800', cost: 6000, date: '2026-10-15', life: 5, salvage: 0, expenseId: 'fe2' }], bank: { date: '2026-09-30', amount: 10000 }, cash: { date: '2026-09-30', amount: 5000 }, capital: 20000 } }
};

test('the statements by hand: income, depreciation by the day, the machine as equipment, a balance sheet that balances, the cash flow', async ({ app: page }) => {
  const errors = watchErrors(page);
  await page.waitForFunction(() => window.AXFin && window.AXProfit && window.AXCash, null, { timeout: 20000 });
  const X = await page.evaluate(b => {
    const r = AXFin.compute(JSON.parse(JSON.stringify(b)), '2026-10-01', '2026-10-31', '2026-09-01', '2026-09-30', '2026-10-31');
    return { is: r.is, bs: r.bs, cf: r.cf, kpi: r.kpi, centers: r.centers, products: r.products };
  }, BOOK);
  const dep = 17 * 6000 / 1826;                                          // 15 → 31 Oct = 17 days
  expect(X.is.rev).toBe(1650);
  expect(X.is.cost).toBe(1100);
  expect(X.is.gross).toBe(550);
  expect(X.is.capex).toBe(6000);                                            // the machine recorded as «صيانة» is equipment, not a running cost
  expect(X.is.opex).toBe(400);
  expect(X.is.cats).toEqual([{ name: 'إيجار', amount: 400 }]);
  expect(X.is.dep).toBeCloseTo(dep, 6);
  expect(X.is.net).toBeCloseTo(550 - 400 - dep, 6);
  /* cash flow: +1000 cash +500 bank −400 rent −1500 supplier (operating) · −6000 machine (investing) */
  expect(X.cf.opT).toBe(-400);
  expect(X.cf.invT).toBe(-6000);
  expect(X.cf.net).toBe(-6400);
  expect(X.cf.known).toBe(true);
  expect(X.cf.open).toBe(15000);
  expect(X.cf.close).toBe(8600);
  expect(X.cf.countDiff).toBe(0);
  /* balance sheet on 31 Oct */
  expect(X.bs.cash).toBe(-1900);
  expect(X.bs.bank).toBe(10500);
  expect(X.bs.recv).toBe(3000);
  expect(X.bs.inv).toBe(5000);
  expect(X.bs.faBook).toBeCloseTo(6000 - dep, 6);
  expect(X.bs.supOwed).toBe(500);
  expect(X.bs.liabTotal).toBe(700);                                         // 500 supplier + 200 paid in advance by a center
  expect(X.bs.assets - X.bs.liabTotal - X.bs.equity).toBeCloseTo(0, 6);   // it balances
  expect(X.bs.equity).toBeCloseTo(-1900 + 10500 + 3000 + 5000 + 6000 - dep - 700, 6);
  expect(X.bs.retained).toBeCloseTo(X.bs.equity - 20000, 6);
  expect(X.kpi.collRate).toBeCloseTo(1500 / 1650 * 100, 6);
  expect(X.centers.find(c => c.id === 'fc1').profit).toBe(500);
  expect(X.products.find(p => p.id === 'fp1').abc).toBe('A');
  /* depreciation stops at the end of its life and when it leaves service */
  const D2 = await page.evaluate(() => [AXFin.depIn({ cost: 3652.5, life: 1, date: '2026-01-01' }, '2026-01-01', '2027-12-31'), AXFin.depIn({ cost: 1000, life: 2, date: '2026-01-01', retired: '2026-01-11' }, '2026-01-01', '2026-12-31'), AXFin.depIn({ cost: 1000, life: 0, date: '2026-01-01' }, '2026-01-01', '2026-12-31')]);
  expect(D2[0]).toBeCloseTo(3652.5, 6);
  expect(D2[1]).toBeCloseTo(10 * 1000 / 731, 6);
  expect(D2[2]).toBe(0);
  expect(errors).toEqual([]);
});

test('the page: admin only, every tab, a line opens its records, a machine added from the form, Excel, the data untouched', async ({ app: page, server }, info) => {
  const errors = watchErrors(page);
  const admin = (await adminLogin(server.base)).token;
  const before = await data(server.base, admin);
  /* who sees it */
  expect(await page.evaluate(() => [userPages({ role: 'admin' }).includes('finance'), userPages({ role: 'accountant' }).includes('finance'), userPages({ role: 'accountant', pages: ['finance', 'profit'] }).includes('finance')])).toEqual([true, false, false]);
  const sales = await login(server.base, SALES.username, SALES.password);
  const sd = await data(server.base, sales.token);
  expect(sd.settings && sd.settings._finance).toBeUndefined();
  if (info.project.name === 'iphone') await page.evaluate(() => navigate('finance'));
  else await page.locator('.nav-item', { hasText: 'التحليل المالي' }).first().click();
  await expect(page.locator('.fin-head h2')).toHaveText('التحليل المالي');
  await expect(page.locator('.fin-kpi')).toHaveCount(8);
  await expect(page.locator('.fin-in').first()).toBeVisible();
  await expect(page.locator('.fin-trend svg rect.b')).toHaveCount(12);
  for (const [tab, sel] of [['income', '.fin-st tr.tot'], ['balance', '.fin-bs'], ['cash', '.fin-st tr.tot'], ['centers', '.fin-sort'], ['products', '.fin-abc'], ['assets', '.fin-bals']]) {
    await page.locator('.fin-tabs [data-tab="' + tab + '"]').click();
    await expect(page.locator(sel).first()).toBeVisible();
  }
  /* the balance sheet balances on the real data too */
  const bs = await page.evaluate(() => AXFin.state().bs);
  expect(bs.assets - bs.liabTotal - bs.equity).toBeCloseTo(0, 4);
  /* a line → its records */
  await page.locator('.fin-tabs [data-tab="income"]').click();
  await page.locator('.fin-per [data-p="year"]').click();
  await page.locator('.fin-st tr.go', { hasText: 'المبيعات' }).first().click();
  await expect(page.locator('#modal .fin-drill')).toBeVisible();
  await page.evaluate(() => closeModal());
  /* a machine from the form */
  await page.locator('.fin-tabs [data-tab="assets"]').click();
  await page.locator('[data-a="anew"]').click();
  const f = page.locator('#fin-aform');
  await f.locator('[name="name"]').fill('مكنة اختبار');
  await f.locator('[name="cost"]').fill('12000');
  await f.locator('[name="date"]').fill('2026-01-01');
  await f.locator('[name="life"]').fill('4');
  await f.locator('button[type="submit"]').click();
  await expect(page.locator('.fin-assets .fin-grid')).toContainText('مكنة اختبار');
  const st = await page.evaluate(() => { const x = AXFin.state(); return { n: x.fin.assets.length, fa: x.bs.faBook }; });
  expect(st.n).toBe(1);
  expect(st.fa).toBeGreaterThan(0);
  expect(st.fa).toBeLessThan(12000);
  /* saved to the server for this branch, in its own register only */
  await expect.poll(async () => ((await data(server.base, admin)).settings._finance || { assets: [] }).assets.length, { timeout: 15000 }).toBe(1);
  /* the bank balance */
  await page.locator('#fin-bank-amt').fill('25000');
  await page.locator('[data-a="savebal"]').click();
  await expect.poll(async () => ((await data(server.base, admin)).settings._finance || {}).bank, { timeout: 15000 }).toBeTruthy();
  /* Excel */
  const x = await page.evaluate(() => AXFin.xlsx());
  expect(x).toEqual({ sheets: 7 });
  /* nothing else moved */
  const after = await data(server.base, admin);
  for (const k of ['customers', 'products', 'issuances', 'invoices', 'payments', 'expenses', 'supplierPayments', 'stockMoves']) expect(JSON.stringify(after[k])).toBe(JSON.stringify(before[k]));
  /* clean up for the other project */
  await page.evaluate(() => { DB.data.settings._finance = { assets: [] }; DB.save(); });
  expect(errors).toEqual([]);
});
