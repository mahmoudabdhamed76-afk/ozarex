/* 5.14 · «لما يجيلي إشعار بحاجة تمت (تحصيل 28,000 — مركز النخبة) أتك عليه يدخلني على الإجراء اللي حصل».
   A push link carries the record, the branch and who did it. Tapping it (the app closed → ?go=… on start; the app
   open → the service worker's «ax-go» message) opens that page AND a card with exactly that action: the collection
   (amount, center, method, note, the center's balance now, its file / statement), the expense (category, note,
   receipt image, edit), the supply (its «تفاصيل عملية صرف»). Several at once → a list, each line opens its card.
   A record this device does not have yet is pulled first. Another branch → that branch opens, then the card. */
import { test, expect, watchErrors } from './fixtures.mjs';
import { adminLogin, send, ops, col } from '../helpers/api.mjs';

test.describe.configure({ mode: 'serial' });
const T = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function addRecords(server, tag) {
  const admin = (await adminLogin(server.base)).token;
  const r = await send(server.base, admin, ops({ cols: {
    customers: col({ added: [{ id: 'pc_' + tag, name: 'مركز النخبة بحر', balance: 12000, phone: '01000000000' }] }),
    payments: col({ added: [{ id: 'pp_' + tag, customerId: 'pc_' + tag, customerName: 'مركز النخبة بحر', amount: 28000, date: T(), method: 'cash', note: 'باقي فاتورة أكتوبر', createdAt: Date.now() },
      { id: 'pq_' + tag, customerId: 'pc_' + tag, customerName: 'مركز النخبة بحر', amount: 500, date: T(), method: 'transfer', createdAt: Date.now() }] }),
    expenses: col({ added: [{ id: 'pe_' + tag, date: T(), category: 'نقل', description: 'مشوار مركز النخبة', amount: 350, paymentMethod: 'cash', attachment: { name: 'وصل.png', data: PNG }, createdAt: Date.now() }] }),
    issuances: col({ added: [{ id: 'pi_' + tag, number: 7700 + tag.charCodeAt(0), date: T(), customerId: 'pc_' + tag, customerName: 'مركز النخبة بحر', productId: 'p1', productName: 'ورق A4', quantity: 5, unitPrice: 100, total: 500, paid: 0, status: 'unpaid', paymentMethod: 'credit', createdAt: Date.now() }] })
  } }));
  expect(r.status).toBe(200);
}
const modal = page => page.locator('#modal');

test('a collection link (the app closed): the payments page + the card of that collection', async ({ app: page, server }) => {
  await addRecords(server, 'a');
  await page.goto(server.base + '/?go=payments&id=pp_a&br=main&by=eman');
  const errors = watchErrors(page);
  await expect(modal(page).locator('.aca')).toBeVisible({ timeout: 20000 });
  await expect(modal(page)).toContainText('التحصيل اللي اتسجل');
  await expect(modal(page).locator('.aca-h')).toContainText('28,000');
  await expect(modal(page).locator('.aca-h')).toContainText('eman');
  await expect(modal(page)).toContainText('مركز النخبة بحر');
  await expect(modal(page)).toContainText('كاش');
  await expect(modal(page)).toContainText('باقي فاتورة أكتوبر');
  await expect(modal(page)).toContainText('رصيد المركز دلوقتي');
  expect(await page.evaluate(() => currentPage)).toBe('payments');
  expect(await page.evaluate(() => location.search)).toBe('');                       // the link is not left in the address
  await modal(page).locator('[data-aca="center"]').first().click();                  // → «ملف المركز»
  await expect(page.locator('.axcf.show')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the app open (the service worker tells it): expense with its receipt, supply, several collections → a list', async ({ app: page, server }) => {
  await addRecords(server, 'b');                                                    // added on «another device» after this page loaded
  const errors = watchErrors(page);
  const go = u => page.evaluate(x => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'ax-go', url: x } })), u);
  await go(server.base + '/?go=expenses&id=pe_b&br=main&by=eman');
  await expect(modal(page).locator('.aca')).toBeVisible({ timeout: 20000 });
  await expect(modal(page).locator('.aca-h')).toContainText('350');
  await expect(modal(page)).toContainText('مشوار مركز النخبة');
  await expect(modal(page).locator('.aca-img')).toBeVisible();
  expect(await page.evaluate(() => currentPage)).toBe('expenses');
  await page.evaluate(() => closeModal());
  await go(server.base + '/?go=issuances&id=pi_b&br=main');
  await expect(modal(page)).toContainText('تفاصيل عملية صرف #' + (7700 + 'b'.charCodeAt(0)), { timeout: 20000 });   // each run its own number (the server never repeats one)
  expect(await page.evaluate(() => currentPage)).toBe('issuances');
  await page.evaluate(() => closeModal());
  await go(server.base + '/?go=payments&ids=pp_b,pq_b&br=main&by=eman');
  await expect(modal(page).locator('.aca-li')).toHaveCount(2, { timeout: 20000 });
  await expect(modal(page)).toContainText('2 تحصيلات');
  await modal(page).locator('.aca-li').filter({ hasText: '500' }).first().click();
  await expect(modal(page).locator('.aca-h')).toContainText('500');
  await expect(modal(page)).toContainText('تحويل بنكي');
  await page.evaluate(() => closeModal());
  /* a record that was deleted meanwhile */
  await go(server.base + '/?go=payments&id=nope&br=main');
  await expect(page.locator('.toast, #toast-container').filter({ hasText: 'مش موجود' }).first()).toBeVisible({ timeout: 20000 });
  expect(errors).toEqual([]);
});

test('back after a branch switch: the pending link opens its card', async ({ app: page, server }) => {
  await addRecords(server, 'c');
  await page.evaluate(u => sessionStorage.setItem('ax_go_pending', u), server.base + '/?go=payments&id=pp_c&br=main&by=eman');
  await page.reload();
  await expect(modal(page).locator('.aca-h')).toContainText('28,000', { timeout: 20000 });
  expect(await page.evaluate(() => sessionStorage.getItem('ax_go_pending'))).toBeNull();
});
