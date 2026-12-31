/* 올린 데이터 한 파일로 받기 (2026-12-31 예영 요청)
 * 화면 표가 아니라 데이터 관리에 올려 저장된 기록을 종류별 시트로 펼친다. 데이터 시트에는 합계 줄을 넣지 않는다 (피벗에서 두 번 세지 않게).
 * 맨 앞 '안내' 시트: 시트별 줄 수, 날짜 범위, 그리고 시트 합계와 대시보드 숫자 대조.
 * 새 칸이 저장되기 시작하면 이름표가 없어도 맨 뒤에 원래 칸 이름으로 붙는다 (조용히 빠지지 않게).
 * 이미지, 웹훅, 원가표, 제보는 넣지 않는다. */
(function (root) {
  'use strict';
  var C = root.TTCalc || (typeof require !== 'undefined' ? require('./calc.js') : null);
  function num(v) { if (typeof v === 'number') return isFinite(v) ? v : 0; var n = parseFloat(String(v === null || v === undefined ? '' : v).replace(/[,\s원%]/g, '')); return isFinite(n) ? n : 0; }
  function day(v) { var m = String(v || '').match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/); return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : ''; }
  // 엑셀 날짜 칸 (시간대 영향이 없게 날짜 번호로 직접 만든다)
  function xd(ds) { var p = ds.split('-'); return { t: 'n', v: Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000) + 25569, z: 'yyyy-mm-dd' }; }
  var HIDE = { isArchive: 1, src: 1, date: 1, id: 1, updated: 1, old: 1 };

  // cols: [이름, 저장 칸 이름 또는 함수, 'd' 날짜 / 'n' 숫자 / 's' 글자, 함수일 때 쓴 칸들]
  function table(rows, cols) {
    var used = {}, extra = {};
    cols.forEach(function (c) { (typeof c[1] === 'string' ? [c[1]] : []).concat(c[3] || []).forEach(function (k) { used[k] = 1; }); });
    rows.forEach(function (e) { Object.keys(e).forEach(function (k) { if (!used[k] && !HIDE[k] && typeof e[k] !== 'object') extra[k] = 1; }); });
    cols = cols.concat(Object.keys(extra).map(function (k) { return [k, k, '']; }));
    var body = rows.map(function (e) {
      return cols.map(function (c) {
        var v = typeof c[1] === 'function' ? c[1](e) : e[c[1]];
        if (v === undefined || v === null || v === '') return '';
        if (c[2] === 'd') { var d = day(v); return d ? xd(d) : String(v); }
        if (c[2] === 'n') return typeof v === 'number' ? v : /^[-+]?[\d,.\s]+(원|%)?$/.test(String(v)) ? num(v) : String(v);
        if (c[2] === 's') return String(v);
        return v;
      });
    });
    // 모든 줄이 빈 칸인 열은 뺀다
    var keep = cols.map(function (c, i) { return i === 0 || body.some(function (r) { return r[i] !== ''; }); });
    function cut(r) { return r.filter(function (x, i) { return keep[i]; }); }
    return [cut(cols.map(function (c) { return c[0]; }))].concat(body.map(cut));
  }

  var AD = [['노출', 'imp', 'n'], ['클릭', 'clicks', 'n'], ['광고비', 'cost', 'n'], ['전환', 'conv', 'n'], ['광고매출', 'rev', 'n']];
  function byDay(list) {
    var m = {}; list.forEach(function (e) { var o = m[e.d] || (m[e.d] = { d: e.d, imp: 0, clicks: 0, cost: 0, conv: 0, rev: 0 }); ['imp', 'clicks', 'cost', 'conv', 'rev'].forEach(function (k) { o[k] += num(e[k]); }); });
    return Object.keys(m).map(function (k) { return m[k]; });
  }
  function netOf(e) { return e.src === 'newSales' ? num(e.r) : num(e.r) - num(e.refund); }
  function pc(v) { return v === undefined || v === null || v === '' || num(v) > 1 ? '' : Math.round(num(v) * 1000) / 10; } // 0~1 비율 → %. 1이 넘는 값은 옛 파서가 비율을 더해 버린 것이라 비움
  function divOf(e) { return e.div || e.type || ''; }
  function stockSign(e) { var v = divOf(e); return v === '반출' ? -1 : v === '발주' ? 1 : 0; }

  function build(raw, data, from, to) {
    function pick(list) { // 기간 안의 줄만, 날짜 순 (같은 날은 저장된 순서)
      return (list || []).map(function (e, i) { return { e: e, d: day(e && (e.d || e.date)), i: i }; }).filter(function (x) { return x.d && x.d >= from && x.d <= to; })
        .sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.i - b.i; }).map(function (x) { var o = {}, k; for (k in x.e) o[k] = x.e[k]; o.d = x.d; return o; });
    }
    function sum(rows, f) { return rows.reduce(function (a, e) { return a + (typeof f === 'function' ? f(e) : num(e[f])); }, 0); }
    var S = C.summary(data, from, to), sheets = [], checks = [];
    function sheet(name, what, rows, cols) { sheets.push({ name: name, what: what, n: rows.length, first: rows.length ? rows[0].d : '', last: rows.length ? rows[rows.length - 1].d : '', rows: rows.length ? table(rows, cols) : null }); }
    function check(name, what, a, b) { checks.push({ name: name, what: what, sheet: Math.round(a), dash: Math.round(b), diff: Math.round(a) - Math.round(b) }); }
    var D = ['날짜', 'd', 'd'];

    var nv = pick(raw.naver);
    // 저장 모양이 시기마다 다르다: ~2026-03-22은 시간대별로 하루 여러 줄, 그 뒤는 하루 한 줄. 이 시트는 늘 하루 한 줄로 더하고, 시간대별 원래 줄은 따로 (2026-12-31 예영 발견)
    // 옛 양식에서 0으로 채워져 있던 '모름' 칸(방문 등)은 0이 아니라 빈 칸으로 둔다. 비율과 주문당 값은 더하지 않고 다시 계산
    var dm = {}, SUMK = ['o', 'qty', 'buyer', 'refund', 'refund_cnt', 'refund_qty', 'coupon', 'prod_coupon', 'order_coupon', 'ship', 'visits'];
    nv.forEach(function (e) {
      var o = dm[e.d] || (dm[e.d] = { d: e.d, gross: 0, net: 0, so: 0, sr: 0, mo: 0, mr: 0 });
      o.gross += e.src === 'newSales' ? num(e.rev_gross) : num(e.r); o.net += netOf(e);
      if (e.time) { o.so += num(e.o); o.sr += num(e.r); o.mo += num(e.mob_ord) * num(e.o); o.mr += num(e.mob_rev) * num(e.r); } // 원래 값은 0~1 비율. 하루 비율은 주문수, 금액으로 가중
      SUMK.forEach(function (k) { if (e[k] !== undefined && e[k] !== null && e[k] !== '') o[k] = (o[k] || 0) + num(e[k]); });
    });
    var nd = Object.keys(dm).sort().map(function (k) { return dm[k]; }), WD = ['일', '월', '화', '수', '목', '금', '토'];
    function per(a, b, m) { return num(b) > 0 ? Math.round(num(a) / num(b) * m) / m : ''; }
    sheet('네이버_일별판매', '네이버 판매 (sales_), 하루 한 줄', nd, [D, ['요일', function (e) { return WD[new Date(e.d + 'T00:00:00Z').getUTCDay()]; }, 's'], ['방문수', function (e) { return e.visits > 0 ? e.visits : ''; }, 'n', ['visits']], ['주문수', 'o', 'n'], ['판매수량', 'qty', 'n'], ['구매자수', 'buyer', 'n'], ['구매전환율(%)', function (e) { return e.visits > 0 ? per(num(e.o) * 100, e.visits, 10) : ''; }, 'n'],
      ['총 판매금액', 'gross', 'n'], ['환불금액', 'refund', 'n'], ['순매출', 'net', 'n'], ['주문당 금액', function (e) { return per(e.gross, e.o, 1); }, 'n'], ['주문당 수량', function (e) { return per(e.qty, e.o, 10); }, 'n'], ['환불건수', 'refund_cnt', 'n'], ['환불수량', 'refund_qty', 'n'],
      ['쿠폰 합계', 'coupon', 'n'], ['상품쿠폰', 'prod_coupon', 'n'], ['주문쿠폰', 'order_coupon', 'n'], ['배송비', 'ship', 'n'], ['모바일 주문 비율(%)', function (e) { return per(e.mo * 100, e.so, 10); }, 'n', ['so', 'mo']], ['모바일 매출 비율(%)', function (e) { return per(e.mr * 100, e.sr, 10); }, 'n', ['sr', 'mr']]]);
    check('네이버_일별판매', '네이버 순매출', sum(nd, 'net'), S.naverNet);
    sheet('네이버_시간대별', '네이버 판매 (sales_), 시간대별 기록이 있는 날만 (2026-03-22까지)', nv.filter(function (e) { return e.time; }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.time < b.time ? -1 : 1; }), [D, ['시간대', 'time', 's'], ['요일', 'dow', 's'], ['주문수', 'o', 'n'], ['판매수량', 'qty', 'n'], ['구매자수', 'buyer', 'n'], ['총 판매금액', 'r', 'n'], ['환불금액', 'refund', 'n'], ['순매출', netOf, 'n'], ['환불건수', 'refund_cnt', 'n'], ['환불수량', 'refund_qty', 'n'], ['환불율(%)', function (e) { return e.refund_pct === undefined ? '' : Math.round(num(e.refund_pct) * 1000) / 10; }, 'n', ['refund_pct']], ['환불수량 비율(%)', function (e) { return e.refund_qty_pct === undefined ? '' : Math.round(num(e.refund_qty_pct) * 1000) / 10; }, 'n', ['refund_qty_pct']], ['쿠폰 합계', 'coupon', 'n'], ['상품쿠폰', 'prod_coupon', 'n'], ['주문쿠폰', 'order_coupon', 'n'], ['배송비', 'ship', 'n'], ['주문당 금액', 'unit_rev', 'n'], ['주문당 수량', 'unit_qty', 'n'], ['모바일 주문 비율(%)', function (e) { return pc(e.mob_ord); }, 'n', ['mob_ord']], ['모바일 매출 비율(%)', function (e) { return pc(e.mob_rev); }, 'n', ['mob_rev']]]);

    sheet('네이버_상품별판매', '네이버 판매 (sales_) 상품별', pick(raw.naverProd), [D, ['상품번호', function (e) { return e.prodId || e.pid || ''; }, 's', ['prodId', 'pid']], ['상품명', 'name', 's'], ['주문수', function (e) { return e.o !== undefined ? e.o : e.orders; }, 'n', ['o', 'orders']], ['판매수량', 'qty', 'n'], ['판매금액', 'rev', 'n'], ['방문수', 'visits', 'n'], ['구매전환율(%)', 'cvr', 'n'], ['환불금액', 'refund', 'n'], ['환불건수', 'refund_cnt', 'n'], ['환불수량', 'refund_qty', 'n'], ['환불율(%)', function (e) { return e.refund_pct === undefined ? '' : Math.round(num(e.refund_pct) * 1000) / 10; }, 'n', ['refund_pct']], ['환불수량 비율(%)', function (e) { return e.refund_qty_pct === undefined ? '' : Math.round(num(e.refund_qty_pct) * 1000) / 10; }, 'n', ['refund_qty_pct']],
      ['쿠폰 합계', 'coupon', 'n'], ['상품쿠폰', 'prod_coupon', 'n'], ['주문쿠폰', 'order_coupon', 'n'], ['개당 금액', 'unit_rev', 'n'], ['모바일 수량 비율(%)', function (e) { return pc(e.mob_qty); }, 'n', ['mob_qty']], ['모바일 매출 비율(%)', function (e) { return pc(e.mob_rev); }, 'n', ['mob_rev']], ['마진', 'margin', 'n'], ['대분류', 'cat1', 's'], ['중분류', 'cat2', 's'], ['소분류', 'cat3', 's'], ['세분류', 'cat4', 's'], ['복원 메모', 'restored', 's']]);
    sheet('네이버_주문조회', '네이버 주문조회', pick(raw.naverOrder), [D, ['주문번호', 'oid', 's'], ['상품번호', 'prodId', 's'], ['상품명', 'name', 's'], ['옵션', 'opt', 's'], ['수량', 'qty', 'n'], ['주문상태', 'st', 's'], ['클레임', 'claim', 's']]);
    sheet('네이버_유입경로', '네이버 유입 (visit_)', pick(raw.naverVisit), [D, ['경로 1', 'path1', 's'], ['경로 2', 'path2', 's'], ['경로 3', 'path3', 's'], ['방문수', 'visits', 'n'], ['주문수', 'orders', 'n'], ['구매전환율(%)', 'cvr', 'n'], ['결제금액', 'rev', 'n']]);
    sheet('네이버_상품별유입', '네이버 유입 (visit_) 상품별', pick(raw.naverProdVisit), [D, ['상품번호', 'prodId', 's'], ['상품명', 'name', 's'], ['방문수', 'visits', 'n'], ['주문수', 'orders', 'n'], ['구매전환율(%)', 'cvr', 'n'], ['결제금액', 'rev', 'n'], ['채널', 'channel', 's'], ['브랜드', 'brand', 's'], ['대분류', 'cat1', 's'], ['중분류', 'cat2', 's'], ['소분류', 'cat3', 's'], ['세분류', 'cat4', 's']]);
    sheet('네이버_검색어', '네이버 검색어 유입 (query_)', pick(raw.naverQuery), [D, ['검색어', 'query', 's'], ['검색어 묶음', function (e) { return C.qGroup(e.query); }, 's'], ['방문수', 'visits', 'n'], ['주문수', 'orders', 'n'], ['구매전환율(%)', 'cvr', 'n'], ['결제금액', 'rev', 'n']]);
    sheet('네이버_신규재구매', '네이버 고객 (2026-07 수집 중단)', pick(raw.naverCustNew), [['시작일', 'd', 'd'], ['기간', 'period', 's'], ['고객 구분', 'seg', 's'], ['방문 고객수', 'visitCust', 'n'], ['방문 비중(%)', 'visitPct', 'n'], ['결제 고객수', 'payCust', 'n'], ['결제 비중(%)', 'payPct', 'n'], ['구매전환율(%)', 'cvr', 'n'], ['결제금액', 'rev', 'n'], ['금액 비중(%)', 'revPct', 'n'], ['객단가', 'aov', 'n']]);
    sheet('네이버_성별나이', '네이버 고객 (2026-07 수집 중단)', pick(raw.naverCustDemo), [['시작일', 'd', 'd']]);
    sheet('네이버_정산수수료', '네이버 건별 정산내역 (수수료 상세)', pick(raw.naverFee), [['주문일', 'd', 'd'], ['정산기준일', 'sd', 'd'], ['상품주문번호', 'po', 's'], ['구분', function (e) { return e.k === 'ship' ? '배송비' : '상품'; }, 's', ['k']], ['수수료 종류', function (e) { return e.t === 'pay' ? 'Npay 결제' : e.t === 'inflow' ? '유입(매출연동)' : e.t; }, 's', ['t']], ['결제수단', 'pay', 's'], ['유입경로', 'path', 's'], ['정산상태', 'st', 's'], ['수수료 기준금액', 'base', 'n'], ['수수료', 'fee', 'n']]);

    var sa = pick(byDay(data.ads.sa));
    sheet('네이버SA_일별', '네이버 SA', sa, [D].concat(AD));
    check('네이버SA_일별', '네이버 SA 광고비', sum(sa, 'cost'), S.adSa);
    var kw = pick((raw.naverAdDetail || []).concat(data.adDet.sa.filter(function (e) { return e.old; })));
    sheet('네이버SA_상세', '네이버 SA (캠페인, 광고그룹, 소재)', kw, [D, ['캠페인 유형', 'type', 's'], ['캠페인', 'camp', 's'], ['광고그룹', 'group', 's'], ['키워드', 'kw', 's'], ['소재', 'ad', 's']].concat(AD));
    check('네이버SA_상세', '네이버 SA 광고비', sum(kw, 'cost'), S.adSa);
    var mt = pick(data.adDet.meta);
    sheet('메타', '메타 (캠페인, 광고 세트, 소재)', mt, [D, ['캠페인', 'camp', 's'], ['광고 세트', 'set', 's'], ['소재', 'ad', 's'], ['광고 ID', 'adId', 's'], ['노출', 'imp', 'n'], ['도달', 'reach', 'n'], ['클릭(전체)', 'clicks', 'n'], ['링크 클릭', 'link', 'n'], ['광고비', 'cost', 'n'], ['랜딩 페이지 조회', 'lpv', 'n'], ['결과', 'res', 'n'], ['결과 유형', 'resType', 's']]);
    check('메타', '메타 광고비', sum(mt, 'cost'), S.adMeta);
    var bs = pick(raw.naverAdBoost);
    sheet('애드부스트', '애드부스트', bs, [D].concat(AD.slice(0, 4), [['CTR(%)', 'ctr', 'n'], ['ROAS(%)', 'roas', 'n']]));
    check('애드부스트', '애드부스트 광고비', sum(bs, 'cost'), S.adBoost);
    var ca = pick(byDay(data.ads.coupang));
    sheet('쿠팡애즈_일별', '쿠팡애즈', ca, [D].concat(AD));
    check('쿠팡애즈_일별', '쿠팡애즈 광고비', sum(ca, 'cost'), S.coupAdCost);
    var cd = pick(data.adDet.coupang);
    sheet('쿠팡애즈_상세', '쿠팡애즈 (캠페인, 광고그룹, 상품)', cd, [D, ['캠페인', 'camp', 's'], ['광고그룹', 'group', 's'], ['광고집행 상품', 'prod', 's'], ['전환 상품', 'convProd', 's']].concat(AD, [['판매수량', 'qty', 'n']]));
    check('쿠팡애즈_상세', '쿠팡애즈 광고비', sum(cd, 'cost'), S.coupAdCost);

    function amt(e) { return stockSign(e) * Math.abs(num(e.a || e.amount)); }
    var st = pick(raw.coupStock);
    sheet('쿠팡_입고', '쿠팡 입고 (coupang_stocked)', st, [D, ['시각', 't', 's'], ['구분', divOf, 's', ['div', 'type']], ['발주번호', 'no', 's'], ['SKU번호', 'skuNo', 's'], ['상품명', function (e) { return e.sku || e.skuName || ''; }, 's', ['sku', 'skuName']], ['물류센터', function (e) { return e.wh || e.center || ''; }, 's', ['wh', 'center']], ['세금타입', 'tax', 's'], ['수량', 'qty', 'n'], ['단가(VAT 포함)', 'unit', 'n'], ['개당 공급가액', 'supply', 'n'], ['개당 세액', 'taxAmt', 'n'], ['총액(VAT 포함)', 'totalUnit', 'n'], ['총 공급가액', function (e) { return num(e.a || e.amount); }, 'n', ['a', 'amount']], ['총 세액', 'totalTax', 'n'], ['매출 반영액(반출은 -)', amt, 'n'], ['계산서번호', 'invoice', 's'], ['지급일', 'pay', 'd']]);
    check('쿠팡_입고', '쿠팡로켓 입고 금액', sum(st, amt), S.coupang);

    // 카카오: 같은 주문번호가 여러 번 저장돼 있으면 화면과 같이 마지막 것 하나만
    var last = {}, okBy = {}; (raw.kakaoOrder || []).forEach(function (e) { if (e && e.ord) last[e.ord] = e; });
    (data.kakao || []).forEach(function (e) { okBy[e.ord] = e; });
    var kk = pick(Object.keys(last).map(function (k) { return last[k]; })), kAmt = function (e) { var o = okBy[e.ord]; return o && o.ok ? o.amt : 0; };
    sheet('카카오_주문', '카카오 선물하기 주문', kk, [D, ['주문번호', 'ord', 's'], ['결제일', 'pay', 's'], ['주문상태', 'st', 's'], ['채널', 'ch', 's'], ['상품번호', 'pid', 's'], ['상품명', 'name', 's'], ['옵션', 'opt', 's'], ['품목코드', function (e) { var o = okBy[e.ord]; return (o && o.item) || e.code || ''; }, 's', ['code']], ['수량', 'qty', 'n'], ['금액', 'amt', 'n'], ['매출 반영액(취소, 환불 0)', kAmt, 'n'], ['취소일', 'cancel', 's'], ['환불일', 'refund', 's']]);
    var os = pick(data.otherSale);
    sheet('기타몰_매출', '기타몰 매출 입력', os, [D, ['몰', 'm', 's'], ['품목코드', 'code', 's'], ['상품명', 'product', 's'], ['수량', 'qty', 'n'], ['매출액', 'a', 'n'], ['메모', 'memo', 's']]);
    check('카카오_주문 + 기타몰_매출', '기타마켓 매출', sum(kk, kAmt) + sum(os, 'a'), S.other);
    sheet('택배_송장', 'CJ 택배 송장별 정산', pick(raw.courier), [['집화일', 'd', 'd'], ['운송장번호', 'no', 's'], ['품명', 'nm', 's'], ['박스', 'box', 's'], ['운임', 'fee', 'n'], ['쿠팡 입고', function (e) { return e.cp ? 'O' : ''; }, 's', ['cp']]]);

    var guide = [['톰토미 올린 데이터 모음'], ['기간', xd(from), xd(to)], ['데이터 기준일', xd(data.last)], ['주의', '데이터 시트에는 합계 줄 없음 (피벗에서 두 번 세지 않게). 구매자 이름, 주소, 전화번호는 대시보드에 저장하지 않아 없음'], ['빈 칸', '0이 아니라 그 시기 파일에 없던 값 (예: 네이버 방문수는 새 양식 파일을 올린 날만 있음)'], [],
      ['시트', '올린 파일', '줄 수', '첫 날짜', '마지막 날짜']];
    sheets.forEach(function (s) { guide.push([s.name, s.what, s.n, s.first ? xd(s.first) : '이 기간 기록 없음', s.last ? xd(s.last) : '']); });
    guide.push([], ['대시보드 숫자와 대조'], ['시트', '항목', '시트 합계', '대시보드', '차이', '결과']);
    checks.forEach(function (c) { guide.push([c.name, c.what, c.sheet, c.dash, c.diff, Math.abs(c.diff) <= 1 ? '일치' : '확인 필요']); });
    return { guide: guide, sheets: sheets.filter(function (s) { return s.rows; }), empty: sheets.filter(function (s) { return !s.rows; }).map(function (s) { return s.name; }), checks: checks };
  }

  function toBook(X, B) {
    var wb = X.utils.book_new();
    function add(name, rows, head) {
      var ws = X.utils.aoa_to_sheet(rows), w = [];
      rows.slice(0, 400).forEach(function (r) { r.forEach(function (v, i) { if (rows === B.guide && r.length < 3) return; var s = v && v.z ? '0000-00-00' : typeof v === 'number' ? v.toLocaleString('ko-KR') : String(v === undefined || v === null ? '' : v), l = 0; for (var k = 0; k < s.length; k++) l += s.charCodeAt(k) > 255 ? 2 : 1; if (l > (w[i] || 6)) w[i] = l; }); });
      ws['!cols'] = w.map(function (n) { return { wch: Math.min(52, n + 3) }; });
      var ref = X.utils.decode_range(ws['!ref']);
      if (head) ws['!autofilter'] = { ref: ws['!ref'] };
      for (var a in ws) if (a[0] !== '!' && ws[a].t === 'n' && !ws[a].z && Math.abs(ws[a].v) >= 1000) ws[a].z = '#,##0';
      X.utils.book_append_sheet(wb, ws, name); return ref;
    }
    add('안내', B.guide);
    B.sheets.forEach(function (s) { add(s.name, s.rows, true); });
    return wb;
  }
  var api = { build: build, toBook: toBook };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TTRawExport = api;
})(typeof window !== 'undefined' ? window : globalThis);
