/* ════════════════════════════════════════════════════════════════════
   ERP · «التحليل المالي» (5.12) — القوايم المالية والتحليل، للمدير بس
   ------------------------------------------------------------------
   Read only: every number is computed from what is already recorded, with the same rules the other screens use
   («أرباحي» AXProfit for sales / cost / expenses, «الفلوس» AXCash for every pound in and out, supplierMetrics() for
   what we owe suppliers, the customers' balances, «عهدتي», «سداد المديونية»). It never changes a balance, an invoice
   or a stock quantity. The only thing it stores is its own register in settings._finance:
     · assets[]  الأصول الثابتة (مكن، عربيات، أجهزة…): cost, date, useful life (years), salvage, where it is, retired,
                 optional link to the expense it was recorded as (then that expense is equipment, not a running cost)
     · bank      رصيد البنك في آخر يوم معيّن (then the bank flows after it)
     · cash      رصيد الخزنة في آخر يوم معيّن — only when «الفلوس» has no opening balance (its own count is used then)
     · capital   رأس المال اللي بدأت بيه (optional, splits the equity)
   Tabs: نظرة عامة (المؤشرات + اللي محتاج انتباهك + 12 شهر) · قائمة الدخل · الميزانية · التدفق النقدي ·
         ربحية المراكز · ربحية الأصناف (ABC) · الأصول الثابتة. Any line → the records behind it. Excel + PDF.
   AXFin.compute(data, from, to, prevFrom, prevTo, today) — pure numbers (used by the tests)
════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var ui = { tab: 'overview', p: 'month', from: '', to: '', sortC: 'profit', sortP: 'profit', allC: false, allP: false };

  function D() { return (typeof DB !== 'undefined' && DB && DB.data) || {}; }
  function A(d, k) { return d && Array.isArray(d[k]) ? d[k] : []; }
  function S(d, k) { var s = d && d.settings; return s && Array.isArray(s[k]) ? s[k] : []; }
  function N(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function r2(v) { return Math.round(N(v) * 100) / 100; }
  function esc(s) { return (typeof escapeHtml === 'function') ? escapeHtml(String(s == null ? '' : s)) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function num(n, dg) { return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: dg == null ? 0 : dg, minimumFractionDigits: 0 }); }
  function cur() { var s = D().settings || {}, c = s.currency || 'جنيه'; return c === 'جنيه' ? 'ج' : c === 'ريال' ? 'ر.س' : c === 'درهم' ? 'د.إ' : String(c).slice(0, 3); }
  function money(n) { var v = r2(n); return (v < 0 ? '(' + num(-v) + ')' : num(v)) + ' ' + cur(); }
  function sgn(n) { var v = r2(n); return v < 0 ? '(' + num(-v) + ')' : num(v); }
  function pct(v, dg) { return isFinite(v) && v !== null ? num(v, dg == null ? 1 : dg) + '%' : '—'; }
  function day(s) { return String(s || '').slice(0, 10); }
  function ds(x) { return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
  function pd(s) { var p = day(s).split('-'); return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1); }
  function addDays(s, n) { var x = pd(s); x.setDate(x.getDate() + n); return ds(x); }
  function span(a, b) { return Math.round((pd(b) - pd(a)) / 864e5) + 1; }
  function today() { return typeof todayStr === 'function' ? todayStr() : ds(new Date()); }
  function dmy(s) { var p = day(s).split('-'); return p.length === 3 && p[0] ? (+p[2]) + '/' + (+p[1]) + '/' + p[0] : ''; }
  function uidx() { return typeof uid === 'function' ? uid() : 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function T(m, t) { if (typeof toast === 'function') toast(m, t || 'success'); }
  function inR(x, a, b) { x = day(x); return x >= a && x <= b; }

  /* ════════ its own register (settings._finance) ════════ */
  function finOf(d) {
    var f = (d && d.settings && d.settings._finance) || {};
    var bal = function (o) { return o && o.date ? { date: day(o.date), amount: N(o.amount) } : null; };
    return { assets: Array.isArray(f.assets) ? f.assets.filter(Boolean) : [], bank: bal(f.bank), cash: bal(f.cash), capital: N(f.capital) };
  }
  function finW() { var d = D(); if (!d.settings) d.settings = {}; var f = d.settings._finance; if (!f || typeof f !== 'object') f = d.settings._finance = {}; if (!Array.isArray(f.assets)) f.assets = []; return f; }
  function save() { try { DB.save(); } catch (e) {} }

  /* ── fixed assets: straight-line depreciation by the day, from the day it started working ── */
  function lifeEnd(a) { return addDays(day(a.date), Math.round(N(a.life) * 365.25) - 1); }
  function stopDay(a) { var e = lifeEnd(a); return a.retired && a.retired < e ? addDays(a.retired, -1) : e; }
  function depIn(a, from, to) {
    if (!a || !a.date || N(a.life) <= 0) return 0;
    var base = N(a.cost) - N(a.salvage); if (base <= 0) return 0;
    var s = from > day(a.date) ? from : day(a.date), e = to < stopDay(a) ? to : stopDay(a);
    if (s > e) return 0;
    return base / Math.round(N(a.life) * 365.25) * span(s, e);               // the whole cost over the whole life, to the last day
  }
  function bookAt(a, asOf) {
    if (!a || !a.date || day(a.date) > asOf) return { cost: 0, acc: 0, book: 0, live: false };
    var acc = depIn(a, day(a.date), asOf), live = !(a.retired && a.retired <= asOf);
    return { cost: N(a.cost), acc: acc, book: Math.max(N(a.salvage) && N(a.life) > 0 ? Math.min(N(a.cost), N(a.salvage)) : 0, N(a.cost) - acc), live: live };
  }

  /* ════════ the engine ════════ */
  var CF_GROUP = { collect: 'op', banktr: 'op', bounce: 'op', expense: 'op', supplier: 'op', refund: 'op', srefund: 'op', custody: 'op',
    draw: 'fin', debt: 'fin', branch: 'fin', bankout: 'fin' };
  var CF_LABEL = { collect: 'تحصيل من العملاء', banktr: 'تحويلات بنكية من عملاء (مش متسجلة تحصيل)', bounce: 'شيكات ارتدت', expense: 'مصروفات التشغيل', supplier: 'سداد الموردين',
    refund: 'فلوس رجعت لعملاء (مرتجعات)', srefund: 'فلوس رجعت من موردين', custody: 'عهد نقدية (اتسلمت − اترجعت)', capex: 'شراء أصول ثابتة (مكن / أجهزة)',
    draw: 'سحب المالك', debt: 'سداد مديونيات وقروض', branch: 'فلوس بين الفروع', bankout: 'سحب / تحويل بنكي خارج' };

  function linkedSet(fin) { var m = {}; fin.assets.forEach(function (a) { if (a.expenseId) m[a.expenseId] = a; }); return m; }

  /* what an income statement says for a period */
  function income(d, fin, P, from, to) {
    var link = linkedSet(fin), capex = 0, byCat = {}, k;
    for (k in P.byCat) byCat[k] = P.byCat[k];
    A(d, 'expenses').forEach(function (e) {
      if (e && link[e.id] && e.kind !== 'purchase' && inR(e.date, from, to)) { var c = String(e.category || 'أخرى'); capex += N(e.amount); byCat[c] = (byCat[c] || 0) - N(e.amount); if (Math.abs(byCat[c]) < 0.005) delete byCat[c]; }
    });
    var opex = P.exp - capex, dep = 0, writeoff = 0, depBy = [];
    fin.assets.forEach(function (a) {
      var v = depIn(a, from, to); if (v > 0.004) { dep += v; depBy.push({ a: a, v: v }); }
      if (a.retired && inR(a.retired, from, to)) { var b = bookAt(a, addDays(a.retired, -1)); writeoff += b.book; }
    });
    var sales = P.rev + P.returns, ebitda = P.gross - opex, net = ebitda - dep - writeoff;
    var cats = Object.keys(byCat).map(function (c) { return { name: c, amount: byCat[c] }; }).filter(function (c) { return Math.abs(c.amount) > 0.004; }).sort(function (a, b) { return b.amount - a.amount; });
    return { from: from, to: to, sales: sales, returns: P.returns, rev: P.rev, cost: P.cost, gross: P.gross, cats: cats, opex: opex, capex: capex, ebitda: ebitda,
      dep: dep, depBy: depBy, writeoff: writeoff, net: net, coll: P.coll, cons: P.cons,
      grossMargin: P.rev ? P.gross / P.rev * 100 : null, netMargin: P.rev ? net / P.rev * 100 : null, opexRatio: P.rev ? opex / P.rev * 100 : null,
      noCost: P.lines.filter(function (l) { return l.noCost && !l.ret; }).length };
  }

  /* money in the box / the bank at the end of a day (null = not known: no opening balance) */
  function moneyAt(d, fin, flows, asOf) {
    var cash = null, bank = null, cashFrom = '';
    var cfg = window.AXCash ? AXCash.cfgOf(d) : { opening: null };
    if (cfg.opening && window.AXCash) { cash = AXCash.ledger(d, flows).expectedAt(asOf); cashFrom = 'fulus'; }
    else if (fin.cash && fin.cash.date <= asOf) { cash = fin.cash.amount + flows.reduce(function (s, x) { return x.pocket === 'cash' && x.date > fin.cash.date && x.date <= asOf ? s + x.amt : s; }, 0); cashFrom = 'fin'; }
    if (fin.bank && fin.bank.date <= asOf) bank = fin.bank.amount + flows.reduce(function (s, x) { return x.pocket === 'bank' && x.date > fin.bank.date && x.date <= asOf ? s + x.amt : s; }, 0);
    return { cash: cash == null ? null : r2(cash), bank: bank == null ? null : r2(bank), cashFrom: cashFrom };
  }

  /* what we owe each supplier — the same arithmetic as supplierMetrics() of «الموردين», on the data given */
  function supplierBalances(d) {
    var rets = window.AXBStats && AXBStats.rets ? AXBStats.rets(d) : S(d, '_returns');
    return A(d, 'suppliers').filter(Boolean).map(function (s) {
      var pur = A(d, 'expenses').filter(function (e) { return e && e.kind === 'purchase' && e.supplierId === s.id; }).reduce(function (x, e) { return x + N(e.amount); }, 0);
      var paid = A(d, 'supplierPayments').filter(function (p) { return p && p.supplierId === s.id; }).reduce(function (x, p) { return x + N(p.amount); }, 0);
      var rt = rets.filter(function (r) { return r && r.type === 'purchase' && r.supplierId === s.id; });
      var b = N(s.openingBalance) + pur - rt.reduce(function (x, r) { return x + N(r.amount); }, 0) + rt.reduce(function (x, r) { return x + N(r.refund); }, 0) - paid;
      return { id: s.id, name: s.name, balance: r2(b) };
    });
  }
  /* the last day each product was sold (issuances + invoices not made from an issuance) */
  function lastSales(d) {
    var m = {}, put = function (pid, dt) { if (pid && (!m[pid] || dt > m[pid])) m[pid] = dt; };
    A(d, 'issuances').forEach(function (i) { if (!i) return; if (Array.isArray(i.items) && i.items.length && !i.productId) i.items.forEach(function (it) { put(it.productId, day(i.date)); }); else put(i.productId, day(i.date)); });
    A(d, 'invoices').forEach(function (v) { if (v && !v.sourceIssuanceId) (v.items || []).forEach(function (it) { put(it.productId, day(v.date)); }); });
    return m;
  }

  /* the balance sheet, today (customers' and suppliers' balances and the stock are only known as they are now) */
  function balance(d, fin, flows, asOf) {
    var m = moneyAt(d, fin, flows, asOf);
    var custs = A(d, 'customers').filter(Boolean);
    var recv = custs.reduce(function (s, c) { return s + Math.max(0, N(c.balance)); }, 0), adv = custs.reduce(function (s, c) { return s + Math.max(0, -N(c.balance)); }, 0);
    var prods = A(d, 'products').filter(function (p) { return p && !p.archived && !p.deleted; });
    var inv = prods.reduce(function (s, p) { return s + Math.max(0, N(p.quantity)) * N(p.cost); }, 0);
    var noCostStock = prods.filter(function (p) { return N(p.quantity) > 0 && !N(p.cost); }).length;
    var custody = S(d, '_custody').filter(function (c) { return c && c.type === 'cash' && c.status !== 'closed'; }).reduce(function (s, c) {
      var k = function (x) { return (c.moves || []).filter(function (mv) { return mv.kind === x; }).reduce(function (t, mv) { return t + N(mv.v); }, 0); };
      return s + Math.max(0, N(c.amount) + k('add') - k('spend') - k('return'));
    }, 0);
    var sup = supplierBalances(d), supOwed = sup.reduce(function (s, x) { return s + Math.max(0, x.balance); }, 0), supAdv = sup.reduce(function (s, x) { return s + Math.max(0, -x.balance); }, 0);
    var debts = S(d, '_debts').filter(function (x) { return x && !x.supplierId; }).reduce(function (s, x) { return s + Math.max(0, N(x.amount) - (x.payments || []).reduce(function (t, p) { return t + N(p.amount); }, 0)); }, 0);
    var fa = { cost: 0, acc: 0, book: 0, n: 0 };
    fin.assets.forEach(function (a) { var b = bookAt(a, asOf); if (!b.live) return; fa.cost += b.cost; fa.acc += b.acc; fa.book += b.book; fa.n++; });
    var pendIn = S(d, '_cheques').filter(function (c) { return c && c.dir === 'in' && (c.status === 'pending' || c.status === 'deposited') && c.paymentId; }).reduce(function (s, c) { return s + N(c.amount); }, 0);
    var current = [
      { k: 'cash', name: 'الخزنة', v: m.cash, unknown: m.cash == null },
      { k: 'bank', name: 'البنك', v: m.bank, unknown: m.bank == null, note: pendIn ? 'منها شيكات لسه ما اتصرفتش ' + money(pendIn) : '' },
      { k: 'recv', name: 'فلوسك عند المراكز (العملاء)', v: recv },
      { k: 'inv', name: 'البضاعة في المخزن (بالتكلفة)', v: inv, note: noCostStock ? noCostStock + ' صنف من غير سعر تكلفة — محسوب بصفر' : '' },
      { k: 'custody', name: 'عهد نقدية مع الموظفين', v: custody },
      { k: 'supadv', name: 'دفعات مقدمة لموردين', v: supAdv }
    ].filter(function (x) { return x.unknown || Math.abs(N(x.v)) > 0.004 || x.k === 'recv' || x.k === 'inv'; });
    var curTotal = current.reduce(function (s, x) { return s + N(x.v); }, 0);
    var fixed = fa.n ? [{ k: 'fa', name: 'الأصول الثابتة (صافي بعد الإهلاك)', v: fa.book, note: 'التكلفة ' + money(fa.cost) + ' − إهلاك متجمع ' + money(fa.acc) }] : [];
    var liab = [
      { k: 'sup', name: 'للموردين عليك', v: supOwed },
      { k: 'debts', name: 'مديونيات وقروض', v: debts },
      { k: 'custadv', name: 'فلوس مقدمة من مراكز (رصيدهم بالسالب)', v: adv }
    ].filter(function (x) { return Math.abs(x.v) > 0.004 || x.k === 'sup'; });
    var liabTotal = liab.reduce(function (s, x) { return s + x.v; }, 0), assets = curTotal + fa.book, equity = assets - liabTotal;
    return { asOf: asOf, current: current, curTotal: curTotal, fixed: fixed, faBook: fa.book, assets: assets, liab: liab, liabTotal: liabTotal, equity: equity,
      capital: fin.capital, retained: equity - fin.capital, unknown: current.filter(function (x) { return x.unknown; }).map(function (x) { return x.k; }),
      cash: m.cash, bank: m.bank, cashFrom: m.cashFrom, recv: recv, inv: inv, supOwed: supOwed, debts: debts, sup: sup, pendIn: pendIn };
  }

  /* the cash flow statement: where the money came from and went, by activity */
  function cashflow(d, fin, flows, from, to) {
    var link = linkedSet(fin), rows = {}, list = flows.filter(function (x) { return x.date >= from && x.date <= to; });
    list.forEach(function (x) {
      var k = x.kind === 'expense' && x.rec && link[x.rec.id] ? 'capex' : x.kind;
      var g = k === 'capex' ? 'inv' : (CF_GROUP[k] || 'op');
      var r = rows[k] || (rows[k] = { k: k, g: g, name: CF_LABEL[k] || k, v: 0, n: 0 }); r.v += x.amt; r.n++;
    });
    var all = Object.keys(rows).map(function (k) { rows[k].v = r2(rows[k].v); return rows[k]; });
    var grp = function (g) { return all.filter(function (r) { return r.g === g; }).sort(function (a, b) { return b.v - a.v; }); };
    var op = grp('op'), inv = grp('inv'), fn = grp('fin'), sum = function (l) { return l.reduce(function (s, r) { return s + r.v; }, 0); };
    var open = moneyAt(d, fin, flows, addDays(from, -1)), close = moneyAt(d, fin, flows, to);
    var known = open.cash != null && close.cash != null && open.bank != null && close.bank != null;
    var net = sum(op) + sum(inv) + sum(fn);
    var out = { from: from, to: to, op: op, inv: inv, fin: fn, opT: sum(op), invT: sum(inv), finT: sum(fn), net: net, known: known };
    if (known) { out.open = open.cash + open.bank; out.close = close.cash + close.bank; out.countDiff = r2(out.close - out.open - net); }
    return out;
  }

  function compute(d, from, to, prevFrom, prevTo, now) {
    d = d || D(); now = now || today();
    var fin = finOf(d), flows = window.AXCash ? AXCash.flows(d) : [];
    var R = window.AXProfit ? AXProfit.compute(d, from, to, prevFrom, prevTo) : null;
    if (!R) return null;
    var is = income(d, fin, R.cur, from, to), isP = R.prev ? income(d, fin, R.prev, prevFrom, prevTo) : null;
    var bs = balance(d, fin, flows, now), cf = cashflow(d, fin, flows, from, to);
    /* the last 90 days (to the end of the period): how fast the money and the stock move */
    var t90 = to > now ? now : to, f90 = addDays(t90, -89), R90 = AXProfit.compute(d, f90, t90).cur;
    var dailyRev = R90.rev / 90, dailyCost = R90.cost / 90;
    var mexp = 0; for (var i = 0; i < 3; i++) { var me = pd(t90); var mf = ds(new Date(me.getFullYear(), me.getMonth() - 3 + i, 1)), mt = ds(new Date(me.getFullYear(), me.getMonth() - 2 + i, 0)); mexp += income(d, fin, AXProfit.compute(d, mf, mt).cur, mf, mt).opex; }
    mexp = mexp / 3;
    var liquid = bs.cash == null && bs.bank == null ? null : N(bs.cash) + N(bs.bank);
    var kpi = {
      grossMargin: is.grossMargin, netMargin: is.netMargin, opexRatio: is.opexRatio,
      collRate: is.rev > 0 ? is.coll / is.rev * 100 : null,
      dso: dailyRev > 0 ? bs.recv / dailyRev : null,
      invDays: dailyCost > 0 ? bs.inv / dailyCost : null,
      currentRatio: bs.liabTotal > 0 ? bs.curTotal / bs.liabTotal : null,
      quick: bs.liabTotal > 0 && liquid != null ? (liquid + bs.recv) / bs.liabTotal : null,
      runway: liquid != null && mexp > 0 ? liquid / mexp : null, mexp: mexp, liquid: liquid
    };
    /* centers: who really earns you money */
    var names = {}, bal = {}; A(d, 'customers').forEach(function (c) { if (c) { names[c.id] = c.name; bal[c.id] = N(c.balance); } });
    var c90 = {}; R90.byCustomer.forEach(function (g) { c90[g.key] = g; });
    var lastBuy = {};
    A(d, 'issuances').forEach(function (x) { if (x && x.customerId && (!lastBuy[x.customerId] || day(x.date) > lastBuy[x.customerId])) lastBuy[x.customerId] = day(x.date); });
    A(d, 'invoices').forEach(function (x) { if (x && x.customerId && !x.sourceIssuanceId && (!lastBuy[x.customerId] || day(x.date) > lastBuy[x.customerId])) lastBuy[x.customerId] = day(x.date); });
    var totP = R.cur.byCustomer.reduce(function (s, g) { return s + Math.max(0, g.profit); }, 0);
    var avgM = is.grossMargin || 0;
    var centers = R.cur.byCustomer.filter(function (g) { return g.rev || g.cost; }).map(function (g) {
      var b = bal[g.key] || 0, r9 = c90[g.key] ? c90[g.key].rev / 90 : 0, dso = b > 0 && r9 > 0 ? b / r9 : (b > 0 ? null : 0);
      var tags = [];
      if (g.profit > 0 && totP && g.profit / totP >= 0.15) tags.push(['star', 'من أكبر مصادر ربحك']);
      if (b > 0 && (dso == null || dso > 60)) tags.push(['late', dso == null ? 'عليه فلوس ومش بيسحب' : 'بيدفع بعد ' + num(dso) + ' يوم']);
      if (g.rev > 0 && avgM > 0 && g.margin < avgM / 2) tags.push(['thin', 'هامشه ضعيف (' + pct(g.margin) + ')']);
      if (g.profit < 0) tags.push(['loss', 'بتخسر فيه']);
      var lb = lastBuy[g.key]; if (lb && span(lb, now) > 45) tags.push(['quiet', 'آخر سحب من ' + span(lb, now) + ' يوم']);
      return { id: g.key, name: names[g.key] || 'عميل محذوف', rev: g.rev, cost: g.cost, profit: g.profit, margin: g.margin, n: g.n, share: totP ? Math.max(0, g.profit) / totP * 100 : 0, balance: b, dso: dso, tags: tags };
    });
    /* products: ABC by profit, stock value, how long the stock lasts, dead stock */
    var q90 = {}; R90.byProduct.forEach(function (g) { q90[g.key] = g.qty; });
    var lastSale = lastSales(d);
    var prodMap = {}; A(d, 'products').forEach(function (p) { if (p) prodMap[p.id] = p; });
    var byP = {}; R.cur.byProduct.forEach(function (g) { byP[g.key] = g; });
    var plist = Object.keys(byP).map(function (k) { return byP[k]; });
    A(d, 'products').forEach(function (p) { if (p && !p.archived && !p.deleted && !byP[p.id] && N(p.quantity) > 0) plist.push({ key: p.id, name: p.name, rev: 0, cost: 0, qty: 0, profit: 0, margin: 0, n: 0 }); });
    var posTot = plist.reduce(function (s, g) { return s + Math.max(0, g.profit); }, 0), run = 0;
    var products = plist.map(function (g) {
      var p = prodMap[g.key], qty = p ? Math.max(0, N(p.quantity)) : 0, val = p ? qty * N(p.cost) : 0, dq = (q90[g.key] || 0) / 90;
      var ls = lastSale[g.key], dead = qty > 0 && (!ls || span(ls, now) > 90);
      return { id: g.key, name: (p && p.name) || g.name, unit: p ? p.unit || '' : '', rev: g.rev, cost: g.cost, profit: g.profit, margin: g.margin, qty: g.qty, stock: qty, stockVal: val,
        cover: dq > 0 ? qty / dq : null, last: ls || '', dead: dead };
    }).sort(function (a, b) { return b.profit - a.profit; });
    products.forEach(function (g) {                                            // a product is A while the ones before it make < 80% of the profit
      if (g.profit > 0 && posTot) { var c = run / posTot; g.abc = c < 0.8 - 1e-9 ? 'A' : c < 0.95 - 1e-9 ? 'B' : 'C'; run += g.profit; g.share = g.profit / posTot * 100; } else { g.abc = 'C'; g.share = 0; }
    });
    var deadVal = products.filter(function (g) { return g.dead; }).reduce(function (s, g) { return s + g.stockVal; }, 0);
    /* 12 months */
    var M = AXProfit.monthly(d, to).map(function (m) {
      var mf = m.key + '-01', e = pd(mf), mt = ds(new Date(e.getFullYear(), e.getMonth() + 1, 0));
      var x = income(d, fin, AXProfit.compute(d, mf, mt).cur, mf, mt);
      return { key: m.key, label: m.label, year: m.year, rev: x.rev, gross: x.gross, opex: x.opex, dep: x.dep + x.writeoff, net: x.net, coll: x.coll };
    });
    var out = { from: from, to: to, now: now, is: is, isP: isP, drivers: R.drivers || null, bs: bs, cf: cf, kpi: kpi, centers: centers, products: products, deadVal: deadVal, months: M, fin: fin };
    out.insights = insights(out, R);
    return out;
  }

  /* ── what needs your attention, in plain words, from the numbers ── */
  function insights(X, R) {
    var out = [], is = X.is, P = X.isP, k = X.kpi;
    if (P && (P.rev || P.opex)) {
      var dn = is.net - P.net;
      if (Math.abs(dn) >= 1) {
        var why = [];
        if (R.drivers) {
          var dv = R.drivers, parts = [[dv.volume, dv.volume >= 0 ? 'المبيعات زادت' : 'المبيعات قلّت'], [dv.margin, dv.margin >= 0 ? 'الهامش اتحسّن' : 'الهامش نزل'], [-(is.opex - P.opex), is.opex > P.opex ? 'المصروفات زادت' : 'المصروفات قلّت']];
          parts.sort(function (a, b) { return Math.abs(b[0]) - Math.abs(a[0]); });
          why = parts.filter(function (x) { return Math.abs(x[0]) >= Math.abs(dn) * 0.15; }).slice(0, 2).map(function (x) { return x[1] + ' (' + (x[0] >= 0 ? '+' : '−') + num(Math.abs(x[0])) + ')'; });
        }
        out.push({ t: dn > 0 ? 'ok' : 'bad', h: 'صافي الربح ' + (dn > 0 ? 'زاد ' : 'قلّ ') + money(Math.abs(dn)) + ' عن الفترة اللي قبلها', b: why.length ? 'السبب الأساسي: ' + why.join('، ') : '' });
      }
      var catP = {}; P.cats.forEach(function (c) { catP[c.name] = c.amount; });
      var jump = is.cats.map(function (c) { return { n: c.name, d: c.amount - (catP[c.name] || 0), v: c.amount, p: catP[c.name] || 0 }; }).sort(function (a, b) { return b.d - a.d; })[0];
      if (jump && jump.d > Math.max(500, is.opex * 0.08)) out.push({ t: 'warn', h: 'مصروف «' + jump.n + '» زاد ' + money(jump.d), b: 'كان ' + money(jump.p) + ' وبقى ' + money(jump.v) + ' — اتأكد إنه طبيعي', go: 'exp:' + jump.n });
    }
    if (k.dso != null && k.dso > 45) out.push({ t: k.dso > 75 ? 'bad' : 'warn', h: 'المراكز بتدفع بعد ' + num(k.dso) + ' يوم في المتوسط', b: 'عندهم ' + money(X.bs.recv) + ' — كل 10 أيام أسرع في التحصيل = ' + money(X.bs.recv / k.dso * 10) + ' كاش زيادة في إيدك', go: 'tab:centers' });
    var late = X.centers.filter(function (c) { return c.tags.some(function (t) { return t[0] === 'late'; }); }).sort(function (a, b) { return b.balance - a.balance; })[0];
    if (late) out.push({ t: 'warn', h: late.name + ': عليه ' + money(late.balance), b: late.dso == null ? 'وقف سحب وعليه فلوس — محتاج متابعة' : 'بيدفع بعد حوالي ' + num(late.dso) + ' يوم' });
    var loss = X.centers.filter(function (c) { return c.profit < 0; });
    if (loss.length) out.push({ t: 'bad', h: loss.length + ' مركز بتبيعله بخسارة في الفترة دي', b: loss.slice(0, 3).map(function (c) { return c.name; }).join('، '), go: 'tab:centers' });
    if (X.deadVal > 0) out.push({ t: 'warn', h: money(X.deadVal) + ' بضاعة راكدة', b: 'أصناف ما اتباعتش من 90 يوم أو أكتر — فلوس محبوسة في المخزن', go: 'tab:products' });
    var A1 = X.products.filter(function (g) { return g.abc === 'A'; });
    if (A1.length && X.products.length >= 5) out.push({ t: 'info', h: A1.length + ' صنف بس جايبين 80% من ربحك', b: A1.slice(0, 4).map(function (g) { return g.name; }).join('، ') + (A1.length > 4 ? '…' : '') + ' — دول اللي لازم مايخلصوش أبداً', go: 'tab:products' });
    if (k.runway != null && k.runway < 2) out.push({ t: k.runway < 1 ? 'bad' : 'warn', h: 'الكاش يكفي ' + num(k.runway, 1) + ' شهر مصروفات بس', b: 'الخزنة والبنك ' + money(k.liquid) + ' ومتوسط المصروفات ' + money(k.mexp) + ' في الشهر' });
    if (k.currentRatio != null && k.currentRatio < 1) out.push({ t: 'bad', h: 'اللي عليك أكتر من اللي معاك على المدى القريب', b: 'نسبة السيولة ' + num(k.currentRatio, 2) + ' — الطبيعي فوق 1.5' });
    if (is.noCost) out.push({ t: 'info', h: is.noCost + ' عملية بيع لأصناف من غير سعر تكلفة', b: 'تكلفتها اتحسبت بصفر، فالربح طالع أعلى من الحقيقي — كمّل سعر التكلفة في الأصناف' });
    if (X.bs.unknown.length) out.push({ t: 'info', h: 'كمّل رصيد ' + X.bs.unknown.map(function (u) { return u === 'cash' ? 'الخزنة' : 'البنك'; }).join(' و'), b: 'عشان الميزانية والتدفق النقدي يبقوا كاملين — من تبويب «الأصول الثابتة والأرصدة»', go: 'tab:assets' });
    if (!out.length) out.push({ t: 'ok', h: 'مفيش حاجة مقلقة في الفترة دي', b: 'الأرقام ماشية طبيعي' });
    return out;
  }

  /* ════════ the period ════════ */
  function range() {
    var t = today(), x = pd(t), y = x.getFullYear(), m = x.getMonth(), p = ui.p;
    var mk = function (f, to, label, pf, pt, pl) { return { from: f, to: to, label: label, prev: [pf, pt], prevLabel: pl }; };
    if (p === 'month') return mk(ds(new Date(y, m, 1)), t, 'الشهر ده', ds(new Date(y, m - 1, 1)), ds(new Date(y, m - 1, Math.min(x.getDate(), new Date(y, m, 0).getDate()))), 'نفس الأيام من الشهر اللي فات');
    if (p === 'last') return mk(ds(new Date(y, m - 1, 1)), ds(new Date(y, m, 0)), 'الشهر اللي فات', ds(new Date(y, m - 2, 1)), ds(new Date(y, m - 1, 0)), 'الشهر اللي قبله');
    if (p === '3m') { var f3 = ds(new Date(y, m - 2, 1)); return mk(f3, t, 'آخر 3 شهور', ds(new Date(y, m - 5, 1)), addDays(f3, -1), 'الـ3 شهور اللي قبلهم'); }
    if (p === 'q') { var qs = Math.floor(m / 3) * 3; return mk(ds(new Date(y, qs, 1)), t, 'الربع ده', ds(new Date(y, qs - 3, 1)), addDays(ds(new Date(y, qs - 3, 1)), span(ds(new Date(y, qs, 1)), t) - 1), 'نفس الأيام من الربع اللي فات'); }
    if (p === 'year') return mk(ds(new Date(y, 0, 1)), t, 'السنة دي', ds(new Date(y - 1, 0, 1)), ds(new Date(y - 1, m, Math.min(x.getDate(), new Date(y - 1, m + 1, 0).getDate()))), 'نفس الفترة من السنة اللي فاتت');
    if (p === 'lastyear') return mk(ds(new Date(y - 1, 0, 1)), ds(new Date(y - 1, 11, 31)), 'السنة اللي فاتت (' + (y - 1) + ')', ds(new Date(y - 2, 0, 1)), ds(new Date(y - 2, 11, 31)), 'سنة ' + (y - 2));
    var f = ui.from || ds(new Date(y, m, 1)), to = ui.to || t; if (f > to) { var s = f; f = to; to = s; }
    var n = span(f, to);
    return mk(f, to, dmy(f) + ' ← ' + dmy(to), addDays(f, -n), addDays(f, -1), 'الـ' + n + ' يوم اللي قبلها');
  }

  /* ════════ the page ════════ */
  var X = null, RG = null, ADV = null;
  function chg(c, p) { if (p == null || !isFinite(p) || Math.abs(p) < 0.5) return ''; var v = (c - p) / Math.abs(p) * 100; return '<em class="' + (v >= 0 ? 'up' : 'down') + '">' + (v >= 0 ? '▲' : '▼') + ' ' + num(Math.abs(v), 1) + '%</em>'; }
  function row(label, v, o) {
    o = o || {};
    return '<tr class="' + (o.cls || '') + (o.go ? ' go' : '') + '"' + (o.go ? ' data-go="' + esc(o.go) + '" tabindex="0"' : '') + '><td>' + label + (o.go ? '<i class="fin-go" aria-hidden="true">‹</i>' : '') + (o.note ? '<small>' + o.note + '</small>' : '') + '</td><td class="n">' + (o.unknown ? '<span class="fin-unk">مش معروف</span>' : sgn(v)) + '</td>' +
      (o.prev !== undefined ? '<td class="n p">' + (o.prev == null ? '—' : sgn(o.prev)) + '</td><td class="n c">' + (o.prev == null ? '' : chg(v, o.prev)) + '</td>' : '') + (o.pct !== undefined ? '<td class="n c">' + (o.pct == null ? '' : pct(o.pct)) + '</td>' : '') + '</tr>';
  }
  var KPI_DEF = [
    ['grossMargin', 'هامش مجمل الربح', function (v) { return v >= 25 ? 'ok' : v >= 12 ? 'warn' : 'bad'; }, function (v) { return 'من كل 100 ' + cur() + ' بيع بيفضل ' + num(v) + ' بعد تمن البضاعة'; }, '%'],
    ['netMargin', 'هامش صافي الربح', function (v) { return v >= 10 ? 'ok' : v >= 3 ? 'warn' : 'bad'; }, function (v) { return 'بعد كل المصروفات والإهلاك: ' + num(v, 1) + ' ' + cur() + ' من كل 100'; }, '%'],
    ['opexRatio', 'المصروفات من المبيعات', function (v) { return v <= 12 ? 'ok' : v <= 22 ? 'warn' : 'bad'; }, function (v) { return 'كل 100 ' + cur() + ' بيع بيصرف منها ' + num(v) + ' مصروفات'; }, '%'],
    ['collRate', 'نسبة التحصيل', function (v) { return v >= 95 ? 'ok' : v >= 80 ? 'warn' : 'bad'; }, function (v) { return 'حصّلت ' + num(v) + '% من قيمة اللي بعته في الفترة'; }, '%'],
    ['dso', 'متوسط أيام التحصيل', function (v) { return v <= 30 ? 'ok' : v <= 60 ? 'warn' : 'bad'; }, function (v) { return 'المركز بيدفع بعد ~' + num(v) + ' يوم من السحب'; }, ' يوم'],
    ['invDays', 'المخزون يكفي', function (v) { return v <= 45 ? 'ok' : v <= 90 ? 'warn' : 'bad'; }, function (v) { return 'بمعدل البيع الحالي البضاعة تخلص في ~' + num(v) + ' يوم'; }, ' يوم'],
    ['currentRatio', 'نسبة السيولة', function (v) { return v >= 1.5 ? 'ok' : v >= 1 ? 'warn' : 'bad'; }, function (v) { return 'معاك ' + num(v, 2) + ' ' + cur() + ' أصول متداولة قصاد كل 1 ' + cur() + ' عليك'; }, ''],
    ['runway', 'الكاش يكفي', function (v) { return v >= 3 ? 'ok' : v >= 1 ? 'warn' : 'bad'; }, function (v) { return 'الخزنة والبنك يغطوا ' + num(v, 1) + ' شهر مصروفات'; }, ' شهر']
  ];
  function kpiCards(k) {
    return '<div class="fin-kpis">' + KPI_DEF.map(function (x) {
      var v = k[x[0]], ok = v != null && isFinite(v), st = ok ? x[2](v) : 'na';
      var shown = !ok ? '—' : x[4] === '%' ? num(v, 1) + '%' : x[0] === 'currentRatio' ? num(v, 2) : num(v, x[0] === 'runway' ? 1 : 0) + x[4];
      return '<div class="fin-kpi ' + st + '" data-kpi="' + x[0] + '"><span>' + x[1] + '</span><b>' + shown + '</b><small>' + (ok ? x[3](v) : (x[0] === 'runway' || x[0] === 'quick' ? 'كمّل رصيد الخزنة والبنك' : 'مفيش بيانات كفاية')) + '</small></div>';
    }).join('') + '</div>';
  }
  /* 12 months: revenue bars, net profit and collections lines */
  function trend(M) {
    var W = 720, H = 230, L = 46, B = 30, top = 14, w = (W - L - 8) / M.length;
    var vals = []; M.forEach(function (m) { vals.push(m.rev, m.net, m.coll, 0); });
    var mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals); if (mx <= 0) mx = 1;
    var y = function (v) { return top + (mx - v) / (mx - mn || 1) * (H - top - B); };
    var tick = function (v) { var a = Math.abs(v); return (v < 0 ? '−' : '') + (a >= 1e6 ? (a / 1e6).toFixed(1) + 'م' : a >= 1e3 ? Math.round(a / 1e3) + 'ك' : Math.round(a)); };
    var grid = [mx, mx / 2, 0].concat(mn < 0 ? [mn] : []).map(function (v) { return '<line x1="' + L + '" x2="' + (W - 4) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" class="g"/><text x="' + (L - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" class="t" text-anchor="end">' + tick(v) + '</text>'; }).join('');
    var bars = M.map(function (m, i) { var x0 = L + i * w + w * 0.18, h = Math.max(0, y(0) - y(m.rev)); return '<rect x="' + x0.toFixed(1) + '" y="' + y(m.rev).toFixed(1) + '" width="' + (w * 0.64).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="3" class="b"><title>' + m.label + ' ' + m.year + ': مبيعات ' + num(m.rev) + '</title></rect><text x="' + (L + i * w + w / 2).toFixed(1) + '" y="' + (H - 10) + '" class="t" text-anchor="middle">' + m.label.slice(0, 3) + '</text>'; }).join('');
    var line = function (k, cls) { return '<polyline class="' + cls + '" points="' + M.map(function (m, i) { return (L + i * w + w / 2).toFixed(1) + ',' + y(m[k]).toFixed(1); }).join(' ') + '"/>' + M.map(function (m, i) { return '<circle class="' + cls + '" cx="' + (L + i * w + w / 2).toFixed(1) + '" cy="' + y(m[k]).toFixed(1) + '" r="3"><title>' + m.label + ': ' + (k === 'net' ? 'صافي الربح ' : 'التحصيل ') + num(m[k]) + '</title></circle>'; }).join(''); };
    return '<div class="fin-trend"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="المبيعات وصافي الربح والتحصيل في آخر 12 شهر">' + grid + bars + line('coll', 'lc') + line('net', 'ln') + '</svg>' +
      '<div class="fin-leg"><span class="b">المبيعات</span><span class="ln">صافي الربح</span><span class="lc">التحصيل</span></div></div>';
  }
  function tabsHtml() {
    var T = [['overview', 'نظرة عامة'], ['advice', '🩺 التشخيص والمقترحات'], ['income', 'قائمة الدخل'], ['balance', 'الميزانية'], ['cash', 'التدفق النقدي'], ['centers', 'ربحية المراكز'], ['products', 'ربحية الأصناف'], ['assets', 'الأصول الثابتة والأرصدة']];
    return '<nav class="fin-tabs" role="tablist">' + T.map(function (t) { return '<button type="button" role="tab" aria-selected="' + (ui.tab === t[0]) + '" class="' + (ui.tab === t[0] ? 'on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</nav>';
  }
  function periodHtml() {
    var P = [['month', 'الشهر ده'], ['last', 'الشهر اللي فات'], ['3m', 'آخر 3 شهور'], ['q', 'الربع ده'], ['year', 'السنة دي'], ['lastyear', 'السنة اللي فاتت'], ['custom', 'فترة']];
    return '<div class="fin-per">' + P.map(function (p) { return '<button type="button" data-p="' + p[0] + '" class="' + (ui.p === p[0] ? 'on' : '') + '">' + p[1] + '</button>'; }).join('') +
      (ui.p === 'custom' ? '<span class="fin-dates"><input type="date" id="fin-from" value="' + RG.from + '" aria-label="من"><input type="date" id="fin-to" value="' + RG.to + '" aria-label="إلى"></span>' : '') + '</div>';
  }

  function overview() {
    var is = X.is, P = X.isP;
    var hero = [['صافي المبيعات', is.rev, P && P.rev, 'rev'], ['مجمل الربح', is.gross, P && P.gross, 'gross'], ['صافي الربح', is.net, P && P.net, 'net'], ['التحصيل', is.coll, P && P.coll, 'coll']];
    return '<div class="fin-hero">' + hero.map(function (h) { return '<div class="fin-fig' + (h[3] === 'net' ? (h[1] < 0 ? ' neg' : ' main') : '') + '" data-go="' + (h[3] === 'net' ? 'tab:income' : h[3] === 'coll' ? 'cf:collect' : h[3] === 'rev' ? 'rev' : 'cost') + '" tabindex="0"><span>' + h[0] + '</span><b>' + money(h[1]) + '</b>' + (P ? chg(h[1], h[2]) + '<small>' + RG.prevLabel + ': ' + money(h[2]) + '</small>' : '') + '</div>'; }).join('') + '</div>' +
      (ADV ? '<div class="fad-teaser go" data-go="tab:advice" tabindex="0"><span class="fad-ring sm ' + (ADV.overall == null ? 'na' : ADV.overall >= 70 ? 'ok' : ADV.overall >= 45 ? 'warn' : 'bad') + '" style="--deg:' + ((ADV.overall || 0) * 3.6) + 'deg"><b>' + (ADV.overall == null ? '—' : ADV.overall) + '</b></span><div><b>صحة الشركة ' + (ADV.overall == null ? '' : ADV.overall + ' من 100') + '</b><span>' + ADV.recs.filter(function (r) { return r.sev === 'high'; }).length + ' مقترح عاجل · ' + ADV.recs.length + ' مقترح بالأرقام' + (ADV.recs[0] ? ' — أولهم: ' + esc(ADV.recs[0].title) : '') + '</span></div><i>←</i></div>' : '') +
      '<h3 class="fin-h">المؤشرات</h3>' + kpiCards(X.kpi) +
      '<h3 class="fin-h">محتاج انتباهك</h3><div class="fin-ins">' + X.insights.map(function (n) { return '<div class="fin-in ' + n.t + (n.go ? ' go' : '') + '"' + (n.go ? ' data-go="' + esc(n.go) + '" tabindex="0"' : '') + '><b>' + esc(n.h) + '</b>' + (n.b ? '<span>' + esc(n.b) + '</span>' : '') + '</div>'; }).join('') + '</div>' +
      '<h3 class="fin-h">آخر 12 شهر</h3>' + trend(X.months);
  }
  function incomeHtml() {
    var is = X.is, P = X.isP, has = !!P, pr = function (k) { return has ? P[k] : undefined; };
    var cp = {}; if (P) P.cats.forEach(function (c) { cp[c.name] = c.amount; });
    var base = is.rev || 1, pc = function (v) { return is.rev ? v / base * 100 : null; };
    var h = '<table class="fin-st"><thead><tr><th>البند</th><th>' + esc(RG.label) + '</th>' + (has ? '<th>' + esc(RG.prevLabel) + '</th><th class="c">التغيير</th>' : '') + '<th class="c">% من المبيعات</th></tr></thead><tbody>' +
      row('المبيعات', is.sales, { go: 'rev', prev: pr('sales'), pct: pc(is.sales) }) +
      (is.returns || (P && P.returns) ? row('مرتجعات المبيعات', -is.returns, { go: 'returns', prev: has ? -P.returns : undefined, pct: pc(-is.returns) }) : '') +
      row('صافي المبيعات', is.rev, { cls: 'sub', prev: pr('rev'), pct: 100 }) +
      row('تكلفة البضاعة المباعة', -is.cost, { go: 'cost', prev: has ? -P.cost : undefined, pct: pc(-is.cost) }) +
      row('مجمل الربح', is.gross, { cls: 'sub', prev: pr('gross'), pct: is.grossMargin }) +
      '<tr class="hd"><td colspan="' + (has ? 5 : 3) + '">المصروفات</td></tr>' +
      (is.cats.length ? is.cats.map(function (c) { return row(esc(c.name), -c.amount, { go: 'exp:' + c.name, prev: has ? -(cp[c.name] || 0) : undefined, pct: pc(-c.amount), cls: 'ind' }); }).join('') : '<tr class="ind"><td colspan="' + (has ? 5 : 3) + '">مفيش مصروفات في الفترة</td></tr>') +
      row('إجمالي المصروفات', -is.opex, { cls: 'sub', prev: has ? -P.opex : undefined, pct: pc(-is.opex) }) +
      row('الربح قبل الإهلاك', is.ebitda, { prev: pr('ebitda'), pct: pc(is.ebitda) }) +
      (is.dep || (P && P.dep) || X.fin.assets.length ? row('إهلاك الأصول الثابتة', -is.dep, { go: 'dep', prev: has ? -P.dep : undefined, pct: pc(-is.dep), note: X.fin.assets.length ? '' : 'مفيش أصول متسجلة' }) : '') +
      (is.writeoff || (P && P.writeoff) ? row('أصول خرجت من الخدمة (قيمتها الباقية)', -is.writeoff, { prev: has ? -P.writeoff : undefined, pct: pc(-is.writeoff) }) : '') +
      row('صافي الربح', is.net, { cls: 'tot' + (is.net < 0 ? ' neg' : ''), prev: pr('net'), pct: is.netMargin }) +
      '</tbody></table>';
    var notes = [];
    if (is.capex) notes.push('مصروفات مربوطة بأصول ثابتة (' + money(is.capex) + ') مش محسوبة هنا — دي تمن مكن اتحوّل لإهلاك على عمره.');
    if (is.cons) notes.push('«مستهلكات» = تكلفة بضاعة اتاخدت تجربة أو استخدام داخلي.');
    notes.push('الأرقام من غير ضريبة القيمة المضافة، ونفس حساب «أرباحي».');
    return h + '<p class="fin-note">' + notes.map(esc).join('<br>') + '</p>';
  }
  function balanceHtml() {
    var b = X.bs, line = function (x) { return row(esc(x.name), x.v, { go: 'bs:' + x.k, unknown: x.unknown, note: x.note ? esc(x.note) : '', cls: 'ind' }); };
    var h = '<div class="fin-bs"><table class="fin-st"><thead><tr><th>الأصول (اللي ليك)</th><th>' + dmy(b.asOf) + '</th></tr></thead><tbody>' +
      '<tr class="hd"><td colspan="2">أصول متداولة</td></tr>' + b.current.map(line).join('') + row('إجمالي الأصول المتداولة', b.curTotal, { cls: 'sub' }) +
      (b.fixed.length ? '<tr class="hd"><td colspan="2">أصول ثابتة</td></tr>' + b.fixed.map(line).join('') : '<tr class="hd"><td colspan="2">أصول ثابتة</td></tr><tr class="ind go" data-go="tab:assets" tabindex="0"><td>سجّل المكن والأجهزة من تبويب «الأصول الثابتة»</td><td class="n">0</td></tr>') +
      row('إجمالي الأصول', b.assets, { cls: 'tot' }) + '</tbody></table>' +
      '<table class="fin-st"><thead><tr><th>الالتزامات وحقوق الملكية</th><th>' + dmy(b.asOf) + '</th></tr></thead><tbody>' +
      '<tr class="hd"><td colspan="2">الالتزامات (اللي عليك)</td></tr>' + b.liab.map(line).join('') + row('إجمالي الالتزامات', b.liabTotal, { cls: 'sub' }) +
      '<tr class="hd"><td colspan="2">حقوق الملكية (اللي ليك فعلاً)</td></tr>' +
      (b.capital ? row('رأس المال', b.capital, { cls: 'ind' }) + row('أرباح محتجزة وفروق', b.retained, { cls: 'ind', note: 'كل اللي اتبنى من شغلك من غير رأس المال' }) : row('صافي حقوق الملكية', b.equity, { cls: 'ind', note: 'الأصول − الالتزامات' })) +
      row('إجمالي الالتزامات وحقوق الملكية', b.liabTotal + b.equity, { cls: 'tot' }) + '</tbody></table></div>';
    var notes = ['الميزانية بأرصدة النهارده: أرصدة المراكز والموردين والمخزون زي ما هي دلوقتي.'];
    if (b.unknown.length) notes.push('رصيد ' + b.unknown.map(function (u) { return u === 'cash' ? 'الخزنة' : 'البنك'; }).join(' و') + ' مش معروف لسه — اكتبه مرة واحدة في تبويب «الأصول الثابتة والأرصدة» وهو بيتحسب بعد كده لوحده.');
    if (b.cashFrom === 'fulus') notes.push('الخزنة من «الفلوس»: آخر جرد + اللي دخل وخرج بعده.');
    return h + '<p class="fin-note">' + notes.map(esc).join('<br>') + '</p>';
  }
  function cashHtml() {
    var c = X.cf, sec = function (title, rows, tot, k) {
      return '<tr class="hd"><td colspan="2">' + title + '</td></tr>' + (rows.length ? rows.map(function (r) { return row(esc(r.name), r.v, { go: 'cf:' + r.k, cls: 'ind', note: r.n + ' حركة' }); }).join('') : '<tr class="ind"><td colspan="2">مفيش</td></tr>') + row('صافي ' + k, tot, { cls: 'sub' });
    };
    var h = '<table class="fin-st"><thead><tr><th>البند</th><th>' + esc(RG.label) + '</th></tr></thead><tbody>' +
      (c.known ? row('الفلوس أول الفترة (خزنة + بنك)', c.open, { cls: 'sub' }) : '') +
      sec('من التشغيل (الشغل اليومي)', c.op, c.opT, 'التشغيل') + sec('من الاستثمار (شراء أصول)', c.inv, c.invT, 'الاستثمار') + sec('من التمويل (المالك والقروض والفروع)', c.fin, c.finT, 'التمويل') +
      row('صافي التغير في الفلوس', c.net, { cls: 'tot' + (c.net < 0 ? ' neg' : '') }) +
      (c.known && Math.abs(c.countDiff) >= 1 ? row('فرق جرد الخزنة (عجز / زيادة)', c.countDiff, { cls: 'ind', note: 'الفرق بين الجرد الفعلي والمتوقع' }) : '') +
      (c.known ? row('الفلوس آخر الفترة', c.close, { cls: 'tot' }) : '') + '</tbody></table>';
    var gap = X.is.net - c.opT;
    var notes = ['صافي الربح ' + money(X.is.net) + ' وصافي فلوس التشغيل ' + money(c.opT) + (Math.abs(gap) >= 1 ? ' — الفرق ' + money(Math.abs(gap)) + ' لأن ' + (gap > 0 ? 'جزء من البيع لسه عند المراكز أو اتحوّل بضاعة في المخزن، والإهلاك مش فلوس طالعة' : 'حصّلت فلوس قديمة أو بعت من مخزون اتشرى قبل كده') + '.' : '.')];
    if (!c.known) notes.push('رصيد الخزنة / البنك أول وآخر الفترة مش معروف — كمّل الأرصدة من تبويب «الأصول الثابتة والأرصدة».');
    return h + '<p class="fin-note">' + notes.map(esc).join('<br>') + '</p>';
  }
  var TAG = { star: '⭐', late: '⏳', thin: '📉', loss: '🔻', quiet: '💤' };
  function centersHtml() {
    var list = X.centers.slice(), k = ui.sortC;
    list.sort(function (a, b) { return k === 'dso' ? N(b.dso == null ? 1e9 : b.dso) - N(a.dso == null ? 1e9 : a.dso) : k === 'margin' ? a.margin - b.margin : k === 'balance' ? b.balance - a.balance : (b[k] || 0) - (a[k] || 0); });
    var shown = ui.allC ? list : list.slice(0, 25);
    var S2 = [['profit', 'الربح'], ['rev', 'المبيعات'], ['margin', 'الأقل هامش'], ['balance', 'عليه'], ['dso', 'الأبطأ دفع']];
    return '<div class="fin-sort">رتّب: ' + S2.map(function (s) { return '<button type="button" data-sc="' + s[0] + '" class="' + (k === s[0] ? 'on' : '') + '">' + s[1] + '</button>'; }).join('') + '</div>' +
      (list.length ? '<div class="fin-tw"><table class="fin-grid fin-cards"><thead><tr><th>المركز</th><th>المبيعات</th><th>التكلفة</th><th>الربح</th><th>الهامش</th><th>من ربحك</th><th>عليه دلوقتي</th><th>بيدفع بعد</th></tr></thead><tbody>' +
        shown.map(function (c) {
          return '<tr class="go" data-go="center:' + esc(c.id) + '" tabindex="0"><td><b>' + esc(c.name) + '</b>' + (c.tags.length ? '<div class="fin-tags">' + c.tags.map(function (t) { return '<span class="t-' + t[0] + '">' + TAG[t[0]] + ' ' + esc(t[1]) + '</span>'; }).join('') + '</div>' : '') + '</td>' +
            '<td class="n">' + num(c.rev) + '</td><td class="n">' + num(c.cost) + '</td><td class="n' + (c.profit < 0 ? ' neg' : '') + '"><b>' + sgn(c.profit) + '</b></td><td class="n">' + pct(c.margin) + '</td>' +
            '<td class="n"><i class="fin-bar" style="--w:' + Math.min(100, c.share).toFixed(1) + '%"></i>' + pct(c.share, 0) + '</td><td class="n">' + (c.balance > 0 ? num(c.balance) : '—') + '</td><td class="n">' + (c.balance <= 0 ? '—' : c.dso == null ? 'وقف سحب' : num(c.dso) + ' يوم') + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (list.length > 25 ? '<button type="button" class="fin-more" data-a="allC">' + (ui.allC ? 'أقل' : 'كل المراكز (' + list.length + ')') + '</button>' : '')
        : '<p class="fin-empty">مفيش مبيعات في الفترة دي</p>') +
      '<p class="fin-note">«من ربحك» = نصيب المركز من مجمل الربح. «بيدفع بعد» = اللي عليه ÷ متوسط سحبه اليومي في آخر 90 يوم.</p>';
  }
  function productsHtml() {
    var list = X.products.slice(), k = ui.sortP;
    list.sort(function (a, b) { return k === 'stockVal' ? b.stockVal - a.stockVal : k === 'margin' ? a.margin - b.margin : k === 'dead' ? (b.dead - a.dead) || (b.stockVal - a.stockVal) : (b[k] || 0) - (a[k] || 0); });
    var shown = ui.allP ? list : list.slice(0, 30), cnt = { A: 0, B: 0, C: 0 }; X.products.forEach(function (g) { cnt[g.abc]++; });
    var S2 = [['profit', 'الربح'], ['rev', 'المبيعات'], ['margin', 'الأقل هامش'], ['stockVal', 'قيمة المخزون'], ['dead', 'الراكد']];
    return '<div class="fin-abc"><span class="a">A · ' + cnt.A + ' صنف = 80% من الربح</span><span class="b">B · ' + cnt.B + ' صنف = 15%</span><span class="c">C · ' + cnt.C + ' صنف = الباقي</span>' + (X.deadVal ? '<span class="d">💤 راكد بـ ' + money(X.deadVal) + '</span>' : '') + '</div>' +
      '<div class="fin-sort">رتّب: ' + S2.map(function (s) { return '<button type="button" data-sp="' + s[0] + '" class="' + (k === s[0] ? 'on' : '') + '">' + s[1] + '</button>'; }).join('') + '</div>' +
      (list.length ? '<div class="fin-tw"><table class="fin-grid fin-cards"><thead><tr><th>الصنف</th><th>ABC</th><th>الكمية المباعة</th><th>المبيعات</th><th>الربح</th><th>الهامش</th><th>في المخزن</th><th>قيمته</th><th>يكفي</th></tr></thead><tbody>' +
        shown.map(function (g) {
          return '<tr class="go" data-go="product:' + esc(g.id) + '" tabindex="0"><td><b>' + esc(g.name) + '</b>' + (g.dead ? '<div class="fin-tags"><span class="t-quiet">💤 ' + (g.last ? 'آخر بيع من ' + span(g.last, X.now) + ' يوم' : 'ما اتباعش خالص') + '</span></div>' : '') + '</td>' +
            '<td><span class="fin-abc-b ' + g.abc.toLowerCase() + '">' + g.abc + '</span></td><td class="n">' + num(g.qty) + ' ' + esc(g.unit) + '</td><td class="n">' + num(g.rev) + '</td><td class="n' + (g.profit < 0 ? ' neg' : '') + '"><b>' + sgn(g.profit) + '</b></td><td class="n">' + (g.rev ? pct(g.margin) : '—') + '</td>' +
            '<td class="n">' + num(g.stock) + '</td><td class="n">' + num(g.stockVal) + '</td><td class="n">' + (g.cover == null ? (g.stock ? '∞' : '—') : num(g.cover) + ' يوم') + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (list.length > 30 ? '<button type="button" class="fin-more" data-a="allP">' + (ui.allP ? 'أقل' : 'كل الأصناف (' + list.length + ')') + '</button>' : '')
        : '<p class="fin-empty">مفيش أصناف</p>') +
      '<p class="fin-note">ABC: الأصناف مترتبة بربحها — A أول 80% من الربح، B الـ15% اللي بعدهم، C الباقي. «يكفي» = الكمية ÷ متوسط البيع اليومي في آخر 90 يوم.</p>';
  }
  function assetsHtml() {
    var f = X.fin, now = X.now, cfg = window.AXCash ? AXCash.cfgOf(D()) : { opening: null };
    var tot = { cost: 0, acc: 0, book: 0 };
    var rows = f.assets.slice().sort(function (a, b) { return day(b.date) < day(a.date) ? -1 : 1; }).map(function (a) {
      var b = bookAt(a, now), yr = N(a.life) > 0 ? (N(a.cost) - N(a.salvage)) / N(a.life) : 0; if (b.live) { tot.cost += b.cost; tot.acc += b.acc; tot.book += b.book; }
      return '<tr class="' + (b.live ? '' : 'off') + '"><td><b>' + esc(a.name) + '</b><small>' + esc([a.kind, a.place].filter(Boolean).join(' · ')) + (a.retired ? ' · خرج من الخدمة ' + dmy(a.retired) : '') + '</small></td>' +
        '<td>' + dmy(a.date) + '</td><td class="n">' + num(a.cost) + '</td><td class="n">' + (N(a.life) > 0 ? num(a.life, 1) + ' سنة' : 'من غير إهلاك') + '</td><td class="n">' + num(yr) + '</td><td class="n">' + num(b.acc) + '</td><td class="n"><b>' + num(b.book) + '</b></td>' +
        '<td class="fin-act"><button type="button" data-a="aedit" data-id="' + esc(a.id) + '" aria-label="تعديل">✏️</button>' + (a.retired ? '' : '<button type="button" data-a="aretire" data-id="' + esc(a.id) + '" title="خرج من الخدمة" aria-label="خرج من الخدمة">📤</button>') + '<button type="button" data-a="adel" data-id="' + esc(a.id) + '" aria-label="مسح">🗑</button></td></tr>';
    }).join('');
    var bal = function (k, label, o) {
      return '<div class="fin-balf"><label>' + label + '</label>' + (o ? '<div class="fin-from">' + o + '</div>' :
        '<div class="fin-bi"><input type="number" step="0.01" id="fin-' + k + '-amt" value="' + (f[k] ? f[k].amount : '') + '" placeholder="الرصيد"><input type="date" id="fin-' + k + '-date" value="' + (f[k] ? f[k].date : today()) + '" aria-label="في آخر يوم"></div><small>الرصيد في آخر يوم التاريخ ده، وبعده البرنامج بيزوّد وينقّص لوحده</small>') + '</div>';
    };
    return '<div class="fin-assets"><div class="fin-ah"><h3 class="fin-h">الأصول الثابتة (مكن، عربيات، أجهزة…)</h3><button type="button" class="btn btn-primary" data-a="anew">➕ أصل جديد</button></div>' +
      (rows ? '<div class="fin-tw"><table class="fin-grid fin-cards"><thead><tr><th>الأصل</th><th>بدأ يشتغل</th><th>التكلفة</th><th>العمر</th><th>إهلاك السنة</th><th>الإهلاك المتجمع</th><th>القيمة دلوقتي</th><th></th></tr></thead><tbody>' + rows +
        '<tr class="tot"><td>الإجمالي (الشغالين)</td><td></td><td class="n">' + num(tot.cost) + '</td><td></td><td></td><td class="n">' + num(tot.acc) + '</td><td class="n">' + num(tot.book) + '</td><td></td></tr></tbody></table></div>'
        : '<p class="fin-empty">لسه مفيش أصول. سجّل المكن اللي عندك (حتى اللي في المراكز) بتمنها وتاريخ شرائها وعمرها، والبرنامج يحسب إهلاكها كل شهر ويحطها في الميزانية.</p>') +
      '<p class="fin-note">الورق والأحبار وقطع الغيار بضاعة (أصول متداولة) ومحسوبين لوحدهم في «البضاعة في المخزن» بالتكلفة — مش أصول ثابتة.</p>' +
      '<h3 class="fin-h">الأرصدة</h3><div class="fin-bals">' +
      bal('cash', 'رصيد الخزنة', cfg.opening ? 'بيتحسب من «الفلوس»: رصيد افتتاحي ' + money(cfg.opening.amount) + ' في ' + dmy(cfg.opening.date) + ' + الجرد والحركات' : '') +
      bal('bank', 'رصيد البنك') +
      '<div class="fin-balf"><label>رأس المال اللي بدأت بيه (اختياري)</label><div class="fin-bi"><input type="number" step="0.01" id="fin-capital" value="' + (f.capital || '') + '" placeholder="0"></div><small>بيقسم حقوق الملكية لرأس مال + أرباح محتجزة</small></div>' +
      '</div><button type="button" class="btn btn-primary fin-savebal" data-a="savebal">حفظ الأرصدة</button></div>';
  }

  function render() {
    var host = document.getElementById('fin-root'); if (!host) return;
    RG = range();
    try { X = compute(D(), RG.from, RG.to, RG.prev[0], RG.prev[1], today()); } catch (e) { console.error('[finance]', e); X = null; }
    ADV = null;
    if (X && window.AXFinAdvisor && (ui.tab === 'overview' || ui.tab === 'advice')) { try { ADV = AXFinAdvisor.analyze(D(), X, X.now); } catch (e) { console.error('[finance advisor]', e); } }
    if (!X) { host.innerHTML = '<p class="fin-empty">مش قادر أحسب القوايم دلوقتي.</p>'; return; }
    var body = { overview: overview, advice: function () { return window.AXFinAdvisor ? AXFinAdvisor.html(ADV) : ''; }, income: incomeHtml, balance: balanceHtml, cash: cashHtml, centers: centersHtml, products: productsHtml, assets: assetsHtml }[ui.tab] || overview;
    var bl = typeof branchPrintLine === 'function' ? branchPrintLine() : '';
    host.innerHTML = '<header class="fin-head ax-hl-off"><div><h2>التحليل المالي</h2><p>' + (ui.tab === 'balance' ? 'المركز المالي النهارده' : esc(RG.label) + ' · ' + dmy(RG.from) + ' ← ' + dmy(RG.to)) + (bl ? ' · ' + esc(bl) : '') + '</p></div>' +
      '<div class="fin-exp"><button type="button" class="btn btn-secondary" data-a="xlsx">📊 Excel</button><button type="button" class="btn btn-secondary" data-a="pdf">🖨 PDF</button></div></header>' +
      (ui.tab === 'balance' || ui.tab === 'assets' ? '' : periodHtml()) + tabsHtml() + '<section class="fin-body" data-tab="' + ui.tab + '">' + body() + '</section>';
    /* a phone shows the wide tables as cards: every cell carries its column's name */
    host.querySelectorAll('table.fin-cards').forEach(function (t) {
      var hs = [].map.call(t.querySelectorAll('thead th'), function (h) { return h.textContent; });
      t.querySelectorAll('tbody tr').forEach(function (r) { [].forEach.call(r.children, function (td, i) { if (hs[i]) td.setAttribute('data-l', hs[i]); }); });
    });
  }

  /* ── the records behind a line ── */
  function drill(key) {
    if (!X) return;
    if (key.indexOf('page:') === 0) { if (typeof navigate === 'function') navigate(key.slice(5)); return; }
    if (key.indexOf('tab:') === 0) { ui.tab = key.slice(4); render(); var r = document.getElementById('fin-root'); if (r) r.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    var d = D(), from = RG.from, to = RG.to, rows = [], title, cols = ['التاريخ', 'البيان', 'المبلغ'];
    var names = {}; A(d, 'customers').forEach(function (c) { if (c) names[c.id] = c.name; });
    var L = window.AXProfit ? AXProfit.lines().filter(function (l) { return l.date >= from && l.date <= to; }) : [];
    if (key === 'rev' || key === 'returns' || key === 'cost') {
      var ret = key === 'returns';
      title = key === 'rev' ? 'المبيعات' : ret ? 'مرتجعات المبيعات' : 'تكلفة البضاعة المباعة';
      cols = ['التاريخ', 'المركز', 'الصنف', 'الكمية', key === 'cost' ? 'التكلفة' : 'المبلغ'];
      rows = L.filter(function (l) { return ret ? l.ret : !l.ret; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (l) { return [dmy(l.date), names[l.cid] || '—', l.name, num(l.qty), num(Math.abs(key === 'cost' ? l.cost : l.rev), 2)]; });
    } else if (key.indexOf('exp:') === 0) {
      var cat = key.slice(4), link = linkedSet(X.fin); title = 'مصروفات: ' + cat;
      if (cat === 'مستهلكات') rows = A(d, 'stockMoves').filter(function (m) { return m && m.kind === 'consumable' && inR(m.date, from, to); }).map(function (m) { return [dmy(m.date), (m.productName || '') + (m.reason ? ' — ' + m.reason : ''), num(N(m.quantity) * N(m.cost), 2)]; });
      rows = rows.concat(A(d, 'expenses').filter(function (e) { return e && e.kind !== 'purchase' && !link[e.id] && String(e.category || 'أخرى') === cat && inR(e.date, from, to); }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (e) { return [dmy(e.date), e.description || e.category || '', num(e.amount, 2)]; }));
    } else if (key === 'dep') {
      title = 'إهلاك الأصول في الفترة'; cols = ['الأصل', 'التكلفة', 'إهلاك الفترة'];
      rows = X.is.depBy.map(function (x) { return [x.a.name, num(x.a.cost), num(x.v, 2)]; });
    } else if (key.indexOf('cf:') === 0) {
      var k = key.slice(3), lk = linkedSet(X.fin); title = CF_LABEL[k] || k; cols = ['التاريخ', 'البيان', 'خزنة/بنك', 'المبلغ'];
      rows = (window.AXCash ? AXCash.flows(d) : []).filter(function (x) { return x.date >= from && x.date <= to && (k === 'capex' ? x.kind === 'expense' && x.rec && lk[x.rec.id] : x.kind === k && !(k === 'expense' && x.rec && lk[x.rec.id])); })
        .sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (x) { return [dmy(x.date), (x.party ? x.party + ' · ' : '') + x.label, x.pocket === 'bank' ? 'بنك' : 'خزنة', sgn(x.amt)]; });
    } else if (key === 'bs:recv' || key === 'bs:custadv') {
      var neg = key === 'bs:custadv'; title = neg ? 'مراكز رصيدها بالسالب' : 'فلوسك عند المراكز'; cols = ['المركز', 'الرصيد'];
      rows = A(d, 'customers').filter(function (c) { return c && (neg ? N(c.balance) < 0 : N(c.balance) > 0); }).sort(function (a, b) { return Math.abs(N(b.balance)) - Math.abs(N(a.balance)); }).map(function (c) { return [c.name, num(Math.abs(N(c.balance)), 2)]; });
    } else if (key === 'bs:inv') {
      title = 'البضاعة في المخزن'; cols = ['الصنف', 'الكمية', 'التكلفة', 'القيمة'];
      rows = A(d, 'products').filter(function (p) { return p && !p.archived && !p.deleted && N(p.quantity) > 0; }).sort(function (a, b) { return N(b.quantity) * N(b.cost) - N(a.quantity) * N(a.cost); }).map(function (p) { return [p.name, num(p.quantity) + ' ' + (p.unit || ''), num(p.cost, 2), num(N(p.quantity) * N(p.cost), 2)]; });
    } else if (key === 'bs:sup' || key === 'bs:supadv') {
      var adv = key === 'bs:supadv'; title = adv ? 'دفعات مقدمة لموردين' : 'للموردين عليك'; cols = ['المورد', 'الرصيد'];
      rows = X.bs.sup.filter(function (s) { return adv ? s.balance < 0 : s.balance > 0; }).sort(function (a, b) { return Math.abs(b.balance) - Math.abs(a.balance); }).map(function (s) { return [s.name, num(Math.abs(s.balance), 2)]; });
    } else if (key === 'bs:debts') {
      title = 'مديونيات وقروض'; cols = ['الجهة', 'الأصل', 'اتدفع', 'الباقي'];
      rows = S(d, '_debts').filter(function (x) { return x && !x.supplierId; }).map(function (x) { var p = (x.payments || []).reduce(function (t, q) { return t + N(q.amount); }, 0); return [x.name || '', num(x.amount), num(p), num(Math.max(0, N(x.amount) - p))]; });
    } else if (key === 'bs:custody') {
      title = 'عهد نقدية مفتوحة'; cols = ['مع', 'رقم', 'الباقي'];
      rows = S(d, '_custody').filter(function (c) { return c && c.type === 'cash' && c.status !== 'closed'; }).map(function (c) { var k2 = function (x) { return (c.moves || []).filter(function (m) { return m.kind === x; }).reduce(function (t, m) { return t + N(m.v); }, 0); }; return [c.holder || '', '#' + (c.no || ''), num(N(c.amount) + k2('add') - k2('spend') - k2('return'), 2)]; });
    } else if (key === 'bs:fa') { ui.tab = 'assets'; render(); return; }
    else if (key === 'bs:cash' || key === 'bs:bank') { ui.tab = 'assets'; render(); return; }
    else if (key.indexOf('center:') === 0) {
      var cid = key.slice(7); if (window.AXCenter && AXCenter.open) { AXCenter.open(cid); return; }
      title = names[cid] || 'مركز'; cols = ['التاريخ', 'الصنف', 'الكمية', 'المبلغ', 'الربح'];
      rows = L.filter(function (l) { return l.cid === cid; }).map(function (l) { return [dmy(l.date), l.name, num(l.qty), num(l.rev, 2), sgn(l.rev - l.cost)]; });
    } else if (key.indexOf('product:') === 0) {
      var pid = key.slice(8), pr = A(d, 'products').find(function (p) { return p && p.id === pid; });
      title = pr ? pr.name : 'صنف'; cols = ['التاريخ', 'المركز', 'الكمية', 'المبلغ', 'الربح'];
      rows = L.filter(function (l) { return l.pid === pid; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (l) { return [dmy(l.date), names[l.cid] || '—', num(l.qty), num(l.rev, 2), sgn(l.rev - l.cost)]; });
    } else return;
    var body = rows.length ? '<div class="fin-tw"><table class="fin-grid fin-drill"><thead><tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.slice(0, 400).map(function (r) { return '<tr>' + r.map(function (v, i) { return '<td' + (i === r.length - 1 || /^[\d,().−-]+$/.test(String(v)) ? ' class="n"' : '') + '>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' +
      (rows.length > 400 ? '<p class="fin-note">ظاهر أول 400 من ' + num(rows.length) + '</p>' : '') : '<p class="fin-empty">مفيش حركات</p>';
    if (typeof openModal === 'function') openModal(esc(title) + ' <small class="fin-mc">' + num(rows.length) + '</small>', '<div class="fin-modal ax-hl-off" dir="rtl">' + body + '</div>', '', 'large');
  }

  /* ── the assets register: add / edit / retire / delete ── */
  function assetForm(id) {
    var a = id ? finOf(D()).assets.find(function (x) { return x.id === id; }) : null;
    var exps = A(D(), 'expenses').filter(function (e) { return e && e.kind !== 'purchase' && N(e.amount) >= 500; }).sort(function (x, y) { return day(x.date) < day(y.date) ? 1 : -1; }).slice(0, 80);
    var used = linkedSet(finOf(D()));
    var custs = A(D(), 'customers').filter(Boolean).slice(0, 400);
    var html = '<form class="fin-form" id="fin-aform" dir="rtl" autocomplete="off">' +
      '<label>اسم الأصل<input name="name" required maxlength="80" value="' + esc(a ? a.name : '') + '" placeholder="مثلاً: طابعة Epson L1800 — مركز النور"></label>' +
      '<div class="fin-2"><label>النوع<select name="kind">' + ['مكنة طباعة', 'مكنة أشعة / جهاز', 'عربية', 'كمبيوتر / لابتوب', 'أثاث وتجهيزات', 'أخرى'].map(function (k) { return '<option' + (a && a.kind === k ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></label>' +
      '<label>مكانها<input name="place" list="fin-places" maxlength="60" value="' + esc(a ? a.place || '' : '') + '" placeholder="المخزن / اسم المركز"><datalist id="fin-places"><option value="المخزن"><option value="المكتب">' + custs.map(function (c) { return '<option value="' + esc(c.name) + '">'; }).join('') + '</datalist></label></div>' +
      '<div class="fin-2"><label>التكلفة (' + cur() + ')<input name="cost" type="number" step="0.01" min="0" required value="' + (a ? a.cost : '') + '"></label>' +
      '<label>بدأ يشتغل يوم<input name="date" type="date" required value="' + (a ? day(a.date) : today()) + '"></label></div>' +
      '<div class="fin-2"><label>العمر الإنتاجي (سنين)<input name="life" type="number" step="0.5" min="0" value="' + (a ? a.life : 5) + '"><small>0 = من غير إهلاك (أرض مثلاً)</small></label>' +
      '<label>قيمته في الآخر (خردة)<input name="salvage" type="number" step="0.01" min="0" value="' + (a ? a.salvage || 0 : 0) + '"></label></div>' +
      '<label>اتسجل تمنه كمصروف في البرنامج؟<select name="expenseId"><option value="">لأ — اتشرى قبل ما أبدأ أسجّل أو من رأس المال</option>' +
        exps.filter(function (e) { return !used[e.id] || (a && a.expenseId === e.id); }).map(function (e) { return '<option value="' + esc(e.id) + '"' + (a && a.expenseId === e.id ? ' selected' : '') + '>' + dmy(e.date) + ' · ' + esc(e.category || '') + ' · ' + esc(String(e.description || '').slice(0, 40)) + ' · ' + num(e.amount) + '</option>'; }).join('') + '</select>' +
        '<small>لو اخترت مصروف: هيتشال من مصروفات التشغيل (لأنه تمن مكنة مش مصروف شهري) ويتوزع إهلاك على عمرها. المصروف نفسه مش هيتغير.</small></label>' +
      '<div class="fin-fa"><button type="submit" class="btn btn-primary">' + (a ? 'حفظ التعديل' : 'إضافة الأصل') + '</button><button type="button" class="btn btn-secondary" onclick="closeModal()">إلغاء</button></div></form>';
    openModal(a ? 'تعديل أصل' : 'أصل ثابت جديد', html, '', '');
    var f = document.getElementById('fin-aform');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = function (n) { return f.elements[n].value; }, cost = N(v('cost')), life = Math.max(0, N(v('life'))), salv = Math.max(0, Math.min(cost, N(v('salvage'))));
      if (!String(v('name')).trim() || cost <= 0 || !v('date')) { T('اكتب الاسم والتكلفة والتاريخ', 'error'); return; }
      var rec = { id: a ? a.id : uidx(), name: String(v('name')).trim(), kind: v('kind'), place: String(v('place')).trim(), cost: cost, date: v('date'), life: life, salvage: salv, expenseId: v('expenseId') || '', retired: a ? a.retired || '' : '', at: a ? a.at : Date.now() };
      var W = finW(), i = W.assets.findIndex(function (x) { return x && x.id === rec.id; });
      if (i >= 0) W.assets[i] = rec; else W.assets.push(rec);
      save(); closeModal(); T(a ? 'اتعدّل ✓' : 'اتضاف الأصل ✓'); render();
    });
  }
  function retire(id) {
    var a = finOf(D()).assets.find(function (x) { return x.id === id; }); if (!a) return;
    openModal('خرج من الخدمة', '<form class="fin-form" id="fin-rform" dir="rtl"><p>«' + esc(a.name) + '» وقف شغل أو اتباع أو باظ؟ من التاريخ ده الإهلاك بيقف، وقيمته الباقية بتتحسب خسارة في الفترة دي.</p><label>يوم<input type="date" name="d" required value="' + today() + '"></label><div class="fin-fa"><button class="btn btn-primary" type="submit">تأكيد</button><button type="button" class="btn btn-secondary" onclick="closeModal()">إلغاء</button></div></form>', '', '');
    document.getElementById('fin-rform').addEventListener('submit', function (e) {
      e.preventDefault(); var dd = e.target.elements.d.value; if (!dd) return;
      var W = finW(), x = W.assets.find(function (y) { return y && y.id === id; }); if (x) x.retired = dd; save(); closeModal(); T('اتسجل ✓'); render();
    });
  }
  function delAsset(id) {
    var go = function () { var W = finW(); W.assets = W.assets.filter(function (x) { return x && x.id !== id; }); save(); T('اتمسح'); render(); };
    if (typeof confirmDialog === 'function') confirmDialog('تمسح الأصل ده من السجل؟', go); else go();
  }
  function saveBalances() {
    var W = finW(), g = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    var ca = g('fin-cash-amt'), cd = g('fin-cash-date'), ba = g('fin-bank-amt'), bd = g('fin-bank-date'), cp = g('fin-capital');
    if (document.getElementById('fin-cash-amt')) { if (ca !== '' && cd) W.cash = { date: cd, amount: N(ca) }; else delete W.cash; }
    if (ba !== '' && bd) W.bank = { date: bd, amount: N(ba) }; else delete W.bank;
    if (cp !== '' && N(cp)) W.capital = N(cp); else delete W.capital;
    save(); T('الأرصدة اتحفظت ✓'); render();
  }

  /* ── Excel: one sheet per statement ── */
  function xlsx() {
    if (!X || !window.AXX || typeof buildZip !== 'function') { T('التصدير مش متاح', 'error'); return; }
    var is = X.is, b = X.bs, c = X.cf, P = X.isP;
    var nc = [{ h: 'البند', w: 44 }, { h: RG.label, w: 18, t: 'n' }].concat(P ? [{ h: RG.prevLabel, w: 22, t: 'n' }] : []);
    var ir = function (l, v, pv) { return P ? [l, r2(v), pv == null ? '' : r2(pv)] : [l, r2(v)]; }, cp = {}; if (P) P.cats.forEach(function (q) { cp[q.name] = q.amount; });
    var incomeRows = [ir('المبيعات', is.sales, P && P.sales), ir('مرتجعات المبيعات', -is.returns, P && -P.returns), ir('صافي المبيعات', is.rev, P && P.rev), ir('تكلفة البضاعة المباعة', -is.cost, P && -P.cost), ir('مجمل الربح', is.gross, P && P.gross)]
      .concat(is.cats.map(function (q) { return ir('  ' + q.name, -q.amount, P ? -(cp[q.name] || 0) : null); }))
      .concat([ir('إجمالي المصروفات', -is.opex, P && -P.opex), ir('الربح قبل الإهلاك', is.ebitda, P && P.ebitda), ir('إهلاك الأصول الثابتة', -is.dep, P && -P.dep), ir('أصول خرجت من الخدمة', -is.writeoff, P && -P.writeoff), ir('صافي الربح', is.net, P && P.net)]);
    var bsRows = [['الأصول المتداولة', '']].concat(b.current.map(function (x) { return ['  ' + x.name, x.unknown ? 'مش معروف' : r2(x.v)]; }))
      .concat([['إجمالي الأصول المتداولة', r2(b.curTotal)], ['الأصول الثابتة (صافي)', r2(b.faBook)], ['إجمالي الأصول', r2(b.assets)], ['', ''], ['الالتزامات', '']])
      .concat(b.liab.map(function (x) { return ['  ' + x.name, r2(x.v)]; })).concat([['إجمالي الالتزامات', r2(b.liabTotal)], ['حقوق الملكية', r2(b.equity)], ['إجمالي الالتزامات وحقوق الملكية', r2(b.liabTotal + b.equity)]]);
    var cfRows = [].concat(c.known ? [['الفلوس أول الفترة', r2(c.open)]] : [], [['التشغيل', '']], c.op.map(function (r) { return ['  ' + r.name, r.v]; }), [['صافي التشغيل', r2(c.opT)], ['الاستثمار', '']], c.inv.map(function (r) { return ['  ' + r.name, r.v]; }), [['صافي الاستثمار', r2(c.invT)], ['التمويل', '']], c.fin.map(function (r) { return ['  ' + r.name, r.v]; }), [['صافي التمويل', r2(c.finT)], ['صافي التغير في الفلوس', r2(c.net)]], c.known ? [['فرق جرد الخزنة', r2(c.countDiff)], ['الفلوس آخر الفترة', r2(c.close)]] : []);
    var kRows = KPI_DEF.map(function (k) { var v = X.kpi[k[0]]; return [k[1], v == null || !isFinite(v) ? '' : r2(v), v == null || !isFinite(v) ? '' : k[3](v)]; });
    var sheets = [
      { name: 'قائمة الدخل', cols: nc, rows: incomeRows, first: true, noFilter: true },
      { name: 'الميزانية', cols: [{ h: 'البند', w: 44 }, { h: dmy(b.asOf), w: 18, t: 'n' }], rows: bsRows, noFilter: true },
      { name: 'التدفق النقدي', cols: [{ h: 'البند', w: 44 }, { h: RG.label, w: 18, t: 'n' }], rows: cfRows, noFilter: true },
      { name: 'المؤشرات', cols: [{ h: 'المؤشر', w: 26 }, { h: 'القيمة', w: 12, t: 'n' }, { h: 'المعنى', w: 60 }], rows: kRows, noFilter: true },
      { name: 'ربحية المراكز', cols: [{ h: 'المركز', w: 30 }, { h: 'المبيعات', w: 14, t: 'n' }, { h: 'التكلفة', w: 14, t: 'n' }, { h: 'الربح', w: 14, t: 'n' }, { h: 'الهامش %', w: 10, t: 'n' }, { h: 'عليه', w: 14, t: 'n' }, { h: 'بيدفع بعد (يوم)', w: 14, t: 'n' }, { h: 'ملاحظات', w: 40 }],
        rows: X.centers.map(function (q) { return [q.name, r2(q.rev), r2(q.cost), r2(q.profit), r2(q.margin), r2(Math.max(0, q.balance)), q.dso == null ? '' : Math.round(q.dso), q.tags.map(function (t) { return t[1]; }).join(' · ')]; }) },
      { name: 'ربحية الأصناف', cols: [{ h: 'الصنف', w: 30 }, { h: 'ABC', w: 6 }, { h: 'الكمية المباعة', w: 14, t: 'n' }, { h: 'المبيعات', w: 14, t: 'n' }, { h: 'الربح', w: 14, t: 'n' }, { h: 'الهامش %', w: 10, t: 'n' }, { h: 'في المخزن', w: 12, t: 'n' }, { h: 'قيمته', w: 14, t: 'n' }, { h: 'يكفي (يوم)', w: 12, t: 'n' }, { h: 'راكد', w: 8 }],
        rows: X.products.map(function (g) { return [g.name, g.abc, r2(g.qty), r2(g.rev), r2(g.profit), r2(g.margin), r2(g.stock), r2(g.stockVal), g.cover == null ? '' : Math.round(g.cover), g.dead ? 'نعم' : '']; }) },
      { name: 'الأصول الثابتة', cols: [{ h: 'الأصل', w: 34 }, { h: 'النوع', w: 16 }, { h: 'مكانه', w: 18 }, { h: 'بدأ', w: 12 }, { h: 'التكلفة', w: 14, t: 'n' }, { h: 'العمر (سنين)', w: 10, t: 'n' }, { h: 'الإهلاك المتجمع', w: 16, t: 'n' }, { h: 'القيمة دلوقتي', w: 16, t: 'n' }, { h: 'خرج من الخدمة', w: 14 }],
        rows: X.fin.assets.map(function (a) { var q = bookAt(a, X.now); return [a.name, a.kind || '', a.place || '', day(a.date), r2(a.cost), N(a.life), r2(q.acc), r2(q.live ? q.book : 0), a.retired || '']; }) }
    ];
    var adv = advice();
    if (adv) sheets.push({ name: 'التشخيص والمقترحات', cols: [{ h: 'الأهمية', w: 9 }, { h: 'القسم', w: 16 }, { h: 'المقترح', w: 46 }, { h: 'القيمة', w: 14, t: 'n' }, { h: 'نوعها', w: 16 }, { h: 'اعمل إيه', w: 90 }, { h: 'الحساب', w: 60 }],
      rows: adv.recs.map(function (r) { return [r.sev === 'high' ? 'عاجل' : r.sev === 'mid' ? 'مهم' : 'تحسين', r.area, r.title, r2(r.impact ? r.impact.v : 0), r.impact ? r.impact.per : '', r.steps.map(function (x) { return x.replace(/<[^>]+>/g, ''); }).join(' | '), r.math]; }) });
    try {
      var bytes = AXX.xlsx(sheets), blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      var a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = 'القوايم-المالية-' + RG.from + '-' + RG.to + '.xlsx';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      T('اتصدّر ملف Excel فيه ' + sheets.length + ' ورقة ✓');
      return { sheets: sheets.length };
    } catch (e) { console.error('[finance xlsx]', e); T('التصدير ما نفعش', 'error'); return null; }
  }
  function advice() { if (ADV) return ADV; try { return window.AXFinAdvisor && X ? (ADV = AXFinAdvisor.analyze(D(), X, X.now)) : null; } catch (e) { return null; } }
  /* ── PDF: the three statements + the indicators on A4 (the browser's «Save as PDF») ── */
  function pdf() {
    if (!X) return;
    var s = D().settings || {}, base = location.pathname.replace(/\/[^/]*$/, ''), keepTab = ui.tab, parts = [];
    ['income', 'balance', 'cash'].forEach(function (t) { ui.tab = t; parts.push({ t: t, h: { income: incomeHtml, balance: balanceHtml, cash: cashHtml }[t]() }); });
    ui.tab = keepTab;
    var titles = { income: 'قائمة الدخل — ' + RG.label + ' (' + dmy(RG.from) + ' ← ' + dmy(RG.to) + ')', balance: 'الميزانية (المركز المالي) — ' + dmy(X.bs.asOf), cash: 'قائمة التدفق النقدي — ' + RG.label };
    var k = X.kpi, kr = KPI_DEF.map(function (x) { var v = k[x[0]]; return '<tr><td>' + x[1] + '</td><td class="n">' + (v == null || !isFinite(v) ? '—' : x[4] === '%' ? num(v, 1) + '%' : num(v, x[0] === 'currentRatio' || x[0] === 'runway' ? 2 : 0) + x[4]) + '</td><td>' + (v == null || !isFinite(v) ? '' : esc(x[3](v))) + '</td></tr>'; }).join('');
    var html = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>القوايم المالية ' + RG.from + '</title><link rel="stylesheet" href="' + location.origin + base + '/fonts/fonts.css">' +
      '<style>@page{size:A4;margin:13mm}*{box-sizing:border-box}body{font-family:"IBM Plex Sans Arabic",Cairo,Tahoma,sans-serif;color:#0b1630;margin:0;font-size:12px}' +
      'h1{font-size:21px;margin:0}h2{font-size:14.5px;margin:18px 0 8px;padding-bottom:4px;border-bottom:2px solid #002055;color:#002055}.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #D79613;padding-bottom:10px}.hd span{color:#47536b}' +
      'table{width:100%;border-collapse:collapse;margin-bottom:6px}th,td{padding:5px 8px;border-bottom:1px solid #e3e9f2;text-align:right;vertical-align:top}th{background:#f1f4f9;color:#47536b;font-weight:700}td.n{font-variant-numeric:tabular-nums;white-space:nowrap;text-align:left}td small{display:block;color:#737e95;font-size:10.5px}' +
      'tr.hd td{background:#f7f9fc;font-weight:800;color:#002055}tr.sub td{font-weight:800;border-top:1px solid #b5c1d3}tr.tot td{font-weight:900;border-top:2px solid #002055;border-bottom:3px double #002055}tr.ind td:first-child{padding-right:20px}em{font-style:normal;font-size:10.5px}em.up{color:#138a47}em.down{color:#d5221a}' +
      '.fin-bs{display:grid;grid-template-columns:1fr 1fr;gap:12px}.fin-note{color:#737e95;font-size:10.5px;margin:4px 0 0}.fin-unk{color:#c27400}.pb{page-break-before:always}.ft{margin-top:14px;color:#737e95;font-size:10.5px}</style></head><body>' +
      '<div class="hd"><div><h1>' + esc(s.companyName || 'Ozarex') + '</h1><span>القوايم المالية' + (typeof branchPrintLine === 'function' && branchPrintLine() ? ' · ' + esc(branchPrintLine()) : '') + '</span></div><span>اتطبع ' + dmy(today()) + '</span></div>' +
      parts.map(function (p, i) { return (i ? '<div class="pb"></div>' : '') + '<h2>' + esc(titles[p.t]) + '</h2>' + p.h; }).join('') +
      '<h2>المؤشرات المالية</h2><table><tr><th>المؤشر</th><th>القيمة</th><th>المعنى</th></tr>' + kr + '</table>' +
      (function () { var a = advice(); if (!a) return ''; return '<div class="pb"></div><h2>التشخيص والمقترحات' + (a.overall != null ? ' — صحة الشركة ' + a.overall + ' من 100' : '') + '</h2>' + a.recs.slice(0, 12).map(function (r) { return '<div style="margin:0 0 10px;padding:8px 10px;border:1px solid #e3e9f2;border-right:4px solid ' + (r.sev === 'high' ? '#d5221a' : r.sev === 'mid' ? '#c27400' : '#4C79D4') + ';border-radius:6px"><b>' + esc(r.title) + '</b>' + (r.impact && r.impact.v > 0.5 ? ' <span style="color:#47536b">(' + num(Math.round(r.impact.v)) + ' ' + cur() + ' ' + esc(r.impact.per) + ')</span>' : '') + '<div style="color:#47536b;font-size:11px;margin:3px 0">' + esc(r.why) + '</div><ol style="margin:2px 18px 0;padding:0;font-size:11px">' + r.steps.map(function (x) { return '<li>' + x.replace(/<(?!\/?b>)/g, '&lt;') + '</li>'; }).join('') + '</ol><div style="color:#737e95;font-size:10px">الحساب: ' + esc(r.math) + '</div></div>'; }).join(''); })() +
      '<p class="ft">تقرير آلي من «التحليل المالي» — محسوب من البيانات المسجلة في البرنامج</p><script>window.onload=function(){setTimeout(function(){window.print()},400)}</' + 'script></body></html>';
    var w = window.open('', '_blank');
    if (!w) { T('المتصفح منع فتح نافذة الطباعة — اسمح بالنوافذ المنبثقة', 'error'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }

  /* ── one listener for the whole page ── */
  function onClick(e) {
    var t = e.target.closest && e.target.closest('[data-tab],[data-p],[data-go],[data-a],[data-sc],[data-sp],[data-fa]'); if (!t || !t.closest('#fin-root')) return;
    if (t.hasAttribute('data-tab')) { ui.tab = t.getAttribute('data-tab'); render(); return; }
    if (t.hasAttribute('data-p')) { ui.p = t.getAttribute('data-p'); render(); return; }
    if (t.hasAttribute('data-sc')) { ui.sortC = t.getAttribute('data-sc'); render(); return; }
    if (t.hasAttribute('data-sp')) { ui.sortP = t.getAttribute('data-sp'); render(); return; }
    if (t.hasAttribute('data-fa')) { if (window.AXFinAdvisor) AXFinAdvisor.filter(t.getAttribute('data-fa')); render(); return; }
    if (t.hasAttribute('data-go')) { drill(t.getAttribute('data-go')); return; }
    var a = t.getAttribute('data-a'), id = t.getAttribute('data-id');
    if (a === 'xlsx') return xlsx();
    if (a === 'pdf') return pdf();
    if (a === 'anew') return assetForm(null);
    if (a === 'aedit') return assetForm(id);
    if (a === 'aretire') return retire(id);
    if (a === 'adel') return delAsset(id);
    if (a === 'savebal') return saveBalances();
    if (a === 'allC') { ui.allC = !ui.allC; render(); return; }
    if (a === 'allP') { ui.allP = !ui.allP; render(); return; }
  }
  function onKey(e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('#fin-root [data-go]')) { e.preventDefault(); drill(e.target.getAttribute('data-go')); } }
  function onChange(e) {
    if (!e.target.closest || !e.target.closest('#fin-root')) return;
    if (e.target.id === 'fin-from' || e.target.id === 'fin-to') { ui.from = document.getElementById('fin-from').value; ui.to = document.getElementById('fin-to').value; render(); }
  }

  window.renderFinance = function () {
    var root = document.getElementById('page-content'); if (!root) return;
    root.innerHTML = '<div class="fin ax-hl-off" id="fin-root" dir="rtl"></div>';
    var host = document.getElementById('fin-root');
    host.addEventListener('click', onClick); host.addEventListener('keydown', onKey); host.addEventListener('change', onChange);
    render();
  };
  window.AXFin = {
    render: window.renderFinance, compute: compute, depIn: depIn, bookAt: bookAt, range: range,
    tab: function (t) { ui.tab = t; render(); }, period: function (p, f, t) { ui.p = p; if (f) ui.from = f; if (t) ui.to = t; render(); },
    state: function () { return X; }, advice: function () { return advice(); }, xlsx: xlsx, drill: drill
  };
})();
