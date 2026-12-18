/* 톰토미 대시보드 v6 — 계산 모듈
 *
 * 화면과 분리된 순수 계산만 둔다. 같은 입력이면 항상 같은 결과가 나오고,
 * 브라우저 없이도(node) 검증할 수 있다.
 *
 * 숫자 정의 (v6 전체 공통)
 *  - 네이버 순매출 = 총 판매금액 - 환불. 환불은 환불이 처리된 날짜에 잡힌다.
 *  - 쿠팡로켓 = B2B 납품 공급가액. 쿠팡 광고 전환매출은 실매출이 아니다(참고 숫자).
 *  - 실매출 = 네이버 순매출 + 쿠팡로켓 + 기타마켓
 *  - 스토어 광고비 = 네이버SA + 메타 + 애드부스트
 *  - 스토어 ROAS = 네이버 순매출 / 스토어 광고비
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TTCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v).replace(/,/g, '').replace(/%/g, ''));
    return isNaN(n) ? 0 : n;
  }

  // '2026-3-8', '2026.03.08', '2026/03/08 10:00' → '2026-03-08'. 날짜가 아니면 ''.
  function normDate(v) {
    if (!v) return '';
    var m = String(v).trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (!m) return '';
    var mo = ('0' + m[2]).slice(-2), da = ('0' + m[3]).slice(-2);
    if (+mo < 1 || +mo > 12 || +da < 1 || +da > 31) return '';
    return m[1] + '-' + mo + '-' + da;
  }

  function toDate(ds) { var p = ds.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function fmtDate(dt) {
    return dt.getFullYear() + '-' + ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2);
  }
  function addDays(ds, n) { var d = toDate(ds); d.setDate(d.getDate() + n); return fmtDate(d); }
  function dayDiff(a, b) { return Math.round((toDate(b) - toDate(a)) / 86400000); }
  function inRange(d, from, to) { return d >= from && d <= to; }

  /* ───────── 원본 → 정리된 데이터 ─────────
   * v5 시절 저장 형식이 시기마다 달라서, 여기서 한 번만 통일한다.
   * 화면과 계산은 이 결과만 본다.
   */
  function normalize(raw) {
    raw = raw || {};
    PARTS = partsMerge(raw);
    var out = { naver: [], naverProd: [], coupang: [], other: [], ads: { sa: [], meta: [], boost: [], coupang: [] }, orders: [], skuMap: [], visits: [], traffic: [], pvisit: [], query: [], cust: [], adDet: { sa: [], coupang: [], saDays: {}, coupDays: {}, creatives: {}, meta: [], metaDays: {}, metaF7: {} } };

    // 네이버 일매출: 옛 양식 행은 r이 총 판매금액, 새 양식(newSales)은 r이 순매출
    var nd = {};
    (raw.naver || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      var isNew = e.src === 'newSales';
      var refund = num(e.refund);
      var gross = isNew ? num(e.rev_gross) : num(e.r);
      var net = isNew ? num(e.r) : num(e.r) - refund;
      var o = nd[d] || (nd[d] = { d: d, net: 0, gross: 0, refund: 0, orders: 0, qty: 0, visits: 0, ship: 0 });
      o.net += net; o.gross += gross; o.refund += refund;
      o.orders += num(e.o); o.qty += num(e.qty); o.visits += num(e.visits); o.ship += num(e.ship);
    });
    out.naver = Object.keys(nd).sort().map(function (d) { return nd[d]; });
    // 택배 송장별 운임 (톰토미 송장만 저장됨). cp = 쿠팡 입고
    out.courier = [];
    (raw.courier || []).forEach(function (e) { var d = normDate(e && e.d); if (!d) return; out.courier.push({ d: d, fee: num(e.fee), cp: e.cp ? 1 : 0 }); });
    // 네이버 정산 수수료 (건별 수수료 상세). d = 주문일, sd = 정산기준일, k = prod/ship, fee = 수수료(양수가 비용)
    out.naverFee = [];
    (raw.naverFee || []).forEach(function (e) { var d = normDate(e && e.d); if (!d) return; out.naverFee.push({ d: d, sd: normDate(e.sd) || '', k: e.k === 'ship' ? 'ship' : 'prod', fee: num(e.fee), base: num(e.base) }); });

    (raw.naverProd || []).forEach(function (e) {
      var d = normDate(e && (e.d || e.date)); if (!d) return;
      out.naverProd.push({ d: d, prodId: String(e.prodId || e.pid || ''), name: String(e.name || ''), orders: num(e.o || e.orders), qty: num(e.qty), net: num(e.rev) });
    });

    // 쿠팡로켓: 2026-03-24~04-15 구간은 div 대신 type, wh 대신 center로 저장돼 있음
    (raw.coupStock || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      var div = e.div || e.type || '';
      // 반출(쿠팡 → 우리 회송)은 실제 정산에서 차감된다 (2026-12-16 예영 확인): 금액, 수량을 음수로
      var back = div === '반출';
      if (div !== '발주' && !back) return;
      out.coupang.push({ d: d, back: back, amount: (back ? -1 : 1) * Math.abs(num(e.a || e.amount)), qty: (back ? -1 : 1) * Math.abs(num(e.qty)), sku: String(e.sku || e.skuName || ''), skuNo: String(e.skuNo || ''), center: String(e.wh || e.center || '') });
    });

    // 유입 (네이버 visit 파일): 경로별, 상품별. 검색어와 고객은 2026-07 네이버 개편으로 수집 중단된 보관 데이터
    (raw.naverVisit || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.traffic.push({ d: d, p1: String(e.path1 || '(구분 없음)'), p2: String(e.path2 || '-'), p3: String(e.path3 || '-'), visits: num(e.visits), orders: num(e.orders), rev: num(e.rev) });
    });
    (raw.naverProdVisit || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.pvisit.push({ d: d, prodId: String(e.prodId || ''), name: String(e.name || ''), visits: num(e.visits), orders: num(e.orders), rev: num(e.rev) });
    });
    (raw.naverQuery || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.query.push({ d: d, q: String(e.query || ''), visits: num(e.visits), orders: num(e.orders), rev: num(e.rev) });
    });
    (raw.naverCustNew || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.cust.push({ d: d, period: String(e.period || ''), seg: String(e.seg || ''), visitCust: num(e.visitCust), payCust: num(e.payCust), rev: num(e.rev) });
    });

    // 카카오 선물하기: 주문 파일(kakaoOrder)이 하나라도 있으면 구글 시트의 카카오 줄은 쓰지 않는다 (2026-11-27 예영 결정, 두 번 세지 않게)
    var kk = kakaoOrders(raw), kkOn = kk.length > 0;
    out.kakao = kk;
    (raw.other || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      var mk = String(e.m || e.market || '');
      if (kkOn && /카카오/.test(mk)) return;
      out.other.push({ d: d, amount: num(e.a || e.amount), qty: num(e.qty), market: mk, product: String(e.product || ''), code: String(e.code || '') });
    });
    // 기타몰 매출 입력 (관리 > 기타몰 매출, channel otherSale). 2026-11-27부터 구글 시트 대신 이걸 쓴다
    out.otherSale = otherSaleList(raw.otherSale);
    out.otherSale.forEach(function (e) { out.other.push({ d: e.d, amount: e.a, qty: e.qty, market: e.m, product: e.product, code: e.code, src: 'manual' }); });
    kk.forEach(function (e) { if (e.ok) out.other.push({ d: e.d, amount: e.amt, qty: e.qty, market: '카카오톡 선물하기', product: e.name, code: e.item, src: 'kakao' }); });

    (raw.naverAd || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.ads.sa.push({ d: d, cost: num(e.cost), rev: num(e.rev), clicks: num(e.clicks), imp: num(e.imp), conv: num(e.conv), campaign: String(e.campaign || '') });
    });
    // 같은 날짜에 캠페인별 행과 하루 합계 행이 함께 있으면 합계 행을 버린다(이중 집계 방지)
    var saCamp = {};
    out.ads.sa.forEach(function (e) { if (e.campaign) saCamp[e.d] = 1; });
    out.ads.sa = out.ads.sa.filter(function (e) { return e.campaign || !saCamp[e.d]; });

    (raw.metaAd || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.ads.meta.push({ d: d, cost: num(e.cost), clicks: num(e.clicks), imp: num(e.imp), reach: num(e.reach), setName: String(e.setName || ''), arch: !!e.isArchive, res: num(e.result), resType: String(e.resType || '') });
    });
    // 메타 상세 (캠페인, 광고 세트, 소재). 메타 API(SNS 대시보드 스크립트) 또는 광고 단위 파일에서 들어온다.
    // 상세가 있는 날짜는 일별 합계도 상세를 더한 값으로 바꾼다 (홈, 리포트 숫자가 소재 표와 맞게)
    (raw.metaAdDetail || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.adDet.metaDays[d] = 1;
      out.adDet.meta.push({ d: d, camp: String(e.camp || ''), set: String(e.set || ''), ad: String(e.ad || ''), adId: String(e.adId || ''), imp: num(e.imp), reach: num(e.reach), clicks: num(e.clicks),
        link: e.link === undefined || e.link === null || e.link === '' ? null : num(e.link), cost: num(e.cost), lpv: num(e.lpv), res: num(e.res), resType: String(e.resType || '') });
    });
    if (out.adDet.meta.length) {
      var mSum = {};
      out.adDet.meta.forEach(function (e) { var o = mSum[e.d] || (mSum[e.d] = { d: e.d, cost: 0, clicks: 0, imp: 0, reach: 0, setName: '', arch: false, res: 0, resType: '' }); o.cost += e.cost; o.clicks += e.clicks; o.imp += e.imp; o.reach += e.reach; });
      out.ads.meta = out.ads.meta.filter(function (e) { return !out.adDet.metaDays[e.d]; }).concat(Object.keys(mSum).map(function (k) { return mSum[k]; }));
    }
    out.ads.meta.forEach(function (e) { // 상세가 없는 날: 옛 기록. 2026-03까지는 광고 세트별, 그 뒤는 하루 합계 한 줄(세트 이름은 첫 세트만 들어 있어 쓰지 않음)
      if (out.adDet.metaDays[e.d]) return;
      out.adDet.meta.push({ d: e.d, camp: '', set: e.arch ? e.setName : '', ad: '', adId: '', imp: e.imp, reach: e.reach, clicks: e.clicks, link: null, cost: e.cost, lpv: 0, res: e.res, resType: e.resType, old: 1 });
    });
    (raw.metaAdStat || []).forEach(function (e) { if (e && e.adId) out.adDet.metaF7[String(e.adId)] = { freq: num(e.freq), reach: num(e.reach), imp: num(e.imp), upto: String(e.upto || '') }; });
    (raw.naverAdBoost || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.ads.boost.push({ d: d, cost: num(e.cost), clicks: num(e.clicks), imp: num(e.imp), conv: num(e.conv) });
    });
    (raw.coupAd || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.ads.coupang.push({ d: d, cost: num(e.cost), rev: num(e.rev), clicks: num(e.clicks), imp: num(e.imp), conv: num(e.conv !== undefined ? e.conv : e.orders), campaign: String(e.campaign || '') }); // 옛 상세 행은 전환이 orders 칸에 있다
    });

    // 광고 상세 (캠페인, 광고그룹, 소재/상품). 상세가 있는 날짜는 상세를, 없는 날짜는 옛 기록(일별 또는 캠페인별)을 쓴다
    (raw.naverAdDetail || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.adDet.saDays[d] = 1;
      out.adDet.sa.push({ d: d, camp: String(e.camp || ''), group: String(e.group || ''), ad: String(e.ad || ''), type: String(e.type || ''), cost: num(e.cost), rev: num(e.rev), clicks: num(e.clicks), imp: num(e.imp), conv: num(e.conv) });
    });
    out.ads.sa.forEach(function (e) {
      if (out.adDet.saDays[e.d]) return;
      out.adDet.sa.push({ d: e.d, camp: e.campaign, group: '', ad: '', type: '', cost: e.cost, rev: e.rev, clicks: e.clicks, imp: e.imp, conv: e.conv, old: 1 });
    });
    (raw.coupAdDetail || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.adDet.coupDays[d] = 1;
      out.adDet.coupang.push({ d: d, camp: String(e.camp || ''), group: String(e.group || ''), prod: String(e.prod || ''), convProd: String(e.convProd || ''), cost: num(e.cost), rev: num(e.rev), clicks: num(e.clicks), imp: num(e.imp), conv: num(e.orders), qty: num(e.qty) });
    });
    (raw.coupAd || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d || out.adDet.coupDays[d]) return;
      out.adDet.coupang.push({ d: d, camp: String(e.campaign || ''), group: String(e.group || ''), prod: String(e.prod || ''), convProd: String(e.conv_prod || ''), cost: num(e.cost), rev: num(e.rev), clicks: num(e.clicks), imp: num(e.imp), conv: num(e.orders !== undefined ? e.orders : e.conv), qty: num(e.qty), old: 1 });
    });
    (raw.naverAdCreative || []).forEach(function (e) { if (e && e.ad) out.adDet.creatives[String(e.ad)] = { mall: String(e.mall || ''), name: String(e.name || ''), status: String(e.status || '') }; });

    (raw.naverOrder || []).forEach(function (e) {
      var d = normDate(e && e.d); if (!d) return;
      out.orders.push({ d: d, prodId: String(e.prodId || ''), name: String(e.name || ''), opt: String(e.opt || ''), qty: num(e.qty), st: String(e.st || ''), claim: String(e.claim || '') });
    });
    out.skuMap = (raw.skuMap || []).filter(function (r) { return r && r.k; });
    out.costVer = costPick(raw.skuCost);
    out.promos = promoList(raw.promo);
    out.itemInfo = itemInfo(raw.itemInfo);
    out.supply = supplyList(raw.supply);

    // 조회 가능한 범위: 채널별 첫 날짜와 마지막 날짜
    function span(rows) {
      var a = '', b = '';
      rows.forEach(function (e) { if (!a || e.d < a) a = e.d; if (e.d > b) b = e.d; });
      return { first: a, last: b };
    }
    out.span = { naver: span(out.naver), coupang: span(out.coupang), other: span(out.other) };
    var firsts = [out.span.naver.first, out.span.coupang.first, out.span.other.first].filter(Boolean).sort();
    var lasts = [out.span.naver.last, out.span.coupang.last].filter(Boolean).sort();
    out.first = firsts[0] || '';
    out.last = lasts.length ? lasts[lasts.length - 1] : '';
    return out;
  }

  /* ───────── 기간 ───────── */
  function prevPeriod(from, to) { // 바로 앞 같은 길이
    var len = dayDiff(from, to) + 1;
    return { from: addDays(from, -len), to: addDays(from, -1) };
  }
  function lastYear(from, to) { // 작년 같은 기간
    function back(ds) { var d = toDate(ds); d.setFullYear(d.getFullYear() - 1); return fmtDate(d); }
    return { from: back(from), to: back(to) };
  }
  /* 기간 ◀ ▶: 달 단위로 잡힌 기간(1일 시작 + 말일 끝, 또는 1일 ~ 기준일 같은 달)은 달 단위로, 아니면 같은 일수만큼 옮긴다
   * dir = -1(이전) / 1(다음), last = 데이터 기준일(이 뒤로는 못 감), first = 첫 데이터일. 더 갈 수 없으면 null
   */
  function shiftRange(from, to, dir, first, last) {
    function mEnd(ds) { var a = toDate(ds); return fmtDate(new Date(a.getFullYear(), a.getMonth() + 1, 0)); }
    function mAdd(ds, n) { var a = toDate(ds); return fmtDate(new Date(a.getFullYear(), a.getMonth() + n, 1)); }
    var r, monthly = from.slice(8) === '01' && (to === mEnd(to) || (to === last && to.slice(0, 7) === from.slice(0, 7)));
    if (monthly) {
      var n = to.slice(0, 7) === from.slice(0, 7) ? 1 : (+to.slice(0, 4) - +from.slice(0, 4)) * 12 + (+to.slice(5, 7) - +from.slice(5, 7)) + 1;
      var nf = mAdd(from, dir * n); r = { from: nf, to: mEnd(mAdd(nf, n - 1)) };
    } else {
      var len = dayDiff(from, to) + 1; r = { from: addDays(from, dir * len), to: addDays(to, dir * len) };
    }
    if (last && r.from > last) return null;
    if (first && r.to < first) return null;
    if (last && r.to > last) r.to = last;
    if (first && r.from < first) r.from = first;
    return r;
  }
  function preset(key, anchor, first) {
    var a = toDate(anchor);
    if (key === '1' || key === '7' || key === '30' || key === '90' || key === '180' || key === '365') return { from: addDays(anchor, -(+key - 1)), to: anchor };
    if (key === 'thisMonth') return { from: fmtDate(new Date(a.getFullYear(), a.getMonth(), 1)), to: anchor };
    if (key === 'lastMonth') return { from: fmtDate(new Date(a.getFullYear(), a.getMonth() - 1, 1)), to: fmtDate(new Date(a.getFullYear(), a.getMonth(), 0)) };
    if (key === 'thisYear') return { from: a.getFullYear() + '-01-01', to: anchor };
    if (key === 'all') return { from: first || anchor, to: anchor };
    return null;
  }

  /* ───────── 요약 ───────── */
  function sum(rows, from, to, field) {
    var s = 0;
    for (var i = 0; i < rows.length; i++) { var e = rows[i]; if (e.d >= from && e.d <= to) s += e[field] || 0; }
    return s;
  }
  /* 이번 달 실적 (홈 맨 위 가로 막대, 2026-11-27 예영: 편의점 POS처럼 당월누계/전일/당일, 목표 = 지난달)
   * 기준 = 데이터 기준일(base). 당월누계 목표 = 지난달 실매출 전체, 하루 목표 = 지난달 하루 평균
   * pace = 이번 달 지난 날 ÷ 이번 달 전체 날 (오늘까지 목표 진도), forecast = 지금 속도로 월말까지 간 값
   */
  function monthPace(data, base) {
    base = base || data.last; if (!base) return null;
    var y = +base.slice(0, 4), m = +base.slice(5, 7), dd = +base.slice(8, 10);
    function ymd(Y, M, D) { return Y + '-' + ('0' + M).slice(-2) + '-' + ('0' + D).slice(-2); }
    function dim(Y, M) { return new Date(Y, M, 0).getDate(); }
    var py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1, pDays = dim(py, pm), days = dim(y, m);
    var mFrom = ymd(y, m, 1), pFrom = ymd(py, pm, 1), pTo = ymd(py, pm, pDays), yday = addDays(base, -1);
    function part(f, t) { var s = summary(data, f, t); return { total: s.total, naver: s.naverNet, coupang: s.coupang, other: s.other }; }
    var prev = part(pFrom, pTo), dayGoal = prev.total / pDays;
    function row(cur, goal) { return { cur: cur, goal: goal, pct: goal > 0 ? cur.total / goal : null }; }
    var mtd = part(mFrom, base);
    // 올해 누계(1.1 ~ 기준일) vs 작년 같은 기간, 작년 연간 합계
    var ly = y - 1, lyTo = ymd(ly, m, Math.min(dd, dim(ly, m))), ytd = part(ymd(y, 1, 1), base), lyYtd = part(ymd(ly, 1, 1), lyTo), lyAll = part(ymd(ly, 1, 1), ymd(ly, 12, 31));
    var doy = (Date.UTC(y, m - 1, dd) - Date.UTC(y, 0, 1)) / 86400000 + 1, ydays = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
    return {
      year: y, lastYear: ly, lyTo: lyTo, ytd: row(ytd, lyYtd.total), lyAll: row(ytd, lyAll.total), lyAllTotal: lyAll.total, lyYtdTotal: lyYtd.total, yearPace: doy / ydays,
      base: base, month: ymd(y, m, 1).slice(0, 7), prevMonth: pFrom.slice(0, 7), prev: prev, days: days, elapsed: dd, pace: dd / days,
      mtd: row(mtd, prev.total), yday: Object.assign(row(part(yday, yday), dayGoal), { d: yday }), today: Object.assign(row(part(base, base), dayGoal), { d: base }),
      forecast: mtd.total / dd * days, forecastPct: prev.total > 0 ? (mtd.total / dd * days) / prev.total : null
    };
  }
  function summary(data, from, to) {
    var r = {};
    r.naverNet = sum(data.naver, from, to, 'net');
    r.naverGross = sum(data.naver, from, to, 'gross');
    r.naverRefund = sum(data.naver, from, to, 'refund');
    r.naverOrders = sum(data.naver, from, to, 'orders');
    r.naverVisits = sum(data.naver, from, to, 'visits');
    r.coupang = sum(data.coupang, from, to, 'amount');
    r.other = sum(data.other, from, to, 'amount');
    r.total = r.naverNet + r.coupang + r.other;
    r.adSa = sum(data.ads.sa, from, to, 'cost');
    r.adMeta = sum(data.ads.meta, from, to, 'cost');
    r.adBoost = sum(data.ads.boost, from, to, 'cost');
    r.adStore = r.adSa + r.adMeta + r.adBoost;
    r.storeRoas = r.adStore > 0 ? r.naverNet / r.adStore : null;
    var mc = sum(data.ads.meta, from, to, 'clicks'), mi = sum(data.ads.meta, from, to, 'imp');
    r.metaCtr = mi > 0 ? mc / mi : null;
    r.coupAdCost = sum(data.ads.coupang, from, to, 'cost');
    r.coupAdRev = sum(data.ads.coupang, from, to, 'rev');
    r.coupAdRoas = r.coupAdCost > 0 ? r.coupAdRev / r.coupAdCost : null;
    return r;
  }
  // 증감: 이전 값이 0이면 비율을 계산하지 않는다(null)
  function delta(cur, prev) {
    return { diff: cur - prev, pct: prev ? (cur - prev) / Math.abs(prev) : null };
  }

  // 날짜별 실매출과 스토어 광고비
  function daily(data, from, to) {
    var m = {};
    function slot(d) { return m[d] || (m[d] = { d: d, naver: 0, coupang: 0, other: 0, sales: 0, ad: 0 }); }
    data.naver.forEach(function (e) { if (inRange(e.d, from, to)) slot(e.d).naver += e.net; });
    data.coupang.forEach(function (e) { if (inRange(e.d, from, to)) slot(e.d).coupang += e.amount; });
    data.other.forEach(function (e) { if (inRange(e.d, from, to)) slot(e.d).other += e.amount; });
    ['sa', 'meta', 'boost'].forEach(function (k) { data.ads[k].forEach(function (e) { if (inRange(e.d, from, to)) slot(e.d).ad += e.cost; }); });
    var out = [];
    for (var d = from; d <= to; d = addDays(d, 1)) {
      var o = slot(d); o.sales = o.naver + o.coupang + o.other; out.push(o);
    }
    return out;
  }
  // 기간이 길면 주 또는 월 단위로 묶는다
  function bucket(series, unit) {
    if (unit === 'day') return series.map(function (o) { return { key: o.d, label: o.d.slice(5).replace('-', '.'), sales: o.sales, ad: o.ad }; });
    var m = {}, order = [];
    series.forEach(function (o) {
      var key;
      if (unit === 'month') key = o.d.slice(0, 7);
      else { var dt = toDate(o.d); var dow = (dt.getDay() + 6) % 7; key = addDays(o.d, -dow); } // 월요일 시작
      if (!m[key]) { m[key] = { key: key, label: unit === 'month' ? key.slice(2).replace('-', '.') : key.slice(5).replace('-', '.') + ' 주', sales: 0, ad: 0 }; order.push(key); }
      m[key].sales += o.sales; m[key].ad += o.ad;
    });
    return order.map(function (k) { return m[k]; });
  }
  function autoUnit(from, to) { var n = dayDiff(from, to) + 1; return n <= 62 ? 'day' : (n <= 370 ? 'week' : 'month'); }

  /* ───────── 매출 메뉴: 날짜별 상세 ─────────
   * 한 날짜에 필요한 숫자를 모두 담은 줄을 만들고, 주/월로 묶을 때는 숫자 칸을 그대로 더한다.
   */
  var FULL_FIELDS = ['nNet', 'nGross', 'nRefund', 'nOrders', 'nVisits', 'coup', 'coupQty', 'other', 'otherQty', 'adStore', 'coupAdCost', 'coupAdRev', 'total'];
  function dailyFull(data, from, to) {
    var m = {};
    function slot(d) {
      if (!m[d]) { m[d] = { d: d }; FULL_FIELDS.forEach(function (f) { m[d][f] = 0; }); }
      return m[d];
    }
    data.naver.forEach(function (e) { if (!inRange(e.d, from, to)) return; var o = slot(e.d); o.nNet += e.net; o.nGross += e.gross; o.nRefund += e.refund; o.nOrders += e.orders; o.nVisits += e.visits; });
    data.coupang.forEach(function (e) { if (!inRange(e.d, from, to)) return; var o = slot(e.d); o.coup += e.amount; o.coupQty += e.qty; });
    data.other.forEach(function (e) { if (!inRange(e.d, from, to)) return; var o = slot(e.d); o.other += e.amount; o.otherQty += e.qty; });
    ['sa', 'meta', 'boost'].forEach(function (k) { data.ads[k].forEach(function (e) { if (inRange(e.d, from, to)) slot(e.d).adStore += e.cost; }); });
    data.ads.coupang.forEach(function (e) { if (!inRange(e.d, from, to)) return; var o = slot(e.d); o.coupAdCost += e.cost; o.coupAdRev += e.rev; });
    var out = [];
    for (var d = from; d <= to; d = addDays(d, 1)) { var o = slot(d); o.total = o.nNet + o.coup + o.other; out.push(o); }
    return out;
  }
  function bucketFull(rows, unit) {
    var m = {}, order = [];
    rows.forEach(function (o) {
      var key, label;
      if (unit === 'month') { key = o.d.slice(0, 7); label = key.replace('-', '.'); }
      else if (unit === 'week') { var dt = toDate(o.d); key = addDays(o.d, -((dt.getDay() + 6) % 7)); label = key.slice(5).replace('-', '.') + ' 주'; }
      else { key = o.d; label = o.d.slice(5).replace('-', '.'); }
      if (!m[key]) { m[key] = { key: key, label: label, from: o.d, to: o.d }; FULL_FIELDS.forEach(function (f) { m[key][f] = 0; }); order.push(key); }
      var b = m[key]; b.to = o.d;
      FULL_FIELDS.forEach(function (f) { b[f] += o[f]; });
    });
    return order.map(function (k) { return m[k]; });
  }
  function totalFull(rows) {
    var t = {}; FULL_FIELDS.forEach(function (f) { t[f] = 0; });
    rows.forEach(function (o) { FULL_FIELDS.forEach(function (f) { t[f] += o[f]; }); });
    return t;
  }
  // 쿠팡로켓 상위 품목
  function coupangTop(data, from, to) {
    var m = {};
    data.coupang.forEach(function (e) {
      if (!inRange(e.d, from, to)) return;
      var k = e.skuNo || e.sku; var o = m[k] || (m[k] = { skuNo: e.skuNo, name: e.sku, qty: 0, amount: 0 });
      o.qty += e.qty; o.amount += e.amount; if (e.sku) o.name = e.sku;
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.amount - a.amount; });
  }
  // 기타마켓: 마켓별 합계와 주문 목록
  function otherByMarket(data, from, to) {
    var m = {};
    data.other.forEach(function (e) {
      if (!inRange(e.d, from, to)) return;
      var k = e.market || '(마켓 미기재)'; var o = m[k] || (m[k] = { market: k, qty: 0, amount: 0, count: 0 });
      o.qty += e.qty; o.amount += e.amount; o.count += 1;
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.amount - a.amount; });
  }
  function otherRows(data, from, to) {
    return data.other.filter(function (e) { return inRange(e.d, from, to); }).sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : 0; });
  }

  /* ───────── 광고 메뉴 ─────────
   * 비율(CTR, CPC, ROAS)은 날짜별 값을 더하지 않고, 합계끼리 나눠서 구한다.
   */
  var AD_FIELDS = ['saCost', 'saRev', 'saClicks', 'saImp', 'saConv', 'metaCost', 'metaClicks', 'metaImp', 'metaReach',
    'boostCost', 'boostClicks', 'boostImp', 'boostConv', 'coupCost', 'coupRev', 'coupClicks', 'coupImp', 'coupConv', 'nNet', 'store'];
  function adsDaily(data, from, to) {
    var m = {};
    function slot(d) {
      if (!m[d]) { m[d] = { d: d }; AD_FIELDS.forEach(function (f) { m[d][f] = 0; }); }
      return m[d];
    }
    data.ads.sa.forEach(function (e) { if (!inRange(e.d, from, to)) return; var o = slot(e.d); o.saCost += e.cost; o.saRev += e.rev; o.saClicks += e.clicks; o.saImp += e.imp; o.saConv += e.conv; });
    data.ads.meta.forEach(function (e) { if (!inRange(e.d, from, to)) return; var o = slot(e.d); o.metaCost += e.cost; o.metaClicks += e.clicks; o.metaImp += e.imp; o.metaReach += e.reach; });
    data.ads.boost.forEach(function (e) { if (!inRange(e.d, from, to)) return; var o = slot(e.d); o.boostCost += e.cost; o.boostClicks += e.clicks; o.boostImp += e.imp; o.boostConv += e.conv; });
    data.ads.coupang.forEach(function (e) { if (!inRange(e.d, from, to)) return; var o = slot(e.d); o.coupCost += e.cost; o.coupRev += e.rev; o.coupClicks += e.clicks; o.coupImp += e.imp; o.coupConv += e.conv; });
    data.naver.forEach(function (e) { if (inRange(e.d, from, to)) slot(e.d).nNet += e.net; });
    var out = [];
    for (var d = from; d <= to; d = addDays(d, 1)) { var o = slot(d); o.store = o.saCost + o.metaCost + o.boostCost; out.push(o); }
    return out;
  }
  function bucketBy(rows, unit, fields) {
    var m = {}, order = [];
    rows.forEach(function (o) {
      var key, label;
      if (unit === 'month') { key = o.d.slice(0, 7); label = key.replace('-', '.'); }
      else if (unit === 'week') { var dt = toDate(o.d); key = addDays(o.d, -((dt.getDay() + 6) % 7)); label = key.slice(5).replace('-', '.') + ' 주'; }
      else { key = o.d; label = o.d.slice(5).replace('-', '.'); }
      if (!m[key]) { m[key] = { key: key, label: label, from: o.d, to: o.d }; fields.forEach(function (f) { m[key][f] = 0; }); order.push(key); }
      var b = m[key]; b.to = o.d;
      fields.forEach(function (f) { b[f] += o[f]; });
    });
    return order.map(function (k) { return m[k]; });
  }
  function totalBy(rows, fields) {
    var t = {}; fields.forEach(function (f) { t[f] = 0; });
    rows.forEach(function (o) { fields.forEach(function (f) { t[f] += o[f]; }); });
    return t;
  }
  function adsBucket(rows, unit) { return bucketBy(rows, unit, AD_FIELDS); }
  function adsTotal(rows) { return totalBy(rows, AD_FIELDS); }
  function ratio(a, b) { return b > 0 ? a / b : null; }
  // 매체 안에서 캠페인(메타는 광고 세트)별로 나눠 보기
  function adsBreakdown(data, medium, from, to) {
    var src = medium === 'sa' ? data.ads.sa : medium === 'meta' ? data.adDet.meta : medium === 'coupang' ? data.ads.coupang : [];
    var m = {};
    src.forEach(function (e) {
      if (!inRange(e.d, from, to)) return;
      var k = (medium === 'meta' ? e.set : e.campaign) || '(구분 없음)';
      var o = m[k] || (m[k] = { name: k, cost: 0, rev: 0, clicks: 0, imp: 0, conv: 0 });
      o.cost += e.cost; o.rev += e.rev || 0; o.clicks += e.clicks; o.imp += e.imp; o.conv += e.conv || 0;
    });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.cost - a.cost; });
  }

  /* ───────── 메타 소재 효율 ─────────
   * 링크 CTR = 링크 클릭 ÷ 노출 (링크 클릭을 아는 줄만). 꼬리표 (예영 확인 2026-11-23):
   *  돈 먹는 중 = 광고비 비중이 평균(1 ÷ 소재 수)보다 큰데 링크 CTR이 전체 평균의 70% 미만
   *  잘함 = 링크 CTR이 전체 평균의 1.3배 초과
   *  지침 = 조회 끝날 기준 최근 7일 링크 CTR이 그 전 7일보다 30% 넘게 떨어짐 + 최근 7일 빈도 2 이상(빈도를 모르면 CTR만으로)
   *  노출이 적은 소재(META_MIN_IMP 미만)는 꼬리표를 붙이지 않는다
   */
  /* 기준값 (관리 > 기준값 설정에서 바꿀 수 있음. 저장은 uiConfig 'settings', 화면이 setOpts로 넣는다) */
  var OPT_DEFAULT = { saGood: 1.3, saMinClicks: 30, saDrop: 30, metaHog: 70, metaGood: 1.3, metaTiredDrop: 30, metaFreq: 2, metaMinImp: 1000, bulkQty: 30, mainShare: 80, planGrowth: 10, planWarn: 1.5, backupDays: 7, pfNaverFee: 0, pfOtherFee: 0, pfShip: 0 };
  var OPT = {};
  function setOpts(o) { OPT = {}; Object.keys(OPT_DEFAULT).forEach(function (k) { var v = o && o[k] !== undefined && o[k] !== null && o[k] !== '' ? Number(o[k]) : NaN; OPT[k] = isFinite(v) ? v : OPT_DEFAULT[k]; }); return OPT; }
  function opt() { return OPT; }
  setOpts(null);
  function metaKey(e) { return e.adId || (e.ad ? 'N:' + e.set + '|' + e.ad : e.set ? 'S:' + e.set : 'X:'); }
  // basis 'link' = 링크 클릭을 아는 줄만, 'all' = 링크 클릭 기록이 전혀 없는 기간이라 전체 클릭으로 대신
  function metaAgg(rows, basis) {
    var t = { cost: 0, imp: 0, reach: 0, clicks: 0, link: 0, linkImp: 0, lpv: 0, days: {}, basis: basis || 'link' };
    rows.forEach(function (e) { t.cost += e.cost; t.imp += e.imp; t.reach += e.reach; t.clicks += e.clicks; t.lpv += e.lpv || 0; if (t.basis === 'all') { t.link += e.clicks; t.linkImp += e.imp; } else if (e.link !== null) { t.link += e.link; t.linkImp += e.imp; } if (e.cost > 0) t.days[e.d] = 1; });
    t.ctr = t.linkImp > 0 ? t.link / t.linkImp : null; t.cpc = t.link > 0 ? t.cost / t.link : null; t.cpm = t.imp > 0 ? t.cost / t.imp * 1000 : null; t.nDays = Object.keys(t.days).length; delete t.days;
    return t;
  }
  function metaAds(data, from, to) {
    var rows = data.adDet.meta.filter(function (e) { return inRange(e.d, from, to); }), by = {};
    rows.forEach(function (e) {
      var k = metaKey(e), o = by[k] || (by[k] = { key: k, adId: e.adId, ad: e.ad, set: e.set, camp: e.camp, rows: [], first: e.d, last: e.d });
      if (e.ad) o.ad = e.ad; if (e.set) o.set = e.set; if (e.camp) o.camp = e.camp;
      o.rows.push(e); if (e.d < o.first) o.first = e.d; if (e.d > o.last) o.last = e.d;
    });
    var basis = rows.some(function (e) { return e.link !== null && e.imp > 0; }) ? 'link' : 'all';
    var tot = metaAgg(rows, basis), list = Object.keys(by).map(function (k) { var o = by[k], a = metaAgg(o.rows, basis); a.key = k; a.adId = o.adId; a.ad = o.ad; a.set = o.set; a.camp = o.camp; a.first = o.first; a.last = o.last; a.share = tot.cost > 0 ? a.cost / tot.cost : 0; return a; });
    var n = list.filter(function (a) { return a.cost > 0; }).length, avg = tot.ctr;
    var r7 = [addDays(to, -6), to], p7 = [addDays(to, -13), addDays(to, -7)];
    list.forEach(function (a) {
      a.tags = []; a.f7 = a.adId && data.adDet.metaF7[a.adId] ? data.adDet.metaF7[a.adId] : null;
      if (a.key.charAt(0) === 'X' || a.ctr === null || avg === null || a.linkImp < OPT.metaMinImp) return;
      if (n > 1 && a.share > 1 / n && a.ctr < avg * OPT.metaHog / 100) a.tags.push('hog');
      if (a.ctr > avg * OPT.metaGood) a.tags.push('good');
      var src = data.adDet.meta.filter(function (e) { return metaKey(e) === a.key; });
      var rc = metaAgg(src.filter(function (e) { return inRange(e.d, r7[0], r7[1]); }), basis), pc = metaAgg(src.filter(function (e) { return inRange(e.d, p7[0], p7[1]); }), basis);
      a.ctr7 = rc.ctr; a.ctrP7 = pc.ctr;
      if (rc.linkImp >= 500 && pc.linkImp >= 500 && rc.ctr !== null && pc.ctr > 0 && rc.ctr < pc.ctr * (1 - OPT.metaTiredDrop / 100) && (!a.f7 || a.f7.freq >= OPT.metaFreq)) a.tags.push('tired');
    });
    list.sort(function (a, b) { return b.cost - a.cost || b.imp - a.imp; });
    var days = {}, det = {};
    rows.forEach(function (e) { if (e.cost > 0 || e.imp > 0) { days[e.d] = 1; if (!e.old && e.ad) det[e.d] = 1; } });
    return { tot: tot, list: list, avgCtr: avg, basis: basis, nDays: Object.keys(days).length, nDetail: Object.keys(det).length, noLinkCost: rows.filter(function (e) { return e.link === null; }).reduce(function (s, e) { return s + e.cost; }, 0) };
  }
  function metaDaily(data, key, from, to, basis) { // key 없으면 전체. 날짜별 광고비, 노출, 링크 클릭, 링크 CTR
    var m = {};
    data.adDet.meta.forEach(function (e) { if (!inRange(e.d, from, to) || (key && metaKey(e) !== key)) return; (m[e.d] = m[e.d] || []).push(e); });
    return Object.keys(m).sort().map(function (d) { var a = metaAgg(m[d], basis); a.d = d; return a; });
  }
  function metaTraffic(data, from, to) { // 같은 기간 인스타그램, 페이스북에서 스토어로 온 방문 (광고 아닌 유입도 섞임)
    var t = { visits: 0, orders: 0, rev: 0, days: {} }, re = /(instagram|facebook|fb\.com|fb\.me)/i;
    data.traffic.forEach(function (e) { if (!inRange(e.d, from, to)) return; t.days[e.d] = 1; if (!re.test(e.p2 + ' ' + e.p3)) return; t.visits += e.visits; t.orders += e.orders; t.rev += e.rev; });
    t.has = Object.keys(t.days).length > 0; delete t.days; return t;
  }

  /* ───────── 옵션 → SKU (v5.38과 같은 규칙) ───────── */
  function skuNorm(v) {
    v = String(v || '').replace(/\s+/g, '');
    v = v.replace(/^(학산키즈워크북:|학산키즈:)/, '');
    v = v.replace(/^노래하는스티커북-/, '');
    return v;
  }
  function skuParseOpt(opt) {
    var out = []; opt = String(opt || ''); if (!opt) return out;
    opt.split(' / ').forEach(function (part) {
      var i = part.indexOf(': '), lab = i >= 0 ? part.slice(0, i) : '', val = i >= 0 ? part.slice(i + 2) : part;
      var vals = lab.indexOf('3종 세트') >= 0 ? val.split('+') : [val];
      vals.forEach(function (x) { var n = skuNorm(x); if (n && n !== '선택안함') out.push(n); });
    });
    return out;
  }
  function skuKeys(e) {
    var vals = skuParseOpt(e.opt);
    return vals.length ? vals.map(function (v) { return e.prodId + '|' + v; }) : [e.prodId + '|(없음)'];
  }
  function skuIndex(skuMap) {
    var idx = {}, names = {};
    (skuMap || []).forEach(function (r) {
      idx[r.k] = r;
      (r.codes || []).forEach(function (c, i) { if (r.names && r.names[i] && !names[c.c]) names[c.c] = r.names[i]; });
    });
    return { idx: idx, names: names };
  }
  // SKU별 주문 수량, 취소/반품 수량 (주문일 기준, 미결제 취소 제외)
  function skuAggregate(data, from, to) {
    var ix = skuIndex(data.skuMap), m = {};
    data.orders.forEach(function (e) {
      if (e.st === '미결제취소' || e.d < from || e.d > to) return;
      var cancel = (e.st === '취소' || e.st === '반품');
      var keys = skuKeys(e);
      keys.forEach(function (k) {
        var r = ix.idx[k], items;
        // 매핑표에 없는 옵션은 하나로 뭉치지 않고 옵션마다 따로: 판매 상품명 + 옵션으로 보여 준다 (매핑 필요 표시)
        if (!r) { var ov = k.slice(k.indexOf('|') + 1), ot = ov === '(없음)' ? '' : keys.length === 1 && e.opt ? String(e.opt) : ov; items = [{ c: '(매핑 없음)|' + k, q: 1, nm: '⚠️ ' + (e.name || e.prodId) + (ot ? ' / ' + ot : '') + ' (매핑 필요)' }]; }
        else if (!r.codes || !r.codes.length) items = [{ c: '(종류 미상)', q: 1, nm: (r.pname || '') + ' (종류 미상)' }];
        else items = r.codes.map(function (c) { return { c: c.c, q: c.q || 1, nm: ix.names[c.c] || '' }; });
        items.forEach(function (x) {
          var o = m[x.c] || (m[x.c] = { code: x.c, name: x.nm, qty: 0, cancel: 0 });
          if (!o.name && x.nm) o.name = x.nm;
          o.qty += x.q * e.qty; if (cancel) o.cancel += x.q * e.qty;
        });
      });
    });
    return Object.keys(m).map(function (k) { var o = m[k]; o.net = o.qty - o.cancel; return o; })
      .sort(function (a, b) { return b.net - a.net; });
  }
  /* ───────── 원가 (SKU 1개당, 부가세 포함 금액으로 저장) ───────── */
  // 원가표는 올릴 때마다 새 판(ver)으로 쌓인다. 가장 최근 판을 쓴다.
  function costPick(list) {
    var best = null;
    (list || []).forEach(function (v) { if (v && Array.isArray(v.rows) && (!best || String(v.ver) > String(best.ver))) best = v; });
    return best;
  }
  function costIndex(ver) {
    var ix = {};
    if (!ver) return ix;
    ver.rows.forEach(function (r) { var c = num(r.cost); if (!r.c || !(c > 0)) return; (ix[r.c] = ix[r.c] || []).push({ from: r.from || '', cost: c }); });
    Object.keys(ix).forEach(function (k) { ix[k].sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; }); });
    return ix;
  }
  // 그 날짜에 적용되는 원가. 없으면 null (0원으로 치지 않는다)
  function costAt(ix, code, d) {
    var a = ix[code], v = null; if (!a) return null;
    a.forEach(function (e) { if (!e.from || e.from <= d) v = e.cost; });
    return v;
  }
  // 새로 올린 원가표를 이전 판 위에 합친다: 같은 (코드, 적용 시작일)은 새 값으로, 새 표에 없는 줄은 그대로 둔다
  function costMerge(prev, rows) {
    var m = {}, order = [], st = { added: 0, changed: 0, same: 0, kept: 0 };
    ((prev && prev.rows) || []).forEach(function (r) { var k = r.c + '|' + (r.from || ''); if (!m[k]) order.push(k); m[k] = { c: r.c, name: r.name || '', cost: num(r.cost), from: r.from || '', note: r.note || '' }; });
    var touched = {};
    rows.forEach(function (r) {
      var k = r.c + '|' + (r.from || ''); touched[k] = 1;
      var cost = r.cost > 0 ? r.cost : (m[k] ? m[k].cost : 0); // 원가 빈 줄(이름만)은 이전 원가를 지우지 않는다
      if (!m[k]) { order.push(k); st.added++; }
      else if (m[k].cost !== cost || (r.name && m[k].name !== r.name)) st.changed++; else st.same++;
      m[k] = { c: r.c, name: r.name || (m[k] && m[k].name) || '', cost: cost, from: r.from || '', note: r.note || (m[k] && m[k].note) || '' };
    });
    order.forEach(function (k) { if (!touched[k]) st.kept++; });
    return { rows: order.map(function (k) { return m[k]; }), stat: st };
  }
  // 네이버 상품별 성과 + SKU 풀이 + 원가
  //  - 수량, 순매출: 상품성과 파일(결제일 기준)
  //  - SKU 수량, 원가: 주문조회 파일(주문일 기준, 미결제취소/취소/반품 제외) × 매핑표 × 원가표
  //  - 마진 = 순매출 - 원가. 원가가 하나라도 빠진 상품은 마진을 계산하지 않는다(null)
  function products(data, from, to) {
    var ix = skuIndex(data.skuMap), cx = costIndex(data.costVer), P = {}, K = {}, unalloc = 0;
    function prod(id) { return P[id] || (P[id] = { prodId: id, name: '', nameD: '', qty: 0, net: 0, oqty: 0, cost: 0, noCost: 0, skus: {} }); }
    data.naverProd.forEach(function (e) {
      if (!inRange(e.d, from, to)) return;
      var o = prod(e.prodId); o.qty += e.qty; o.net += e.net;
      if (e.name && e.d >= o.nameD) { o.name = e.name; o.nameD = e.d; }
    });
    data.orders.forEach(function (e) {
      if (e.st === '미결제취소' || !inRange(e.d, from, to)) return;
      var cancel = (e.st === '취소' || e.st === '반품');
      var o = prod(e.prodId); if (!o.name) o.name = e.name;
      skuKeys(e).forEach(function (k) {
        var r = ix.idx[k], items;
        if (!r) items = [{ c: '(매핑 없음)', q: 1, nm: '매핑표에 없는 옵션' }];
        else if (!r.codes || !r.codes.length) items = [{ c: '(종류 미상)', q: 1, nm: (r.pname || '') + ' (종류 미상)' }];
        else items = r.codes.map(function (c) { return { c: c.c, q: c.q || 1, nm: ix.names[c.c] || '' }; });
        items.forEach(function (x) {
          var q = x.q * e.qty;
          var g = K[x.c] || (K[x.c] = { code: x.c, name: x.nm, qty: 0, cancel: 0, cost: 0, noCost: 0, unit: null, rev: 0, est: false });
          var s = o.skus[x.c] || (o.skus[x.c] = { code: x.c, name: x.nm, qty: 0, cost: 0, noCost: 0, unit: null });
          if (!g.name && x.nm) g.name = x.nm;
          if (cancel) { g.cancel += q; return; }
          var c = costAt(cx, x.c, e.d);
          g.qty += q; s.qty += q; o.oqty += q;
          if (c === null) { g.noCost += q; s.noCost += q; o.noCost += q; }
          else { g.cost += c * q; s.cost += c * q; o.cost += c * q; g.unit = c; s.unit = c; }
        });
      });
    });
    var prods = Object.keys(P).map(function (k) {
      var o = P[k];
      o.skuList = Object.keys(o.skus).map(function (c) { return o.skus[c]; }).sort(function (a, b) { return b.qty - a.qty; });
      o.margin = (o.oqty > 0 && o.noCost === 0) ? o.net - o.cost : null;
      // SKU별 매출: 상품 순매출을 그 상품의 SKU 수량 비율로 나눈다.
      // SKU가 하나뿐인 상품은 그대로 정확하고, 여러 SKU가 섞인 상품(세트, 추가구성)은 추정(est)이다.
      if (o.oqty > 0) o.skuList.forEach(function (s) { s.rev = o.net * s.qty / o.oqty; K[s.code].rev += s.rev; if (o.skuList.length > 1) K[s.code].est = true; });
      else unalloc += o.net;
      return o;
    }).filter(function (o) { return o.qty || o.net || o.oqty; }).sort(function (a, b) { return b.net - a.net || b.qty - a.qty; });
    var skus = Object.keys(K).map(function (k) { return K[k]; }).sort(function (a, b) { return b.qty - a.qty || (a.code < b.code ? -1 : 1); });
    var t = { count: 0, qty: 0, net: 0, cost: 0, margin: 0, netCosted: 0, unalloc: unalloc };
    prods.forEach(function (o) {
      if (o.qty > 0) t.count++; t.qty += o.qty; t.net += o.net;
      if (o.margin !== null) { t.cost += o.cost; t.margin += o.margin; t.netCosted += o.net; }
    });
    return { prods: prods, skus: skus, total: t, noCost: skus.filter(function (s) { return s.noCost > 0 && s.code.charAt(0) !== '('; }), hasCost: !!data.costVer };
  }


  /* ───────── 카카오 선물하기 ─────────
   * 매출 = 정산기준금액(상품금액 - 판매자 할인), 날짜 = 주문일, 결제 취소/환불 완료는 뺀다. 수수료 20%(예영 확인)는 fee로만 남김
   * 품목코드: 예영이 고친 연결(kakaoMap) → 파일의 판매자상품번호 → 아래 기본 연결 → 없음
   * 'KK:' 코드 = ERP 코드가 없는 카카오 단독 묶음 (카카오 상품번호로 구분)
   */
  var KAKAO_FEE = 0.2;
  var KAKAO_MAP = { '12587759': 'SOMD-0018', '12587816': 'SOMD-0019', '13368793': 'SOMD-0026', '12340738': 'KK:12340738' };
  function kakaoMapOf(raw) { var m = {}; Object.keys(KAKAO_MAP).forEach(function (k) { m[k] = { code: KAKAO_MAP[k], src: 'base' }; }); (raw.kakaoMap || []).forEach(function (e) { if (e && e.pid) { if (e.code) m[String(e.pid)] = { code: String(e.code).trim(), src: 'user' }; else delete m[String(e.pid)]; } }); return m; }
  function kakaoOrders(raw) {
    var by = {}, M = kakaoMapOf(raw);
    (raw.kakaoOrder || []).forEach(function (e) { if (e && e.ord) by[e.ord] = e; }); // 같은 주문번호가 여러 날짜 줄에 있으면 나중 것
    return Object.keys(by).map(function (k) {
      var e = by[k], d = normDate(e.d), st = String(e.st || ''), m = M[String(e.pid)], file = String(e.code || '').trim();
      var item = m && m.src === 'user' ? m.code : file || (m ? m.code : '');
      var ok = !!d && !/취소|환불|반품/.test(st) && !e.cancel && !e.refund;
      return { d: d, ord: k, st: st, pid: String(e.pid || ''), name: String(e.name || ''), qty: num(e.qty), amt: num(e.amt), fee: Math.round(num(e.amt) * KAKAO_FEE), fileCode: file, item: item, ok: ok };
    }).filter(function (e) { return e.d; }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  }
  function isNoErp(code) { return /^(CP|KK):/.test(String(code || '')); }

  /* ───────── 품목(내부 품목코드) 기준 ─────────
   * 품목 마스터 = 원가표(이름은 원가표가 우선). 원가표가 없거나 빠진 품목은 아래 기본 목록 이름을 쓴다.
   * 'CP:' 로 시작하는 코드는 ERP 코드가 없는 쿠팡 단독 묶음 상품(쿠팡 상품번호로 구분).
   */
  var ITEM_BASE = [["154673", "톰토미 미니 스티커북"], ["154932", "톰토미 IQ가방퍼즐"], ["155052", "톰토미 빅롤 색칠 스티커(동물)"], ["155069", "톰토미 빅롤 색칠 스티커(공룡)"], ["155076", "톰토미 빅롤 색칠 스티커 (바다동물)"], ["155410", "톰토미 IQ영재퍼즐"], ["163471", "톰토미 스티커 색칠놀이"], ["163488", "톰토미 스티커 놀이북"], ["164959", "톰토미 한글 튼튼"], ["164966", "톰토미 숫자 튼튼"], ["166076", "톰토미 두들색칠북"], ["172800", "톰토미 놀면서 배우는 학습 놀이북 - 동물탐험대"], ["172817", "톰토미 놀면서 배우는 학습 놀이북 - 안전 습관 히어로"], ["SOMD-0001", "톰토미 말랑 데코 스티커"], ["SOMD-0002", "톰토미 봉제인형 30cm"], ["SOMD-0003", "톰토미 모찌쿠션"], ["SOMD-0004", "톰토미 어깨끈 가방"], ["SOMD-0005", "톰토미 조리개형 가방"], ["SOMD-0006", "톰토미 노래하는 스티커북 (공룡)"], ["SOMD-0007", "톰토미 노래하는 스티커북 (동물)"], ["SOMD-0008", "톰토미 노래하는 스티커북 (특이한 생물)"], ["SOMD-0009", "톰토미 노래하는 스티커북 (탈것)"], ["SOMD-0010", "톰토미 노래하는 스티커북 (마트)"], ["SOMD-0011", "다다 뉴 봉제인형"], ["SOMD-0012", "루나 뉴 봉제인형"], ["SOMD-0013", "톰토미 봉제 미니키링"], ["SOMD-0014", "톰토미 뉴 봉제인형"], ["SOMD-0015", "톰토미 공룡 마이크"], ["SOMD-0016", "톰토미 스티커북 5종 세트"], ["SOMD-0017", "톰토미 스틱풍선"], ["SOMD-0018", "한국을 빛낸 100명의 위인들 사운드북"], ["SOMD-0019", "한국을 빛낸 100명의 위인들 위인카드"], ["SOMD-0020", "한국을 빛낸 100명의 위인들 사운드북 + 위인카드 풀세트"], ["SOMD-0021", "톰토미 스마트 피규어"], ["SOMD-0022", "루나 스마트 피규어"], ["SOMD-0023", "다다 스마트 피규어"], ["SOMD-0024", "지니 스마트 피규어"], ["SOMD-0025", "리오 스마트 피규어"], ["SOMD-0026", "톰토미와 친구들 스마트 피규어 풀세트"], ["SOCD-0318", "톰토미 명작동화 3CD"], ["SOCD-0320", "톰토미 크리스마스 캐롤 2CD"], ["SPTE-0001", "세이펜 톰토미 에디션 (Red)"], ["SPTE-0002", "세이펜 톰토미 에디션 (Pink)"], ["SPTE-0003", "세이펜 톰토미 에디션 (Blue)"], ["EDST-85008", "톰토미 빅도미노블럭100 공룡+동물"], ["EDST-85009", "톰토미 빅도미노블럭 50 공룡"], ["EDST-85010", "톰토미 빅도미노블럭 50 동물"], ["SOCD-0321", "톰토미 인기동요 123곡 3CD"], ["SOCD-0319", "톰토미 명작동화 3CD + 말랑 데코 스티커"], ["CP:81591376", "톰토미 인기동요 123곡 + 크리스마스 캐롤 5CD 세트"], ["CP:81590433", "톰토미 인기동요 123곡 + 명작동화 6CD 세트"], ["CP:81829620", "톰토미 명작동화 + 크리스마스 캐롤 5CD 세트"]];
  // 쿠팡 상품번호 → 품목코드 (2026-11-13 예영 확인본)
  var COUP_MAP = {"19916952": "SOCD-0318", "19949679": "SOCD-0319", "52189718": "SOMD-0016", "54055219": "SOCD-0320", "54411706": "SOMD-0007", "54411911": "SOMD-0008", "54412650": "SOMD-0010", "54413097": "SOMD-0009", "54413701": "SOMD-0006", "54705393": "SOMD-0012", "54705754": "SOMD-0013", "54706311": "EDST-85010", "54707122": "SOMD-0015", "54707469": "EDST-85008", "54708214": "EDST-85009", "54709000": "SOMD-0011", "66403651": "SOMD-0018", "66540248": "SOMD-0019", "67321412": "SOMD-0020", "54707922": "SOMD-0014", "78901666": "SOCD-0321", "77099086": "SOMD-0026", "76298119": "SOMD-0021", "76296905": "SOMD-0022", "76293118": "SOMD-0023", "76297718": "SOMD-0024", "76300285": "SOMD-0025", "81591376": "CP:81591376", "81590433": "CP:81590433", "81829620": "CP:81829620"};
  // 원가가 따로 없을 때 구성품 원가를 더해 쓰는 묶음 품목
  var ITEM_PARTS = {"CP:81591376": "SOCD-0321 + SOCD-0320", "CP:81590433": "SOCD-0321 + SOCD-0318", "CP:81829620": "SOCD-0318 + SOCD-0320", "SOCD-0319": "SOCD-0318 + SOMD-0001", "KK:12340738": "SOMD-0016"}; // KK:12340738 카카오 선물하기 스티커북 5종 기획 세트 = 스티커북 5종 세트 (예영 기타마켓 상품매칭 표)
  // 세트 구성: 기본(ITEM_PARTS) + 예영이 상품 관리에서 고친 것(itemParts 채널, 빈 값이면 기본 지움). normalize에서 다시 만든다
  var PARTS = Object.assign({}, ITEM_PARTS);
  function partsMerge(raw) { var m = Object.assign({}, ITEM_PARTS); (raw.itemParts || []).forEach(function (e) { if (!e || !e.c) return; var v = String(e.parts || '').trim(); if (v) m[String(e.c)] = v; else delete m[String(e.c)]; }); return m; }
  function partsOf(code) { return PARTS[code] || ''; }

  function itemCode(c) { return String(c || '').trim(); }
  function parseParts(str) {
    return String(str || '').split('+').map(function (p) {
      var m = p.trim().match(/^(.*?)\s*\*\s*(\d+)$/); return { c: (m ? m[1] : p).trim(), q: m ? +m[2] : 1 };
    }).filter(function (x) { return x.c; });
  }
  // 품목 1개의 그 날짜 원가: 원가표 값 → 없으면 구성품 원가 합 → 그래도 없으면 null
  function itemCost(cx, code, d) {
    var c = costAt(cx, code, d); if (c !== null) return c;
    if (!PARTS[code]) return null;
    var sum = 0, ok = true;
    parseParts(PARTS[code]).forEach(function (x) { var v = costAt(cx, x.c, d); if (v === null) ok = false; else sum += v * x.q; });
    return ok ? sum : null;
  }
  function itemMaster(data) {
    var M = {}, order = [];
    function add(c, n, src) { c = itemCode(c); if (!c || c.charAt(0) === '(') return; if (!M[c]) { M[c] = { code: c, name: '', src: src }; order.push(c); } if (n && (!M[c].name || src === 'cost')) { M[c].name = n; M[c].src = src; } }
    ITEM_BASE.forEach(function (r) { add(r[0], r[1], 'base'); });
    var ix = skuIndex(data.skuMap); Object.keys(ix.names).forEach(function (c) { add(c, ix.names[c], 'map'); });
    if (data.costVer) data.costVer.rows.forEach(function (r) { add(r.c, r.name, 'cost'); });
    data.other.forEach(function (e) { if (e.code) add(e.code, isNoErp(e.code) ? e.product : '', 'other'); });
    return M;
  }
  var NONE = '(품목 미지정)';
  // 품목별 채널 실적. 매출: 네이버 = 순매출을 SKU 수량 비율로 배분, 쿠팡 = 입고 금액, 기타몰 = 매출액
  function items(data, from, to) {
    var cx = costIndex(data.costVer), master = itemMaster(data), R = {};
    function row(code) {
      var m = master[code];
      return R[code] || (R[code] = { code: code, name: m ? m.name : '', none: code === NONE, ch: { naver: z(), coupang: z(), other: z() } });
    }
    function z() { return { qty: 0, rev: 0, cost: 0, noCost: 0, est: false, n: 0 }; }
    function put(code, ch, q, rev, d, est) {
      var o = row(code).ch[ch]; o.qty += q; o.rev += rev; o.n++; if (est) o.est = true;
      if (code === NONE || !q) return;
      var c = itemCost(cx, code, d);
      if (c === null) o.noCost += q; else o.cost += c * q;
    }
    // 네이버: 상품별 순매출을 그 상품의 SKU 수량 비율로 나눈다 (products()와 같은 규칙)
    var P = products(data, from, to);
    P.prods.forEach(function (o) {
      if (!(o.oqty > 0)) { if (o.net) put(NONE, 'naver', 0, o.net, from, false); return; }
      o.skuList.forEach(function (s) {
        var none = s.code.charAt(0) === '(', r = row(none ? NONE : s.code).ch.naver, rev = o.net * s.qty / o.oqty; // 매핑 없음, 종류 미상은 품목 미지정으로
        r.qty += s.qty; r.rev += rev; r.n++; if (o.skuList.length > 1) r.est = true;
        if (none) return;
        r.cost += s.cost; r.noCost += s.noCost;
      });
    });
    data.coupang.forEach(function (e) {
      if (!inRange(e.d, from, to)) return;
      var code = COUP_MAP[e.skuNo] || NONE;
      if (code === NONE) { var o = row(NONE).ch.coupang; o.qty += e.qty; o.rev += e.amount; o.n++; return; }
      put(code, 'coupang', e.qty, e.amount, e.d, false);
    });
    data.other.forEach(function (e) {
      if (!inRange(e.d, from, to)) return;
      put(itemCode(e.code) || NONE, 'other', e.qty, e.amount, e.d, false);
    });
    return { rows: R, master: master };
  }
  // 품목 목록 순서: 기간과 상관없이 전체 기간 누적 매출(모든 채널) 순으로 고정
  function itemOrder(data) {
    var all = items(data, '0000-01-01', '9999-12-31'), tot = {};
    Object.keys(all.master).forEach(function (c) { tot[c] = 0; });
    Object.keys(all.rows).forEach(function (c) { var ch = all.rows[c].ch; tot[c] = ch.naver.rev + ch.coupang.rev + ch.other.rev; });
    return Object.keys(tot).filter(function (c) { return c !== NONE; }).sort(function (a, b) { return tot[b] - tot[a] || (a < b ? -1 : 1); });
  }
  // 고른 품목들의 날짜별(62일 넘으면 월별) 매출
  function itemSeries(data, codes, from, to, chs) {
    var byMonth = dayDiff(from, to) + 1 > 62, labels = [], pos = {}, d, k, series = {};
    for (d = from; d <= to; d = addDays(d, 1)) { k = byMonth ? d.slice(0, 7) : d; if (pos[k] === undefined) { pos[k] = labels.length; labels.push(k); } }
    codes.forEach(function (c) { series[c] = labels.map(function () { return 0; }); });
    var unit = byMonth ? 'month' : 'day';
    // 하루씩 계산하면 네이버 배분이 그날 주문 기준으로 정확해진다 (월별이면 달 단위로)
    labels.forEach(function (lab, i) {
      var f = byMonth ? (lab + '-01' < from ? from : lab + '-01') : lab;
      var t = byMonth ? (addDays(addDays(lab + '-01', 32).slice(0, 7) + '-01', -1)) : lab; if (t > to) t = to;
      var r = items(data, f, t).rows;
      codes.forEach(function (c) { if (!r[c]) return; chs.forEach(function (ch) { series[c][i] += r[c].ch[ch].rev; }); });
    });
    return { labels: labels, series: series, unit: unit };
  }

  /* ───────── 상품 보기: 고른 품목이 어디서, 언제, 얼마나 팔렸나 ─────────
   * itemTrend: 날짜 묶음(일/주/월)마다 items()를 불러 품목 × 채널의 수량, 매출 (네이버 배분 규칙이 다른 화면과 같도록)
   * itemOther: 기타몰을 몰별로
   * itemDays: 하루 단위 수량 (주문 줄 기준). 한 주문(한 줄)에 BULK_QTY개 이상이면 대량 주문으로 표시. 쿠팡로켓는 원래 묶음 납품이라 대량 표시를 하지 않는다
   */
  function trendBuckets(from, to, unit) {
    var out = [], d = from;
    while (d <= to) {
      var e;
      if (unit === 'month') e = addDays(addDays(d.slice(0, 7) + '-01', 32).slice(0, 7) + '-01', -1);
      else if (unit === 'week') { var w = new Date(d + 'T00:00:00Z').getUTCDay(); e = addDays(d, (7 - w) % 7); } // 일요일에 끊는다 (월~일)
      else e = d;
      if (e > to) e = to;
      out.push({ from: d, to: e, key: unit === 'month' ? d.slice(0, 7) : d });
      d = addDays(e, 1);
    }
    return out;
  }
  function itemTrend(data, codes, from, to, unit) {
    var B = trendBuckets(from, to, unit), rows = {};
    codes.forEach(function (c) { rows[c] = { naver: [], coupang: [], other: [] }; });
    B.forEach(function (b, i) {
      var r = items(data, b.from, b.to).rows;
      codes.forEach(function (c) { ['naver', 'coupang', 'other'].forEach(function (ch) { var x = r[c] && r[c].ch[ch]; rows[c][ch][i] = { qty: x ? x.qty : 0, rev: x ? x.rev : 0, est: !!(x && x.est && x.rev) }; }); });
    });
    return { buckets: B, rows: rows, unit: unit };
  }
  function itemOther(data, codes, from, to) {
    var want = {}, out = {}; codes.forEach(function (c) { want[c] = 1; out[c] = {}; });
    data.other.forEach(function (e) {
      if (!inRange(e.d, from, to)) return; var c = itemCode(e.code); if (!want[c]) return;
      var m = out[c][e.market || '(몰 이름 없음)'] || (out[c][e.market || '(몰 이름 없음)'] = { qty: 0, rev: 0 }); m.qty += e.qty; m.rev += e.amount;
    });
    return out;
  }
  function itemDays(data, codes, from, to) {
    var want = {}, D = {}, ix = skuIndex(data.skuMap).idx; codes.forEach(function (c) { want[c] = 1; });
    function day(d) { return D[d] || (D[d] = { d: d, qty: 0, ch: { naver: 0, coupang: 0, other: 0 }, bulk: [] }); }
    function add(d, ch, c, q, bulkOk) { if (!q) return; var o = day(d); o.qty += q; o.ch[ch] += q; if (bulkOk && q >= OPT.bulkQty) o.bulk.push({ ch: ch, code: c, qty: q }); }
    data.orders.forEach(function (e) {
      if (e.st === '미결제취소' || e.st === '취소' || e.st === '반품' || !inRange(e.d, from, to)) return;
      skuKeys(e).forEach(function (k) { var r = ix[k]; if (!r || !r.codes) return; r.codes.forEach(function (x) { if (want[x.c]) add(e.d, 'naver', x.c, (x.q || 1) * e.qty, true); }); });
    });
    data.coupang.forEach(function (e) { if (!inRange(e.d, from, to)) return; var c = COUP_MAP[e.skuNo]; if (want[c]) add(e.d, 'coupang', c, e.qty, false); });
    data.other.forEach(function (e) { if (!inRange(e.d, from, to)) return; var c = itemCode(e.code); if (want[c]) add(e.d, 'other', c, e.qty, true); });
    return Object.keys(D).map(function (k) { return D[k]; });
  }

  /* ───────── 광고 캠페인 분석: 캠페인 ▸ 광고그룹 ▸ 상품(품목코드) ─────────
   * 네이버: 소재ID → (소재 목록 파일) 몰상품 ID = 스마트스토어 상품번호 → 판매 페이지 품목(pageCodes)
   * 쿠팡: 광고 상품명(이름+옵션 글자) → 아래 규칙으로 품목코드. 2026-11-16 초안, 예영 확인 전
   */
  var COUP_AD_RULES = [
    [/위인.*(위인카드\s*세트|\+\s*위인카드)/, 'SOMD-0020'], [/위인카드/, 'SOMD-0019'], [/위인/, 'SOMD-0018'],
    [/스티커북\s*5종/, 'SOMD-0016'],
    [/스티커북.*공룡/, 'SOMD-0006'], [/스티커북.*동물/, 'SOMD-0007'], [/스티커북.*특이한\s*생물/, 'SOMD-0008'], [/스티커북.*탈것/, 'SOMD-0009'], [/스티커북.*마트/, 'SOMD-0010'],
    [/공룡\s*마이크/, 'SOMD-0015'], [/톰토미.*명작동화/, 'SOCD-0318'], [/톰토미.*크리스마스\s*캐롤/, 'SOCD-0320'], [/톰토미.*인기동요/, 'SOCD-0321'],
    [/톰토미.*도미노.*100/, 'EDST-85008'], [/톰토미.*미니\s*키링/, 'SOMD-0013'], [/루나.*봉제/, 'SOMD-0012'], [/톰토미.*봉제\s*애착인형\s*25cm/, 'SOMD-0002'], [/톰토미.*뉴\s*봉제/, 'SOMD-0014'], [/톰토미.*스마트\s*피규어/, 'SOMD-0026']
  ];
  var AD_OTHER = '(타사 상품)';
  function coupAdCode(name) {
    var s = String(name || ''); if (!s) return '';
    for (var i = 0; i < COUP_AD_RULES.length; i++) if (COUP_AD_RULES[i][0].test(s)) return COUP_AD_RULES[i][1];
    if (/뽀로로/.test(s)) return AD_OTHER; // 판매자 이름(스타원)이 붙어 있어도 톰토미 상품이 아니다
    return /톰토미|스타원/.test(s) ? NONE : AD_OTHER;
  }
  // 네이버 소재 → 상품 키: 품목코드 / 'MULTI:몰상품ID' / 'PL'(파워링크) / 'AD:소재ID'(목록에 없는 소재)
  function saAdKey(data, e, pc) {
    if (!e.ad) return '';
    if (/^nad-a001-01-/.test(e.ad) || e.type === '파워링크') return 'PL';
    var cr = data.adDet.creatives[e.ad.replace(/\(삭제\)$/, '')];
    if (!cr || !cr.mall) return 'AD:' + e.ad;
    var p = pc[cr.mall];
    return p && p.main ? p.main : 'MULTI:' + cr.mall;
  }
  function zm() { return { cost: 0, rev: 0, clicks: 0, imp: 0, conv: 0, qty: 0 }; }
  /* 네이버 SA 소재 성과 추적: 소재(nad-) 한 줄 = 조회 기간 성과 + 최근 7일 vs 그 전 7일 ROAS + 14일 ROAS 흐름 + 상태 꼬리표
   * 전환수에는 장바구니 담기 같은 간접 전환이 섞일 수 있어서 판단은 전환매출과 ROAS로 한다 (예영 2026-12-14)
   * 꼬리표: good 효자(ROAS가 평균의 saGood배 초과) / waste 돈만 씀(클릭 saMinClicks 이상인데 전환매출 0)
   *         drop 꺾이는 중(최근 7일 ROAS가 그 전 7일보다 saDrop% 넘게 하락) / few 판단 보류(클릭 saMinClicks 미만) */
  function saCreativeStats(data, from, to) {
    var pc = pageCodes(data), by = {}, tot = zm(), r7 = [addDays(to, -6), to], p7 = [addDays(to, -13), addDays(to, -7)], sp0 = addDays(to, -13);
    data.adDet.sa.forEach(function (e) {
      if (!e.ad) return;
      var id = e.ad.replace(/\(삭제\)$/, ''), inP = inRange(e.d, from, to), inW = inRange(e.d, p7[0], to);
      if (!inP && !inW) return;
      var o = by[id] || (by[id] = { id: id, item: saAdKey(data, e, pc), camp: e.camp || '', group: e.group || '', del: /삭제/.test(e.ad), m: zm(), w7: zm(), wp: zm(), day: {}, first: '', last: '' });
      if (inP) { addm(o.m, e); addm(tot, e); if (!o.first || e.d < o.first) o.first = e.d; if (e.d > o.last) o.last = e.d; if (e.camp) o.camp = e.camp; if (e.group) o.group = e.group; }
      if (inRange(e.d, r7[0], r7[1])) addm(o.w7, e);
      if (inRange(e.d, p7[0], p7[1])) addm(o.wp, e);
      if (e.d >= sp0 && e.d <= to) { var dd = o.day[e.d] || (o.day[e.d] = zm()); addm(dd, e); }
    });
    var avg = tot.cost > 0 ? tot.rev / tot.cost : null, list = [];
    Object.keys(by).forEach(function (id) {
      var o = by[id], m = o.m; if (!(m.cost > 0 || m.imp > 0)) return;
      o.cost = m.cost; o.rev = m.rev; o.clicks = m.clicks; o.imp = m.imp; o.conv = m.conv;
      o.share = tot.cost > 0 ? m.cost / tot.cost : 0;
      o.ctr = m.imp > 0 ? m.clicks / m.imp : null; o.cpc = m.clicks > 0 ? m.cost / m.clicks : null; o.roas = m.cost > 0 ? m.rev / m.cost : null;
      o.roas7 = o.w7.cost > 0 ? o.w7.rev / o.w7.cost : null; o.roasP7 = o.wp.cost > 0 ? o.wp.rev / o.wp.cost : null;
      o.d7 = o.roas7 !== null && o.roasP7 ? o.roas7 / o.roasP7 - 1 : null;
      o.spark = []; for (var d = sp0; d <= to; d = addDays(d, 1)) { var x = o.day[d]; o.spark.push(x && x.cost > 0 ? x.rev / x.cost : null); }
      o.tags = [];
      if (m.clicks < OPT.saMinClicks) o.tags.push('few');
      else {
        if (m.rev <= 0) o.tags.push('waste');
        else if (avg !== null && o.roas > avg * OPT.saGood) o.tags.push('good');
        if (o.d7 !== null && o.d7 < -OPT.saDrop / 100 && o.w7.clicks + o.wp.clicks >= OPT.saMinClicks) o.tags.push('drop');
      }
      list.push(o);
    });
    list.sort(function (a, b) { return b.cost - a.cost || b.imp - a.imp; });
    return { list: list, tot: tot, avgRoas: avg, w: { r7: r7, p7: p7 } };
  }
  // 소재 하나의 날짜별 성과 (추이 차트용)
  function saCreativeDaily(data, id, from, to) {
    var m = {};
    data.adDet.sa.forEach(function (e) { if (!e.ad || !inRange(e.d, from, to) || e.ad.replace(/\(삭제\)$/, '') !== id) return; addm(m[e.d] || (m[e.d] = zm()), e); });
    return m;
  }
  function addm(o, e) { o.cost += e.cost; o.rev += e.rev; o.clicks += e.clicks; o.imp += e.imp; o.conv += e.conv; o.qty += e.qty || 0; }
  // basis: 쿠팡에서 상품을 '광고한 상품'(ad) 기준으로 볼지 '팔린 상품'(sold) 기준으로 볼지
  function adTree(data, medium, from, to, basis) {
    var src = medium === 'coupang' ? data.adDet.coupang : data.adDet.sa, pc = medium === 'sa' ? pageCodes(data) : null;
    var C = {}, tot = zm(), names = {};
    src.forEach(function (e) {
      if (!inRange(e.d, from, to)) return;
      var cn = e.camp || '(캠페인 정보 없음)', gn = e.group || '(광고그룹 정보 없음)', ik;
      if (medium === 'coupang') { var pn = basis === 'sold' ? e.convProd : e.prod; ik = !e.prod && !e.convProd ? '' : pn ? coupAdCode(pn) : (basis === 'sold' ? '(전환 상품 정보 없음)' : ''); if (ik === NONE || ik === AD_OTHER) ik = ik + '|' + pn; names[ik] = pn; }
      else { ik = saAdKey(data, e, pc); if (ik.indexOf('AD:') === 0) names[ik] = e.ad; if (ik.indexOf('MULTI:') === 0) { var cr = data.adDet.creatives[e.ad]; names[ik] = cr ? cr.name : ''; } }
      var c = C[cn] || (C[cn] = { name: cn, m: zm(), G: {} }), g = c.G[gn] || (c.G[gn] = { name: gn, m: zm(), I: {} });
      addm(tot, e); addm(c.m, e); addm(g.m, e);
      if (ik) { var it = g.I[ik] || (g.I[ik] = { key: ik, m: zm() }); addm(it.m, e); }
    });
    function byCost(a, b) { return b.m.cost - a.m.cost || b.m.rev - a.m.rev; }
    var camps = Object.keys(C).map(function (k) {
      var c = C[k];
      c.groups = Object.keys(c.G).map(function (gk) { var g = c.G[gk]; g.items = Object.keys(g.I).map(function (ik) { return g.I[ik]; }).sort(byCost); delete g.I; return g; }).sort(byCost);
      delete c.G; return c;
    }).sort(byCost);
    return { camps: camps, total: tot, names: names, pageCodes: pc };
  }
  // 고른 줄(캠페인 / 광고그룹 / 상품)의 날짜별 광고비, 광고매출
  function adPathSeries(data, medium, from, to, basis, path) {
    var src = medium === 'coupang' ? data.adDet.coupang : data.adDet.sa, pc = medium === 'sa' ? pageCodes(data) : null, m = {}, out = [], d;
    src.forEach(function (e) {
      if (!inRange(e.d, from, to)) return;
      var cn = e.camp || '(캠페인 정보 없음)', gn = e.group || '(광고그룹 정보 없음)';
      if (path.camp && path.camp !== cn) return;
      if (path.group !== undefined && path.group !== null && path.group !== gn) return;
      if (path.item) {
        var ik;
        if (medium === 'coupang') { var pn = basis === 'sold' ? e.convProd : e.prod; ik = !e.prod && !e.convProd ? '' : pn ? coupAdCode(pn) : (basis === 'sold' ? '(전환 상품 정보 없음)' : ''); if (ik === NONE || ik === AD_OTHER) ik = ik + '|' + pn; }
        else ik = saAdKey(data, e, pc);
        if (ik !== path.item) return;
      }
      var o = m[e.d] || (m[e.d] = zm()); addm(o, e);
    });
    for (d = from; d <= to; d = addDays(d, 1)) { var o = m[d] || zm(); out.push({ d: d, cost: o.cost, rev: o.rev, clicks: o.clicks, imp: o.imp, conv: o.conv }); }
    return out;
  }

  /* ───────── 상품 기준 광고 성과: 품목 하나 × 날짜 × 광고 ─────────
   * 쿠팡: 광고비/노출/클릭은 그 품목을 '광고한' 줄, 광고매출/판매 수량은 그 품목이 '팔린' 줄
   * 네이버 SA: 그 품목 소재 줄 (판매 수량 대신 전환수)
   * medium: 'all' | 'sa' | 'coupang'
   */
  function adItemDaily(data, key, from, to, medium) {
    var pc = pageCodes(data), m = {}, d, out = [];
    function slot(day) { return m[day] || (m[day] = { cost: 0, imp: 0, clicks: 0, rev: 0, qty: 0, conv: 0, L: {} }); }
    function line(o, md, e) { var k = md + '|' + (e.camp || '(캠페인 정보 없음)') + '|' + (e.group || '(광고그룹 정보 없음)'); return o.L[k] || (o.L[k] = { medium: md, camp: e.camp || '(캠페인 정보 없음)', group: e.group || '(광고그룹 정보 없음)', cost: 0, rev: 0, qty: 0, conv: 0, clicks: 0 }); }
    if (medium !== 'sa') data.adDet.coupang.forEach(function (e) {
      if (!inRange(e.d, from, to) || (!e.prod && !e.convProd)) return;
      var adK = e.prod ? coupAdCode(e.prod) : '', soldK = e.convProd ? coupAdCode(e.convProd) : '';
      if (adK !== key && soldK !== key) return;
      var o = slot(e.d), l = line(o, 'coupang', e);
      if (adK === key) { o.cost += e.cost; o.imp += e.imp; o.clicks += e.clicks; l.cost += e.cost; l.clicks += e.clicks; }
      if (soldK === key) { o.rev += e.rev; o.qty += e.qty; o.conv += e.conv; l.rev += e.rev; l.qty += e.qty; l.conv += e.conv; }
    });
    if (medium !== 'coupang') data.adDet.sa.forEach(function (e) {
      if (!inRange(e.d, from, to) || !e.ad || saAdKey(data, e, pc) !== key) return;
      var o = slot(e.d), l = line(o, 'sa', e);
      o.cost += e.cost; o.imp += e.imp; o.clicks += e.clicks; o.rev += e.rev; o.conv += e.conv; o.qty += e.conv;
      l.cost += e.cost; l.clicks += e.clicks; l.rev += e.rev; l.conv += e.conv; l.qty += e.conv;
    });
    for (d = from; d <= to; d = addDays(d, 1)) {
      var o = m[d] || { cost: 0, imp: 0, clicks: 0, rev: 0, qty: 0, conv: 0, L: {} };
      out.push({ d: d, cost: o.cost, imp: o.imp, clicks: o.clicks, rev: o.rev, qty: o.qty, conv: o.conv, lines: Object.keys(o.L).map(function (k) { return o.L[k]; }).sort(function (a, b) { return b.cost - a.cost || b.rev - a.rev; }) });
    }
    return out;
  }
  // 광고가 있었던 품목 목록 (상품 기준 보기의 고르기 칸): 광고비 순
  // 홈 '광고 소재 미리보기': 매체를 섞어 소재(광고) 단위로 광고비 순. 메타 = 소재, 네이버 SA = 소재(nad-), 쿠팡애즈 = 광고한 상품
  // 메타는 전환이 네이버에서 일어나 전환/ROAS 대신 CTR. 쿠팡 전환매출은 그 광고 줄에 잡힌 것(다른 상품이 팔린 것 포함)
  function adCreatives(data, from, to) {
    var out = [], mst = itemMaster(data);
    function fin(o) { o.ctr = o.imp > 0 ? o.clicks / o.imp : null; o.cpc = o.clicks > 0 ? o.cost / o.clicks : null; o.roas = o.rev !== null && o.cost > 0 ? o.rev / o.cost : null; return o; }
    var mt = metaAds(data, from, to);
    // 소재 이름 없는 옛 합계 기록은 미리보기에서 뺀다
    mt.list.forEach(function (a) { if (!(a.cost > 0 || a.imp > 0) || !a.ad) return; out.push({ ch: 'meta', key: 'M:' + a.key, adId: a.adId || '', code: '', name: a.ad || a.set || '(소재 구분 없는 옛 기록)', sub: a.camp || (a.ad ? a.set : '') || '', cost: a.cost, imp: a.imp, clicks: a.link, conv: null, rev: null, ctr: a.ctr, cpc: a.cpc, roas: null }); });
    var pc = pageCodes(data), sa = {};
    data.adDet.sa.forEach(function (e) {
      if (!inRange(e.d, from, to) || !e.ad) return;
      var id = e.ad.replace(/\(삭제\)$/, ''), o = sa[id];
      if (!o) { var k = saAdKey(data, e, pc), cr = data.adDet.creatives[id], code = k && k !== 'PL' && k.indexOf('AD:') !== 0 && k.indexOf('MULTI:') !== 0 ? k : ''; o = sa[id] = { ch: 'sa', key: 'S:' + id, adId: id, code: code, name: k === 'PL' ? '파워링크 (글 광고)' : cr && cr.name ? cr.name : code && mst[code] ? mst[code].name : id, sub: e.camp || '', cost: 0, imp: 0, clicks: 0, conv: 0, rev: 0 }; }
      o.cost += e.cost; o.imp += e.imp; o.clicks += e.clicks; o.conv += e.conv; o.rev += e.rev;
    });
    Object.keys(sa).forEach(function (k) { out.push(fin(sa[k])); });
    var cp = {};
    data.adDet.coupang.forEach(function (e) {
      if (!inRange(e.d, from, to) || !e.prod) return;
      var o = cp[e.prod];
      if (!o) { var code = coupAdCode(e.prod); o = cp[e.prod] = { ch: 'coupang', key: 'C:' + e.prod, adId: '', code: code && code !== NONE && code !== AD_OTHER ? code : '', name: e.prod, sub: e.camp || '', cost: 0, imp: 0, clicks: 0, conv: 0, rev: 0 }; }
      o.cost += e.cost; o.imp += e.imp; o.clicks += e.clicks; o.conv += e.conv; o.rev += e.rev;
    });
    Object.keys(cp).forEach(function (k) { out.push(fin(cp[k])); });
    return out.filter(function (o) { return o.cost > 0 || o.imp > 0; }).sort(function (a, b) { return b.cost - a.cost || b.imp - a.imp; });
  }
  function adItemList(data, from, to, medium) {
    var pc = pageCodes(data), m = {};
    function add(k, cost, rev) { if (!k || k.charAt(0) === '(' || k === 'PL' || k.indexOf('AD:') === 0) return; var o = m[k] || (m[k] = { key: k, cost: 0, rev: 0 }); o.cost += cost; o.rev += rev; }
    if (medium !== 'sa') data.adDet.coupang.forEach(function (e) { if (!inRange(e.d, from, to)) return; if (e.prod) add(coupAdCode(e.prod), e.cost, 0); if (e.convProd) add(coupAdCode(e.convProd), 0, e.rev); });
    if (medium !== 'coupang') data.adDet.sa.forEach(function (e) { if (!inRange(e.d, from, to) || !e.ad) return; add(saAdKey(data, e, pc), e.cost, e.rev); });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.cost - a.cost || b.rev - a.rev; });
  }

  /* ───────── 수익분석: 내 활동이 영업이익을 내는가 ─────────
   * 영업이익(이 화면 기준) = 매출 - 원가 - 광고비. 인건비, 임대료 같은 고정비는 넣지 않는다 (회계상 영업이익과 다름)
   *  - 네이버: 순매출(SKU 수량 비율로 품목 배분) - 원가 - 스토어 광고비(SA + 메타 + 애드부스트)
   *  - 쿠팡로켓: 입고 금액(납품가) - 원가 - 쿠팡애즈. 직매입이라 수수료, 배송비 없음
   *  - 기타몰: 매출 - 원가 (광고비 없음)
   *  - 원가를 모르는 판매(원가 미입력, 품목 미지정)는 매출과 원가 모두 이익 계산에서 뺀다. 0원으로 치지 않는다 (광고비는 그대로 빼므로 보수적인 값)
   *  - 가정(기준값 설정): 네이버 수수료율, 기타몰 수수료율(카카오는 주문 파일의 20%), 주문 1건당 택배비. 0이면 반영하지 않는다
   *    가정 비용은 이익 계산에 넣은 매출 비율만큼만 뺀다
   */
  // 정산서가 덮는 주문일 구간. 최근 주문은 구매확정 전이라 정산이 덜 들어와 있으므로 마지막 정산기준일 14일 전까지만 실제로 본다
  var FEE_LAG = 14;
  function feeSpan(data) {
    var f = '', l = '', sl = '';
    (data.naverFee || []).forEach(function (e) { if (!f || e.d < f) f = e.d; if (e.d > l) l = e.d; if (e.sd > sl) sl = e.sd; });
    if (!f) return null;
    var end = sl ? addDays(sl, -FEE_LAG) : l; if (end > l) end = l;
    return end < f ? null : { from: f, to: end, lastOrder: l, lastSettle: sl };
  }
  function courierSpan(data) {
    var f = '', l = '';
    (data.courier || []).forEach(function (e) { if (!f || e.d < f) f = e.d; if (e.d > l) l = e.d; });
    return f ? { from: f, to: l } : null;
  }
  var PF_KEYS = ['naver', 'coupang', 'kakao', 'other'];
  function profit(data, from, to) {
    var X = items(data, from, to), S = summary(data, from, to), O = OPT;
    function zc() { return { rev: 0, cost: 0, excl: 0, revAll: 0, revRaw: 0, ad: 0 }; }
    // VAT 제외 기준 (2026-12-16 예영 결정): 네이버, 기타몰 매출과 원가는 VAT 포함이라 ÷ 1.1. 쿠팡 입고 금액(공급가액)은 원래 VAT 제외
    // 광고비는 매체 보고서 금액 그대로 (VAT 제외로 봄). 수수료는 정산서, 주문 파일 금액 그대로
    var VR = { naver: 1 / 1.1, coupang: 1, other: 1 / 1.1 }, VC = 1 / 1.1;
    var ch = { naver: zc(), coupang: zc(), other: zc() }, rows = [], exclCodes = {}, unknown = 0;
    Object.keys(X.rows).forEach(function (code) {
      var r = X.rows[code], it = { code: code, rev: 0, cost: 0, excl: 0, revAll: 0, ch: {} };
      ['naver', 'coupang', 'other'].forEach(function (c) {
        var x = r.ch[c]; if (!x.n && !x.rev) return;
        var rv = x.rev * VR[c], cs = x.cost * VC;
        var inRev = code === NONE || !(x.qty > 0) ? 0 : rv * (x.qty - x.noCost) / x.qty;
        var ex = rv - inRev;
        if (code === NONE) unknown += rv;
        ch[c].rev += inRev; ch[c].cost += cs; ch[c].excl += ex; ch[c].revAll += rv; ch[c].revRaw += x.rev;
        it.rev += inRev; it.cost += cs; it.excl += ex; it.revAll += rv; if (x.rev || x.qty) it.ch[c] = 1;
        if (ex > 0.5 && code !== NONE) exclCodes[code] = 1;
      });
      if (code !== NONE && (it.revAll || it.cost)) rows.push(it);
    });
    ch.naver.ad = S.adStore; ch.coupang.ad = S.coupAdCost;
    // 기타몰에서 카카오 선물하기를 따로 뗀다 (몰 이름에 '카카오'). 원가 규칙은 items()와 같음
    var cx = costIndex(data.costVer), kakao = zc();
    data.other.forEach(function (e) {
      if (!inRange(e.d, from, to) || !/카카오/.test(e.market || '')) return;
      var code = itemCode(e.code) || NONE, rv = e.amount * VR.other, c = code === NONE || !e.qty ? null : itemCost(cx, code, e.d);
      kakao.revAll += rv; kakao.revRaw += e.amount;
      if (c === null) kakao.excl += rv; else { kakao.rev += rv; kakao.cost += c * e.qty * VC; }
    });
    ch.kakao = kakao;
    ['rev', 'cost', 'excl', 'revAll', 'revRaw'].forEach(function (k) { ch.other[k] -= kakao[k]; if (Math.abs(ch.other[k]) < 0.01) ch.other[k] = 0; });
    // 품목에 직접 연결되는 광고비 (네이버 SA 소재, 쿠팡애즈 상품). 나머지는 공통 광고비
    var linked = 0, adm = {};
    adItemList(data, from, to, 'all').forEach(function (a) { adm[a.key] = a.cost; });
    // 광고만 쓰고 안 팔린 품목도 보이게
    var have = {}; rows.forEach(function (it) { have[it.code] = 1; });
    Object.keys(adm).forEach(function (k) { if (!have[k] && X.master[k] && adm[k] > 0) rows.push({ code: k, rev: 0, cost: 0, excl: 0, revAll: 0, ch: {} }); });
    rows.forEach(function (it) { it.ad = adm[it.code] || 0; linked += it.ad; it.gp = it.rev - it.cost; it.op = it.gp - it.ad; it.noCost = it.excl > 0.5; });
    // 가정 비용
    var kk = { rev: 0, fee: 0, ord: {} }, otherOrd = 0;
    (data.kakao || []).forEach(function (e) { if (!e.ok || !inRange(e.d, from, to)) return; kk.rev += e.amt; kk.fee += e.fee; kk.ord[e.ord] = 1; });
    data.other.forEach(function (e) { if (inRange(e.d, from, to) && !/카카오/.test(e.market || '')) otherOrd++; });
    var kkOrd = Object.keys(kk.ord).length;
    function share(c) { return ch[c].revAll > 0 ? ch[c].rev / ch[c].revAll : 0; }
    // 네이버 실제 수수료: 정산 데이터가 있는 주문일 구간(첫 주문일 ~ 마지막 정산기준일 14일 전)은 정산서 금액, 나머지는 가정 수수료율
    var NF = feeSpan(data), aFrom = NF ? (NF.from > from ? NF.from : from) : '', aTo = NF ? (NF.to < to ? NF.to : to) : '', hasA = !!NF && aFrom <= aTo;
    var fa = { prod: 0, ship: 0 }, netOut = 0, shipRev = 0, shipRevOut = 0, netAll = 0;
    if (hasA) data.naverFee.forEach(function (e) { if (inRange(e.d, aFrom, aTo)) fa[e.k] += e.fee; });
    data.naver.forEach(function (e) { if (!inRange(e.d, from, to)) return; var inA = hasA && inRange(e.d, aFrom, aTo); netAll += e.net; shipRev += e.ship; if (!inA) { netOut += e.net; shipRevOut += e.ship; } });
    var actualShare = netAll > 0 ? (netAll - netOut) / netAll : 0;
    var asm = { on: O.pfNaverFee > 0 || O.pfOtherFee > 0 || O.pfShip > 0 || hasA || kk.fee > 0, naverFee: O.pfNaverFee, otherFee: O.pfOtherFee, ship: O.pfShip, actual: hasA ? { from: aFrom, to: aTo, share: actualShare, span: NF } : null, shipOn: O.pfShip > 0 };
    // 영업비용 = 광고비 + 플랫폼 수수료 + 물류비 - 고객 결제 배송비 (2026-12-16 예영: 정산서 기준으로 영업이익 산정, 영업비용으로 묶기)
    // 플랫폼 수수료: 네이버 정산서 실제(없는 구간은 가정 %), 카카오 20%, 기타몰 가정 %, 쿠팡 없음
    var feeA = { naver: fa.prod * share('naver') }, feeG = { naver: netOut * O.pfNaverFee / 100 * share('naver'), coupang: 0, kakao: 0, other: Math.max(0, ch.other.revRaw) * O.pfOtherFee / 100 * share('other') };
    var fee = {
      naver: feeA.naver + feeG.naver,
      coupang: 0,
      kakao: (kk.fee + Math.max(0, ch.kakao.revRaw - kk.rev) * KAKAO_FEE) * share('kakao'), // 주문 파일 없는 옛 시트 줄도 20%
      other: feeG.other
    };
    var orders = { naver: S.naverOrders, coupang: 0, kakao: kkOrd, other: otherOrd };
    // 물류비: 택배 송장 데이터가 있는 구간(첫 집화일 ~ 마지막 집화일)은 실제 운임. 고객 배송분은 그 구간 주문 건수 비율로 네이버, 카카오, 기타몰에 나누고, 쿠팡 입고 송장은 쿠팡로켓으로
    // 그 밖의 구간은 주문 1건당 택배비(가정) × 주문 건수. 고객 결제 배송비(네이버)는 물류비를 줄이는 수입, 그 배송비 수수료는 수수료로
    // 무료배송 주문은 고객 배송비가 0이라 택배비 전액이 회사 부담. 물류비를 하나도 안 잡는 구간은 고객 배송비, 배송비 수수료도 넣지 않는다 (이익 부풀림 방지)
    var CS = courierSpan(data), cFrom = CS ? (CS.from > from ? CS.from : from) : '', cTo = CS ? (CS.to < to ? CS.to : to) : '', hasC = !!CS && cFrom <= cTo;
    function inC(d) { return hasC && inRange(d, cFrom, cTo); }
    var oIn = { naver: 0, kakao: 0, other: 0 }, oOut = { naver: 0, kakao: 0, other: 0 }, cjB2C = 0, cjCp = 0;
    data.naver.forEach(function (e) { if (inRange(e.d, from, to)) (inC(e.d) ? oIn : oOut).naver += e.orders; });
    var kd = {}; (data.kakao || []).forEach(function (e) { if (e.ok && inRange(e.d, from, to) && !kd[e.ord]) { kd[e.ord] = 1; (inC(e.d) ? oIn : oOut).kakao++; } });
    data.other.forEach(function (e) { if (inRange(e.d, from, to) && !/카카오/.test(e.market || '')) (inC(e.d) ? oIn : oOut).other++; });
    if (hasC) data.courier.forEach(function (e) { if (!inRange(e.d, cFrom, cTo)) return; if (e.cp) cjCp += e.fee; else cjB2C += e.fee; });
    var oInSum = oIn.naver + oIn.kakao + oIn.other;
    function cjPart(c) { return !hasC ? 0 : oInSum > 0 ? cjB2C * oIn[c] / oInSum : (c === 'naver' ? cjB2C : 0); }
    var shipOn = O.pfShip > 0 || hasC;
    var logi = {
      naver: (cjPart('naver') + oOut.naver * O.pfShip) * share('naver'),
      coupang: cjCp * share('coupang'),
      kakao: (cjPart('kakao') + oOut.kakao * O.pfShip) * share('kakao'),
      other: (cjPart('other') + oOut.other * O.pfShip) * share('other')
    };
    var logiActual = (cjB2C * (oInSum > 0 ? (oIn.naver * share('naver') + oIn.kakao * share('kakao') + oIn.other * share('other')) / oInSum : share('naver'))) + cjCp * share('coupang');
    // 고객 결제 배송비: 물류비를 잡는 날만 (송장 구간이거나 택배비 가정이 있을 때)
    var shipRevIn = 0, shipRevOut2 = 0;
    data.naver.forEach(function (e) { if (!inRange(e.d, from, to)) return; if (inC(e.d)) shipRevIn += e.ship; else shipRevOut2 += e.ship; });
    var shipCounted = shipRevIn + (O.pfShip > 0 ? shipRevOut2 : 0);
    var shipIn = { naver: shipOn ? shipCounted * VR.naver * share('naver') : 0, coupang: 0, kakao: 0, other: 0 };
    if (shipOn) { var shFrac = shipRev > 0 ? shipCounted / shipRev : 0, sfA = fa.ship * shFrac * share('naver'), sfG = shipRevOut * shFrac * O.pfNaverFee / 100 * share('naver'); fee.naver += sfA + sfG; feeA.naver += sfA; feeG.naver += sfG; }
    asm.logiActual = hasC ? { from: cFrom, to: cTo, span: CS, amount: logiActual } : null;
    orders.naver = oIn.naver + oOut.naver; orders.kakao = oIn.kakao + oOut.kakao; orders.other = oIn.other + oOut.other;
    asm.shipRev = shipRev * VR.naver;
    var tot = zc(); tot.fee = 0; tot.logi = 0; tot.shipIn = 0; tot.feeAssumed = 0;
    asm.shipOn = shipOn;
    PF_KEYS.forEach(function (c) {
      var o = ch[c]; o.gp = o.rev - o.cost; o.fee = fee[c]; o.logi = logi[c]; o.shipIn = shipIn[c]; o.orders = orders[c];
      o.opex = o.ad + o.fee + o.logi - o.shipIn; o.op = o.gp - o.opex; o.op2 = o.op; o.ship = o.logi - o.shipIn;
      tot.rev += o.rev; tot.cost += o.cost; tot.excl += o.excl; tot.revAll += o.revAll; tot.ad += o.ad; tot.fee += o.fee; tot.logi += o.logi; tot.shipIn += o.shipIn; tot.feeAssumed += feeG[c] || 0;
    });
    tot.ship = tot.logi - tot.shipIn;
    tot.gp = tot.rev - tot.cost; tot.opex = tot.ad + tot.fee + tot.logi - tot.shipIn; tot.op = tot.gp - tot.opex; tot.op2 = tot.op;
    tot.roi = tot.ad > 0 ? tot.op / tot.ad : null; tot.roi2 = tot.roi;
    tot.opRate = tot.rev > 0 ? tot.op / tot.rev : null; tot.opRate2 = tot.opRate;
    tot.gpRate = tot.rev > 0 ? tot.gp / tot.rev : null; tot.adRate = tot.rev > 0 ? tot.ad / tot.rev : null;
    tot.breakEvenAd = tot.gp - (tot.fee + tot.logi - tot.shipIn); // 이 금액을 넘게 광고비를 쓰면 영업손실
    asm.feeAssumedShare = tot.fee > 0 ? tot.feeAssumed / tot.fee : 0;
    asm.naverFeeMissing = netOut > 0 && !(O.pfNaverFee > 0); // 정산서 없는 구간인데 가정 수수료율도 0
    rows.sort(function (a, b) { return b.op - a.op || b.revAll - a.revAll; });
    return { ch: ch, tot: tot, rows: rows, linkedAd: linked, commonAd: tot.ad - linked, commonCost: tot.ad - linked + tot.fee + tot.logi - tot.shipIn, exclCodes: Object.keys(exclCodes), unknown: unknown, asm: asm, vat: 'excl' };
  }
  function profitUnit(from, to) { var n = dayDiff(from, to) + 1; return n <= 14 ? 'day' : n <= 120 ? 'week' : 'month'; }
  function profitTrend(data, from, to, unit) {
    return trendBuckets(from, to, unit).map(function (b) { var P = profit(data, b.from, b.to), on = false; return { from: b.from, to: b.to, key: b.key, op: P.tot.op, op2: P.tot.op2, rev: P.tot.rev, ad: P.tot.ad, rate: P.tot.opRate, ch: PF_KEYS.reduce(function (m, k) { m[k] = on ? P.ch[k].op2 : P.ch[k].op; return m; }, {}) }; });
  }

  /* ───────── 프로모션 (기획전, 할인, 쿠폰, 사은품 등) ─────────
   * 증분 매출 = 프로모션 기간 매출 - 기준선 기간 매출 (기준선: 바로 앞 같은 길이 / 작년 같은 기간 / 직접 지정)
   * ROI = (증분 매출 - 증분 원가 - 증분 네이버 수수료 - 프로모션 비용) ÷ 프로모션 비용
   *  - 원가를 모르는 판매가 하나라도 섞이면 ROI는 계산하지 않는다(null). 0원으로 치지 않는다
   *  - 네이버 수수료율은 프로모션마다 그때 값을 적어 둔다. 쿠팡은 입고 금액(매가 확정)이라 수수료 없음
   *  - 아직 데이터가 없는 날짜는 빼고, 기준선도 같은 길이로 맞춘다
   */
  function promoList(raw) {
    var m = {};
    (raw || []).forEach(function (p) { if (!p || !p.id) return; if (!m[p.id] || String(p.updated || '') >= String(m[p.id].updated || '')) m[p.id] = p; });
    return Object.keys(m).map(function (k) { return m[k]; }).filter(function (p) { return !p.del && p.from && p.to && p.from <= p.to; })
      .sort(function (a, b) { return a.from > b.from ? -1 : a.from < b.from ? 1 : (a.id > b.id ? -1 : 1); });
  }
  function promoChs(p) { return p.ch === 'naver' || p.ch === 'coupang' || p.ch === 'other' ? [p.ch] : ['naver', 'coupang', 'other']; }
  function promoRange(data, p) { // 데이터가 있는 날짜까지만
    if (!data.last || p.from > data.last) return null;
    return { from: p.from, to: p.to > data.last ? data.last : p.to };
  }
  function promoBase(p, r) {
    if (p.base === 'none') return null;
    if (p.base === 'lastYear') return lastYear(r.from, r.to);
    if (p.base === 'custom' && p.baseFrom) return { from: p.baseFrom, to: addDays(p.baseFrom, dayDiff(r.from, r.to)) };
    return prevPeriod(r.from, r.to);
  }
  // 대상 품목(비어 있으면 그 채널 전체)의 기간 실적
  function promoSales(data, p, from, to) {
    var X = items(data, from, to), chs = promoChs(p), all = !(p.items && p.items.length);
    var codes = all ? Object.keys(X.rows) : p.items, t = { qty: 0, rev: 0, naverRev: 0, cost: 0, noCost: 0, unknown: 0, est: false, rows: {}, noCostCodes: [] };
    codes.forEach(function (code) {
      var r = X.rows[code], o = { code: code, qty: 0, rev: 0, naverRev: 0, cost: 0, noCost: 0 };
      if (r) chs.forEach(function (c) { var x = r.ch[c]; o.qty += x.qty; o.rev += x.rev; o.cost += x.cost; o.noCost += x.noCost; if (c === 'naver') o.naverRev += x.rev; if (x.est && x.rev) t.est = true; });
      if (code === NONE) { t.unknown += o.rev; o.noCost = o.qty; } // 품목을 모르는 매출은 원가도 모른다
      if (all && !o.qty && !o.rev) return;
      if (o.noCost > 0 && code !== NONE) t.noCostCodes.push(code);
      t.rows[code] = o; t.qty += o.qty; t.rev += o.rev; t.naverRev += o.naverRev; t.cost += o.cost; t.noCost += o.noCost;
    });
    return t;
  }
  // 그 기간 광고비: 대상 품목이 있으면 광고 상세(네이버 SA, 쿠팡애즈)에서 그 품목을 광고한 비용, 없으면 채널 광고비 전체
  function promoAd(data, p, from, to) {
    var out = { cost: 0, days: {}, lines: [] }, L = {}, ch = p.ch;
    function add(d, name, cost) { if (!cost) return; out.cost += cost; out.days[d] = (out.days[d] || 0) + cost; L[name] = (L[name] || 0) + cost; }
    if (ch === 'other') return out;
    if (p.items && p.items.length) {
      var md = ch === 'naver' ? 'sa' : ch === 'coupang' ? 'coupang' : 'all';
      p.items.forEach(function (code) {
        adItemDaily(data, code, from, to, md).forEach(function (o) { o.lines.forEach(function (l) { add(o.d, (l.medium === 'sa' ? '네이버 SA' : '쿠팡애즈') + ' / ' + l.camp, l.cost); }); });
      });
    } else {
      adsDaily(data, from, to).forEach(function (o) {
        if (ch !== 'coupang') { add(o.d, '네이버 SA', o.saCost); add(o.d, '메타', o.metaCost); add(o.d, '애드부스트', o.boostCost); }
        if (ch !== 'naver') add(o.d, '쿠팡애즈', o.coupCost);
      });
    }
    out.lines = Object.keys(L).map(function (k) { return { name: k, cost: L[k] }; }).sort(function (a, b) { return b.cost - a.cost; });
    return out;
  }
  function promoCalc(data, p) {
    var r = promoRange(data, p), c = p.costs || {};
    var manual = { adExtra: num(c.adExtra), coupon: num(c.coupon), gift: num(c.gift), etc: num(c.etc) };
    var manualSum = manual.adExtra + manual.coupon + manual.gift + manual.etc, rate = num(p.fee) / 100;
    var out = { p: p, range: r, state: !r ? 'plan' : (p.to > data.last ? 'run' : 'done'), manual: manual, manualSum: manualSum, rate: rate };
    if (!r) { out.cost = manualSum; return out; }
    var base = promoBase(p, r), cur = promoSales(data, p, r.from, r.to), b = base ? promoSales(data, p, base.from, base.to) : null;
    var adCur = promoAd(data, p, r.from, r.to), adBase = base ? promoAd(data, p, base.from, base.to) : null;
    var adMode = p.ad === 'none' || p.ad === 'extra' ? p.ad : 'full';
    var adCost = adMode === 'none' ? 0 : (adMode === 'extra' && adBase ? Math.max(0, adCur.cost - adBase.cost) : adCur.cost);
    out.base = base; out.cur = cur; out.b = b; out.adCur = adCur; out.adBase = adBase; out.adMode = adMode; out.adCost = adCost;
    out.baseShort = !!base && !!data.first && base.from < data.first; // 기준선 기간에 데이터가 없는 날이 있다
    out.cost = adCost + manualSum;
    out.fee = cur.naverRev * rate;
    out.incRev = b ? cur.rev - b.rev : null;
    out.incQty = b ? cur.qty - b.qty : null;
    out.incFee = b ? (cur.naverRev - b.naverRev) * rate : null;
    out.costOk = cur.noCost === 0 && (!b || b.noCost === 0);
    out.incCogs = b && out.costOk ? cur.cost - b.cost : null;
    out.incProfit = out.incCogs === null ? null : out.incRev - out.incCogs - out.incFee - out.cost;
    out.roi = out.incProfit !== null && out.cost > 0 ? out.incProfit / out.cost : null;
    out.roas = out.cost > 0 ? cur.rev / out.cost : null;
    out.incRoas = out.incRev !== null && out.cost > 0 ? out.incRev / out.cost : null;
    return out;
  }
  // 차트용: 대상 품목의 날짜별 매출, 수량, 광고비 (하루씩 계산)
  function promoDaily(data, p, from, to) {
    var ad = promoAd(data, p, from, to), out = [], d;
    for (d = from; d <= to; d = addDays(d, 1)) { var s = promoSales(data, p, d, d); out.push({ d: d, rev: s.rev, qty: s.qty, ad: ad.days[d] || 0 }); }
    return out;
  }

  /* ───────── 광고 계획 (작년 실적을 근거로 예산 ↔ 판매 계산) ─────────
   * 가정: 1개 파는 데 드는 광고비(광고비 ÷ 광고 판매)가 기준 기간과 같다. 예산을 크게 늘리면 실제 효율은 떨어지므로 예측이 아니라 계산이다.
   * 전체 판매는 매체에 맞는 채널만 본다: 쿠팡애즈 = 쿠팡로켓, 네이버 SA = 네이버, 전체 = 세 채널 합.
   * 범위: 기준 기간을 7일씩 끊어 1개당 광고비가 가장 좋았던 주 ~ 나빴던 주.
   */
  function adPlanRef(data, key, md, from, to) {
    var rows = adItemDaily(data, key, from, to, md), r = { from: from, to: to, days: dayDiff(from, to) + 1, cost: 0, adQty: 0, rev: 0, adDays: 0, total: 0, weeks: [] };
    var w = null;
    rows.forEach(function (o, i) {
      r.cost += o.cost; r.adQty += o.qty; r.rev += o.rev; if (o.cost > 0) r.adDays++;
      if (i % 7 === 0) { w = { from: o.d, to: o.d, cost: 0, qty: 0 }; r.weeks.push(w); }
      w.to = o.d; w.cost += o.cost; w.qty += o.qty;
    });
    var X = items(data, from, to).rows[key], chs = md === 'coupang' ? ['coupang'] : md === 'sa' ? ['naver'] : ['naver', 'coupang', 'other'];
    if (X) chs.forEach(function (c) { r.total += X.ch[c].qty; });
    r.cpa = r.adQty > 0 && r.cost > 0 ? r.cost / r.adQty : null;
    r.roas = r.cost > 0 ? r.rev / r.cost : null;
    r.perRev = r.adQty > 0 ? r.rev / r.adQty : null;
    r.share = r.total > 0 && r.adQty > 0 ? Math.min(1, r.adQty / r.total) : null;
    r.daily = r.days > 0 ? r.cost / r.days : 0;
    var cp = r.weeks.filter(function (x) { return x.cost > 0 && x.qty > 0; }).map(function (x) { return x.cost / x.qty; });
    r.cpaLo = cp.length >= 2 ? Math.min.apply(null, cp) : null; r.cpaHi = cp.length >= 2 ? Math.max.apply(null, cp) : null;
    return r;
  }
  // q: { mode: 'goal'|'budget', basis: 'growth'|'ad'|'total', val, budget(하루), days(계획 일수) }
  function adPlanCalc(ref, q) {
    var days = Math.max(1, Math.round(num(q.days))), o = { ok: false, days: days };
    if (!ref || ref.cpa === null) { o.why = '기준 기간에 이 품목의 광고 판매가 없어 계산할 수 없습니다.'; return o; }
    if (q.mode === 'budget') {
      var d = num(q.budget); if (!(d > 0)) { o.why = '하루 예산을 넣어 주세요.'; return o; }
      o.daily = d; o.budget = d * days; o.adQty = o.budget / ref.cpa;
      if (ref.cpaLo !== null) { o.adQtyLo = o.budget / ref.cpaHi; o.adQtyHi = o.budget / ref.cpaLo; }
    } else {
      var v = num(q.val), t;
      if (q.basis === 'ad') t = v;
      else if (q.basis === 'total') { if (ref.share === null) { o.why = '기준 기간의 전체 판매 수량이 없어 전체 판매 기준으로는 계산할 수 없습니다.'; return o; } t = v * ref.share; }
      else t = ref.adQty * (1 + v / 100) * (days / ref.days); // 작년 대비 성장률, 기간 길이가 다르면 날짜 수에 비례
      if (!(t > 0)) { o.why = '목표를 넣어 주세요.'; return o; }
      o.adQty = t; o.budget = t * ref.cpa; o.daily = o.budget / days;
      if (ref.cpaLo !== null) { o.budgetLo = t * ref.cpaLo; o.budgetHi = t * ref.cpaHi; }
    }
    o.total = ref.share !== null ? o.adQty / ref.share : null;
    o.rev = ref.perRev !== null ? o.adQty * ref.perRev : null;
    o.vsDaily = ref.daily > 0 ? o.daily / ref.daily : null; // 작년 하루 평균의 몇 배인지
    o.ok = true; return o;
  }

  /* ───────── 상품 관리: 정가, 채널별 판매가 (이력 포함) ─────────
   * raw.itemInfo: 품목 1개 = 1줄 { d: 코드, code, hist: [{ from: 적용 시작일, list: 정가, prices: { naver, coupang, 몰이름… } }] }
   *              + 몰 목록 1줄 { d: '_malls', malls: [이름…] }
   * 가격을 바꾸면 이전 값을 지우지 않고 적용 시작일이 다른 줄을 하나 더 쌓는다. 그 날짜의 가격 = 적용 시작일이 그 날짜 이하인 마지막 줄.
   */
  function itemInfo(raw) {
    var out = { malls: [], by: {} };
    (raw || []).forEach(function (e) {
      if (!e) return;
      if (e.d === '_malls') { out.malls = (e.malls || []).map(function (m) { return String(m || '').trim(); }).filter(Boolean); return; }
      if (!e.code) return;
      out.by[e.code] = (e.hist || []).filter(function (h) { return h && h.from; }).map(function (h) {
        var pr = {}; Object.keys(h.prices || {}).forEach(function (k) { var v = num(h.prices[k]); if (v > 0) pr[k] = v; });
        return { from: h.from, list: num(h.list), prices: pr };
      }).sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
    });
    return out;
  }
  function priceAt(info, code, d) {
    var h = info && info.by[code], v = null; if (!h) return null;
    h.forEach(function (e) { if (e.from <= d) v = e; });
    return v;
  }
  // 새 값 한 줄(entry)을 이력에 합친다. entry: { from, list, prices } 에서 undefined/null = 그대로, 0 = 비움.
  // 같은 적용 시작일이 있으면 그 줄을 고치고, 없으면 바로 앞 줄의 값을 이어받은 새 줄을 넣는다. 값이 하나도 안 바뀌면 changed=false
  function priceMerge(hist, entry) {
    var list = (hist || []).map(function (h) { var p = {}; Object.keys(h.prices || {}).forEach(function (k) { p[k] = h.prices[k]; }); return { from: h.from, list: h.list || 0, prices: p }; });
    var prev = null, same = null;
    list.forEach(function (h) { if (h.from === entry.from) same = h; else if (h.from < entry.from) prev = h; });
    var base = same || prev || { list: 0, prices: {} }, next = { from: entry.from, list: base.list || 0, prices: {} }, changed = false;
    Object.keys(base.prices).forEach(function (k) { next.prices[k] = base.prices[k]; });
    if (entry.list !== undefined && entry.list !== null) { var l = num(entry.list); if (l !== next.list) { next.list = l; changed = true; } }
    Object.keys(entry.prices || {}).forEach(function (k) {
      var v = entry.prices[k]; if (v === undefined || v === null) return; v = num(v);
      if ((next.prices[k] || 0) !== v) { changed = true; if (v > 0) next.prices[k] = v; else delete next.prices[k]; }
    });
    if (!changed) return { hist: list, changed: false };
    if (same) list[list.indexOf(same)] = next; else list.push(next);
    list.sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; });
    return { hist: list, changed: true };
  }

  /* ───────── 소모품, 비품 ─────────
   * raw.supply: 비품 1개 = 1줄 { d: id, id, box(창고/박스), name, code, price(구매가), qty(수량), memo, hist: [{ at, price, qty }], del }
   * 같은 id는 마지막 저장분, del 표시가 있으면 목록에서 뺀다. 정렬: 창고(박스) → 품목명
   */
  function supplyList(raw) {
    var m = {};
    (raw || []).forEach(function (e) { if (!e || !e.id) return; if (!m[e.id] || String(e.updated || '') >= String(m[e.id].updated || '')) m[e.id] = e; });
    return Object.keys(m).map(function (k) { return m[k]; }).filter(function (e) { return !e.del; }).map(function (e) {
      return { id: e.id, box: String(e.box || '').trim() || '(창고 미지정)', name: String(e.name || '').trim(), code: String(e.code || '').trim(), price: num(e.price), qty: num(e.qty), memo: e.memo || '', hist: e.hist || [], updated: e.updated || '' };
    }).sort(function (a, b) { return a.box < b.box ? -1 : a.box > b.box ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  }
  function otherSaleList(raw) {
    var m = {};
    (raw || []).forEach(function (e) { if (!e || !e.id) return; if (!m[e.id] || String(e.updated || '') >= String(m[e.id].updated || '')) m[e.id] = e; });
    return Object.keys(m).map(function (k) { return m[k]; }).filter(function (e) { return !e.del && normDate(e.d); }).map(function (e) {
      return { id: e.id, d: normDate(e.d), m: String(e.m || '').trim() || '(몰 미지정)', product: String(e.product || '').trim(), code: String(e.code || '').trim(), qty: num(e.qty), a: num(e.a), memo: String(e.memo || ''), updated: e.updated || '' };
    }).sort(function (a, b) { return a.d < b.d ? 1 : a.d > b.d ? -1 : a.m < b.m ? -1 : 1; });
  }
  function supplyBoxes(list) {
    var m = {}; list.forEach(function (e) { var b = m[e.box] || (m[e.box] = { box: e.box, n: 0, qty: 0, amount: 0 }); b.n++; b.qty += e.qty; b.amount += e.price * e.qty; });
    return Object.keys(m).sort().map(function (k) { return m[k]; });
  }

  /* ───────── 유입 (네이버) ───────── */
  function spanOf(rows) { var f = '', l = ''; rows.forEach(function (e) { if (!f || e.d < f) f = e.d; if (e.d > l) l = e.d; }); return { first: f, last: l }; }
  var TR_FIELDS = ['visits', 'orders', 'rev'];
  function trafficDaily(data, from, to) {
    var m = {}, out = [], d;
    data.traffic.forEach(function (e) { if (!inRange(e.d, from, to)) return; var o = m[e.d] || (m[e.d] = { visits: 0, orders: 0, rev: 0 }); o.visits += e.visits; o.orders += e.orders; o.rev += e.rev; });
    for (d = from; d <= to; d = addDays(d, 1)) { var o = m[d] || { visits: 0, orders: 0, rev: 0 }; out.push({ d: d, visits: o.visits, orders: o.orders, rev: o.rev, has: !!m[d] }); }
    return out;
  }
  function trafficBucket(rows, unit) { return bucketBy(rows, unit, TR_FIELDS); }
  function trafficTotal(rows) { return totalBy(rows, TR_FIELDS); }
  // 유입경로: 큰 분류(path1) 아래 세부 경로(path2, path3가 있으면 붙임)
  function trafficPaths(data, from, to) {
    var G = {};
    data.traffic.forEach(function (e) {
      if (!inRange(e.d, from, to)) return;
      var g = G[e.p1] || (G[e.p1] = { name: e.p1, visits: 0, orders: 0, rev: 0, subs: {} });
      var sk = e.p2 + (e.p3 && e.p3 !== '-' ? ' > ' + e.p3 : ''), sb = g.subs[sk] || (g.subs[sk] = { name: sk, visits: 0, orders: 0, rev: 0 });
      g.visits += e.visits; g.orders += e.orders; g.rev += e.rev; sb.visits += e.visits; sb.orders += e.orders; sb.rev += e.rev;
    });
    return Object.keys(G).map(function (k) {
      var g = G[k]; g.subList = Object.keys(g.subs).map(function (s) { return g.subs[s]; }).sort(function (a, b) { return b.visits - a.visits; });
      return g;
    }).sort(function (a, b) { return b.visits - a.visits; });
  }
  // 판매 페이지(상품번호) → 품목코드.
  // 그 페이지의 전체 기간 주문 수량 중 한 품목이 80% 이상이면 그 품목(주 품목)으로 본다 (추가구성 몇 개 때문에 흔들리지 않게).
  // 아니면 '여러 품목' 페이지로 그대로 둔다. 주문 기록이 없으면 매핑표에 나오는 코드가 하나일 때만 그 품목.
  function pageCodes(data) {
    var P = {}, all = products(data, '0000-01-01', '9999-12-31');
    (data.skuMap || []).forEach(function (r) {
      var id = String(r.k || '').split('|')[0]; if (!id) return;
      var s = P[id] || (P[id] = { codes: {}, qty: {} });
      (r.codes || []).forEach(function (c) { if (c.c) s.codes[c.c] = 1; });
    });
    all.prods.forEach(function (o) {
      var s = P[o.prodId] || (P[o.prodId] = { codes: {}, qty: {} });
      o.skuList.forEach(function (x) { if (x.code.charAt(0) !== '(') { s.qty[x.code] = (s.qty[x.code] || 0) + x.qty; s.codes[x.code] = 1; } });
    });
    var out = {};
    Object.keys(P).forEach(function (id) {
      var s = P[id], codes = Object.keys(s.codes), tot = 0, top = null;
      codes.forEach(function (c) { var q = s.qty[c] || 0; tot += q; if (!top || q > (s.qty[top] || 0)) top = c; });
      codes.sort(function (a, b) { return (s.qty[b] || 0) - (s.qty[a] || 0) || (a < b ? -1 : 1); });
      var main = codes.length === 1 ? codes[0] : (tot > 0 && (s.qty[top] || 0) / tot >= OPT.mainShare / 100 ? top : null);
      out[id] = { codes: codes, main: main, share: tot > 0 && main ? (s.qty[main] || 0) / tot : null };
    });
    return out;
  }
  // 품목코드 기준 유입. 여러 품목이 섞인 페이지는 방문을 나눌 수 없어서 페이지 그대로 'MULTI:상품번호'로 둔다
  function trafficItems(data, from, to) {
    var pc = pageCodes(data), R = {};
    function key(id) { var p = pc[id]; return !p || !p.codes.length ? NONE : p.main ? p.main : 'MULTI:' + id; }
    data.pvisit.forEach(function (e) {
      if (!inRange(e.d, from, to)) return;
      var k = key(e.prodId), o = R[k] || (R[k] = { key: k, visits: 0, orders: 0, rev: 0, pages: {}, page: '', pageD: '' });
      o.visits += e.visits; o.orders += e.orders; o.rev += e.rev; o.pages[e.prodId] = 1;
      if (e.name && e.d >= o.pageD) { o.page = e.name; o.pageD = e.d; }
    });
    return { rows: R, pageCodes: pc };
  }
  // 품목 유입 목록 순서: 기간과 상관없이 전체 기간 누적 방문순으로 고정
  function trafficOrder(data) {
    var all = trafficItems(data, '0000-01-01', '9999-12-31').rows;
    return Object.keys(all).filter(function (k) { return k !== NONE; }).sort(function (a, b) {
      var ma = a.indexOf('MULTI:') === 0, mb = b.indexOf('MULTI:') === 0;
      if (ma !== mb) return ma ? 1 : -1; // 단일 품목 먼저, 여러 품목 페이지는 뒤에
      return all[b].visits - all[a].visits || (a < b ? -1 : 1);
    });
  }
  // 검색어 유입: 조회 기간(from~to) 합계. 기간을 안 주면 전체. brand = 검색어에 '톰토미' 포함
  // merge = 띄어쓰기만 다른 검색어를 하나로 ("톰토미 100명의 위인" = "톰토미100명의위인"), 이름은 방문이 가장 많은 표기
  // 검색어 묶음: 검색어에 든 단어로 분류, 앞에서부터 처음 맞는 묶음 하나 (없으면 '기타')
  var QGROUPS = [
    ['위인, 사운드북', /위인|빛낸|사운드북|사운북|역사/],
    ['스티커북', /스티커|스꾸|다꾸/],
    ['퍼즐', /퍼즐/],
    ['CD, 동요', /cd|씨디|동요|캐롤|캐럴|명작|동화|음반|노래/i],
    ['피규어', /피규어|nfc/i],
    ['인형, 키링', /인형|봉제|키링|쿠션|애착/],
    ['도미노, 블럭', /도미노|블럭|블록/],
    ['학습지, 색칠', /튼튼|워크북|워터북|학습|색칠|놀이북|한글|숫자|두들/],
    ['세이펜, 마이크', /세이펜|세이팬|레인온|레이온|마이크/],
    ['톰토미', /^(톰토미|tomtomi)\s*(와\s*친구들|공룡|캐릭터)?$/i]
  ];
  function qGroup(q) { var t = String(q).trim(); for (var i = 0; i < QGROUPS.length; i++) if (QGROUPS[i][1].test(t)) return QGROUPS[i][0]; return '기타'; }
  function qKey(q, merge) { return merge ? String(q).replace(/\s+/g, '').toLowerCase() : q; }
  function queryTop(data, from, to, merge) {
    var m = {}, tot = { visits: 0, orders: 0, rev: 0 }, brand = { visits: 0, orders: 0, rev: 0 };
    data.query.forEach(function (e) {
      if (from && !inRange(e.d, from, to)) return;
      var k = qKey(e.q, merge), o = m[k] || (m[k] = { key: k, q: e.q, visits: 0, orders: 0, rev: 0, vars: {} });
      o.visits += e.visits; o.orders += e.orders; o.rev += e.rev; o.vars[e.q] = (o.vars[e.q] || 0) + e.visits;
      tot.visits += e.visits; tot.orders += e.orders; tot.rev += e.rev;
      if (/톰토미|tomtomi/i.test(e.q)) { brand.visits += e.visits; brand.orders += e.orders; brand.rev += e.rev; }
    });
    var list = Object.keys(m).map(function (k) {
      var o = m[k], vs = Object.keys(o.vars).sort(function (a, b) { return o.vars[b] - o.vars[a]; });
      o.q = vs[0]; o.variants = vs; o.group = qGroup(o.q); o.brand = /톰토미|tomtomi/i.test(o.q); return o;
    }).sort(function (a, b) { return b.visits - a.visits || b.orders - a.orders; });
    var gm = {}; list.forEach(function (o) { var g = gm[o.group] || (gm[o.group] = { name: o.group, n: 0, visits: 0, orders: 0, rev: 0 }); g.n++; g.visits += o.visits; g.orders += o.orders; g.rev += o.rev; });
    var groups = Object.keys(gm).map(function (k) { return gm[k]; }).sort(function (a, b) { return (a.name === '기타') - (b.name === '기타') || b.visits - a.visits; });
    return { list: list, groups: groups, tot: tot, brand: brand, span: spanOf(data.query) };
  }
  // 시기별 검색어: keys(검색어 묶음 키) × 기간 단위(일/주/월) 방문, 결제
  function queryTrend(data, from, to, unit, keys, merge, byGroup) {
    var B = trendBuckets(from, to, unit), idx = {}, want = {};
    keys.forEach(function (k) { want[k] = 1; });
    var dayIdx = {}; B.forEach(function (b, i) { idx[b.key] = i; for (var d = b.from; d <= b.to; d = addDays(d, 1)) dayIdx[d] = i; }); // 날짜 → 칸 번호 (검색어 줄이 많아도 한 번씩만 봄)
    var M = {}; keys.forEach(function (k) { M[k] = B.map(function () { return { visits: 0, orders: 0 }; }); });
    var tot = B.map(function () { return 0; });
    data.query.forEach(function (e) {
      if (!inRange(e.d, from, to)) return;
      var bi = dayIdx[e.d]; if (bi === undefined) return;
      tot[bi] += e.visits;
      var k = byGroup ? qGroup(e.q) : qKey(e.q, merge); if (!want[k]) return;
      M[k][bi].visits += e.visits; M[k][bi].orders += e.orders;
    });
    return { buckets: B, rows: M, tot: tot };
  }
  // 보관 데이터: 성별, 나이별 방문 고객 (보관 기간 합계)
  function custDemo(data) {
    var m = {}, tot = 0;
    data.cust.forEach(function (e) {
      if (e.seg === '전체합산' || !e.seg) return;
      var o = m[e.seg] || (m[e.seg] = { seg: e.seg, visitCust: 0, payCust: 0, rev: 0 }); o.visitCust += e.visitCust; o.payCust += e.payCust; o.rev += e.rev; tot += e.visitCust;
    });
    var list = Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.visitCust - a.visitCust; });
    return { list: list, total: tot, span: spanOf(data.cust) };
  }

  // 상품 비교 차트용: 상품별 순매출 추이. 62일 이하는 날짜별, 그보다 길면 월별
  function productSeries(data, ids, from, to) {
    var byMonth = dayDiff(from, to) + 1 > 62, labels = [], pos = {}, d, k, want = {}, series = {};
    for (d = from; d <= to; d = addDays(d, 1)) { k = byMonth ? d.slice(0, 7) : d; if (pos[k] === undefined) { pos[k] = labels.length; labels.push(k); } }
    ids.forEach(function (id) { want[id] = 1; series[id] = labels.map(function () { return 0; }); });
    data.naverProd.forEach(function (e) { if (want[e.prodId] && inRange(e.d, from, to)) series[e.prodId][pos[byMonth ? e.d.slice(0, 7) : e.d]] += e.net; });
    return { labels: labels, series: series, unit: byMonth ? 'month' : 'day' };
  }

  function skuUnmapped(data) {
    var ix = skuIndex(data.skuMap).idx, seen = {};
    data.orders.forEach(function (e) { if (e.st === '미결제취소') return; skuKeys(e).forEach(function (k) { if (!ix[k]) seen[k] = 1; }); });
    return Object.keys(seen);
  }

  /* ───────── 옵션 → SKU 매핑표 올리기 (v5의 parseSkuMap과 같은 읽기 규칙) ─────────
   * v5와 다른 점: 통째로 바꾸지 않고 합친다. 파일에 있는 줄은 새 값으로, 파일에 없는 줄은 그대로 둔다.
   */
  function skuMapParse(rows) { // rows: 엑셀 첫 시트를 2차원 배열로 읽은 것 (첫 줄이 제목)
    var hdr = (rows[0] || []).map(function (v) { return String(v || '').trim(); });
    function col(prefix) { for (var i = 0; i < hdr.length; i++) if (hdr[i].indexOf(prefix) === 0) return i; return -1; }
    var iPid = col('네이버 상품번호'), iVal = col('옵션값'), iCode = col('확정 SKU코드'), iNm = col('코드명'), iTyp = col('구분'), iPn = col('상품명'), iNote = col('비고');
    if (iPid < 0 || iVal < 0 || iCode < 0) return null;
    var out = [], seen = {}, dup = 0, bad = 0, empty = 0;
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i], pid = String(r[iPid] || '').trim(), val = String(r[iVal] || '').trim();
      if (!pid) continue;
      if (!/^\d{6,}$/.test(pid)) { bad++; continue; }
      if (!val) val = '(없음)';
      if (val !== '(없음)') val = skuNorm(val);
      var k = pid + '|' + val;
      if (seen[k]) { dup++; continue; } seen[k] = 1;
      var codes = parseParts(r[iCode]).filter(function (c) { return c.c; });
      if (!codes.length) { empty++; continue; } // SKU코드가 빈 줄은 저장하지 않는다 (아직 안 채운 새 옵션)
      var nmRaw = iNm >= 0 ? String(r[iNm] || '').trim() : '';
      var names = codes.length === 1 ? (nmRaw ? [nmRaw] : []) : nmRaw.split(' + ').map(function (x) { return x.trim(); });
      if (names.length !== codes.length) names = [];
      out.push({ k: k, prodId: pid, val: val, typ: iTyp >= 0 ? String(r[iTyp] || '').trim() : '', pname: iPn >= 0 ? String(r[iPn] || '').trim() : '', codes: codes, names: names, note: iNote >= 0 ? String(r[iNote] || '').trim() : '' });
    }
    return { rows: out, dup: dup, bad: bad, empty: empty };
  }
  function skuCodeText(r) { return (r.codes || []).map(function (c) { return c.c + (c.q > 1 ? '*' + c.q : ''); }).join(' + '); }
  function skuMapMerge(prev, rows) {
    var m = {}, order = [], st = { added: 0, changed: 0, same: 0, kept: 0 }, touched = {};
    (prev || []).forEach(function (r) { if (!r || !r.k) return; if (!m[r.k]) order.push(r.k); m[r.k] = r; });
    rows.forEach(function (r) {
      touched[r.k] = 1;
      if (!m[r.k]) { order.push(r.k); st.added++; }
      else if (skuCodeText(m[r.k]) !== skuCodeText(r)) st.changed++; else st.same++;
      m[r.k] = r;
    });
    order.forEach(function (k) { if (!touched[k]) st.kept++; });
    return { rows: order.map(function (k) { return m[k]; }), stat: st };
  }
  // 매핑표에 없는 옵션 목록 (수량 많은 순): 매핑표 엑셀의 "새 옵션" 줄로 쓴다
  function skuUnmappedList(data) {
    var ix = skuIndex(data.skuMap).idx, seen = {}, out = [];
    data.orders.forEach(function (e) {
      if (e.st === '미결제취소') return;
      skuKeys(e).forEach(function (k) {
        if (ix[k]) return;
        if (!seen[k]) { seen[k] = { k: k, prodId: e.prodId, val: k.split('|').slice(1).join('|'), name: e.name || '', raw: e.opt || '(옵션 없음)', qty: 0, last: '' }; out.push(seen[k]); }
        seen[k].qty += e.qty || 0; if (e.d > seen[k].last) { seen[k].last = e.d; seen[k].raw = e.opt || '(옵션 없음)'; }
      });
    });
    return out.sort(function (a, b) { return b.qty - a.qty; });
  }
  // 매핑 줄마다 주문 수량, 최근 주문일, 옵션 원문 (엑셀 참고 칸)
  function skuMapStats(data) {
    var st = {};
    data.orders.forEach(function (e) { if (e.st === '미결제취소') return; skuKeys(e).forEach(function (k) { var s = st[k] = st[k] || { q: 0, last: '', raw: '' }; s.q += e.qty || 0; if (e.d >= s.last) { s.last = e.d; s.raw = e.opt || '(옵션 없음)'; } }); });
    return st;
  }

  /* ───────── 백업에서 되돌리기 ─────────
   * 백업 파일을 클라우드의 줄(채널, 날짜) 단위로 다시 묶어 지금 클라우드와 비교한다.
   *  - 새 백업(v6.rows 색인 있음): 줄 경계를 그대로 되살린다
   *  - 옛 백업(색인 없음): 각 항목의 날짜(d)로 묶는다. 매핑표는 'map', 웹훅은 'webhook', 원가표는 판 번호가 줄 이름
   * 비교 결과: missing = 백업에만 있음(클라우드에서 사라짐), diff = 둘 다 있는데 값이 다름, same = 같음, cloudOnly = 백업 뒤에 생김(건드리지 않음)
   */
  function backupRows(file) {
    var A = file && file.ARCHIVE; if (!A || typeof A !== 'object') return null;
    var out = {}, idx = file.v6 && file.v6.rows, nokey = {};
    if (Array.isArray(idx)) {
      var pos = {};
      idx.forEach(function (x) { var ch = x[0], arr = A[ch], p = pos[ch] || 0; if (!Array.isArray(arr)) return; (out[ch] = out[ch] || {})[x[1]] = arr.slice(p, p + x[2]); pos[ch] = p + x[2]; });
      return { rows: out, exact: true, nokey: nokey, at: (file.v6 && file.v6.at) || '' };
    }
    Object.keys(A).forEach(function (ch) {
      if (!Array.isArray(A[ch])) return;
      A[ch].forEach(function (e) {
        if (!e) return;
        var k = ch === 'skuMap' ? 'map' : ch === 'slackConfig' ? 'webhook' : ch === 'skuCost' ? e.ver : (e.d || e.date);
        if (!k) { nokey[ch] = (nokey[ch] || 0) + 1; return; }
        k = String(k); var m = out[ch] = out[ch] || {}; (m[k] = m[k] || []).push(e);
      });
    });
    return { rows: out, exact: false, nokey: nokey, at: (file.v6 && file.v6.at) || '' };
  }
  function canonJson(v) { // 키 순서와 상관없이 같은 값이면 같은 글자가 되게
    if (Array.isArray(v)) return '[' + v.map(canonJson).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canonJson(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function rowCanon(arr) { return (arr || []).map(canonJson).sort().join('\n'); } // 줄 안의 항목 순서도 상관없이
  function restoreDiff(bk, cloud, skip) {
    var out = [];
    Object.keys(bk).sort().forEach(function (ch) {
      if (skip && skip[ch]) return;
      var B = bk[ch], Cl = (cloud && cloud[ch]) || {}, t = { ch: ch, missing: [], diff: [], same: 0, cloudOnly: 0 };
      Object.keys(B).sort().forEach(function (d) { if (!Cl[d]) t.missing.push(d); else if (rowCanon(B[d]) !== rowCanon(Cl[d])) t.diff.push(d); else t.same++; });
      Object.keys(Cl).forEach(function (d) { if (!B[d]) t.cloudOnly++; });
      out.push(t);
    });
    return out;
  }

  /* ───────── 판매 파일과 주문 파일 대조 (v5.36과 같은 규칙) ───────── */
  function orderCheck(data) {
    var ord = {}, sal = {}, salDates = {}, ordDates = {};
    data.orders.forEach(function (e) {
      ordDates[e.d] = 1; if (e.st === '미결제취소') return;
      var k = e.d + '|' + e.prodId; ord[k] = (ord[k] || 0) + e.qty;
    });
    data.naverProd.forEach(function (e) {
      salDates[e.d] = 1; if (!e.prodId) return;
      var k = e.d + '|' + e.prodId; sal[k] = (sal[k] || 0) + e.qty;
    });
    var keys = {}, diff = [];
    Object.keys(ord).forEach(function (k) { keys[k] = 1; }); Object.keys(sal).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      var p = k.split('|'), d = p[0];
      if (!ordDates[d] || !salDates[d]) return;
      var a = sal[k] || 0, b = ord[k] || 0;
      if (a !== b) diff.push({ d: d, prodId: p[1], sales: a, order: b, gap: b - a });
    });
    diff.sort(function (x, y) { return x.d < y.d ? -1 : x.d > y.d ? 1 : 0; });
    var shifted = 0;
    for (var i = 0; i < diff.length; i++) {
      var x = diff[i]; if (x.gap <= 0) continue;
      for (var j = i + 1; j < diff.length && x.gap > 0; j++) {
        var y = diff[j]; if (y.prodId !== x.prodId || y.gap >= 0) continue;
        if (dayDiff(x.d, y.d) > 7) break;
        var mm = Math.min(x.gap, -y.gap); x.gap -= mm; y.gap += mm; shifted += mm;
      }
    }
    return { diff: diff.filter(function (e) { return e.gap !== 0; }), shifted: shifted };
  }

  /* ───────── 확인할 것: 평소와 다른 것만 최대 3개 ─────────
   * 규칙은 단순하게, 왜 떴는지 한 줄로 설명할 수 있는 것만 둔다.
   */
  function signals(data, cur, prev, sCur, sPrev) {
    var out = [];
    function won(n) { return Math.round(n).toLocaleString('ko-KR') + '원'; }
    function pct(p) { return (p > 0 ? '+' : '') + Math.round(p * 100) + '%'; }

    // 1) 광고비는 늘었는데 네이버 순매출은 줄었을 때
    if (sPrev.adStore > 0 && sCur.adStore > sPrev.adStore * 1.1 && sCur.naverNet < sPrev.naverNet * 0.9) {
      out.push({ level: 'warn', score: 100, title: '광고비는 늘고 네이버 매출은 줄었어요',
        desc: '광고비 ' + pct(delta(sCur.adStore, sPrev.adStore).pct) + ', 순매출 ' + pct(delta(sCur.naverNet, sPrev.naverNet).pct) });
    }
    // 2) 스토어 ROAS가 30% 이상 떨어졌을 때
    if (sCur.storeRoas !== null && sPrev.storeRoas !== null && sCur.storeRoas < sPrev.storeRoas * 0.7) {
      out.push({ level: 'warn', score: 90, title: '스토어 ROAS가 크게 떨어졌어요',
        desc: Math.round(sPrev.storeRoas * 100) + '%에서 ' + Math.round(sCur.storeRoas * 100) + '%로' });
    }
    // 3) 채널별 매출이 30% 이상 움직였을 때 (이전 기간 10만원 이상일 때만)
    [['naverNet', '네이버 순매출'], ['coupang', '쿠팡로켓'], ['other', '기타마켓']].forEach(function (c) {
      var a = sCur[c[0]], b = sPrev[c[0]];
      if (b < 100000 && a < 100000) return;
      var d = delta(a, b);
      if (d.pct === null) { if (a >= 100000) out.push({ level: 'up', score: 40, title: c[1] + ' 새로 발생', desc: won(a) }); return; }
      if (Math.abs(d.pct) < 0.3) return;
      out.push({ level: d.pct > 0 ? 'up' : 'down', score: 50 + Math.min(40, Math.abs(d.diff) / 500000), title: c[1] + ' ' + pct(d.pct), desc: '이전 ' + won(b) + ', 이번 ' + won(a) });
    });
    // 4) SKU 판매 수량이 가장 크게 변한 것 1개 (10개 이상 차이)
    if (data.skuMap.length && data.orders.length) {
      var a = skuAggregate(data, cur.from, cur.to), b = skuAggregate(data, prev.from, prev.to), pm = {}, best = null;
      b.forEach(function (o) { pm[o.code] = o; });
      a.forEach(function (o) { var p = pm[o.code] ? pm[o.code].net : 0; var df = o.net - p; if (o.code.charAt(0) !== '(' && Math.abs(df) >= 10 && (!best || Math.abs(df) > Math.abs(best.df))) best = { o: o, p: p, df: df }; });
      b.forEach(function (o) { var has = a.some(function (x) { return x.code === o.code; }); if (!has && o.code.charAt(0) !== '(' && o.net >= 10 && (!best || o.net > Math.abs(best.df))) best = { o: { code: o.code, name: o.name, net: 0 }, p: o.net, df: -o.net }; });
      if (best) out.push({ level: best.df > 0 ? 'up' : 'down', score: 45, title: (best.o.name || best.o.code) + ' ' + best.o.net.toLocaleString('ko-KR') + '개',
        desc: '이전 ' + best.p.toLocaleString('ko-KR') + '개 대비 ' + (best.df > 0 ? '+' : '') + best.df.toLocaleString('ko-KR') + '개' });
    }
    out.sort(function (x, y) { return y.score - x.score; });
    return out.slice(0, 3);
  }

  /* ───────── 데이터 상태 ───────── */
  function lastDate(rows) { var m = ''; rows.forEach(function (e) { if (e.d > m) m = e.d; }); return m; }
  function health(data, today) {
    var chk = data.orders.length ? orderCheck(data) : null;
    return {
      lastNaver: lastDate(data.naver), lastCoupang: lastDate(data.coupang), lastOrders: lastDate(data.orders),
      lastSa: lastDate(data.ads.sa), lastMeta: lastDate(data.ads.meta),
      orders: data.orders.length, mapRows: data.skuMap.length,
      unmapped: data.skuMap.length ? skuUnmapped(data).length : null,
      mismatch: chk ? chk.diff.length : null, shifted: chk ? chk.shifted : null,
      naverStale: today && data.span.naver.last ? dayDiff(data.span.naver.last, today) : null
    };
  }

  return {
    num: num, normDate: normDate, addDays: addDays, dayDiff: dayDiff, normalize: normalize,
    prevPeriod: prevPeriod, lastYear: lastYear, preset: preset,
    summary: summary, monthPace: monthPace, shiftRange: shiftRange, delta: delta, daily: daily, bucket: bucket, autoUnit: autoUnit,
    dailyFull: dailyFull, bucketFull: bucketFull, totalFull: totalFull, coupangTop: coupangTop, otherByMarket: otherByMarket, otherRows: otherRows,
    adsDaily: adsDaily, adsBucket: adsBucket, adsTotal: adsTotal, adsBreakdown: adsBreakdown, metaAds: metaAds, metaDaily: metaDaily, metaTraffic: metaTraffic, metaKey: metaKey, setOpts: setOpts, opt: opt, OPT_DEFAULT: OPT_DEFAULT, ratio: ratio,
    backupRows: backupRows, restoreDiff: restoreDiff, canonJson: canonJson,
    skuMapParse: skuMapParse, skuMapMerge: skuMapMerge, skuUnmappedList: skuUnmappedList, skuMapStats: skuMapStats, skuCodeText: skuCodeText,
    skuAggregate: skuAggregate, skuUnmapped: skuUnmapped, skuParseOpt: skuParseOpt, orderCheck: orderCheck,
    costPick: costPick, costIndex: costIndex, costAt: costAt, costMerge: costMerge, products: products, productSeries: productSeries, items: items, itemOrder: itemOrder, adTree: adTree, adPathSeries: adPathSeries, adItemDaily: adItemDaily, adItemList: adItemList, adCreatives: adCreatives, saCreativeStats: saCreativeStats, saCreativeDaily: saCreativeDaily, coupAdCode: coupAdCode, AD_OTHER: AD_OTHER, trafficDaily: trafficDaily, trafficBucket: trafficBucket, trafficTotal: trafficTotal, trafficPaths: trafficPaths, trafficItems: trafficItems, queryTrend: queryTrend, QGROUPS: QGROUPS, qGroup: qGroup, profit: profit, PF_KEYS: PF_KEYS, courierSpan: courierSpan, feeSpan: feeSpan, profitUnit: profitUnit, profitTrend: profitTrend, trafficOrder: trafficOrder, pageCodes: pageCodes, queryTop: queryTop, custDemo: custDemo, itemSeries: itemSeries, itemMaster: itemMaster, NONE: NONE, COUP_MAP: COUP_MAP,
    supplyList: supplyList, otherSaleList: otherSaleList, supplyBoxes: supplyBoxes,
    itemInfo: itemInfo, priceAt: priceAt, priceMerge: priceMerge, ITEM_PARTS: ITEM_PARTS, partsOf: partsOf, parseParts: parseParts, itemCostAt: function (data, code, d) { return itemCost(costIndex(data.costVer), code, d); }, kakaoOrders: kakaoOrders, kakaoMapOf: kakaoMapOf, KAKAO_MAP: KAKAO_MAP, isNoErp: isNoErp,
    itemTrend: itemTrend, itemOther: itemOther, itemDays: itemDays, trendBuckets: trendBuckets,
    adPlanRef: adPlanRef, adPlanCalc: adPlanCalc,
    promoList: promoList, promoCalc: promoCalc, promoDaily: promoDaily, promoBase: promoBase, promoRange: promoRange,
    signals: signals, health: health
  };
});
