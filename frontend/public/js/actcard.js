/* ════════════════════════════════════════════════════════════════════
   ERP · «الحركة اللي حصلت» (5.14) — a tap on a notification opens the action itself
   ------------------------------------------------------------------
   «لما يجيلي إشعار بحاجة تمت في البرنامج (تحصيل 28,000 — مركز النخبة) أتك عليه يدخلني على الإجراء اللي حصل»
   The push link carries what happened: ./?go=payments&id=<id>&br=<branch>&by=<who> (ids=a,b,… for several).
   pushx.js waits for the app, switches to that branch if needed (and comes back here after the reload), then calls
   AXAct.open(kind, ids, meta): the page of that kind opens behind, the record is fetched if this device does not
   have it yet (a pull, up to ~12 s), and a card shows exactly that action — read only:
     · تحصيل: المبلغ، المركز (ملفه، كشف حسابه، رصيده دلوقتي)، الطريقة والمرجع والملاحظة، الصرف المرتبط، مين ومتى
     · توريد: the existing «تفاصيل عملية صرف» of that sale (every line of it, print, pay)
     · مصروف: المبلغ، البند، الوصف، الدفع، العهدة، صورة الإيصال، مين ومتى، «تعديل» لو مسموح
     · several at once: a list, each line opens its card
════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  function D() { return (typeof DB !== 'undefined' && DB && DB.data) || {}; }
  function A(k) { var d = D(); return Array.isArray(d[k]) ? d[k] : []; }
  function N(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function esc(s) { return typeof escapeHtml === 'function' ? escapeHtml(String(s == null ? '' : s)) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function money(v) { return typeof fmtCurrency === 'function' ? fmtCurrency(v) : Math.round(N(v)).toLocaleString('en-US') + ' ج'; }
  function canSee(p) { try { return typeof can === 'function' ? can(p) : true; } catch (e) { return false; } }
  function when(r) {
    var t = N(r && r.createdAt), d = String((r && r.date) || '').slice(0, 10);
    if (t) { var x = new Date(t); return x.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' + x.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }); }
    return d;
  }
  function T(m, t) { if (typeof toast === 'function') toast(m, t || 'info'); }
  var METHOD = { cash: 'كاش', transfer: 'تحويل بنكي', check: 'شيك', credit: 'آجل' };
  var KIND = { payments: 'التحصيل', issuances: 'التوريد', expenses: 'المصروف' };

  function find(kind, id) { return A(kind).find(function (r) { return r && String(r.id) === String(id); }); }
  /* the device may not have it yet (the push is faster than the sync): pull, then look again */
  function fetchAll(kind, ids, cb) {
    var tries = 0, pulled = false;
    (function look() {
      var got = ids.map(function (id) { return find(kind, id); });
      if (got.every(Boolean) || tries > 48) return cb(got.filter(Boolean), got.length - got.filter(Boolean).length);
      if (!pulled) { pulled = true; try { if (window.SyncEngine && SyncEngine.pullLatest) SyncEngine.pullLatest('push-open', true); } catch (e) {} }
      tries++; setTimeout(look, 250);
    })();
  }
  function row(label, html) { return html === '' || html == null ? '' : '<div class="aca-r"><span>' + label + '</span><b>' + html + '</b></div>'; }
  function headHtml(ic, title, sub, meta) {
    return '<div class="aca-h"><span class="aca-ic">' + ic + '</span><div><b>' + title + '</b><small>' + sub + (meta && meta.by ? ' · سجّلها <em>' + esc(meta.by) + '</em>' : '') + '</small></div></div>';
  }

  function paymentCard(p, meta) {
    var c = A('customers').find(function (x) { return x && x.id === p.customerId; }) || null;
    var iss = p.issuanceId ? A('issuances').find(function (x) { return x && x.id === p.issuanceId; }) : null;
    var neg = N(p.amount) < 0;
    var body = headHtml(neg ? '↩️' : '💰', (neg ? 'ارتداد ' : 'تحصيل ') + money(Math.abs(N(p.amount))), when(p), meta) +
      '<div class="aca-b">' +
        row('المركز', c ? '<a href="#" data-aca="center" data-id="' + esc(c.id) + '">' + esc(c.name) + '</a>' : esc(p.customerName || '—')) +
        row('طريقة الدفع', esc(METHOD[p.method] || p.method || '—')) +
        row('المرجع', p.reference ? esc(p.reference) : '') +
        row('ملاحظة', p.note ? esc(p.note) : '') +
        row('عن توريد', iss ? '<a href="#" data-aca="iss" data-id="' + esc(iss.id) + '">#' + esc(iss.number) + ' — ' + esc(iss.productName || '') + '</a>' : '') +
        row('رصيد المركز دلوقتي', c ? '<span class="' + (N(c.balance) > 0 ? 'aca-due' : 'aca-ok') + '">' + money(N(c.balance)) + '</span>' : '') +
      '</div>';
    var foot = (c && window.AXCenter ? '<button class="btn btn-primary" data-aca="center" data-id="' + esc(c.id) + '">📁 ملف المركز</button>' : '') +
      (c && typeof viewCustomerStatement === 'function' ? '<button class="btn btn-secondary" data-aca="stmt" data-id="' + esc(c.id) + '">📒 كشف الحساب</button>' : '') +
      '<button class="btn btn-secondary" data-aca="list" data-k="payments">سجل التحصيلات</button><button class="btn btn-secondary" onclick="closeModal()">إغلاق</button>';
    return { title: '💰 التحصيل اللي اتسجل', body: body, foot: foot };
  }
  function expenseCard(e, meta) {
    var cus = e.custodyId && D().settings && Array.isArray(D().settings._custody) ? D().settings._custody.find(function (x) { return x && x.id === e.custodyId; }) : null;
    var att = e.attachment && e.attachment.data ? e.attachment : null;
    var body = headHtml('💸', 'مصروف ' + money(e.amount), when(e), meta) +
      '<div class="aca-b">' +
        row('البند', esc(e.category || '—')) +
        row('الوصف', e.description ? esc(e.description) : '') +
        row('اتدفع', esc(METHOD[e.paymentMethod] || e.paymentMethod || '')) +
        row('من عهدة', cus ? esc(cus.holder || '') + ' #' + esc(cus.no || '') : '') +
        row('التاريخ', esc(String(e.date || '').slice(0, 10))) +
      '</div>' +
      (att && /^data:image\//.test(att.data) ? '<img class="aca-img" src="' + att.data + '" alt="صورة الإيصال">' : att ? '<p class="aca-att">📎 ' + esc(att.name || 'إيصال') + '</p>' : '');
    var foot = (typeof openExpenseForm === 'function' && canSee('expenses') ? '<button class="btn btn-secondary" data-aca="editexp" data-id="' + esc(e.id) + '">✏️ تعديل</button>' : '') +
      '<button class="btn btn-secondary" data-aca="list" data-k="expenses">كل المصروفات</button><button class="btn btn-secondary" onclick="closeModal()">إغلاق</button>';
    return { title: '💸 المصروف اللي اتسجل', body: body, foot: foot };
  }
  function listCard(kind, recs, meta) {
    var C = function (id) { var c = A('customers').find(function (x) { return x && x.id === id; }); return c ? c.name : ''; };
    var line = function (r) {
      var t = kind === 'payments' ? money(r.amount) + ' — ' + esc(r.customerName || C(r.customerId)) : kind === 'expenses' ? money(r.amount) + ' — ' + esc(r.category || '') + (r.description ? ' · ' + esc(String(r.description).slice(0, 40)) : '') : '#' + esc(r.number) + ' — ' + esc(r.customerName || C(r.customerId)) + ' · ' + money(r.total);
      return '<button type="button" class="aca-li" data-aca="one" data-k="' + kind + '" data-id="' + esc(r.id) + '"><b>' + t + '</b><small>' + esc(when(r)) + '</small></button>';
    };
    var total = recs.reduce(function (s, r) { return s + N(kind === 'issuances' ? r.total : r.amount); }, 0);
    return { title: (kind === 'payments' ? '💰 ' : kind === 'expenses' ? '💸 ' : '📦 ') + recs.length + ' ' + (kind === 'payments' ? 'تحصيلات' : kind === 'expenses' ? 'مصروفات' : 'توريدات') + ' — ' + money(total),
      body: (meta && meta.by ? '<p class="aca-by">سجّلهم <em>' + esc(meta.by) + '</em></p>' : '') + '<div class="aca-list">' + recs.map(line).join('') + '</div>', foot: '<button class="btn btn-secondary" onclick="closeModal()">إغلاق</button>' };
  }

  var lastMeta = null;
  function showOne(kind, r, meta) {
    if (kind === 'issuances') { if (typeof viewIssuance === 'function') return viewIssuance(r.id); return; }
    var c = kind === 'payments' ? paymentCard(r, meta) : expenseCard(r, meta);
    if (typeof openModal === 'function') openModal(c.title, '<div class="aca ax-hl-off" data-act="' + kind + ':' + esc(r.id) + '">' + c.body + '</div>', c.foot);
    bind();
  }
  function bind() {
    var m = document.getElementById('modal') || document;
    m.querySelectorAll('[data-aca]').forEach(function (b) {
      if (b._aca) return; b._aca = 1;
      b.addEventListener('click', function (ev) {
        ev.preventDefault();
        var a = b.getAttribute('data-aca'), id = b.getAttribute('data-id'), k = b.getAttribute('data-k');
        if (a === 'center') { if (typeof closeModal === 'function') closeModal(); if (window.AXCenter) AXCenter.open(id); }
        else if (a === 'stmt') { if (typeof closeModal === 'function') closeModal(); viewCustomerStatement(id); }
        else if (a === 'iss') { if (typeof closeModal === 'function') closeModal(); if (typeof viewIssuance === 'function') viewIssuance(id); }
        else if (a === 'editexp') { if (typeof closeModal === 'function') closeModal(); openExpenseForm(id); }
        else if (a === 'list') { if (typeof closeModal === 'function') closeModal(); page(k); }
        else if (a === 'one') { var r = find(k, id); if (r) { if (typeof closeModal === 'function') closeModal(); setTimeout(function () { showOne(k, r, lastMeta); }, 60); } }
      });
    });
  }

  /* the page behind the card; «التحصيل» on its log tab (where the new collection is) */
  function page(kind) {
    if (typeof navigate !== 'function') return;
    navigate(kind);
    if (kind === 'payments') { var t = document.querySelector('#page-content .tab[onclick*="payTab=\'history\'"]'); if (t && !t.classList.contains('active')) t.click(); }
  }
  /* kind = payments | issuances | expenses · ids = one or more · meta = { by } */
  function open(kind, ids, meta) {
    if (!KIND[kind]) return false;
    ids = (ids || []).map(String).filter(Boolean).slice(0, 30);
    lastMeta = meta || null;
    if (!canSee(kind)) { T('القسم ده مش متاح ليك', 'error'); return false; }
    page(kind);
    if (!ids.length) return true;
    var slow = setTimeout(function () { T('بنجيب ' + KIND[kind] + '…'); }, 900);
    fetchAll(kind, ids, function (recs, missing) {
      clearTimeout(slow);
      if (!recs.length) { T(KIND[kind] + ' ده مش موجود — يمكن اتمسح أو اتعدّل', 'error'); return; }
      if (kind === 'issuances') { var seen = {}; recs = recs.filter(function (r) { var k2 = r.number + '|' + r.customerId; if (seen[k2]) return false; seen[k2] = 1; return true; }); }
      if (recs.length === 1) showOne(kind, recs[0], meta); else { var c = listCard(kind, recs, meta); if (typeof openModal === 'function') openModal(c.title, '<div class="aca ax-hl-off">' + c.body + '</div>', c.foot); bind(); }
      if (missing) T(missing + ' مش موجودين (اتمسحوا؟)', 'info');
    });
    return true;
  }
  window.AXAct = { open: open, find: find };
})();
