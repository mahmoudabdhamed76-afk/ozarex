/* ════════════════════════════════════════════════════════════════════
   ERP · «التحليل المالي» → «التشخيص والمقترحات» (5.13)
   ------------------------------------------------------------------
   «عايز التحليل المالي يحلل نشاط الشركة ويقدم مقترحات ذكية ودقيقة لحل مشاكل أو ديون أو خساير»
   Rules on the recorded numbers only (no guessing, no outside service): every suggestion says what it saw, what to do,
   how much money it is worth, and the arithmetic behind it, so you can check it.
     · صحة الشركة: 6 scores 0–100 (ربحية · سيولة · تحصيل · مخزون · مصروفات · نمو) and one overall
     · نشاط الشركة: sales trend, active / new / lost centers, order size, concentration, are the debts growing
     · المقترحات, ranked by urgency and money:
         الديون اللي ليك  — who to collect from first, how (stop credit / instalments / ask for the overdue part), a
                            credit limit for centers that have none
         الخساير          — centers and products sold at a loss or a thin margin: the price that fixes it, per product
                            and per center (the price the others pay), and the three ways out of a losing period
         المصروفات        — categories above their own 3-month average, and the break-even sales
         المخزون          — dead stock (and who bought it before), overstock, A items about to run out (how much to order)
         الكاش والديون اللي عليك — runway, the cash cycle (collect slower than you pay?), months to clear what you owe
         النمو            — centers that stopped buying (and what they used to buy a month), too much on one center
         المكن            — a machine at a center that earns less than its own depreciation
   AXFinAdvisor.analyze(data, X, now) — X = AXFin.compute(...) of the chosen period.
════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  function A(d, k) { return d && Array.isArray(d[k]) ? d[k] : []; }
  function N(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function day(s) { return String(s || '').slice(0, 10); }
  function ds(x) { return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
  function pd(s) { var p = day(s).split('-'); return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1); }
  function addDays(s, n) { var x = pd(s); x.setDate(x.getDate() + n); return ds(x); }
  function span(a, b) { return Math.round((pd(b) - pd(a)) / 864e5); }
  function num(n, dg) { return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: dg == null ? 0 : dg }); }
  function cur(d) { var c = (d.settings || {}).currency || 'جنيه'; return c === 'جنيه' ? 'ج' : String(c).slice(0, 3); }
  function many(n, one, more) { return n === 1 ? one : n + ' ' + more; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lin(v, bad, good) { if (v == null || !isFinite(v)) return null; return Math.round(clamp((v - bad) / (good - bad), 0, 1) * 100); }
  function round(v, step) { return Math.max(step, Math.round(v / step) * step); }
  function waNum(v) { var x = String(v || '').replace(/[^\d]/g, ''); if (/^0\d{10}$/.test(x)) x = '2' + x; if (x.indexOf('00') === 0) x = x.slice(2); return x.length >= 8 && x.length <= 15 ? x : ''; }

  function analyze(d, X, now) {
    if (!d || !X || !window.AXProfit) return null;
    var C = cur(d), M = function (v) { return num(Math.round(v)) + ' ' + C; };
    var cust = {}; A(d, 'customers').forEach(function (c) { if (c) cust[c.id] = c; });
    var prod = {}; A(d, 'products').forEach(function (p) { if (p) prod[p.id] = p; });
    var f90 = addDays(now, -89), R90 = AXProfit.compute(d, f90, now, addDays(now, -179), addDays(now, -90));
    var L90 = R90.cur.lines.filter(function (l) { return !l.ret; });
    var monthly90 = function (v) { return v / 3; };
    var recs = [], facts = [];
    var add = function (r) { r.id = r.id || r.area + ':' + recs.length; recs.push(r); };

    /* ── who buys what: per center over 90 days, and the whole history of purchases ── */
    var byC = {}; L90.forEach(function (l) { var g = byC[l.cid] = byC[l.cid] || { rev: 0, cost: 0, n: 0 }; g.rev += l.rev; g.cost += l.cost; g.n++; });
    var hist = {};                                                          // cid → sorted sale days (issuances + direct invoices)
    var pushH = function (cid, dt) { if (cid) (hist[cid] = hist[cid] || []).push(day(dt)); };
    A(d, 'issuances').forEach(function (i) { if (i) pushH(i.customerId, i.date); });
    A(d, 'invoices').forEach(function (v) { if (v && !v.sourceIssuanceId) pushH(v.customerId, v.date); });
    Object.keys(hist).forEach(function (k) { hist[k].sort(); });

    /* ════ نشاط الشركة ════ */
    var Ms = X.months || [], full = Ms.slice(0, -1);                        // the current month is not finished
    var l3 = full.slice(-3), p3 = full.slice(-6, -3), sum = function (a, k) { return a.reduce(function (s, m) { return s + N(m[k]); }, 0); };
    var growth = sum(p3, 'rev') > 0 ? (sum(l3, 'rev') - sum(p3, 'rev')) / sum(p3, 'rev') * 100 : null;
    if (growth != null) facts.push({ k: 'growth', t: growth >= 0 ? 'ok' : 'bad', h: 'المبيعات ' + (growth >= 0 ? 'زادت ' : 'قلّت ') + num(Math.abs(growth), 1) + '%', b: 'آخر 3 شهور كاملة ' + M(sum(l3, 'rev')) + ' مقابل ' + M(sum(p3, 'rev')) + ' في الـ3 اللي قبلهم' });
    var withSales = full.filter(function (m) { return m.rev > 0; });
    if (withSales.length >= 3) {
      var best = withSales.slice().sort(function (a, b) { return b.rev - a.rev; })[0], worst = withSales.slice().sort(function (a, b) { return a.rev - b.rev; })[0];
      facts.push({ k: 'season', t: 'info', h: 'أحسن شهر ' + best.label + ' (' + M(best.rev) + ')', b: 'وأضعف شهر ' + worst.label + ' (' + M(worst.rev) + ') — جهّز المخزون والكاش على قد الموسم' });
    }
    var active30 = 0, activeP = 0, fresh = [], lost = [];
    Object.keys(hist).forEach(function (cid) {
      var h = hist[cid], last = h[h.length - 1], first = h[0];
      if (span(last, now) <= 30) active30++;
      if (h.some(function (x) { var a = span(x, now); return a > 30 && a <= 60; })) activeP++;
      if (span(first, now) <= 90) fresh.push(cid);
      var before = h.filter(function (x) { var a = span(x, now); return a > 45 && a <= 180; }).length;
      if (span(last, now) > 45 && before >= 2 && cust[cid] && !cust[cid].archived) lost.push(cid);
    });
    facts.push({ k: 'active', t: active30 >= activeP ? 'ok' : 'warn', h: active30 + ' مركز اشتغلوا معاك آخر 30 يوم', b: 'كانوا ' + activeP + ' في الـ30 يوم اللي قبلهم' + (fresh.length ? ' · ' + fresh.length + ' مركز جديد آخر 90 يوم' : '') + (lost.length ? ' · ' + lost.length + ' وقفوا سحب' : '') });
    var ord = L90.length ? R90.cur.rev / Object.keys(L90.reduce(function (s, l) { s[l.cid + '|' + l.date] = 1; return s; }, {})).length : 0;
    if (ord) facts.push({ k: 'order', t: 'info', h: 'متوسط السحبة ' + M(ord), b: 'متوسط مبيعات المركز في الشهر ' + M(monthly90(R90.cur.rev) / Math.max(1, Object.keys(byC).length)) });
    var ranked = Object.keys(byC).map(function (k) { return { id: k, rev: byC[k].rev, profit: byC[k].rev - byC[k].cost }; }).sort(function (a, b) { return b.rev - a.rev; });
    var top1 = ranked[0], top3 = ranked.slice(0, 3).reduce(function (s, x) { return s + x.rev; }, 0);
    if (top1 && R90.cur.rev > 0) facts.push({ k: 'conc', t: top1.rev / R90.cur.rev > 0.3 ? 'warn' : 'ok', h: 'أكبر مركز = ' + num(top1.rev / R90.cur.rev * 100) + '% من مبيعاتك', b: (cust[top1.id] ? cust[top1.id].name : '') + ' · وأكبر 3 مراكز = ' + num(top3 / R90.cur.rev * 100) + '%' });
    var dRecv = R90.cur.rev - R90.cur.coll;
    if (R90.cur.rev > 0) facts.push({ k: 'debtgrow', t: dRecv > R90.cur.rev * 0.1 ? 'bad' : dRecv > 0 ? 'warn' : 'ok', h: dRecv > 0 ? 'الديون اللي ليك بتزيد' : 'بتحصّل أكتر ما بتبيع', b: 'آخر 90 يوم: بعت ' + M(R90.cur.rev) + ' وحصّلت ' + M(R90.cur.coll) + (dRecv > 0 ? ' — ' + M(dRecv) + ' زادوا على المراكز' : '') });

    /* ════ 1 · الديون اللي ليك ════ */
    var AG = window.AXCore && AXCore.aging ? function (cid) { return AXCore.aging(d, cid, now); } : null;
    var owing = A(d, 'customers').filter(function (c) { return c && !c.archived && N(c.balance) > 0.5; }).map(function (c) {
      var a = AG ? AG(c.id) : { buckets: [N(c.balance), 0, 0, 0], oldestDays: 0, lastPay: null };
      var mb = byC[c.id] ? monthly90(byC[c.id].rev) : 0, h = hist[c.id] || [], last = h[h.length - 1];
      var over30 = a.buckets[1] + a.buckets[2] + a.buckets[3], over60 = a.buckets[2] + a.buckets[3];
      return { c: c, bal: N(c.balance), a: a, over30: over30, over60: over60, mb: mb, quiet: !last || span(last, now) > 45, last: last, prio: N(c.balance) * (1 + (a.oldestDays || 0) / 30) };
    }).sort(function (x, y) { return y.prio - x.prio; });
    var plan = owing.filter(function (o) { return o.over30 > 0.5 || o.quiet; }).slice(0, 6).map(function (o) {
      var step, amt;
      if (o.quiet) { var n = o.bal <= 5000 ? 4 : o.bal <= 20000 ? 6 : 8; amt = Math.ceil(o.bal / n / 50) * 50; step = 'وقف سحب وعليه ' + M(o.bal) + ' — اتفق على جدولة: ' + n + ' أقساط أسبوعية × ' + M(amt); }
      else if (o.over60 > 0.5 && o.mb > 0) { amt = o.over60; step = 'لسه بيسحب وعليه متأخر فوق 60 يوم ' + M(o.over60) + ' — وقّف الصرف الآجل له لحد ما يسدد المتأخر، والجديد كاش'; }
      else { amt = o.over30; step = 'اطلب المتأخر فوق 30 يوم: ' + M(o.over30) + (o.mb ? ' (بيسحب ~' + M(o.mb) + ' في الشهر، فالمبلغ في متناوله)' : ''); }
      return { id: o.c.id, name: o.c.name, bal: o.bal, days: o.a.oldestDays, amt: amt, step: step, phone: waNum(o.c.phone || o.c.mobile || o.c.whatsapp), lastPay: o.a.lastPay };
    });
    if (plan.length) {
      var cash = plan.reduce(function (s, p) { return s + p.amt; }, 0);
      add({ area: 'debt', sev: X.kpi.dso != null && X.kpi.dso > 60 ? 'high' : 'mid', title: 'خطة تحصيل: ابدأ بـ' + many(plan.length, 'المركز ده', 'مراكز دول'), impact: { v: cash, kind: 'cash', per: 'مرة واحدة' },
        why: 'عليهم ' + M(plan.reduce(function (s, p) { return s + p.bal; }, 0)) + ' ومترتبين بالمبلغ × قِدَم الدين' + (X.kpi.dso != null ? '. متوسط التحصيل عندك ' + num(X.kpi.dso) + ' يوم' : ''),
        steps: plan.map(function (p) { return '<b>' + p.name + '</b>: ' + p.step + (p.lastPay ? ' · آخر دفعة ' + M(p.lastPay.amount) + ' يوم ' + p.lastPay.date : ' · مفيش دفعات متسجلة'); }),
        math: 'الأولوية = الرصيد × (1 + أقدم دين بالأيام ÷ 30). المتوقع تحصيله = المتأخر اللي في الخطة (' + M(cash) + ')',
        list: plan, actions: plan.slice(0, 3).map(function (p) { return { label: p.name, go: 'center:' + p.id }; }) });
    }
    var noLimit = owing.filter(function (o) { return !(N(o.c.creditLimit) > 0) && o.mb > 0 && o.bal > o.mb * 1.5; }).slice(0, 5);
    if (noLimit.length) add({ area: 'debt', sev: 'mid', title: noLimit.length === 1 ? 'حط حد ائتمان لـ' + noLimit[0].c.name + ' — رصيده كبر عن سحبه' : 'حط حد ائتمان لـ' + noLimit.length + ' مراكز رصيدهم كبر عن سحبهم', impact: { v: noLimit.reduce(function (s, o) { return s + (o.bal - round(o.mb * 1.5, 500)); }, 0), kind: 'cash', per: 'بيتحمى' },
      why: 'رصيد كل واحد فيهم أكبر من سحب شهر ونص، ومالهمش حد',
      steps: noLimit.map(function (o) { return '<b>' + o.c.name + '</b>: عليه ' + M(o.bal) + ' وبيسحب ~' + M(o.mb) + ' في الشهر → حد مقترح <b>' + M(round(o.mb * 1.5, 500)) + '</b>'; }),
      math: 'الحد المقترح = متوسط سحب الشهر (آخر 90 يوم ÷ 3) × 1.5، مقرّب لأقرب 500', actions: [{ label: 'حدود الائتمان', go: 'page:customers' }] });

    /* ════ 2 · الخساير ════ */
    var avgP = {}, cnt = {};
    L90.forEach(function (l) { if (l.qty > 0) { var k = l.pid; avgP[k] = (avgP[k] || 0) + l.rev; cnt[k] = (cnt[k] || 0) + l.qty; } });
    Object.keys(avgP).forEach(function (k) { avgP[k] = avgP[k] / cnt[k]; });
    var gm = X.is.grossMargin, target = gm != null && gm > 12 ? gm : 20;
    /* centers below the price the others pay */
    var gaps = {};
    L90.forEach(function (l) {
      if (!(l.qty > 0)) return;
      var others = 0, oq = 0; L90.forEach(function (o) { if (o.pid === l.pid && o.cid !== l.cid && o.qty > 0) { others += o.rev; oq += o.qty; } });
      if (!oq) return;
      var ref = others / oq, unit = l.rev / l.qty;
      if (unit < ref * 0.97) { var g = gaps[l.cid] = gaps[l.cid] || { lost: 0, items: {} }; var it = g.items[l.pid] = g.items[l.pid] || { qty: 0, rev: 0, ref: ref }; it.qty += l.qty; it.rev += l.rev; g.lost += (ref - unit) * l.qty; }
    });
    Object.keys(gaps).map(function (k) { return { cid: k, g: gaps[k] }; }).filter(function (x) { return x.g.lost >= 300; }).sort(function (a, b) { return b.g.lost - a.g.lost; }).slice(0, 4).forEach(function (x) {
      var c = cust[x.cid] || { name: 'مركز' }, prof = byC[x.cid] ? byC[x.cid].rev - byC[x.cid].cost : 0;
      add({ area: 'loss', sev: prof < 0 ? 'high' : 'mid', title: c.name + ': بتبيعله أرخص من الباقيين', impact: { v: monthly90(x.g.lost), kind: 'profit', per: 'في الشهر' },
        why: (prof < 0 ? 'بتخسر فيه ' + M(-prof) + ' آخر 90 يوم. ' : '') + 'بياخد نفس الأصناف بسعر أقل من متوسط باقي المراكز',
        steps: Object.keys(x.g.items).map(function (pid) { var it = x.g.items[pid], p = prod[pid] || {}; return '<b>' + (p.name || pid) + '</b>: بياخده بـ ' + num(it.rev / it.qty, 2) + ' والباقيين بـ ' + num(it.ref, 2) + ' (' + num(it.qty) + ' ' + (p.unit || '') + ' في 90 يوم)'; }).concat(['ارفع سعره تدريجياً لمتوسط السوق، أو اربط الخصم بكمية أكبر أو سداد أسرع']),
        math: 'الفرق = (متوسط سعر باقي المراكز − سعره) × الكمية آخر 90 يوم = ' + M(x.g.lost) + ' ÷ 3 = ' + M(monthly90(x.g.lost)) + ' في الشهر', actions: [{ label: 'ملف المركز', go: 'center:' + x.cid }] });
    });
    /* products at a loss / thin margin */
    var byP = {}; L90.forEach(function (l) { var g = byP[l.pid] = byP[l.pid] || { rev: 0, cost: 0, qty: 0 }; g.rev += l.rev; g.cost += l.cost; g.qty += l.qty; });
    var thin = Object.keys(byP).map(function (k) { var g = byP[k], p = prod[k] || {}; return { id: k, p: p, rev: g.rev, cost: g.cost, qty: g.qty, m: g.rev ? (g.rev - g.cost) / g.rev * 100 : 0 }; })
      .filter(function (x) { return x.rev >= 1000 && x.qty > 0 && N(x.p.cost) > 0 && x.m < Math.min(10, target / 2); }).sort(function (a, b) { return a.m - b.m; }).slice(0, 6);
    if (thin.length) {
      var gain = thin.reduce(function (s, x) { var np = x.cost / x.qty / (1 - target / 100); return s + Math.max(0, np - x.rev / x.qty) * x.qty; }, 0);
      add({ area: 'loss', sev: thin.some(function (x) { return x.m < 0; }) ? 'high' : 'mid', title: thin.length + ' صنف هامشهم ضعيف أو بخسارة', impact: { v: monthly90(gain), kind: 'profit', per: 'في الشهر' },
        why: 'هامش الربح فيهم أقل من ' + num(Math.min(10, target / 2)) + '% (هامشك العادي ' + num(target, 1) + '%)',
        steps: thin.map(function (x) { var u = x.cost / x.qty, np = u / (1 - target / 100); return '<b>' + (x.p.name || x.id) + '</b>: التكلفة ' + num(u, 2) + ' وبتبيع بـ ' + num(x.rev / x.qty, 2) + ' (هامش ' + num(x.m, 1) + '%) → السعر اللي يرجّع هامشك: <b>' + num(np, 2) + '</b>'; }).concat(['لو السوق مش هيقبل السعر ده: اتفاوض مع المورد على تكلفة أقل، أو قلّل البيع منه لحسابك']),
        math: 'السعر المقترح = تكلفة الوحدة ÷ (1 − ' + num(target, 1) + '%). الزيادة = (السعر المقترح − سعرك الحالي) × الكمية آخر 90 يوم ÷ 3', actions: [{ label: 'ربحية الأصناف', go: 'tab:products' }] });
    }
    /* a losing period: the three ways out */
    if (X.is.net < 0 && X.is.rev > 0) {
      var loss = -X.is.net, g2 = X.is.gross / X.is.rev;
      add({ area: 'loss', sev: 'high', title: 'الفترة دي خسرانة ' + M(loss) + ' — 3 طرق تقفلها', impact: { v: loss, kind: 'profit', per: 'في الفترة' },
        why: 'مجمل الربح ' + M(X.is.gross) + ' مش مغطي المصروفات ' + M(X.is.opex) + (X.is.dep ? ' والإهلاك ' + M(X.is.dep) : ''),
        steps: [g2 > 0 ? 'تزوّد المبيعات <b>' + M(loss / g2) + '</b> (بنفس هامشك ' + num(g2 * 100, 1) + '%)' : 'هامشك سالب — لازم ترفع الأسعار الأول',
          'ترفع الأسعار <b>' + num(loss / X.is.rev * 100, 1) + '%</b> في المتوسط (على نفس الكميات)',
          'تقلّل المصروفات <b>' + M(loss) + '</b> — أكبر بند: ' + (X.is.cats[0] ? X.is.cats[0].name + ' ' + M(X.is.cats[0].amount) : '—'),
          'أو خليط: نص الفرق من الأسعار ونصه من المصروفات'],
        math: 'المبيعات المطلوبة = الخسارة ÷ هامش مجمل الربح · الزيادة في السعر = الخسارة ÷ صافي المبيعات', actions: [{ label: 'قائمة الدخل', go: 'tab:income' }] });
    }

    /* ════ 3 · المصروفات ════ */
    var mexp = function (mf, mt) { var r = AXProfit.compute(d, mf, mt).cur, out = {}; Object.keys(r.byCat).forEach(function (k) { out[k] = r.byCat[k]; }); return out; };
    var mStart = function (k) { var x = pd(now); return ds(new Date(x.getFullYear(), x.getMonth() - k, 1)); }, mEnd = function (k) { var x = pd(now); return ds(new Date(x.getFullYear(), x.getMonth() - k + 1, 0)); };
    var lastM = mexp(mStart(1), mEnd(1)), prev3 = [mexp(mStart(2), mEnd(2)), mexp(mStart(3), mEnd(3)), mexp(mStart(4), mEnd(4))];
    var linked = {}; (X.fin.assets || []).forEach(function (a) { if (a.expenseId) linked[a.expenseId] = 1; });
    var jumps = Object.keys(lastM).map(function (k) { var avg = prev3.reduce(function (s, m) { return s + N(m[k]); }, 0) / 3; return { k: k, v: lastM[k], avg: avg }; })
      .filter(function (x) { return x.avg > 0 && x.v > x.avg * 1.2 && x.v - x.avg >= 500; }).sort(function (a, b) { return (b.v - b.avg) - (a.v - a.avg); }).slice(0, 4);
    if (jumps.length) add({ area: 'expense', sev: 'mid', title: jumps.length + ' بند مصروفات فوق معدّلهم الشهر اللي فات', impact: { v: jumps.reduce(function (s, x) { return s + x.v - x.avg; }, 0), kind: 'save', per: 'في الشهر' },
      why: 'مقارنة الشهر اللي فات بمتوسط الـ3 شهور اللي قبله (لنفس البند)' + (Object.keys(linked).length ? ' — المصروفات المربوطة بمكن مش محسوبة كتشغيل في قائمة الدخل' : ''),
      steps: jumps.map(function (x) { return '<b>' + x.k + '</b>: ' + M(x.v) + ' والمعتاد ' + M(x.avg) + ' (+' + num((x.v / x.avg - 1) * 100) + '%) — شوف السبب، ولو مش ضروري رجّعه للمعتاد'; }),
      math: 'التوفير = (الشهر اللي فات − متوسط الـ3 شهور اللي قبله) لكل بند', actions: jumps.slice(0, 2).map(function (x) { return { label: x.k, go: 'exp:' + x.k }; }) });
    var opexM = sum(l3, 'opex') / Math.max(1, l3.length), revM = sum(l3, 'rev') / Math.max(1, l3.length), gmM = sum(l3, 'rev') > 0 ? sum(l3, 'gross') / sum(l3, 'rev') : 0;
    if (opexM > 0 && gmM > 0) {
      var be = opexM / gmM, gap = revM - be;
      add({ area: 'expense', sev: gap < 0 ? 'high' : 'low', title: 'نقطة التعادل: ' + M(be) + ' مبيعات في الشهر', impact: { v: Math.abs(gap * gmM), kind: gap < 0 ? 'profit' : 'save', per: 'في الشهر' },
        why: 'متوسط مصروفاتك ' + M(opexM) + ' في الشهر وهامش مجمل الربح ' + num(gmM * 100, 1) + '%',
        steps: [gap >= 0 ? 'إنت فوقها بـ ' + M(gap) + ' مبيعات في الشهر — ده الأمان بتاعك لو السوق هدي' : 'إنت تحتها بـ ' + M(-gap) + ' — كل شهر بالشكل ده خسارة ~' + M(-gap * gmM),
          'كل ' + M(1000) + ' مصروف زيادة محتاجة ' + M(1000 / gmM) + ' مبيعات تغطيها'],
        math: 'نقطة التعادل = متوسط المصروفات الشهرية (آخر 3 شهور كاملة) ÷ هامش مجمل الربح', actions: [] });
    }

    /* ════ 4 · المخزون ════ */
    var buyers = function (pid) { var m = {}; A(d, 'issuances').forEach(function (i) { if (i && i.productId === pid && cust[i.customerId]) m[i.customerId] = (m[i.customerId] || 0) + N(i.quantity); }); return Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).slice(0, 3).map(function (k) { return cust[k].name; }); };
    var dead = X.products.filter(function (g) { return g.dead && g.stockVal >= 200; }).sort(function (a, b) { return b.stockVal - a.stockVal; }).slice(0, 5);
    if (dead.length) add({ area: 'stock', sev: X.deadVal > (X.bs.inv || 1) * 0.2 ? 'high' : 'mid', title: 'حرّك ' + M(dead.reduce(function (s, g) { return s + g.stockVal; }, 0)) + ' بضاعة راكدة', impact: { v: dead.reduce(function (s, g) { return s + g.stockVal; }, 0), kind: 'cash', per: 'مرة واحدة' },
      why: 'أصناف ما اتباعتش من 90 يوم أو أكتر — فلوس محبوسة ومعرضة تبوظ أو تقدم',
      steps: dead.map(function (g) { var b = buyers(g.id); return '<b>' + g.name + '</b>: ' + num(g.stock) + ' ' + g.unit + ' بـ ' + M(g.stockVal) + (b.length ? ' — اعرضه على: ' + b.join('، ') + ' (اشتروه قبل كده)' : ' — ما اتباعش لحد خالص') + ''; }).concat(['خصم لحد سعر التكلفة أحسن من إنه يفضل راكد · ووقّف شراء الأصناف دي لحد ما تخلص']),
      math: 'الراكد = كمية في المخزن وآخر بيع من أكتر من 90 يوم · القيمة بسعر التكلفة', actions: [{ label: 'ربحية الأصناف', go: 'tab:products' }] });
    var over = X.products.filter(function (g) { return !g.dead && g.cover != null && g.cover > 120 && g.stockVal >= 2000; }).sort(function (a, b) { return b.stockVal - a.stockVal; }).slice(0, 4);
    if (over.length) add({ area: 'stock', sev: 'low', title: 'اشتري أقل من ' + over.length + ' أصناف — مخزونهم يكفي شهور', impact: { v: over.reduce(function (s, g) { return s + g.stockVal * (1 - 60 / g.cover); }, 0), kind: 'cash', per: 'بتتوفر' },
      why: 'بمعدل البيع الحالي (آخر 90 يوم) الكمية دي هتقعد أكتر من 4 شهور',
      steps: over.map(function (g) { return '<b>' + g.name + '</b>: يكفي ' + num(g.cover) + ' يوم (' + M(g.stockVal) + ') — ماتشتريش منه غير لما يقرّب من شهرين'; }),
      math: 'يكفي = الكمية ÷ متوسط البيع اليومي آخر 90 يوم · الفلوس اللي تتوفر = القيمة × (1 − 60 ÷ أيام التغطية)', actions: [] });
    var out = X.products.filter(function (g) { return g.abc === 'A' && g.cover != null && g.cover < 14; }).slice(0, 5);
    if (out.length) add({ area: 'stock', sev: 'high', title: out.length + ' صنف من اللي جايبين ربحك هيخلصوا قريب', impact: { v: out.reduce(function (s, g) { return s + g.profit / 3 * (1 - g.cover / 30); }, 0), kind: 'profit', per: 'في الشهر' },
      why: 'أصناف A (أول 80% من الربح) مخزونها يكفي أقل من أسبوعين',
      steps: out.map(function (g) { var dq = g.cover > 0 ? g.stock / g.cover : 0, q = Math.max(0, Math.ceil(dq * 45 - g.stock)); return '<b>' + g.name + '</b>: باقي ' + num(g.stock) + ' ' + g.unit + ' (~' + num(g.cover) + ' يوم) → اطلب <b>' + num(q) + ' ' + g.unit + '</b> يكفوا 45 يوم'; }),
      math: 'الكمية المطلوبة = متوسط البيع اليومي × 45 يوم − الموجود', actions: [{ label: 'المخازن', go: 'page:inventory' }] });

    /* ════ 5 · الكاش والديون اللي عليك ════ */
    var pur90 = A(d, 'expenses').filter(function (e) { return e && e.kind === 'purchase' && day(e.date) >= f90 && day(e.date) <= now; }).reduce(function (s, e) { return s + N(e.amount); }, 0);
    var dpo = pur90 > 0 ? X.bs.supOwed / (pur90 / 90) : null;
    if (X.kpi.dso != null && dpo != null) {
      var ccc = X.kpi.dso + (X.kpi.invDays || 0) - dpo;
      if (X.kpi.dso > dpo + 15) add({ area: 'cash', sev: ccc > 90 ? 'high' : 'mid', title: 'بتدفع للموردين أسرع ما بتحصّل من المراكز', impact: { v: (X.kpi.dso - dpo) * (R90.cur.rev / 90), kind: 'cash', per: 'محبوسين' },
        why: 'المراكز بتدفع بعد ' + num(X.kpi.dso) + ' يوم، وإنت بتسدد الموردين بعد ' + num(dpo) + ' يوم بس. دورة الفلوس ' + num(ccc) + ' يوم (تحصيل + مخزون − موردين)',
        steps: ['قصّر التحصيل: اطلب السداد كل أسبوعين بدل الشهر، وخصم صغير للي يدفع كاش (1–2%) أرخص من الفلوس المحبوسة',
          'اتفق مع الموردين على ' + num(Math.min(60, Math.round(X.kpi.dso))) + ' يوم سداد بدل ' + num(dpo),
          'كل 10 أيام أقل في التحصيل = ' + M(R90.cur.rev / 90 * 10) + ' كاش في إيدك'],
        math: 'أيام الموردين = اللي عليك لهم ÷ (مشتريات آخر 90 يوم ÷ 90) · المحبوس = (أيام التحصيل − أيام الموردين) × متوسط المبيعات اليومي', actions: [{ label: 'أعمار الديون', go: 'page:aging' }] });
    }
    var owe = X.bs.supOwed + X.bs.debts;
    var opM = sum(l3, 'coll') / Math.max(1, l3.length) - opexM - pur90 / 3;
    if (owe > 0) add({ area: 'cash', sev: opM <= 0 ? 'high' : owe / Math.max(1, opM) > 6 ? 'mid' : 'low', title: 'اللي عليك ' + M(owe) + (opM > 0 ? ' — يخلص في ~' + num(Math.ceil(owe / opM)) + ' شهر' : ''), impact: { v: owe, kind: 'cash', per: 'عليك' },
      why: 'للموردين ' + M(X.bs.supOwed) + (X.bs.debts ? ' ومديونيات وقروض ' + M(X.bs.debts) : '') + '. الفايض الشهري من التشغيل ~' + M(opM) + ' (تحصيل − مصروفات − مشتريات)',
      steps: opM > 0 ? ['خصّص ' + M(Math.min(owe, opM * 0.6)) + ' في الشهر للسداد (60% من الفايض) والباقي احتياطي', 'ابدأ بأغلى دين (فايدة أو غرامة) أو المورد اللي محتاجه أكتر', 'ماتاخدش بضاعة جديدة آجل لحد ما الرصيد ينزل للنص']
        : ['التحصيل الشهري مش مغطي المصروفات والمشتريات — نفّذ خطة التحصيل الأول', 'قلّل المشتريات للأصناف A بس لحد ما الفايض يرجع موجب', 'اتفق مع المورد على تقسيط الرصيد بدل ما يتراكم'],
      math: 'الفايض الشهري = متوسط التحصيل آخر 3 شهور كاملة − متوسط المصروفات − مشتريات آخر 90 يوم ÷ 3 · المدة = اللي عليك ÷ الفايض', actions: [{ label: 'الميزانية', go: 'tab:balance' }] });
    if (X.kpi.runway != null && X.kpi.runway < 2) add({ area: 'cash', sev: 'high', title: 'الكاش يكفي ' + num(X.kpi.runway, 1) + ' شهر بس', impact: { v: Math.max(0, X.kpi.mexp * 3 - X.kpi.liquid), kind: 'cash', per: 'ناقص عن 3 شهور' },
      why: 'الخزنة والبنك ' + M(X.kpi.liquid) + ' ومتوسط المصروفات ' + M(X.kpi.mexp) + ' في الشهر',
      steps: ['نفّذ خطة التحصيل فوق (أول بند)', 'أجّل أي مصروف أو شراء مكن مش ضروري', 'وقّف الصرف الآجل للمراكز المتأخرة فوق 60 يوم'],
      math: 'المطلوب يبقى معاك احتياطي 3 شهور مصروفات = ' + M(X.kpi.mexp * 3), actions: [] });

    /* ════ 6 · النمو ════ */
    var oldBuy = {}; if (lost.length) AXProfit.compute(d, addDays(now, -180), addDays(now, -46)).cur.byCustomer.forEach(function (g) { oldBuy[g.key] = g.rev / ((180 - 45) / 30); });
    var lostL = lost.map(function (cid) { var h = hist[cid]; return { id: cid, c: cust[cid], last: h[h.length - 1], m: oldBuy[cid] || 0 }; })
      .filter(function (x) { return x.c && x.m > 0; }).sort(function (a, b) { return b.m - a.m; }).slice(0, 6);
    if (lostL.length) add({ area: 'growth', sev: 'mid', title: lostL.length === 1 ? lostL[0].c.name + ' كان بيسحب ووقف' : lostL.length + ' مراكز كانوا بيسحبوا ووقفوا', impact: { v: lostL.reduce(function (s, x) { return s + x.m; }, 0) * (gmM || 0.2), kind: 'profit', per: 'في الشهر' },
      why: 'كل واحد سحب مرتين أو أكتر في الـ6 شهور، وآخر سحب من أكتر من 45 يوم',
      steps: lostL.map(function (x) { return '<b>' + x.c.name + '</b>: كان بيسحب ~' + M(x.m) + ' في الشهر · آخر سحب من ' + span(x.last, now) + ' يوم' + (N(x.c.balance) > 0 ? ' · عليه ' + M(x.c.balance) : ''); }).concat(['اتصل اسأل: سعر؟ جودة؟ مورد تاني؟ — مركز راجع أرخص بكتير من مركز جديد']),
      math: 'المكسب المتوقع = مجموع سحبهم الشهري القديم × هامش مجمل الربح (' + num((gmM || 0.2) * 100, 1) + '%)', actions: lostL.slice(0, 3).map(function (x) { return { label: x.c.name, go: 'center:' + x.id }; }) });
    if (top1 && R90.cur.rev > 0 && top1.rev / R90.cur.rev > 0.3) add({ area: 'growth', sev: 'low', title: 'معتمد على مركز واحد بنسبة ' + num(top1.rev / R90.cur.rev * 100) + '%', impact: { v: monthly90(top1.profit), kind: 'profit', per: 'في خطر' },
      why: (cust[top1.id] ? cust[top1.id].name : '') + ' لوحده بيعمل جزء كبير من شغلك — لو وقف هتحس على طول',
      steps: ['حافظ عليه: متابعة شخصية وأولوية في التوريد', 'ودوّر على 2–3 مراكز في نفس حجمه — تحليل «ربحية المراكز» بيوريك مين بيكبر'], math: 'النسبة = مبيعاته آخر 90 يوم ÷ كل المبيعات', actions: [{ label: 'ملف المركز', go: 'center:' + top1.id }] });

    /* ════ 7 · المكن اللي في المراكز ════ */
    var names = {}; A(d, 'customers').forEach(function (c) { if (c && c.name) names[String(c.name).trim()] = c.id; });
    (X.fin.assets || []).filter(function (a) { return !a.retired && a.place && names[String(a.place).trim()] && N(a.life) > 0; }).forEach(function (a) {
      var cid = names[String(a.place).trim()], yearDep = (N(a.cost) - N(a.salvage)) / N(a.life), yearProfit = byC[cid] ? (byC[cid].rev - byC[cid].cost) * 365 / 90 : 0;
      if (yearProfit < yearDep) add({ area: 'asset', sev: yearProfit <= 0 ? 'high' : 'mid', title: '«' + a.name + '» مش جايبة تمنها في ' + a.place, impact: { v: (yearDep - yearProfit) / 12, kind: 'profit', per: 'في الشهر' },
        why: 'إهلاكها ' + M(yearDep) + ' في السنة، والمركز بيجيب مجمل ربح ~' + M(yearProfit) + ' في السنة (بمعدل آخر 90 يوم)',
        steps: ['اتفق مع المركز على حد أدنى للسحب الشهري ~' + M(yearDep / 12 / Math.max(0.05, gmM || 0.2)) + ' عشان المكنة تفضل عنده', 'أو إيجار شهري للمكنة', 'أو انقلها لمركز بيسحب أكتر'],
        math: 'الحد الأدنى للسحب = (الإهلاك السنوي ÷ 12) ÷ هامش مجمل الربح', actions: [{ label: 'ملف المركز', go: 'center:' + cid }, { label: 'الأصول', go: 'tab:assets' }] });
    });

    /* ════ صحة الشركة ════ */
    var score = {
      profit: lin(X.is.netMargin, -5, 15), cash: X.kpi.runway != null ? lin(X.kpi.runway, 0, 3) : (X.kpi.currentRatio != null ? lin(X.kpi.currentRatio, 0.8, 2) : null),
      collect: X.kpi.dso != null ? lin(-X.kpi.dso, -90, -15) : null, stock: X.kpi.invDays != null ? Math.max(0, lin(-X.kpi.invDays, -150, -30) - Math.round(X.deadVal / Math.max(1, X.bs.inv) * 50)) : null,
      cost: X.is.gross > 0 ? lin(-(X.is.opex / X.is.gross), -1.2, -0.5) : (X.is.opex > 0 ? 0 : null), growth: growth != null ? lin(growth, -20, 20) : null
    };
    var W = { profit: 25, cash: 20, collect: 20, stock: 10, cost: 15, growth: 10 }, tw = 0, ts = 0;
    Object.keys(score).forEach(function (k) { if (score[k] != null) { tw += W[k]; ts += W[k] * score[k]; } });
    var overall = tw ? Math.round(ts / tw) : null;
    var SEV = { high: 3, mid: 2, low: 1 };
    recs.forEach(function (r) { r.rank = SEV[r.sev] * 1e12 + Math.max(0, N(r.impact && r.impact.v)); });
    recs.sort(function (a, b) { return b.rank - a.rank; });
    return { now: now, score: score, overall: overall, facts: facts, recs: recs, plan: plan, cur: C };
  }

  /* ── the tab ── */
  var AREA = { debt: ['💰', 'الديون اللي ليك'], loss: ['🔻', 'الخساير والأسعار'], expense: ['🧾', 'المصروفات'], stock: ['📦', 'المخزون'], cash: ['🏦', 'الكاش واللي عليك'], growth: ['📈', 'النمو والمراكز'], asset: ['🖨', 'المكن'] };
  var KIND = { cash: 'كاش', profit: 'ربح', save: 'توفير' };
  var SCORE = [['profit', 'الربحية'], ['cash', 'السيولة'], ['collect', 'التحصيل'], ['stock', 'المخزون'], ['cost', 'المصروفات'], ['growth', 'النمو']];
  var filt = '';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function tone(v) { return v == null ? 'na' : v >= 70 ? 'ok' : v >= 45 ? 'warn' : 'bad'; }
  function html(R) {
    if (!R) return '<p class="fin-empty">مفيش بيانات كفاية للتشخيص</p>';
    var C = R.cur, ring = R.overall == null ? '—' : R.overall, deg = (R.overall || 0) * 3.6;
    var urgent = R.recs.filter(function (r) { return r.sev === 'high'; }).length;
    var head = '<div class="fad-top"><div class="fad-ring ' + tone(R.overall) + '" style="--deg:' + deg + 'deg"><b>' + ring + '</b><span>من 100</span></div>' +
      '<div class="fad-sc"><h3>صحة الشركة: ' + (R.overall == null ? '—' : R.overall >= 70 ? 'كويسة' : R.overall >= 45 ? 'محتاجة شغل' : 'محتاجة تدخل سريع') + '</h3>' +
      SCORE.map(function (s) { var v = R.score[s[0]]; return '<div class="fad-bar ' + tone(v) + '"><span>' + s[1] + '</span><i style="--w:' + (v == null ? 0 : v) + '%"></i><b>' + (v == null ? '—' : v) + '</b></div>'; }).join('') +
      '<p>' + (urgent ? urgent + ' مقترح عاجل' : 'مفيش حاجة عاجلة') + ' · ' + R.recs.length + ' مقترح بالأرقام تحت</p></div></div>';
    var facts = '<h3 class="fin-h">نشاط الشركة</h3><div class="fad-facts">' + R.facts.map(function (f) { return '<div class="fad-fact ' + f.t + '"><b>' + esc(f.h) + '</b><span>' + esc(f.b) + '</span></div>'; }).join('') + '</div>';
    var areas = {}; R.recs.forEach(function (r) { areas[r.area] = (areas[r.area] || 0) + 1; });
    var chips = '<div class="fin-sort fad-chips"><button type="button" data-fa="" class="' + (!filt ? 'on' : '') + '">الكل ' + R.recs.length + '</button>' + Object.keys(AREA).filter(function (k) { return areas[k]; }).map(function (k) { return '<button type="button" data-fa="' + k + '" class="' + (filt === k ? 'on' : '') + '">' + AREA[k][0] + ' ' + AREA[k][1] + ' ' + areas[k] + '</button>'; }).join('') + '</div>';
    var list = R.recs.filter(function (r) { return !filt || r.area === filt; });
    var cards = list.length ? list.map(function (r, i) {
      return '<article class="fad-rec ' + r.sev + '" data-rec="' + esc(r.id) + '"><header><span class="fad-ar">' + AREA[r.area][0] + '</span><div><b>' + esc(r.title) + '</b><small>' + AREA[r.area][1] + ' · ' + (r.sev === 'high' ? 'عاجل' : r.sev === 'mid' ? 'مهم' : 'تحسين') + '</small></div>' +
        (r.impact && r.impact.v > 0.5 ? '<em class="fad-im ' + r.impact.kind + '">' + KIND[r.impact.kind] + ' <b>' + num(Math.round(r.impact.v)) + ' ' + C + '</b><small>' + esc(r.impact.per) + '</small></em>' : '') + '</header>' +
        '<p class="fad-why">' + esc(r.why) + '</p>' +
        '<details' + (i < 2 ? ' open' : '') + '><summary>اعمل إيه</summary><ol>' + r.steps.map(function (s) { return '<li>' + s.replace(/<(?!\/?b>)/g, '&lt;') + '</li>'; }).join('') + '</ol>' +
        '<p class="fad-math">🧮 الحساب: ' + esc(r.math) + '</p></details>' +
        (r.actions && r.actions.length ? '<div class="fad-act">' + r.actions.map(function (a) { return '<button type="button" data-go="' + esc(a.go) + '">' + esc(a.label) + ' ←</button>'; }).join('') +
          (r.list ? r.list.filter(function (p) { return p.phone; }).slice(0, 3).map(function (p) { return '<a class="wa" target="_blank" rel="noopener" href="https://wa.me/' + p.phone + '?text=' + encodeURIComponent('السلام عليكم، بنفكّر حضرتك إن الرصيد المستحق ' + num(Math.round(p.bal)) + ' ' + C + '. ياريت نتفق على ميعاد السداد. شكراً') + '">واتساب ' + esc(p.name) + '</a>'; }).join('') : '') + '</div>' : '') + '</article>';
    }).join('') : '<p class="fin-empty">مفيش مقترحات في القسم ده</p>';
    return '<div class="fad">' + head + facts + '<h3 class="fin-h">المقترحات (مترتبة بالأهمية والفلوس)</h3>' + chips + '<div class="fad-recs">' + cards + '</div>' +
      '<p class="fin-note">المقترحات محسوبة من بياناتك بس، وكل واحد معاه الحساب بتاعه عشان تراجعه. التحليل بيبص على آخر 90 يوم وآخر 12 شهر، وبعض البنود على الفترة اللي اخترتها.</p></div>';
  }
  window.AXFinAdvisor = { analyze: analyze, html: html, filter: function (f) { filt = f || ''; } };
})();
