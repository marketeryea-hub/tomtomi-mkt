/* 톰토미 대시보드 v6 — 광고 상세 저장 (캠페인, 광고그룹, 소재/상품 단위)
 *
 * 왜 따로 있나: v5 파서는 광고 파일의 상세 줄을 읽기는 했지만 클라우드에는 일별 합계(naverAd, coupAd)만 저장했다.
 * 그래서 2026-04-16부터 상세가 사라졌다. 여기서는 같은 파일에서 상세 줄을 칸 이름으로 읽어
 * naverAdDetail, coupAdDetail 채널에 (채널, 날짜) 한 줄씩 저장한다. 일별 합계 계산(v5 파서)은 건드리지 않는다.
 */
(function (root) {
  'use strict';
  function num(v) {
    if (v === null || v === undefined || v === '' || v === '-') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v).replace(/[,%원\s"]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function day(v) {
    if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2);
    var s = String(v === null || v === undefined ? '' : v).trim(), m;
    if ((m = s.match(/^(\d{4})(\d{2})(\d{2})(\.0+)?$/))) return m[1] + '-' + m[2] + '-' + m[3]; // 쿠팡: 20261114
    if ((m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/))) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    return null;
  }
  function splitCSV(line) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (c === ',' && !q) { out.push(cur.trim()); cur = ''; }
      else cur += c;
    }
    out.push(cur.trim());
    return out;
  }
  // 칸 이름으로 위치 찾기 (정확히 같은 이름 우선, 없으면 포함하는 이름)
  function finder(hdr) {
    return function (names, def) {
      var i, j;
      for (j = 0; j < names.length; j++) { i = hdr.indexOf(names[j]); if (i >= 0) return i; }
      for (j = 0; j < names.length; j++) for (i = 0; i < hdr.length; i++) if (hdr[i].indexOf(names[j]) >= 0) return i;
      return def === undefined ? -1 : def;
    };
  }
  function nonzero(o, keys) { return keys.some(function (k) { return o[k]; }); }
  // 파일에 나온 날짜는 상세를 통째로 새로 쓴다 (v5의 덮어쓰기 규칙과 같음)
  function apply(DB, ch, rows, touched) {
    var days = {};
    rows.forEach(function (r) { days[r.d] = 1; });
    DB[ch] = (DB[ch] || []).filter(function (e) { return !days[e.d]; }).concat(rows);
    Object.keys(days).forEach(function (d) { touched[ch + '|' + d] = 1; });
    return Object.keys(days).length;
  }

  // 네이버 SA 보고서 CSV (1줄: 보고서 이름, 2줄: 칸 이름)
  function naver(text, DB, touched) {
    var lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/), hi = -1, k;
    for (k = 0; k < Math.min(lines.length, 5); k++) if (/캠페인/.test(lines[k]) && /(일별|날짜)/.test(lines[k])) { hi = k; break; }
    if (hi < 0) return 0;
    var hdr = splitCSV(lines[hi]), f = finder(hdr);
    var c = { type: f(['캠페인유형']), camp: f(['캠페인']), group: f(['광고그룹']), ad: f(['소재']), kw: f(['키워드']), d: f(['일별', '날짜']),
      imp: f(['노출수']), clicks: f(['클릭수']), cost: f(['총비용']), conv: f(['총 전환수', '전환수']), rev: f(['총 전환매출액(원)', '전환매출액']) };
    if (c.d < 0 || c.cost < 0) return 0;
    var rows = [];
    for (k = hi + 1; k < lines.length; k++) {
      var r = splitCSV(lines[k]); if (r.length < 3) continue;
      var d = day(r[c.d]); if (!d) continue;
      var o = { d: d, type: c.type >= 0 ? r[c.type] : '', camp: c.camp >= 0 ? r[c.camp] : '', group: c.group >= 0 ? r[c.group] : '', ad: c.ad >= 0 ? r[c.ad] : '', imp: num(r[c.imp]), clicks: num(r[c.clicks]), cost: num(r[c.cost]), conv: num(r[c.conv]), rev: num(r[c.rev]) };
      if (c.kw >= 0) o.kw = r[c.kw];
      if (o.ad === '-') o.ad = '';
      if (nonzero(o, ['imp', 'clicks', 'cost', 'conv', 'rev'])) rows.push(o);
    }
    return rows.length ? apply(DB, 'naverAdDetail', rows, touched) : 0;
  }

  // 쿠팡 광고 맞춤 보고서 (custom_report.xlsx)
  function coupang(wb, DB, touched) {
    var X = root.XLSX, ws = wb.Sheets[wb.SheetNames[0]];
    var all = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    if (!all.length) return 0;
    var hdr = all[0].map(function (v) { return String(v || '').trim(); }), f = finder(hdr);
    var c = { d: f(['날짜'], 0), camp: f(['캠페인 이름', '캠페인명', '캠페인'], 1), goal: f(['광고 목표']), group: f(['광고그룹'], 3), prod: f(['광고집행 상품명'], 4), conv: f(['광고 전환 매출 발생 상품명'], 5),
      optId: f(['광고집행 옵션ID']), convOptId: f(['광고전환매출발생 옵션ID', '광고 전환 매출 발생 옵션ID']),
      imp: f(['노출수'], 7), clicks: f(['클릭수'], 8), cost: f(['광고비'], 10), orders: f(['총 주문수 (1일)', '총 주문수'], 11), rev: f(['총 전환 매출액 (1일)', '총 전환 매출액', '전환매출액'], 12), qty: f(['총 판매 수량 (1일)', '총 판매 수량'], 14) };
    var rows = [];
    all.slice(1).forEach(function (r) {
      var d = day(r[c.d]); if (!d) return;
      var o = { d: d, camp: String(r[c.camp] || ''), goal: c.goal >= 0 ? String(r[c.goal] || '') : '', group: String(r[c.group] || ''), prod: String(r[c.prod] || ''), convProd: String(r[c.conv] || ''),
        imp: num(r[c.imp]), clicks: num(r[c.clicks]), cost: num(r[c.cost]), orders: num(r[c.orders]), rev: num(r[c.rev]), qty: num(r[c.qty]) };
      if (c.optId >= 0) o.optId = String(r[c.optId] || '');
      if (c.convOptId >= 0) o.convOptId = String(r[c.convOptId] || '');
      // 광고비 0이어도 전환이 있는 줄(다른 상품 광고로 팔린 경우)은 남긴다
      if (nonzero(o, ['imp', 'clicks', 'cost', 'orders', 'rev', 'qty'])) rows.push(o);
    });
    return rows.length ? apply(DB, 'coupAdDetail', rows, touched) : 0;
  }

  // 메타 광고관리자 내보내기 (xlsx). 광고 이름이나 광고 세트 이름 칸이 있으면 줄마다 저장한다.
  // 칸: 일, 캠페인 이름, 광고 세트 이름, 광고 이름, 광고 ID, 노출, 도달, 클릭(전체), 링크 클릭, 지출 금액 (KRW), 결과, 결과 유형, 랜딩 페이지 조회
  function meta(wb, DB, touched) {
    var X = root.XLSX, sname = wb.SheetNames.filter(function (n) { return n.indexOf('Raw Data') >= 0; })[0] || wb.SheetNames[0];
    var all = X.utils.sheet_to_json(wb.Sheets[sname], { header: 1, raw: true, defval: '' });
    if (!all.length) return 0;
    var hdr = all[0].map(function (v) { return String(v || '').trim(); }), f = finder(hdr);
    function exact(names) { for (var j = 0; j < names.length; j++) { var i = hdr.indexOf(names[j]); if (i >= 0) return i; } return -1; }
    var c = { d: exact(['일', '날짜', 'Day']), camp: exact(['캠페인 이름', 'Campaign name']), set: exact(['광고 세트 이름', 'Ad set name']), ad: exact(['광고 이름', 'Ad name']), adId: exact(['광고 ID', 'Ad ID']),
      imp: exact(['노출', 'Impressions']), reach: exact(['도달', 'Reach']), clicks: exact(['클릭(전체)', 'Clicks (all)']), link: exact(['링크 클릭', 'Link clicks']),
      cost: f(['지출 금액', 'Amount spent']), res: exact(['결과', 'Results']), resType: exact(['결과 유형', 'Result type', 'Result indicator']), lpv: exact(['랜딩 페이지 조회', 'Landing page views']) };
    if (c.d < 0 || c.cost < 0 || (c.ad < 0 && c.set < 0)) return 0;
    var rows = [];
    all.slice(1).forEach(function (r) {
      var d = day(r[c.d]); if (!d) return;
      function s(i) { return i >= 0 ? String(r[i] === undefined ? '' : r[i]).trim() : ''; }
      var o = { d: d, camp: s(c.camp), set: s(c.set), ad: s(c.ad), adId: s(c.adId), imp: num(r[c.imp]), reach: c.reach >= 0 ? num(r[c.reach]) : 0, clicks: c.clicks >= 0 ? num(r[c.clicks]) : 0,
        link: c.link >= 0 ? num(r[c.link]) : null, cost: num(r[c.cost]), res: c.res >= 0 ? num(r[c.res]) : 0, resType: s(c.resType), lpv: c.lpv >= 0 ? num(r[c.lpv]) : 0 };
      if (o.adId === '-') o.adId = '';
      if (nonzero(o, ['imp', 'clicks', 'cost'])) rows.push(o);
    });
    // 메타 API(SNS 대시보드 스크립트, src 'api')로 이미 소재 단위가 들어온 날짜는 파일로 덮어쓰지 않는다.
    // 광고 세트 단위 파일이 소재 이름 없는 줄로 덮으면 홈 소재 미리보기에서 메타가 0개가 됨 (2026-12-16 원인)
    var apiDays = {}; (DB.metaAdDetail || []).forEach(function (e) { if (e && e.src === 'api') apiDays[e.d] = 1; });
    var kept = {}; rows = rows.filter(function (o) { if (apiDays[o.d]) { kept[o.d] = 1; return false; } return true; });
    meta.kept = Object.keys(kept).length;
    return rows.length ? apply(DB, 'metaAdDetail', rows, touched) : (meta.kept ? -1 : 0);
  }
  // 카카오톡 선물하기 주문 내역 (판매자센터 주문 내보내기 xlsx). 칸: 결제번호, 주문번호, 주문상태, 채널상품번호, 상품명, 수량, 정산기준금액, 주문일, 취소완료일, 환불완료일, 판매자상품번호
  // 송장, 배송 정보는 읽지 않는다. 같은 주문번호는 새 파일 값으로 (상태가 바뀌므로)
  function kakao(wb) {
    var X = root.XLSX, ws = wb.Sheets[wb.SheetNames[0]], all = X.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
    if (!all.length) return null;
    var hdr = all[0].map(function (v) { return String(v || '').trim(); });
    function at(n) { return hdr.indexOf(n); }
    var c = { ord: at('주문번호'), pay: at('결제번호'), st: at('주문상태'), pid: at('채널상품번호'), name: at('상품명'), opt: at('옵션'), qty: at('수량'), amt: at('정산기준금액'), price: at('상품금액'), d: at('주문일'), cancel: at('취소완료일'), refund: at('환불완료일'), code: at('판매자상품번호'), ch: at('채널') };
    if (c.ord < 0 || c.pay < 0 || c.pid < 0 || c.d < 0 || (c.amt < 0 && c.price < 0)) return null;
    var out = [];
    all.slice(1).forEach(function (r) {
      function s(i) { return i >= 0 ? String(r[i] === undefined ? '' : r[i]).trim() : ''; }
      var d = day(s(c.d).slice(0, 10)); if (!d || !s(c.ord)) return;
      out.push({ d: d, ord: s(c.ord), pay: s(c.pay), st: s(c.st), ch: s(c.ch), pid: s(c.pid), name: s(c.name), opt: s(c.opt), code: s(c.code), qty: num(r[c.qty]), amt: num(r[c.amt >= 0 ? c.amt : c.price]), cancel: s(c.cancel).slice(0, 10), refund: s(c.refund).slice(0, 10) });
    });
    return out;
  }
  // 네이버 스마트스토어 정산내역 > 건별 정산내역 > 수수료 상세 (xlsx)
  // 칸: 주문번호, 상품주문번호, 구분(상품주문/배송비), 구매자명, 정산기준일, 정산상태, 수수료 기준금액, 수수료 구분, 결제수단, 매출연동수수료 상세, 수수료금액
  // 구매자명, 상품명은 읽지 않는다. 날짜(d)는 주문일 = 주문번호 앞 8자리(YYYYMMDD), 안 맞으면 정산기준일
  // 같은 (상품주문번호, 구분, 수수료 구분, 결제수단/유입 상세)는 새 파일 값으로
  function naverFee(wb) {
    var X = root.XLSX, ws = wb.Sheets[wb.SheetNames[0]], all = X.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
    var hi = -1, h;
    for (h = 0; h < Math.min(all.length, 6); h++) { var cs = all[h].map(function (v) { return String(v || '').trim(); }); if (cs.indexOf('수수료 구분') >= 0 && cs.indexOf('수수료금액') >= 0 && cs.indexOf('상품주문번호') >= 0) { hi = h; break; } }
    if (hi < 0) return null;
    var hdr = all[hi].map(function (v) { return String(v || '').trim(); });
    function at(n) { return hdr.indexOf(n); }
    var c = { ord: at('주문번호'), po: at('상품주문번호'), kind: at('구분'), sd: at('정산기준일'), st: at('정산상태'), base: at('수수료 기준금액'), type: at('수수료 구분'), pay: at('결제수단'), path: at('매출연동수수료 상세'), fee: at('수수료금액') };
    var out = [];
    all.slice(hi + 1).forEach(function (r) {
      function s(i) { return i >= 0 ? String(r[i] === undefined ? '' : r[i]).trim() : ''; }
      var po = s(c.po); if (!po) return;
      var ord = s(c.ord), sd = day(s(c.sd)), m = ord.match(/^(20\d{2})(\d{2})(\d{2})/), d = null;
      if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) d = m[1] + '-' + m[2] + '-' + m[3];
      if (!d) d = sd; if (!d) return;
      var t = s(c.type);
      out.push({ d: d, sd: sd || '', po: po, k: /배송/.test(s(c.kind)) ? 'ship' : 'prod', t: /Npay|결제/.test(t) ? 'pay' : /유입|연동/.test(t) ? 'inflow' : t, pay: s(c.pay), path: s(c.path), st: s(c.st), base: num(r[c.base]), fee: -num(r[c.fee]) });
    });
    return out;
  }
  function feeKey(e) { return e.po + '|' + e.k + '|' + e.t + '|' + (e.pay || '') + '|' + (e.path || ''); }
  // 택배사(CJ 대한통운) 기업고객 정산현황 > 송장별 엑셀. 머리글 2줄(운임 > 기본운임, 총운임 / 발송고객 > 고객명 등)
  // 톰토미 송장만 저장: 발송고객이 스타원엔터테인먼트 + 품명에 톰토미 판매 상품 이름 (예영 확인: 스타원 코퍼레이션 발송분, 품명 '음반', '기타'는 톰토미 아님)
  // 보내는분, 받는분, 주소, 전화번호, 인수자명은 저장하지 않는다. 인수자명은 쿠팡 입고 여부(cp)로만 바꾼다
  var TT_NAME = /톰토미|위인|사운드북|사운북|스티커북|세이펜|도미노|스마트 ?피규어|두들|가방퍼즐|IQ|공룡 ?마이크|인기동요|명작동화|캐롤 ?2CD|선택1|선택: |튼튼|학산키즈|빅롤|놀이북|워크북|봉제인형|모찌|스틱풍선|말랑|마트 공룡|공룡 특생|공룡 2종/;
  function courier(wb) {
    var X = root.XLSX, ws = wb.Sheets[wb.SheetNames[0]], all = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    if (all.length < 3) return null;
    function clean(v) { return String(v === null || v === undefined ? '' : v).replace(/_x000D_/g, '').replace(/\s+/g, ''); }
    var h0 = all[0].map(clean), h1 = all[1].map(clean), last = '', keys = [];
    h0.forEach(function (v, i) { if (v) last = v; keys.push(h1[i] ? last + '|' + h1[i] : (v || last)); });
    function at(k) { return keys.indexOf(k); }
    var c = { no: at('운송장번호'), box: at('박스타입'), nm: at('품명'), fee: at('운임|총운임'), d: at('집화일자'), who: at('인수자명'), snd: at('발송고객|고객명') };
    if (c.no < 0 || c.fee < 0 || c.d < 0 || c.nm < 0) return null;
    var out = [], skip = 0;
    all.slice(2).forEach(function (r) {
      var no = String(r[c.no] || '').trim(); if (!no) return;
      var d = day(r[c.d]); if (!d) return;
      var nm = String(r[c.nm] || '').trim(), snd = c.snd >= 0 ? String(r[c.snd] || '') : '스타원엔터테인먼트';
      if (!/스타원 ?엔터/.test(snd) || !TT_NAME.test(nm)) { skip++; return; }
      out.push({ d: d, no: no, fee: num(r[c.fee]), box: c.box >= 0 ? String(r[c.box] || '').trim() : '', nm: nm.slice(0, 60), cp: c.who >= 0 && /쿠팡/.test(String(r[c.who] || '')) ? 1 : 0 });
    });
    out.skipped = skip;
    return out;
  }
  // 네이버 검색어 유입 (query_ 엑셀, 2026-12 개편 뒤 다시 제공): 날짜, 검색어, 방문수, 상품결제건수, 구매전환율, 판매금액(총)
  // '전체' 줄과 기간 합계 줄(날짜에 '~')은 버린다. 파일에 나온 날짜는 통째로 새로 쓴다
  function query(wb) {
    var X = root.XLSX, rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
    if (rows.length < 2) return null;
    var hdr = rows[0].map(function (v) { return String(v || '').trim(); });
    var c = { d: hdr.indexOf('날짜'), q: hdr.indexOf('검색어'), v: hdr.indexOf('방문수'), o: hdr.indexOf('상품결제건수'), cvr: hdr.indexOf('구매전환율'), rev: hdr.indexOf('판매금액(총)') };
    if (c.d < 0 || c.q < 0 || c.v < 0) return null;
    var out = [];
    rows.slice(1).forEach(function (r) {
      var raw = String(r[c.d] || ''); if (raw.indexOf('~') >= 0) return;
      var d = day(r[c.d]), q = String(r[c.q] || '').trim(); if (!d || !q || q === '전체') return;
      out.push({ d: d, query: q, visits: num(r[c.v]), orders: c.o >= 0 ? num(r[c.o]) : 0, cvr: c.cvr >= 0 ? num(r[c.cvr]) : 0, rev: c.rev >= 0 ? num(r[c.rev]) : 0 });
    });
    return out;
  }
  // 네이버 광고 관리 화면의 소재 목록 다운로드(xlsx): '소재' 칸 끝에 스마트스토어 주소, 쇼핑상품 ID, 몰상품 ID가 붙어 있다
  function creatives(wb) {
    var X = root.XLSX, ws = wb.Sheets[wb.SheetNames[0]];
    var all = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    if (!all.length) return null;
    var hdr = all[0].map(function (v) { return String(v || '').trim(); }), ic = hdr.indexOf('소재'), ii = hdr.indexOf('소재 ID'), is = hdr.indexOf('상태');
    if (ic < 0 || ii < 0) return null;
    var out = [];
    all.slice(1).forEach(function (r) {
      var id = String(r[ii] || '').trim(); if (!/^nad-/.test(id)) return;
      var txt = String(r[ic] || ''), m = txt.match(/smartstore\.naver\.com\/[^,\s]*\/products\/(\d+)/), tail = txt.match(/(\d{8,})\s*$/);
      out.push({ d: 'map', ad: id, mall: m ? m[1] : tail ? tail[1] : '', name: txt.split(',')[0].trim(), status: is >= 0 ? String(r[is] || '') : '' });
    });
    return out;
  }
  // 광고그룹이나 소재 칸이 있는 보고서인지 (캠페인 단위 보고서와 구분)
  function isDetailCsv(text) {
    var lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).slice(0, 5);
    return lines.some(function (l) { return /캠페인/.test(l) && (/광고그룹/.test(l) || /소재/.test(l)); });
  }
  var api = { naver: naver, coupang: coupang, meta: meta, kakao: kakao, naverFee: naverFee, feeKey: feeKey, courier: courier, query: query, creatives: creatives, isDetailCsv: isDetailCsv, _day: day, _num: num };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TTAdDetail = api;
})(typeof window !== 'undefined' ? window : globalThis);
