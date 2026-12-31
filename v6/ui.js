/* 톰토미 대시보드 v6 — 화면
 *
 * 계산은 calc.js, 데이터 읽기는 data.js가 맡고, 여기는 그리는 일만 한다.
 * 기간(조회/비교)은 모든 메뉴가 함께 쓰는 하나의 상태다.
 */
(function (root) {
  'use strict';
  var C = root.TTCalc;
  var DATA = null, RAW = null;      // 정리된 데이터
  var META = {};        // 불러오기 결과(기타마켓 연결 여부 등)
  var S = { stag: '', ssel: [], mtag: '', msort: 'cost', msel: [], mapage: 0, view: 'home', from: '', to: '', preset: '1', cmp: 'off', cmpFrom: '', cmpTo: '', ch: 'all', unit: 'auto', ad: 'store', page: 0, pch: 'all', pmode: 'item', open: '', draft: null, costMsg: '', saving: false, q: '', sel: [], selMsg: '', tpage: 0, topen: '', acOpen: {}, acSel: null, acBasis: 'ad', adView: 'camp', aitem: '', amd: 'all', apage: 0, aopen: {}, aiq: '', ppage: 0, psize: 10, dsort: 'new', ipage: 0, ptunit: 'auto', ptmet: 'qty', mpage: 0 };
  var READY = { home: 1, sales: 1, ads: 1, products: 1, customers: 1, promo: 1, profit: 1, data: 1, slack: 1, itemadmin: 1, feedback: 1, supply: 1, settings: 1, othersale: 1 }; // 옮겨온 메뉴
  var STORE_KEY = 'tt6_state';

  var VIEWS = [
    { id: 'home', label: '홈', group: 'view' },
    { id: 'sales', label: '매출', group: 'view' },
    { id: 'ads', label: '광고', group: 'view' },
    { id: 'products', label: '상품', group: 'view' },
    { id: 'customers', label: '고객/유입', group: 'view' },
    { id: 'promo', label: '프로모션', group: 'view' },
    { id: 'profit', label: '수익분석', group: 'view' },
    { id: 'slack', label: '슬랙 리포트', group: 'manage' },
    { id: 'data', label: '데이터 관리', group: 'manage' },
    { id: 'itemadmin', label: '상품 관리', group: 'manage' },
    { id: 'othersale', label: '기타몰 매출', group: 'manage' },
    { id: 'supply', label: '소모품, 비품 관리', group: 'manage' },
    { id: 'settings', label: '기준값 설정', group: 'manage' },
    { id: 'feedback', label: '제보 목록', group: 'manage' },
  ];
  var SNS_URL = 'https://script.google.com/macros/s/AKfycbwPP2q4xCM9g5XQwGLELKyS8lxRY9Nz1K9xMSb6wB3lSJtb4y1hmDIKb7gruPMcvMz-bA/exec';

  /* ───────── 도우미 ───────── */
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function won(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function shortWon(n) { // 차트 눈금용
    var a = Math.abs(n);
    if (a >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '억';
    if (a >= 10000) return Math.round(n / 10000).toLocaleString('ko-KR') + '만';
    return Math.round(n).toLocaleString('ko-KR');
  }
  function dot(ds) { return ds ? ds.slice(0, 4) + '.' + ds.slice(5, 7) + '.' + ds.slice(8, 10) : '-'; }
  function mdot(ds) { return ds ? ds.slice(5, 7) + '.' + ds.slice(8, 10) : '-'; }
  function pctText(p) { return (p > 0 ? '+' : '') + Math.round(p * 100).toLocaleString('ko-KR') + '%'; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  // 열 때마다 기간은 '최근 1일', 메뉴는 홈에서 시작한다 (2026-11-27 예영). 채널, 차트 단위 같은 보기 설정만 기억한다.
  var KEEP = ['ch', 'unit', 'ad', 'pch', 'pmode', 'adView', 'amd', 'aitem', 'psize', 'dsort', 'ptunit', 'ptmet'];
  function save() { try { var o = {}; KEEP.forEach(function (k) { o[k] = S[k]; }); localStorage.setItem(STORE_KEY, JSON.stringify(o)); } catch (e) { /* 저장 못 해도 화면은 동작 */ } }
  function restore() { try { var v = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); if (v && typeof v === 'object') KEEP.forEach(function (k) { if (typeof v[k] === 'string' || (k === 'psize' && typeof v[k] === 'number')) S[k] = v[k]; }); } catch (e) { /* 무시 */ } }

  /* ───────── 폰 화면 (2026-12-25 예영) ─────────
   * 720px 이하: 메뉴는 아래 고정 버튼 + [더보기], 조회 기간은 한 줄로 접기, 그래프는 좁은 폭 비율로 다시 그림. 모양은 app.css 맨 아래 */
  var MQ = root.matchMedia ? root.matchMedia('(max-width: 720px)') : { matches: false };
  function isMob() { return !!MQ.matches; }
  var MBAR = [['home', '홈', '🏠'], ['sales', '매출', '💰'], ['ads', '광고', '📣'], ['products', '상품', '🧸']];

  /* ───────── 기간 상태 ───────── */
  function cmpRange() {
    if (S.cmp === 'off') return null;
    if (S.cmp === 'lastYear') return C.lastYear(S.from, S.to);
    if (S.cmp === 'custom' && S.cmpFrom && S.cmpTo && S.cmpFrom <= S.cmpTo) return { from: S.cmpFrom, to: S.cmpTo };
    return C.prevPeriod(S.from, S.to);
  }
  function applyPreset(key) {
    var r = C.preset(key, DATA.last, DATA.first); if (!r) return;
    S.preset = key; S.from = r.from < DATA.first ? DATA.first : r.from; S.to = r.to;
  }
  function clampDates() {
    if (!S.from || S.from < DATA.first) S.from = DATA.first;
    if (!S.to || S.to > DATA.last) S.to = DATA.last;
    if (S.from > S.to) S.from = S.to;
  }

  /* ───────── 공통 조각 ───────── */
  function deltaHtml(cur, prev, hasCmp) {
    if (!hasCmp) return '<span class="dlt">비교 꺼짐</span>';
    var d = C.delta(cur, prev);
    if (d.pct === null) return '<span class="dlt">이전 기간 값 없음</span>';
    var cls = d.diff > 0 ? 'up' : (d.diff < 0 ? 'down' : '');
    return '<span class="dlt"><span class="' + cls + '">' + pctText(d.pct) + '</span> 이전 ' + won(prev) + '원</span>';
  }
  function periodBar() {
    var cr = cmpRange();
    var presets = [['1', '1일'], ['7', '7일'], ['30', '30일'], ['90', '90일'], ['180', '180일'], ['365', '365일'], ['thisMonth', '이번 달'], ['lastMonth', '지난달'], ['thisYear', '올해'], ['all', '전체 기간']];
    var cmps = [['prev', '바로 앞 같은 길이'], ['lastYear', '작년 같은 기간'], ['custom', '직접 지정'], ['off', '비교 끄기']];
    var custom = S.cmp === 'custom';
    var h = '<section class="period' + (S.mper ? ' open' : '') + '" aria-label="기간 설정">', nd = C.dayDiff(S.from, S.to) + 1;
    function arrow(act, dir, ok, what) { return '<button type="button" class="parrow" data-act="' + act + '" data-key="' + dir + '"' + (ok ? '' : ' disabled') + ' aria-label="' + what + (dir < 0 ? ' 이전으로' : ' 다음으로') + '" title="' + what + (dir < 0 ? ' 이전으로' : ' 다음으로') + '">' + (dir < 0 ? '◀' : '▶') + '</button>'; }
    // 폰에서만 보이는 한 줄 요약. 누르면 아래 기간 설정이 펼쳐진다
    h += '<div class="mprow">' + arrow('pshift', -1, !!C.shiftRange(S.from, S.to, -1, DATA.first, DATA.last), '조회 기간') + '<button type="button" class="mper" data-act="mper" aria-expanded="' + !!S.mper + '"><b class="num">' + (nd === 1 ? dot(S.from) : S.from.slice(0, 4) === S.to.slice(0, 4) ? dot(S.from) + ' ~ ' + mdot(S.to) : dot(S.from).slice(2) + ' ~ ' + dot(S.to).slice(2)) + '</b><small>' + n0(nd) + '일' + (cr ? ', 비교 켜짐' : '') + '</small><i aria-hidden="true">' + (S.mper ? '▴' : '▾') + '</i></button>' + arrow('pshift', 1, S.to < DATA.last && !!C.shiftRange(S.from, S.to, 1, DATA.first, DATA.last), '조회 기간') + '</div>';
    h += '<div class="period-row"><b>조회 기간</b>' + arrow('pshift', -1, !!C.shiftRange(S.from, S.to, -1, DATA.first, DATA.last), '조회 기간');
    h += '<label>시작<input type="date" data-act="from" value="' + S.from + '" min="' + DATA.first + '" max="' + DATA.last + '"></label>';
    h += '<label>끝<input type="date" data-act="to" value="' + S.to + '" min="' + DATA.first + '" max="' + DATA.last + '"></label>' + arrow('pshift', 1, S.to < DATA.last && !!C.shiftRange(S.from, S.to, 1, DATA.first, DATA.last), '조회 기간');
    h += '<span class="pdays num" title="시작일과 끝일을 모두 포함한 날짜 수">' + n0(C.dayDiff(S.from, S.to) + 1) + '일</span>';
    presets.forEach(function (p) { h += '<button type="button" class="chip" data-act="preset" data-key="' + p[0] + '" aria-pressed="' + (S.preset === p[0]) + '">' + p[1] + '</button>'; });
    h += '</div><div class="period-row"><b>비교 기간</b>' + arrow('cshift', -1, !!cr && !!C.shiftRange(cr.from, cr.to, -1, DATA.first, DATA.last), '비교 기간');
    h += '<label>시작<input type="date" data-act="cmpFrom" value="' + (cr ? cr.from : '') + '" min="' + DATA.first + '" max="' + DATA.last + '"' + (custom ? '' : ' disabled') + '></label>';
    h += '<label>끝<input type="date" data-act="cmpTo" value="' + (cr ? cr.to : '') + '" min="' + DATA.first + '" max="' + DATA.last + '"' + (custom ? '' : ' disabled') + '></label>' + arrow('cshift', 1, !!cr && cr.to < DATA.last && !!C.shiftRange(cr.from, cr.to, 1, DATA.first, DATA.last), '비교 기간');
    h += '<span class="pdays num">' + (cr ? n0(C.dayDiff(cr.from, cr.to) + 1) + '일' : '-') + '</span>';
    cmps.forEach(function (p) { h += '<button type="button" class="chip" data-act="cmp" data-key="' + p[0] + '" aria-pressed="' + (S.cmp === p[0]) + '">' + p[1] + '</button>'; });
    h += '</div><span class="period-note">가장 오래된 데이터인 ' + dot(DATA.first) + '부터 조회할 수 있습니다' + (DATA.span.naver.first ? ' (네이버는 ' + dot(DATA.span.naver.first) + '부터)' : '') + '. 여기서 정한 기간은 다른 메뉴로 옮겨도 유지됩니다.</span>';
    return h + '</section>';
  }

  /* ───────── 차트: 실매출(선) + 광고비(막대) + 비교 기간(점선) ───────── */
  // 조회 기간이 7일보다 짧으면 차트만 최근 14일 흐름을 보여주고 조회 기간을 색칠한다
  function chartCtx() {
    if (C.dayDiff(S.from, S.to) + 1 >= 7) return null;
    var f = C.addDays(S.to, -13); if (f < DATA.first) f = DATA.first;
    return { from: f, to: S.to };
  }
  function hlRange(rows) {
    var a = -1, b = -1;
    rows.forEach(function (o, i) { if (o.key >= S.from && o.key <= S.to) { if (a < 0) a = i; b = i; } });
    return a < 0 ? null : { a: a, b: b };
  }
  /* 선(주 지표) + 막대(광고비) + 비교 기간(점선).
   * 날짜 칸 어디에 마우스를 올려도 그 날짜의 값을 한꺼번에 보여준다.
   * opt: { line: 선 이름, bar: 막대 이름, unit: 선의 단위('원' 또는 '회') }
   */
  function chartSvg(cur, prev, hl, opt) {
    opt = opt || {};
    var lineName = opt.line || '실매출', barName = opt.bar || '광고비', unit = opt.unit || '원';
    var mb = isMob(), W = mb ? 330 : 760, H = mb ? 220 : 250, L = mb ? 54 : 52, R = mb ? 38 : 48, T = 12, B = 30, pw = W - L - R, ph = H - T - B, n = cur.length;
    if (!n) return '';
    var maxS = 0, maxA = 0;
    cur.forEach(function (o) { if (o.sales > maxS) maxS = o.sales; if (o.ad > maxA) maxA = o.ad; });
    (prev || []).slice(0, n).forEach(function (o) { if (o.sales > maxS) maxS = o.sales; });
    function nice(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
    maxS = nice(maxS); maxA = nice(maxA);
    var step = pw / n;
    function x(i) { return L + step * (i + 0.5); }
    function yS(v) { return T + ph - (Math.max(v, 0) / maxS) * ph; }
    function yA(v) { return T + ph - (v / maxA) * ph * 0.45; } // 막대는 아래쪽 45%만 쓴다
    var s = '<svg class="chart" role="img" aria-label="' + esc(lineName) + ' 선과 ' + esc(barName) + ' 막대 차트" viewBox="0 0 ' + W + ' ' + H + '">';
    for (var g = 0; g <= 4; g++) {
      var gy = T + ph - ph * g / 4;
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '" stroke="var(--line)" stroke-width="1"></line>';
      s += '<text x="' + (L - 6) + '" y="' + (gy + 4) + '" text-anchor="end">' + shortWon(maxS * g / 4) + '</text>';
    }
    if (maxA > 1) {
      s += '<text x="' + (W - R + 6) + '" y="' + (yA(maxA) + 4) + '">' + shortWon(maxA) + '</text>';
      s += '<text x="' + (W - R + 6) + '" y="' + (T + ph + 4) + '">0</text>';
    }
    if (hl) s += '<rect x="' + (L + step * hl.a).toFixed(1) + '" y="' + T + '" width="' + (step * (hl.b - hl.a + 1)).toFixed(1) + '" height="' + ph + '" fill="var(--accent-soft)"></rect>';
    var bw = Math.max(2, Math.min(28, step * 0.6));
    cur.forEach(function (o, i) {
      if (o.ad <= 0) return;
      var y = yA(o.ad);
      s += '<rect x="' + (x(i) - bw / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (T + ph - y).toFixed(1) + '" fill="var(--ad)" rx="2"></rect>';
    });
    function path(arr) { return arr.map(function (o, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + yS(o.sales).toFixed(1); }).join(' '); }
    if (prev && prev.length) s += '<path d="' + path(prev.slice(0, n)) + '" fill="none" stroke="var(--prev)" stroke-width="2" stroke-dasharray="6 6"></path>';
    s += '<path d="' + path(cur) + '" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>';
    var every = Math.max(1, Math.ceil(n / (mb ? 5 : 8)));
    cur.forEach(function (o, i) {
      s += '<circle cx="' + x(i).toFixed(1) + '" cy="' + yS(o.sales).toFixed(1) + '" r="' + (n <= 45 ? 3 : 1.5) + '" fill="var(--accent)"></circle>';
      if (i % every === 0) s += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(o.label) + '</text>';
    });
    // 날짜 칸 전체가 마우스를 받는다: 선, 비교, 막대 값을 한꺼번에 보여준다
    cur.forEach(function (o, i) {
      var lines = [o.label, lineName + ' ' + won(o.sales) + unit];
      if (prev && prev[i]) lines.push('비교 (' + prev[i].label + ') ' + won(prev[i].sales) + unit);
      if (opt.bar !== '') lines.push(barName + ' ' + won(o.ad) + (opt.barUnit || '원'));
      if (opt.go && o.key) lines.push('누르면 이 ' + (opt.go === 'day' ? '날' : opt.go === 'week' ? '주' : '달') + ' 매출로 이동');
      s += '<rect class="hit' + (opt.go && o.key ? ' go' : '') + '" x="' + (L + step * i).toFixed(1) + '" y="' + T + '" width="' + step.toFixed(1) + '" height="' + ph + '" data-tip="' + esc(lines.join('|')) + '"' + (opt.go && o.key ? ' data-act="hgo" data-key="' + esc(o.key) + '" data-field="' + opt.go + '"' : '') + '></rect>';
    });
    return s + '</svg>';
  }

  /* ───────── 홈 ───────── */
  /* 이번 달 온라인 매출 실적 (홈 맨 위). 조회 기간과 상관없이 데이터 기준일의 달 기준 */
  function paceHtml() {
    var P = C.monthPace(DATA); if (!P) return '';
    var mo = +P.month.slice(5, 7), pmo = +P.prevMonth.slice(5, 7), MAX = 1.2;
    // 1억 미만은 원 단위 숫자 그대로 (예영 2026-12-24: 백만 단위까지는 숫자로), 1억부터 억
    function man(v) { return v >= 100000000 ? (v / 100000000).toFixed(2).replace(/\.?0+$/, '') + '억' : n0(v); }
    function bar(label, sub, r, cls, marker, right) {
      var p = r.pct, w = p === null ? 0 : Math.min(p, MAX) / MAX * 100, tip = '네이버 ' + n0(r.cur.naver) + '원, 쿠팡로켓 ' + n0(r.cur.coupang) + '원, 기타 ' + n0(r.cur.other) + '원';
      var h = '<div class="pace-row"><div class="pace-l"><b>' + label + '</b><small>' + sub + '</small></div><div class="pace-track" title="' + esc(tip) + '"><div class="pace-fill ' + cls + '" style="width:' + w.toFixed(1) + '%"></div>';
      if (marker !== undefined) h += '<span class="pace-mark" style="left:' + (Math.min(marker, MAX) / MAX * 100).toFixed(1) + '%" title="오늘까지 목표 진도 ' + Math.round(marker * 100) + '%"></span>';
      h += '<span class="pace-pct' + (w > 72 ? ' in' : '') + '" style="left:' + w.toFixed(1) + '%">' + (p === null ? '-' : Math.round(p * 100) + '%' + (p > MAX ? ' ▶' : '')) + '</span></div>';
      return h + '<div class="pace-v num">' + (right ? '<small>' + right + '</small>' : '<b>' + man(r.cur.total) + '</b><small>/ ' + man(r.goal) + '</small>') + '</div></div>';
    }
    var h = '<section class="card pace" aria-label="이번 달 실적"><div class="card-h"><h2>온라인 매출실적</h2><span class="hint">기준일 ' + dot(P.base) + '. 당월 목표 = 지난달(' + pmo + '월) ' + n0(P.prev.total) + '원, 하루 목표 = 지난달 하루 평균, 올해 매출 목표 = 작년 1~12월 총매출</span></div>';
    if (!(P.prev.total > 0)) return h + '<p class="note">지난달 매출 기록이 없어 목표를 잡을 수 없어요.</p></section>';
    h += '<div class="pace-body">';
    h += bar('당월누계', mo + '.1 ~ ' + mdot(P.base), P.mtd, 'g', P.pace);
    h += bar('전일실적', mdot(P.yday.d), P.yday, 'b');
    h += bar('당일실적', mdot(P.today.d), P.today, 'o');
    // 올해 매출 = 올해 1.1 ~ 기준일 누계 ÷ 작년 1~12월 총매출, 세로 막대 = 올해 지난 만큼
    if (P.lyAllTotal > 0) h += bar('올해 매출', '1.1 ~ ' + mdot(P.base) + ', ' + P.lastYear + '년 대비', P.lyAll, 'y', P.yearPace);
    h += '<div class="pace-row axis"><div class="pace-l"></div><div class="pace-ticks">' + [0, 0.3, 0.6, 0.9, 1.2].map(function (t) { return '<span style="left:' + (t / MAX * 100) + '%">' + Math.round(t * 100) + '%</span>'; }).join('') + '</div><div class="pace-v"></div></div></div>';
    var ahead = P.mtd.pct - P.pace;
    h += '<p class="note">점선 = 100%(목표만큼). 세로 막대 = 오늘까지 지났어야 할 진도 (당월 ' + Math.round(P.pace * 100) + '%, 연간 ' + Math.round(P.yearPace * 100) + '%). ' + (ahead >= 0 ? '당월 진도보다 <b>' + Math.round(ahead * 100) + '%p 앞서</b> 있어요' : '당월 진도보다 <b class="warn">' + Math.round(-ahead * 100) + '%p 뒤처져</b> 있어요') + '. 지금 속도면 월말 약 <b>' + man(P.forecast) + '원</b> (지난달의 ' + Math.round(P.forecastPct * 100) + '%).</p>';
    return h + '</section>';
  }
  // 광고 효율 도넛: 조각 = 광고비 비중(네이버 SA, 쿠팡애즈, 메타, 애드부스트), 가운데 = 전체 광고 ROAS
  // 전체 광고 ROAS = (네이버 순매출 + 쿠팡애즈 전환매출) ÷ (SA + 메타 + 애드부스트 + 쿠팡애즈). 스토어 ROAS, 쿠팡애즈 ROAS, 메타 CTR은 아래 각주
  function adDonutHtml(sc, sp) {
    function totRoas(x) { var cost = x.adStore + x.coupAdCost; return cost > 0 ? (x.naverNet + x.coupAdRev) / cost : null; }
    function pc(v) { return v === null ? '-' : Math.round(v * 100).toLocaleString('ko-KR') + '%'; }
    var parts = [['네이버 SA', sc.adSa, '#03C75A'], ['쿠팡애즈', sc.coupAdCost, '#E8743B'], ['메타', sc.adMeta, '#4F46E5']];
    if (sc.adBoost) parts.push(['애드부스트', sc.adBoost, '#9AA0AE']);
    var tot = parts.reduce(function (a, p) { return a + p[1]; }, 0), R = 54, CIR = 2 * Math.PI * R, off = 0, roas = totRoas(sc);
    var h = '<section class="card grow1" aria-label="광고 효율"><div class="card-h"><h2>광고 효율</h2><span class="hint">도넛 = 광고비 비중</span></div><div class="donut-wrap">';
    h += '<svg class="donut" viewBox="0 0 140 140" role="img" aria-label="광고비 비중 도넛, 가운데 전체 광고 ROAS ' + pc(roas) + '"><circle cx="70" cy="70" r="' + R + '" fill="none" stroke="#EEF0F5" stroke-width="18"/>';
    if (tot > 0) parts.forEach(function (p) {
      if (!(p[1] > 0)) return; var len = p[1] / tot * CIR;
      h += '<circle cx="70" cy="70" r="' + R + '" fill="none" stroke="' + p[2] + '" stroke-width="18" stroke-dasharray="' + len.toFixed(2) + ' ' + (CIR - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 70 70)"><title>' + esc(p[0]) + ' ' + n0(p[1]) + '원 (' + Math.round(p[1] / tot * 100) + '%)</title></circle>';
      off += len;
    });
    h += '<text x="70" y="66" text-anchor="middle" class="donut-v">' + pc(roas) + '</text><text x="70" y="86" text-anchor="middle" class="donut-l">전체 광고 ROAS</text></svg>';
    h += '<div class="donut-lg">';
    parts.forEach(function (p) { h += '<div class="li"><span><i class="sw" style="background:' + p[2] + '"></i>' + p[0] + '</span><span class="num sub2">' + (tot > 0 ? Math.round(p[1] / tot * 100) : 0) + '%</span><b class="num">' + n0(p[1]) + '</b></div>'; });
    h += '<div class="li tot"><span>광고비 합계</span><span></span><b class="num">' + n0(tot) + '</b></div></div></div>';
    var notes = [];
    notes.push('전체 광고 ROAS = (네이버 순매출 + 쿠팡애즈 전환매출) ÷ 광고비 합계' + (sp && totRoas(sp) !== null ? ', 비교 기간 ' + pc(totRoas(sp)) : ''));
    notes.push('톰토미스토어 ROAS ' + pc(sc.storeRoas) + ' (네이버 순매출 ÷ SA + 메타' + (sc.adBoost ? ' + 애드부스트' : '') + ')' + (sp && sp.storeRoas !== null ? ', 비교 기간 ' + pc(sp.storeRoas) : ''));
    notes.push('쿠팡애즈 ROAS ' + pc(sc.coupAdRoas) + ' (전환매출 ' + n0(sc.coupAdRev) + '원, 쿠팡애즈가 잡은 숫자라 실매출과 다름)');
    notes.push('메타 CTR ' + (sc.metaCtr === null ? '-' : (sc.metaCtr * 100).toFixed(1) + '%') + ' (메타 전환은 네이버에서 일어나 ROAS 대신 CTR로 봄)');
    h += '<ul class="fnote">' + notes.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></section>';
    return h;
  }
  // 확인할 것: 실매출 카드 아래 얇은 한 줄
  function sigBarHtml(has, cr, sc, sp) {
    var h = '<section class="sigbar" aria-label="확인할 것"><b class="sigbar-h">확인할 것</b>';
    var cmpEmpty = has && cr.to < DATA.first, sigs = has && !cmpEmpty ? C.signals(DATA, { from: S.from, to: S.to }, cr, sc, sp) : [];
    if (!has) h += '<span class="note">비교 기간을 켜면 이전과 달라진 점을 찾아 보여줍니다.</span>';
    else if (cmpEmpty) h += '<span class="note">비교 기간(' + dot(cr.from) + ' ~ ' + dot(cr.to) + ')에는 데이터가 없어 비교할 수 없습니다.</span>';
    else if (!sigs.length) h += '<span class="note">이전 기간과 비교해 크게 달라진 것이 없습니다.</span>';
    sigs.forEach(function (g) {
      var t = g.level === 'up' ? ['up-t', '상승'] : g.level === 'down' ? ['down-t', '하락'] : ['warn-t', '주의'];
      h += '<span class="sigbar-i" title="' + esc(g.desc) + '"><span class="tag ' + t[0] + '">' + t[1] + '</span><b>' + esc(g.title) + '</b><small>' + esc(g.desc) + '</small></span>';
    });
    return h + '</section>';
  }
  // 광고 소재 미리보기: 채널, 이미지, 소재, 광고비/노출/클릭/전환/ROAS(메타는 CTR)/CPC
  var ACH = { meta: ['메타', '#4F46E5'], sa: ['네이버 SA', '#03C75A'], coupang: ['쿠팡애즈', '#E8743B'] };
  function adCreativeHtml() {
    var all = C.adCreatives(DATA, S.from, S.to), f = S.hcrCh || 'all', list = f === 'all' ? all : all.filter(function (o) { return o.ch === f; });
    var cnt = { all: all.length }; all.forEach(function (o) { cnt[o.ch] = (cnt[o.ch] || 0) + 1; });
    if (all.some(function (o) { return o.ch === 'meta'; })) metaLoadImages();
    if (all.some(function (o) { return o.code; })) iaLoadImages();
    var h = '<section class="card grow2" aria-label="광고 소재 미리보기"><div class="card-h"><h2>광고 소재 미리보기</h2><span class="hint">조회 기간, 광고비 많은 순</span></div>';
    h += '<div class="aipick hcr-f">' + [['all', '전체'], ['meta', '메타'], ['sa', '네이버 SA'], ['coupang', '쿠팡애즈']].map(function (x) { return '<button type="button" class="chip' + (f === x[0] ? ' on' : '') + '" data-act="hcrch" data-key="' + x[0] + '" aria-pressed="' + (f === x[0]) + '">' + x[1] + ' <small>' + (cnt[x[0]] || 0) + '</small></button>'; }).join('') + '</div>';
    if (!list.length) return h + '<p class="note">이 기간에 소재 단위 광고 기록이 없습니다.</p></section>';
    // 정렬: 칸 이름을 누를 때마다 내림차순 → 오름차순 → 해제(광고비 많은 순). 값이 없는 줄은 늘 맨 아래
    var so = S.hcrSort || null;
    function sv(o, k) { return k === 'perf' ? (o.ch === 'meta' ? o.ctr : o.roas) : o[k]; }
    if (so) list = list.slice().sort(function (a, b) { var x = sv(a, so.k), y = sv(b, so.k); if (x === null || x === undefined) return (y === null || y === undefined) ? 0 : 1; if (y === null || y === undefined) return -1; return so.dir === 'asc' ? x - y : y - x; });
    var size = [5, 10, 15, 20, 25].indexOf(+S.hcrSize) >= 0 ? +S.hcrSize : 5, pages = Math.max(1, Math.ceil(list.length / size));
    if (!(S.hcrpage >= 0)) S.hcrpage = 0; if (S.hcrpage >= pages) S.hcrpage = pages - 1;
    var rows = list.slice(S.hcrpage * size, (S.hcrpage + 1) * size);
    function th(k, label) { var on = so && so.k === k, ar = on ? (so.dir === 'asc' ? ' ▲' : ' ▼') : ''; return '<th scope="col" class="r" aria-sort="' + (on ? (so.dir === 'asc' ? 'ascending' : 'descending') : 'none') + '"><button type="button" class="thsort' + (on ? ' on' : '') + '" data-act="hcrsort" data-key="' + k + '" title="누를 때마다 내림차순, 오름차순, 해제">' + label + ar + '</button></th>'; }
    h += '<div class="scroll"><table class="tbl hcr"><thead><tr><th scope="col">채널</th><th scope="col">소재</th>' + th('cost', '광고비') + th('imp', '노출') + th('clicks', '클릭') + th('conv', '전환') + th('perf', 'ROAS / CTR') + th('cpc', 'CPC') + '</tr></thead><tbody>';
    rows.forEach(function (o) {
      var img = o.ch === 'meta' ? MT.imgs[o.adId] : o.code ? IA.imgs[o.code] : '', c = ACH[o.ch];
      var perf = o.ch === 'meta' ? (o.ctr === null ? '-' : 'CTR ' + (o.ctr * 100).toFixed(1) + '%') : (o.roas === null ? '-' : Math.round(o.roas * 100).toLocaleString('ko-KR') + '%');
      h += '<tr class="go" tabindex="0" data-act="hgoad" data-key="' + o.ch + '" title="누르면 광고 메뉴 ' + c[0] + '로 이동 (같은 기간)"><td><span class="chtag hc-' + o.ch + '">' + c[0] + '</span></td><td><div class="hcr-ad">' + (img ? '<img class="ithumb" src="' + esc(img) + '" alt="' + esc(o.name) + '" data-big="1" tabindex="0">' : '<span class="ithumb none hcr-noimg" aria-label="이미지 없음">' + (o.ch === 'sa' && /파워링크/.test(o.name) ? '글' : '–') + '</span>') + '<div><b title="' + esc(o.name) + '">' + esc(o.name) + '</b><small>' + esc(o.sub) + '</small></div></div></td>';
      h += '<td class="r num">' + n0(o.cost) + '</td><td class="r num">' + n0(o.imp) + '</td><td class="r num">' + n0(o.clicks) + '</td><td class="r num">' + (o.conv === null ? '<span class="zero">-</span>' : n0(o.conv)) + '</td><td class="r num"><b>' + perf + '</b></td><td class="r num">' + (o.cpc === null ? '-' : n0(o.cpc)) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<div class="pager"><label class="psize"><select data-act="hcrsize" aria-label="한 번에 볼 소재 수">' + [5, 10, 15, 20, 25].map(function (n) { return '<option value="' + n + '"' + (size === n ? ' selected' : '') + '>' + n + '줄씩 보기</option>'; }).join('') + '</select></label>';
    if (so) h += '<button type="button" class="chip" data-act="hcrsort" data-key="">정렬 해제</button>';
    h += '<span class="pnav"><button type="button" class="chip" data-act="page" data-key="newer" data-field="hcrpage"' + (S.hcrpage === 0 ? ' disabled' : '') + '>‹ 이전</button><span class="num">' + (S.hcrpage + 1) + ' / ' + pages + ' <small>(전체 ' + list.length + '개)</small></span><button type="button" class="chip" data-act="page" data-key="older" data-field="hcrpage"' + (S.hcrpage >= pages - 1 ? ' disabled' : '') + '>다음 ›</button></span></div>';
    h += '<p class="note">메타는 전환이 네이버 스토어에서 일어나 ROAS 대신 CTR(링크 클릭 기준)로 봐요. 쿠팡애즈는 광고한 상품 기준이고, 전환에는 그 광고로 다른 상품이 팔린 것도 들어가요. 줄을 누르면 광고 메뉴의 그 채널로 이동.</p>';
    return h + '</section>';
  }
  function viewHome() {
    var cr = cmpRange(), has = !!cr;
    var sc = C.summary(DATA, S.from, S.to), sp = has ? C.summary(DATA, cr.from, cr.to) : null;
    var unit = C.autoUnit(S.from, S.to), ctx = chartCtx();
    var cur = C.bucket(ctx ? C.daily(DATA, ctx.from, ctx.to) : C.daily(DATA, S.from, S.to), unit);
    var prev = has && !ctx ? C.bucket(C.daily(DATA, cr.from, cr.to), unit) : null;
    var unitName = ctx ? '최근 14일' : unit === 'day' ? '일별' : unit === 'week' ? '주별' : '월별';
    var h = '';

    h += paceHtml();
    h += '<section aria-label="실매출"><div class="sec-h"><h2>실매출</h2><span>톰토미에 실제로 들어온 돈 (네이버 순매출 + 쿠팡로켓 + 기타마켓)</span></div><div class="kpis">';
    function kpi(label, cur, prev, main, ch) { // ch: 누르면 매출 메뉴의 그 채널 탭으로 (2026-12-24 예영)
      return '<div class="kpi' + (main ? ' main-kpi' : '') + (ch ? ' go' : '') + '"' + (ch ? ' role="button" tabindex="0" data-act="hgoch" data-key="' + ch + '" title="누르면 매출 메뉴 ' + esc(label) + '로 이동 (같은 기간)"' : '') + '><span class="lab">' + label + '</span><span class="val num">' + won(cur) + '<small>원</small></span>' + deltaHtml(cur, prev, has) + '</div>';
    }
    h += kpi('실매출 합계', sc.total, has ? sp.total : 0, true, 'all');
    h += kpi('네이버 순매출', sc.naverNet, has ? sp.naverNet : 0, false, 'naver');
    h += kpi('쿠팡로켓 (B2B 납품)', sc.coupang, has ? sp.coupang : 0, false, 'coupang');
    h += kpi('기타마켓', sc.other, has ? sp.other : 0, false, 'other');
    h += '</div>';
    h += '</section>';
    h += sigBarHtml(has, cr, sc, sp);

    h += '<div class="row">';
    h += '<section class="card grow2" aria-label="실매출과 광고비 추이"><div class="card-h"><h2>' + unitName + ' 실매출과 광고비</h2>';
    h += '<span class="legend"><span class="lg-line"></span>이번 기간</span>';
    if (prev) h += '<span class="legend"><span class="lg-dash"></span>비교 기간</span>';
    if (ctx) h += '<span class="legend"><span class="lg-hl"></span>조회 기간</span>';
    h += '<span class="legend"><span class="lg-bar"></span>광고비 (오른쪽 눈금)</span></div>';
    h += chartSvg(cur, prev, ctx ? hlRange(cur) : null, { go: ctx ? 'day' : unit });
    h += '<span class="note">선은 실매출(왼쪽 눈금), 막대는 스토어 광고비(네이버SA + 메타 + 애드부스트)입니다. 마우스를 올리면 값이 보이고, 누르면 그 ' + (ctx || unit === 'day' ? '날' : unit === 'week' ? '주' : '달') + ' 매출 화면으로 넘어갑니다.</span></section>';

    // 판매 SKU 순위: 모든 채널 수량 합 순위 + 채널별로 나눠 보여 준다 (예영 2026-12-15)
    var HX = itemModel(S.from, S.to), HCH = [['naver', '네이버'], ['coupang', '쿠팡로켓'], ['other', '기타마켓']];
    var hsk = Object.keys(HX.rows).filter(function (c) { return c !== C.NONE; }).map(function (c) { var r = HX.rows[c], q = {}; HCH.forEach(function (x) { q[x[0]] = r.ch[x[0]].qty; }); return { code: c, q: q, tot: q.naver + q.coupang + q.other }; }).filter(function (o) { return o.tot > 0; }).sort(function (a, b) { return b.tot - a.tot; });
    var hnone = HX.rows[C.NONE] ? HX.rows[C.NONE].ch.naver.qty + HX.rows[C.NONE].ch.coupang.qty + HX.rows[C.NONE].ch.other.qty : 0, htop = hsk.length ? hsk[0].tot : 1;
    h += '<section class="card grow1" aria-label="판매 SKU 순위"><div class="card-h"><h2>판매 SKU 순위</h2><span class="hint">모든 채널, 수량</span></div>';
    h += '<div class="skulg">' + HCH.map(function (x) { return '<span><i class="sw ch-' + x[0] + '"></i>' + x[1] + '</span>'; }).join('') + '</div>';
    if (!hsk.length) h += '<span class="note">이 기간에 판매가 없습니다.</span>';
    // 5개씩 넘겨 보기 (예영 2026-12-15: 10개는 카드가 너무 길어짐)
    var HN = 5, hpg = Math.max(1, Math.ceil(hsk.length / HN)); if (!(S.hskpage >= 0)) S.hskpage = 0; if (S.hskpage >= hpg) S.hskpage = hpg - 1;
    h += '<div class="skulist">';
    hsk.slice(S.hskpage * HN, S.hskpage * HN + HN).forEach(function (o, i) {
      h += '<div class="skurow"><div class="skutop"><span title="' + esc(o.code) + '"><i class="rk">' + (S.hskpage * HN + i + 1) + '</i>' + esc(itemName(HX, o.code) || o.code) + '</span><b class="num">' + n0(o.tot) + '</b></div>';
      h += '<div class="skubot"><div class="bar-track skubar"><div class="skuin" style="width:' + Math.max(2, Math.round(o.tot / htop * 100)) + '%">' + HCH.map(function (x) { return o.q[x[0]] > 0 ? '<div class="seg ch-' + x[0] + '" style="flex:' + o.q[x[0]] + '" title="' + x[1] + ' ' + n0(o.q[x[0]]) + '개"></div>' : ''; }).join('') + '</div></div>';
      h += '<span class="skuch">' + HCH.filter(function (x) { return o.q[x[0]] > 0; }).map(function (x) { return '<i class="dot ch-' + x[0] + '"></i>' + n0(o.q[x[0]]); }).join(' ') + '</span></div></div>';
    });
    h += '</div>';
    if (hpg > 1) h += '<div class="pager skupg"><span class="pnav"><button type="button" class="chip" data-act="page" data-key="newer" data-field="hskpage"' + (S.hskpage === 0 ? ' disabled' : '') + '>‹ 이전</button><span class="num">' + (S.hskpage + 1) + ' / ' + hpg + ' <small>(' + hsk.length + '개)</small></span><button type="button" class="chip" data-act="page" data-key="older" data-field="hskpage"' + (S.hskpage >= hpg - 1 ? ' disabled' : '') + '>다음 ›</button></span></div>';
    h += '<span class="note">네이버 = 주문일 기준 순 수량(세트는 구성품으로 나눠 셈), 쿠팡로켓 = 입고(발주) 수량, 기타마켓 = 입력한 수량.' + (hnone > 0 ? ' 품목을 모르는 판매 ' + n0(hnone) + '개는 순위에서 뺐어요 (옵션 매핑표에서 채우면 들어가요).' : '') + '</span>';
    h += '</section>';
    h += '</div>';

    h += '<div class="row">';
    h += adDonutHtml(sc, has ? sp : null);

    h += adCreativeHtml();
    h += '</div>';
    return h;
  }

  /* ───────── 표 넘겨보기: 최근 날짜부터 10줄씩 ───────── */
  var PAGE_SIZE_DEF = 10;
  var PSIZES = [10, 20, 30, 40, 50], PFIELDS = ['page', 'apage', 'tpage', 'ppage', 'ipage', 'mpage', 'spage', 'mapage', 'ospage', 'adpage', 'atpage', 'pfpage', 'qpage'];
  var EXPORT_ALL = false; // 엑셀로 내보낼 때: 모든 줄을 한 번에, 펼칠 수 있는 줄은 다 펼쳐서 그린다
  function pageOf(list, size, field) {
    var f = field || 'page', PAGE_SIZE = PSIZES.indexOf(+S.psize) >= 0 ? +S.psize : 10, pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (EXPORT_ALL) return { rows: list, pages: 1, total: list.length, field: f };
    if (!(S[f] >= 0)) S[f] = 0;
    if (S[f] >= pages) S[f] = pages - 1;
    return { rows: list.slice(S[f] * PAGE_SIZE, (S[f] + 1) * PAGE_SIZE), pages: pages, total: list.length, field: f };
  }
  // 날짜 표의 순서: 최신순(기본) / 과거순. 받는 목록은 최신 날짜가 앞에 있어야 한다
  function dateOrder(newestFirst) { return S.dsort === 'old' ? newestFirst.slice().reverse() : newestFirst; }
  // list = true 이면 날짜가 아닌 목록(품목 등). 날짜 표에는 정렬 버튼이 붙는다
  function pagerHtml(pg, list) {
    if (pg.total <= PSIZES[0]) return '';
    var f = pg.field || 'page', cur = S[f] || 0, at = f === 'page' ? '' : ' data-field="' + f + '"', old = S.dsort === 'old';
    var h = '<div class="pager"><label class="psize"><select data-act="psize" aria-label="한 번에 볼 줄 수">' + PSIZES.map(function (n) { return '<option value="' + n + '"' + (+S.psize === n ? ' selected' : '') + '>' + n + '줄씩 보기</option>'; }).join('') + '</select></label>';
    if (!list) h += '<span class="psort" role="group" aria-label="날짜 순서"><button type="button" class="chip" data-act="dsort" data-key="new" aria-pressed="' + !old + '">최신순</button><button type="button" class="chip" data-act="dsort" data-key="old" aria-pressed="' + old + '">과거순</button></span>';
    h += '<span class="pnav">';
    if (pg.pages > 1) h += '<button type="button" class="chip" data-act="page" data-key="newer"' + at + (cur === 0 ? ' disabled' : '') + '>‹ ' + '이전' + '</button>';
    h += '<span class="num">' + (cur + 1) + ' / ' + pg.pages + ' <small>(전체 ' + pg.total + (list ? '개' : '줄') + ')</small></span>';
    if (pg.pages > 1) h += '<button type="button" class="chip" data-act="page" data-key="older"' + at + (cur >= pg.pages - 1 ? ' disabled' : '') + '>' + '다음' + ' ›</button>';
    return h + '</span></div>';
  }

  /* ───────── 매출 ───────── */
  var CHANNELS = [['all', '전체'], ['naver', '네이버'], ['coupang', '쿠팡로켓'], ['other', '기타마켓']];
  var UNIT_NAME = { day: '일', week: '주', month: '월' };
  function n0(v) { return Math.round(v).toLocaleString('ko-KR'); }
  // 채널별 표 구성: 화면 표와 엑셀(CSV)이 같은 정의를 쓴다
  function salesColumns(ch) {
    if (ch === 'naver') return [['결제 건수', 'nOrders'], ['총 판매금액', 'nGross'], ['환불', 'nRefund'], ['순매출', 'nNet', 1], ['광고비', 'adStore'], ['방문', 'nVisits']];
    if (ch === 'coupang') return [['입고 수량', 'coupQty'], ['입고 금액', 'coup', 1], ['쿠팡애즈 광고비 (참고)', 'coupAdCost'], ['쿠팡애즈 전환매출 (참고)', 'coupAdRev']];
    if (ch === 'other') return [['수량', 'otherQty'], ['매출', 'other', 1]];
    return [['네이버 순매출', 'nNet'], ['쿠팡로켓', 'coup'], ['기타마켓', 'other'], ['실매출', 'total', 1], ['광고비', 'adStore']];
  }
  function week7() {
    var to = DATA.last, from = C.addDays(to, -6), rows = C.bucketFull(C.dailyFull(DATA, from, to), 'day');
    return { from: from, to: to, rows: rows, t: C.totalFull(rows) };
  }
  function salesModel() {
    var cr = cmpRange(), has = !!cr && cr.to >= DATA.first;
    var unit = S.unit === 'auto' ? C.autoUnit(S.from, S.to) : S.unit;
    var rows = C.bucketFull(C.dailyFull(DATA, S.from, S.to), unit);
    var prows = has ? C.bucketFull(C.dailyFull(DATA, cr.from, cr.to), unit) : null;
    return { cr: cr, has: has, unit: unit, rows: rows, prows: prows, t: C.totalFull(rows), pt: has ? C.totalFull(prows) : null };
  }
  function cell(label, value, sub, ref) {
    return '<div class="cell' + (ref ? ' cell-ref' : '') + '"><span class="lab">' + label + '</span><span class="val num">' + value + '</span><span class="sub">' + (sub || '&nbsp;') + '</span></div>';
  }
  // 광고 요약 칸 밑: 일평균 (조회 기간 일수로 나눔) + 이전 기간 비교
  function avgSub(v, prevSub) { var n = C.dayDiff(S.from, S.to) + 1; return '일평균 ' + n0(n > 0 ? v / n : 0) + '원' + (prevSub ? '<br>' + prevSub : ''); }
  function dsub(cur, prev, has) {
    if (!has) return '';
    var d = C.delta(cur, prev);
    if (d.pct === null) return '이전 값 없음';
    return '<span class="' + (d.diff > 0 ? 'up' : d.diff < 0 ? 'down' : '') + '">' + pctText(d.pct) + '</span> 이전 ' + n0(prev);
  }
  function viewSales() {
    var M = salesModel(), ch = S.ch, t = M.t, pt = M.pt, has = M.has, h = '';
    var chName = CHANNELS.filter(function (c) { return c[0] === ch; })[0][1];

    h += '<div class="tabs" role="tablist" aria-label="채널">';
    CHANNELS.forEach(function (c) { h += '<button type="button" role="tab" class="tab" data-act="ch" data-key="' + c[0] + '" aria-selected="' + (c[0] === ch) + '">' + c[1] + '</button>'; });
    h += '</div>';

    // 요약
    h += '<section class="strip" aria-label="' + chName + ' 요약">';
    if (ch === 'naver') {
      h += cell('순매출', n0(t.nNet), dsub(t.nNet, has ? pt.nNet : 0, has));
      h += cell('총 판매금액', n0(t.nGross), dsub(t.nGross, has ? pt.nGross : 0, has));
      h += cell('환불', n0(t.nRefund), '환불률 ' + (t.nGross > 0 ? (t.nRefund / t.nGross * 100).toFixed(1) + '%' : '-'));
      h += cell('결제 건수', n0(t.nOrders), t.nOrders > 0 ? '건당 ' + n0(t.nNet / t.nOrders) + '원' : '');
      h += cell('방문', t.nVisits > 0 ? n0(t.nVisits) : '-', t.nVisits > 0 ? '전환율 ' + (t.nOrders / t.nVisits * 100).toFixed(1) + '%' : '이 기간에는 방문 기록 없음');
    } else if (ch === 'coupang') {
      var top = C.coupangTop(DATA, S.from, S.to);
      h += cell('입고 금액', n0(t.coup), dsub(t.coup, has ? pt.coup : 0, has));
      h += cell('입고 수량', n0(t.coupQty), dsub(t.coupQty, has ? pt.coupQty : 0, has));
      h += cell('입고 품목', top.length + '종', t.coupQty > 0 ? '개당 ' + n0(t.coup / t.coupQty) + '원' : '');
      h += cell('쿠팡애즈 광고비 (참고)', n0(t.coupAdCost), '실매출 아님', 1);
      h += cell('쿠팡애즈 전환매출 (참고)', n0(t.coupAdRev), t.coupAdCost > 0 ? 'ROAS ' + n0(t.coupAdRev / t.coupAdCost * 100) + '%' : '', 1);
    } else if (ch === 'other') {
      var mk = C.otherByMarket(DATA, S.from, S.to);
      h += cell('매출', n0(t.other), dsub(t.other, has ? pt.other : 0, has));
      h += cell('수량', n0(t.otherQty), '');
      h += cell('주문 건수', n0(mk.reduce(function (a, o) { return a + o.count; }, 0)), '');
      h += cell('마켓', mk.length + '곳', '');
    } else {
      h += cell('실매출 합계', n0(t.total), dsub(t.total, has ? pt.total : 0, has));
      h += cell('네이버 순매출', n0(t.nNet), dsub(t.nNet, has ? pt.nNet : 0, has));
      h += cell('쿠팡로켓', n0(t.coup), dsub(t.coup, has ? pt.coup : 0, has));
      h += cell('기타마켓', n0(t.other), dsub(t.other, has ? pt.other : 0, has));
      h += cell('스토어 광고비', n0(t.adStore), t.adStore > 0 ? '스토어 ROAS ' + n0(t.nNet / t.adStore * 100) + '%' : '');
    }
    h += '</section>';
    var defs = { naver: '순매출 = 총 판매금액 - 환불. 환불은 환불이 처리된 날짜에 잡힙니다. 방문 수는 새 판매 파일 양식(2026년 3월 말 이후)에만 있습니다.',
      coupang: '쿠팡은 B2B 납품이라 입고 금액(공급가액)이 실매출입니다. 쿠팡애즈 전환매출은 쿠팡의 소비자 판매액이라 톰토미 매출이 아닙니다.',
      other: '기타마켓 = 관리 > 기타몰 매출에 입력한 주문(이베이, 11번가 등) + 카카오 선물하기 주문 파일입니다.',
      all: '실매출 = 네이버 순매출 + 쿠팡로켓 + 기타마켓. 광고비는 스토어 광고비(네이버SA + 메타 + 애드부스트)입니다.' };
    h += '<span class="note tight">' + defs[ch] + '</span>';
    if (ch !== 'coupang' && META.otherOk === false) h += '<span class="note tight">기타마켓 구글 시트를 불러오지 못해 0원으로 표시했습니다.</span>';

    // 추이
    var sKey = { all: 'total', naver: 'nNet', coupang: 'coup', other: 'other' }[ch];
    var aKey = { all: 'adStore', naver: 'adStore', coupang: 'coupAdCost', other: '' }[ch];
    function series(rows) { return rows.map(function (o) { return { label: o.label, sales: o[sKey], ad: aKey ? o[aKey] : 0 }; }); }
    var sName = { all: '실매출', naver: '순매출', coupang: '입고 금액', other: '매출' }[ch];
    h += '<section class="card" aria-label="' + sName + ' 추이"><div class="card-h"><h2>' + sName + (aKey ? '과 광고비' : '') + ' 추이</h2><div class="units">';
    [['auto', '자동'], ['day', '일'], ['week', '주'], ['month', '월']].forEach(function (u) { h += '<button type="button" class="chip" data-act="unit" data-key="' + u[0] + '" aria-pressed="' + (S.unit === u[0]) + '">' + u[1] + '</button>'; });
    h += '</div><span class="legend"><span class="lg-line"></span>' + sName + '</span>';
    var ctx = chartCtx(), crow = ctx ? C.bucketFull(C.dailyFull(DATA, ctx.from, ctx.to), 'day') : M.rows;
    if (has && !ctx) h += '<span class="legend"><span class="lg-dash"></span>비교 기간</span>';
    if (ctx) h += '<span class="legend"><span class="lg-hl"></span>조회 기간</span>';
    if (aKey) h += '<span class="legend"><span class="lg-bar"></span>' + (ch === 'coupang' ? '쿠팡애즈 광고비 (참고)' : '광고비') + '</span>';
    h += '</div>' + chartSvg(series(crow), has && !ctx ? series(M.prows) : null, ctx ? hlRange(crow) : null, { line: sName, bar: aKey ? (ch === 'coupang' ? '쿠팡애즈 광고비 (참고)' : '광고비') : '' });
    h += '<span class="note">' + (ctx ? '조회 기간이 짧아 최근 14일 흐름을 함께 보여줍니다. 색칠된 부분이 조회 기간입니다.' : UNIT_NAME[M.unit] + ' 단위' + (S.unit === 'auto' ? ' (기간 길이에 맞춰 자동 선택)' : '') + '.') + ' 차트에 마우스를 올리면 그 날짜의 값이 보입니다.</span></section>';

    // 표 + 옆 목록
    h += '<div class="row">';
    // 일별 실적: 조회 기간과 상관없이 늘 데이터 기준일까지 최근 7일 (예영 요청 2026-12-10)
    var W = week7(), cols = salesColumns(ch), wlist = dateOrder(W.rows.slice().reverse());
    h += '<section class="card grow3 flush" aria-label="최근 7일 일별 실적"><div class="card-h pad"><h2>최근 7일 일별 실적</h2><span class="hint">' + mdot(W.from) + ' ~ ' + mdot(W.to) + ', 조회 기간과 상관없이 늘 최근 7일</span><button type="button" class="chip" data-act="csv">조회 기간 일별 엑셀로 받기 (CSV)</button></div><div class="scroll">';
    h += '<table class="tbl"><thead><tr><th scope="col">날짜</th>';
    cols.forEach(function (c) { h += '<th scope="col" class="r">' + c[0] + '</th>'; });
    h += '</tr></thead><tbody>';
    wlist.forEach(function (o) {
      h += '<tr><th scope="row">' + dot(o.key) + ' <small class="zero">' + '일월화수목금토'.charAt(new Date(o.key + 'T00:00:00').getDay()) + '</small></th>';
      cols.forEach(function (c) { var v = o[c[1]]; h += '<td class="r num' + (c[2] ? ' b' : '') + '">' + (v ? n0(v) : '<span class="zero">0</span>') + '</td>'; });
      h += '</tr>';
    });
    h += '<tr class="sum"><th scope="row">7일 합계</th>';
    cols.forEach(function (c) { h += '<td class="r num' + (c[2] ? ' b' : '') + '">' + n0(W.t[c[1]]) + '</td>'; });
    h += '</tr></tbody></table></div></section>';

    h += '<section class="card grow2 flush" aria-label="상세 목록">';
    if (ch === 'coupang') {
      var tp = C.coupangTop(DATA, S.from, S.to);
      h += '<div class="card-h pad"><h2>입고 품목 순위</h2><span class="hint">입고 금액 순</span></div>';
      if (!tp.length) h += '<p class="note pad">이 기간에 입고가 없습니다.</p>';
      tp.slice(0, 8).forEach(function (o, i) { h += '<div class="li"><span title="' + esc(o.name) + '"><i class="rk">' + (i + 1) + '</i>' + esc(o.name) + '</span><span class="num sub2">' + n0(o.qty) + '개</span><b class="num">' + n0(o.amount) + '</b></div>'; });
    } else if (ch === 'other') {
      var mk2 = C.otherByMarket(DATA, S.from, S.to);
      h += '<div class="card-h pad"><h2>마켓별 매출</h2></div>';
      if (!mk2.length) h += '<p class="note pad">이 기간에 기타마켓 주문이 없습니다.</p>';
      mk2.forEach(function (o) { h += '<div class="li"><span>' + esc(o.market) + '</span><span class="num sub2">' + n0(o.count) + '건</span><b class="num">' + n0(o.amount) + '</b></div>'; });
    } else if (ch === 'all') {
      var wt = week7().t;
      h += '<div class="card-h pad"><h2>채널 비중</h2><span class="hint">최근 7일, 실매출 기준</span></div>';
      [['네이버 순매출', wt.nNet], ['쿠팡로켓', wt.coup], ['기타마켓', wt.other]].forEach(function (c) {
        var share = wt.total > 0 ? c[1] / wt.total : 0;
        h += '<div class="li"><span>' + c[0] + '</span><span class="num sub2">' + (share * 100).toFixed(1) + '%</span><b class="num">' + n0(c[1]) + '</b></div><div class="bar-track mx"><div class="bar-fill" style="width:' + Math.max(0, Math.min(100, share * 100)).toFixed(1) + '%"></div></div>';
      });
    } else {
      h += '<div class="card-h pad"><h2>판매 SKU 순위</h2><span class="hint">순 수량' + (has ? ', 비교 기간 대비' : '') + '</span></div>';
      if (!DATA.skuMap.length || !DATA.orders.length) h += '<p class="note pad">주문조회 파일과 매핑표가 올라오면 표시됩니다.</p>';
      else {
        var sk = C.skuAggregate(DATA, S.from, S.to).filter(function (o) { return o.net > 0; }).slice(0, 8), pm = {};
        if (has) C.skuAggregate(DATA, M.cr.from, M.cr.to).forEach(function (o) { pm[o.code] = o.net; });
        if (!sk.length) h += '<p class="note pad">이 기간에 주문이 없습니다.</p>';
        sk.forEach(function (o, i) {
          var df = o.net - (pm[o.code] || 0);
          h += '<div class="li"><span title="' + esc(o.code) + '"><i class="rk">' + (i + 1) + '</i>' + esc(o.name || o.code) + '</span>' + (has ? '<span class="num sub2 ' + (df > 0 ? 'up' : df < 0 ? 'down' : '') + '">' + (df > 0 ? '+' : '') + n0(df) + '</span>' : '') + '<b class="num">' + n0(o.net) + '</b></div>';
        });
        h += '<p class="note pad">주문일 기준, 취소/반품 제외. 세트는 구성품으로 나눠 셉니다.</p>';
      }
    }
    h += '</section></div>';
    if (ch === 'other') {
      var orows = dateOrder(C.otherRows(DATA, S.from, S.to)), opg = pageOf(orows);
      h += '<section class="card flush" aria-label="주문 목록"><div class="card-h pad"><h2>주문 목록</h2><span class="hint">조회 기간</span></div><div class="scroll"><table class="tbl"><thead><tr><th scope="col">날짜</th><th scope="col">마켓</th><th scope="col">상품</th><th scope="col" class="r">수량</th><th scope="col" class="r">매출</th></tr></thead><tbody>';
      if (!orows.length) h += '<tr><td colspan="5" class="none">이 기간에 기타마켓 주문이 없습니다.</td></tr>';
      opg.rows.forEach(function (e) { h += '<tr><th scope="row">' + dot(e.d) + '</th><td>' + esc(e.market) + '</td><td>' + esc(e.product) + '</td><td class="r num">' + n0(e.qty) + '</td><td class="r num b">' + n0(e.amount) + '</td></tr>'; });
      if (orows.length) h += '<tr class="sum"><th scope="row">합계</th><td></td><td></td><td class="r num">' + n0(t.otherQty) + '</td><td class="r num b">' + n0(t.other) + '</td></tr>';
      h += '</tbody></table></div>' + pagerHtml(opg) + '</section>';
    }
    return h;
  }

  // 화면의 표와 같은 내용을 CSV로 내려받는다 (엑셀에서 바로 열림)
  // 2026-12-21: CSV는 그래프 단위(자동이면 기간 길 때 주/월)와 상관없이 늘 하루 한 줄 (예영: 1년 받으면 주별로 나와 날짜가 빠진 줄 알았음)
  function dailyModel(fn) { var su = S.unit; S.unit = 'day'; try { return fn(); } finally { S.unit = su; } }
  function downloadCsv() {
    var M = dailyModel(salesModel), ch = S.ch, lines = [];
    function q(v) { v = String(v === null || v === undefined ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    if (ch === 'other') {
      lines.push(['날짜', '마켓', '상품', '품번', '수량', '매출']);
      C.otherRows(DATA, S.from, S.to).forEach(function (e) { lines.push([e.d, e.market, e.product, e.code, e.qty, e.amount]); });
    } else {
      var cols = salesColumns(ch);
      lines.push([M.unit === 'day' ? '날짜' : '기간 시작', M.unit === 'day' ? '' : '기간 끝'].filter(Boolean).concat(cols.map(function (c) { return c[0]; })));
      M.rows.forEach(function (o) { lines.push((M.unit === 'day' ? [o.key] : [o.from, o.to]).concat(cols.map(function (c) { return Math.round(o[c[1]]); }))); });
      lines.push((M.unit === 'day' ? ['합계'] : ['합계', '']).concat(cols.map(function (c) { return Math.round(M.t[c[1]]); })));
    }
    var csv = '﻿' + lines.map(function (r) { return r.map(q).join(','); }).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'tomtomi_sales_' + ch + '_일별_' + S.from + '_' + S.to + '.csv';
    document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(a.href); }, 1000);
  }

  /* ───────── 광고 ───────── */
  var MEDIA = [['store', '스토어 광고 전체'], ['sa', '네이버SA'], ['meta', '메타'], ['coupang', '쿠팡애즈 (참고)'], ['boost', '애드부스트']]; // 애드부스트는 집행 중단(2026-11 예영)이라 맨 뒤
  function pct1(v) { return v === null ? '-' : (v * 100).toFixed(1) + '%'; }
  function roasText(v) { return v === null ? '-' : n0(v * 100) + '%'; }
  // 매체별 표 구성: [열 이름, 값 함수, 표시 방식, 강조]. 화면 표와 CSV가 함께 쓴다.
  function adsColumns(md) {
    var R = C.ratio;
    if (md === 'sa') return [['광고비', function (o) { return o.saCost; }, 'n', 1], ['노출', function (o) { return o.saImp; }, 'n'], ['클릭', function (o) { return o.saClicks; }, 'n'],
      ['CTR', function (o) { return R(o.saClicks, o.saImp); }, 'p'], ['CPC', function (o) { return R(o.saCost, o.saClicks); }, 'n'], ['전환수', function (o) { return o.saConv; }, 'n'],
      ['전환매출', function (o) { return o.saRev; }, 'n'], ['ROAS', function (o) { return R(o.saRev, o.saCost); }, 'r']];
    if (md === 'meta') return [['광고비', function (o) { return o.metaCost; }, 'n', 1], ['노출', function (o) { return o.metaImp; }, 'n'], ['도달', function (o) { return o.metaReach; }, 'n'],
      ['클릭', function (o) { return o.metaClicks; }, 'n'], ['CTR', function (o) { return R(o.metaClicks, o.metaImp); }, 'p'], ['CPC', function (o) { return R(o.metaCost, o.metaClicks); }, 'n']];
    if (md === 'boost') return [['광고비', function (o) { return o.boostCost; }, 'n', 1], ['노출', function (o) { return o.boostImp; }, 'n'], ['클릭', function (o) { return o.boostClicks; }, 'n'],
      ['CTR', function (o) { return R(o.boostClicks, o.boostImp); }, 'p'], ['전환수', function (o) { return o.boostConv; }, 'n']];
    if (md === 'coupang') return [['광고비', function (o) { return o.coupCost; }, 'n', 1], ['노출', function (o) { return o.coupImp; }, 'n'], ['클릭', function (o) { return o.coupClicks; }, 'n'],
      ['CTR', function (o) { return R(o.coupClicks, o.coupImp); }, 'p'], ['전환수', function (o) { return o.coupConv; }, 'n'], ['전환매출 (참고)', function (o) { return o.coupRev; }, 'n'], ['ROAS (참고)', function (o) { return R(o.coupRev, o.coupCost); }, 'r']];
    return [['네이버SA', function (o) { return o.saCost; }, 'n'], ['메타', function (o) { return o.metaCost; }, 'n'], ['애드부스트', function (o) { return o.boostCost; }, 'n'],
      ['스토어 광고비', function (o) { return o.store; }, 'n', 1], ['네이버 순매출', function (o) { return o.nNet; }, 'n'], ['스토어 ROAS', function (o) { return R(o.nNet, o.store); }, 'r']];
  }
  function fmtBy(v, kind) {
    if (v === null || v === undefined) return '-';
    if (kind === 'p') return (v * 100).toFixed(1) + '%';
    if (kind === 'r') return n0(v * 100) + '%';
    return n0(v);
  }
  function adsModel() {
    var cr = cmpRange(), has = !!cr && cr.to >= DATA.first;
    var unit = S.unit === 'auto' ? C.autoUnit(S.from, S.to) : S.unit;
    var rows = C.adsBucket(C.adsDaily(DATA, S.from, S.to), unit);
    var prows = has ? C.adsBucket(C.adsDaily(DATA, cr.from, cr.to), unit) : null;
    return { cr: cr, has: has, unit: unit, rows: rows, prows: prows, t: C.adsTotal(rows), pt: has ? C.adsTotal(prows) : null };
  }
  function adViewToggle() {
    var h = '<div class="viewtoggle" role="group" aria-label="광고 보기 방식">';
    [['camp', '캠페인 기준'], ['day', '일자 기준'], ['item', '상품 기준']].forEach(function (v) { h += '<button type="button" class="chip" data-act="adview" data-key="' + v[0] + '" aria-pressed="' + (S.adView === v[0]) + '">' + v[1] + '</button>'; });
    return h + '</div>';
  }
  /* ───────── 표 머리글 정렬 (광고 메뉴) ─────────
   * 칸 이름을 누를 때마다 내림차순 ▼ → 오름차순 ▲ → 해제. 값이 없는 줄('-')은 늘 맨 아래. 표마다 따로 기억(S.ts[표])
   */
  /* ───────── 네이버 SA 소재 성과 추적 (광고 > 네이버SA) ─────────
   * 소재 한 줄 = 성과 + 최근 7일 vs 그 전 7일 ROAS + 14일 ROAS 흐름 + 상태 꼬리표. 체크하면 아래에 날짜별 추이 (최대 5개)
   */
  var SA_TAG = { good: ['효자', 'good'], waste: ['돈만 씀', 'bad'], drop: ['꺾이는 중', 'mid'], few: ['판단 보류', 'none'] };
  function saTagDesc(t) { var o = C.opt(); return t === 'good' ? 'ROAS가 이 기간 SA 평균의 ' + o.saGood + '배를 넘어요' : t === 'waste' ? '클릭이 ' + o.saMinClicks + '회 넘는데 전환매출이 0원이에요' : t === 'drop' ? '최근 7일 ROAS가 그 전 7일보다 ' + o.saDrop + '% 넘게 떨어졌어요' : '클릭이 ' + o.saMinClicks + '회 미만이라 아직 판단하기 일러요'; }
  function saSpark(arr) {
    var vs = arr.filter(function (v) { return v !== null; }); if (vs.length < 2) return '<span class="zero">-</span>';
    var mx = Math.max.apply(null, vs) || 1, W = 84, H = 22, n = arr.length, pts = [], seg = [];
    arr.forEach(function (v, i) { if (v === null) { if (seg.length) pts.push(seg); seg = []; return; } seg.push((i / (n - 1) * W).toFixed(1) + ',' + (H - 2 - v / mx * (H - 4)).toFixed(1)); });
    if (seg.length) pts.push(seg);
    return '<svg class="saspark" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + pts.map(function (p) { return p.length === 1 ? '<circle cx="' + p[0].split(',')[0] + '" cy="' + p[0].split(',')[1] + '" r="1.6"/>' : '<polyline points="' + p.join(' ') + '"/>'; }).join('') + '</svg>';
  }
  function saTrackHtml() {
    var ST = C.saCreativeStats(DATA, S.from, S.to), T = adTreeModel('sa'), h = '', cnt = { good: 0, waste: 0, drop: 0, few: 0 };
    ST.list.forEach(function (o) { o.tags.forEach(function (t) { cnt[t]++; }); });
    function nm(o) { return o.item ? adItemLabel(T, o.item) : esc(o.id); }
    function plain(o) { return nm(o).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
    h += '<section class="card flush" aria-label="소재 성과 추적"><div class="card-h pad"><h2>소재 성과 추적</h2><span class="hint">조회 기간 SA 평균 ROAS ' + roasText(ST.avgRoas) + ', 소재 ' + ST.list.length + '개. 7일 흐름은 ' + mdot(ST.w.r7[0]) + ' ~ ' + mdot(ST.w.r7[1]) + ' vs ' + mdot(ST.w.p7[0]) + ' ~ ' + mdot(ST.w.p7[1]) + '</span></div>';
    h += '<div class="pchips pad" role="group" aria-label="꼬리표로 거르기"><button type="button" class="chip" data-act="stag" data-key="" aria-pressed="' + (!S.stag) + '">전체</button>';
    ['good', 'waste', 'drop', 'few'].forEach(function (t) { h += '<button type="button" class="chip" data-act="stag" data-key="' + t + '" aria-pressed="' + (S.stag === t) + '" title="' + esc(saTagDesc(t)) + '"><span class="mtag ' + SA_TAG[t][1] + '">' + SA_TAG[t][0] + '</span> <small>' + cnt[t] + '</small></button>'; });
    h += '<span class="hint" style="margin-left:auto">표 머리글을 누르면 정렬돼요</span></div>';
    var list = tsSort('sac', ST.list.filter(function (o) { return !S.stag || o.tags.indexOf(S.stag) >= 0; }), function (o, k) { return o[k]; }), pg = pageOf(list, 10, 'sapage');
    h += '<div class="scroll"><table class="tbl wrap mtbl satbl"><thead><tr><th scope="col"><span class="sr">고르기</span></th><th scope="col">소재</th>' + tsTh('sac', 'cost', '광고비') + tsTh('sac', 'share', '비중') + tsTh('sac', 'imp', '노출') + tsTh('sac', 'clicks', '클릭') + tsTh('sac', 'ctr', 'CTR') + tsTh('sac', 'cpc', 'CPC') + tsTh('sac', 'conv', '전환수') + tsTh('sac', 'rev', '전환매출') + tsTh('sac', 'roas', 'ROAS') + tsTh('sac', 'd7', '7일 ROAS 변화') + '<th scope="col">14일 ROAS</th><th scope="col">상태</th></tr></thead><tbody>';
    if (!list.length) h += '<tr><td colspan="14" class="none">' + (S.stag ? '이 꼬리표가 붙은 소재가 없습니다.' : '이 기간에 소재 단위 SA 기록이 없습니다. 광고그룹이 들어간 SA 보고서를 올린 날짜만 소재가 나와요.') + '</td></tr>';
    pg.rows.forEach(function (o) {
      var on = S.ssel.indexOf(o.id) >= 0, d7 = o.d7 === null ? '<span class="zero">-</span>' : '<span class="' + (o.d7 > 0 ? 'up' : o.d7 < 0 ? 'down' : '') + '">' + (o.d7 > 0 ? '▲' : o.d7 < 0 ? '▼' : '') + Math.abs(Math.round(o.d7 * 100)) + '%</span><small class="iasub">' + roasText(o.roasP7) + ' → ' + roasText(o.roas7) + '</small>';
      h += '<tr' + (on ? ' class="on"' : '') + '><td><input type="checkbox" data-act="ssel" data-key="' + esc(o.id) + '"' + (on ? ' checked' : '') + ' aria-label="추이 보기: ' + esc(plain(o)) + '"></td>';
      h += '<th scope="row">' + nm(o) + (EXPORT_ALL ? '' : '<small class="iasub">' + esc([o.camp, o.group].filter(Boolean).join(' ▸ ')) + (o.first ? ', ' + mdot(o.first) + ' ~ ' + mdot(o.last) : '') + '</small>') + '</th>';
      h += '<td class="r num b">' + n0(o.cost) + '</td><td class="r num">' + (o.share * 100).toFixed(1) + '%' + (EXPORT_ALL ? '' : '<div class="bar-track"><div class="bar-fill" style="width:' + Math.min(100, o.share * 100).toFixed(1) + '%"></div></div>') + '</td>';
      h += '<td class="r num">' + n0(o.imp) + '</td><td class="r num">' + n0(o.clicks) + '</td><td class="r num">' + pct1(o.ctr) + '</td><td class="r num">' + fmtBy(o.cpc, 'n') + '</td>';
      h += '<td class="r num">' + n0(o.conv) + '</td><td class="r num">' + n0(o.rev) + '</td><td class="r num b">' + roasText(o.roas) + '</td><td class="r num">' + d7 + '</td>';
      h += '<td>' + (EXPORT_ALL ? '' : saSpark(o.spark)) + '</td><td>' + o.tags.map(function (t) { return '<span class="mtag ' + SA_TAG[t][1] + '" title="' + esc(saTagDesc(t)) + '">' + SA_TAG[t][0] + '</span>'; }).join(' ') + '</td></tr>';
    });
    if (list.length) {
      var Q = { cost: 0, imp: 0, clicks: 0, conv: 0, rev: 0 }; list.forEach(function (o) { Q.cost += o.cost; Q.imp += o.imp; Q.clicks += o.clicks; Q.conv += o.conv; Q.rev += o.rev; });
      h += '<tr class="sum"><td></td><th scope="row">' + (S.stag ? '보이는 것 합계' : '합계') + '</th><td class="r num b">' + n0(Q.cost) + '</td><td class="r num">' + (ST.tot.cost > 0 ? (Q.cost / ST.tot.cost * 100).toFixed(1) + '%' : '-') + '</td><td class="r num">' + n0(Q.imp) + '</td><td class="r num">' + n0(Q.clicks) + '</td><td class="r num">' + pct1(Q.imp ? Q.clicks / Q.imp : null) + '</td><td class="r num">' + fmtBy(Q.clicks ? Q.cost / Q.clicks : null, 'n') + '</td><td class="r num">' + n0(Q.conv) + '</td><td class="r num">' + n0(Q.rev) + '</td><td class="r num b">' + roasText(Q.cost ? Q.rev / Q.cost : null) + '</td><td></td><td></td><td></td></tr>';
    }
    h += '</tbody></table>' + pagerHtml(pg, true) + '</div>';
    var O = C.opt();
    h += '<p class="note pad"><b>전환수</b>에는 장바구니 담기 같은 구매 전 단계가 섞일 수 있어서 (네이버 광고 전환 설정에 따라 다름), 성과 판단은 <b>전환매출과 ROAS</b>로 해요. 꼬리표: 효자 = ROAS가 평균의 ' + O.saGood + '배 초과 / 돈만 씀 = 클릭 ' + O.saMinClicks + '회 이상인데 전환매출 0 / 꺾이는 중 = 최근 7일 ROAS가 그 전 7일보다 ' + O.saDrop + '% 넘게 하락 / 판단 보류 = 클릭 ' + O.saMinClicks + '회 미만. 7일 흐름과 14일 그래프는 조회 기간 마지막 날 기준이에요. 기준은 관리 > 기준값 설정에서 바꿀 수 있어요. 체크하면 아래에 날짜별 추이가 나와요 (최대 5개).</p></section>';
    // 고른 소재 추이
    var keys = S.ssel.filter(function (k) { return ST.list.some(function (o) { return o.id === k; }); });
    if (keys.length && !EXPORT_ALL) {
      var labels = [], d; for (d = S.from; d <= S.to; d = C.addDays(d, 1)) labels.push(d);
      var items = keys.map(function (k) { var o = ST.list.filter(function (x) { return x.id === k; })[0]; return { id: k, name: plain(o) }; });
      var dm = {}; keys.forEach(function (k) { dm[k] = C.saCreativeDaily(DATA, k, S.from, S.to); });
      function ser(f) { var o = {}; keys.forEach(function (k) { o[k] = labels.map(function (d) { var r = dm[k][d]; if (!r) return 0; return f === 'roas' ? (r.cost > 0 ? r.rev / r.cost * 100 : 0) : f === 'ctr' ? (r.imp > 0 ? r.clicks / r.imp * 100 : 0) : f === 'cpc' ? (r.clicks > 0 ? r.cost / r.clicks : 0) : r[f]; }); }); return o; }
      h += '<section class="card" aria-label="고른 SA 소재 추이"><div class="card-h"><h2>고른 소재 추이</h2><span class="hint">일 단위, 조회 기간</span><button type="button" class="chip" data-act="sselclear">고른 것 지우기</button></div>';
      h += '<h3 class="plh">ROAS (%)</h3>' + multiLine({ labels: labels, unit: 'day', series: ser('roas'), fmt: function (v) { return n0(v) + '%'; }, aria: '고른 소재의 ROAS 추이' }, items);
      h += '<h3 class="plh">광고비 (원)</h3>' + multiLine({ labels: labels, unit: 'day', series: ser('cost'), aria: '고른 소재의 광고비 추이' }, items);
      h += '<h3 class="plh">전환매출 (원)</h3>' + multiLine({ labels: labels, unit: 'day', series: ser('rev'), aria: '고른 소재의 전환매출 추이' }, items);
      h += '<h3 class="plh">CTR (%)</h3>' + multiLine({ labels: labels, unit: 'day', series: ser('ctr'), fmt: function (v) { return v.toFixed(1) + '%'; }, aria: '고른 소재의 CTR 추이' }, items);
      h += '<h3 class="plh">CPC (원)</h3>' + multiLine({ labels: labels, unit: 'day', series: ser('cpc'), aria: '고른 소재의 CPC 추이' }, items);
      h += '<span class="note">광고를 안 한 날은 0으로 그립니다.</span></section>';
    }
    return h;
  }
  function tsOf(tbl) { return S.ts && S.ts[tbl] || null; }
  function tsTh(tbl, k, label, cls) {
    var o = tsOf(tbl), on = o && o.k === String(k);
    if (EXPORT_ALL) return '<th scope="col" class="' + (cls || 'r') + '">' + label + '</th>';
    return '<th scope="col" class="' + (cls || 'r') + '" aria-sort="' + (on ? (o.dir === 'asc' ? 'ascending' : 'descending') : 'none') + '"><button type="button" class="thsort' + (on ? ' on' : '') + '" data-act="tsort" data-key="' + tbl + '|' + k + '" title="누를 때마다 내림차순, 오름차순, 정렬 해제">' + label + (on ? (o.dir === 'asc' ? ' ▲' : ' ▼') : '') + '</button></th>';
  }
  function tsSort(tbl, arr, get) {
    var o = tsOf(tbl); if (!o) return arr;
    function bad(v) { return v === null || v === undefined || (typeof v === 'number' && isNaN(v)); }
    return arr.slice().sort(function (a, b) { var x = get(a, o.k), y = get(b, o.k); if (bad(x) || x === '') return bad(y) || y === '' ? 0 : 1; if (bad(y) || y === '') return -1; var d = typeof x === 'string' || typeof y === 'string' ? String(x).localeCompare(String(y), 'ko', { numeric: true }) : x - y; return o.dir === 'asc' ? d : -d; });
  }
  // 캠페인 표 같은 집계(m)에서 정렬 값 꺼내기
  function tsM(m, k) { return k === 'roas' ? C.ratio(m.rev, m.cost) : k === 'ctr' ? C.ratio(m.clicks, m.imp) : m[k]; }
  function viewAds() {
    if (S.adView === 'item') return adViewToggle() + viewAdItem();
    var M = adsModel(), md = S.ad, t = M.t, pt = M.pt, has = M.has, R = C.ratio, h = adViewToggle();
    var mdName = MEDIA.filter(function (c) { return c[0] === md; })[0][1];
    h += '<div class="tabs" role="tablist" aria-label="광고 매체">';
    MEDIA.forEach(function (c) { h += '<button type="button" role="tab" class="tab" data-act="ad" data-key="' + c[0] + '" aria-selected="' + (c[0] === md) + '">' + c[1] + '</button>'; });
    h += '</div>';

    function rsub(cur, prev, kind) { // 비율 지표의 이전 값 표시 (kind: 'r' ROAS, 'p' CTR)
      if (!has || prev === null || cur === null) return '';
      return '이전 ' + fmtBy(prev, kind);
    }
    h += '<section class="strip" aria-label="' + mdName + ' 요약">';
    if (md === 'sa') {
      h += cell('광고비', n0(t.saCost), avgSub(t.saCost, dsub(t.saCost, has ? pt.saCost : 0, has)));
      h += cell('전환매출', n0(t.saRev), avgSub(t.saRev, dsub(t.saRev, has ? pt.saRev : 0, has)));
      h += cell('ROAS', roasText(R(t.saRev, t.saCost)), rsub(R(t.saRev, t.saCost), has ? R(pt.saRev, pt.saCost) : null, 'r'));
      h += cell('클릭', n0(t.saClicks), 'CPC ' + fmtBy(R(t.saCost, t.saClicks), 'n') + '원');
      h += cell('CTR', pct1(R(t.saClicks, t.saImp)), '노출 ' + n0(t.saImp) + ', 전환 ' + n0(t.saConv) + '건');
    } else if (md === 'meta') {
      var MA = C.metaAds(DATA, S.from, S.to), MP = has ? C.metaAds(DATA, M.cr.from, M.cr.to) : null, lk = MA.basis === 'link' ? '링크 ' : '';
      h += cell('광고비', n0(t.metaCost), avgSub(t.metaCost, dsub(t.metaCost, has ? pt.metaCost : 0, has)));
      h += cell(lk + 'CTR', pct1(MA.tot.ctr), MP && MP.basis === MA.basis ? rsub(MA.tot.ctr, MP.tot.ctr, 'p') : (MA.basis === 'link' ? '링크 클릭 기준' : '전체 클릭 기준 (링크 클릭 기록 없음)'));
      h += cell(lk + '클릭', n0(MA.tot.link), MP && MP.basis === MA.basis ? dsub(MA.tot.link, MP.tot.link, true) : '');
      h += cell('CPC', fmtBy(MA.tot.cpc, 'n'), lk + '클릭 1회당 비용(원)');
      h += cell('CPM', fmtBy(MA.tot.cpm, 'n'), '노출 1,000회당 비용(원), 노출 ' + n0(t.metaImp));
    } else if (md === 'boost') {
      h += cell('광고비', n0(t.boostCost), avgSub(t.boostCost, dsub(t.boostCost, has ? pt.boostCost : 0, has)));
      h += cell('클릭', n0(t.boostClicks), 'CTR ' + pct1(R(t.boostClicks, t.boostImp)));
      h += cell('노출', n0(t.boostImp), '');
      h += cell('전환수', n0(t.boostConv), '');
    } else if (md === 'coupang') {
      h += cell('광고비 (참고)', n0(t.coupCost), avgSub(t.coupCost, dsub(t.coupCost, has ? pt.coupCost : 0, has)), 1);
      h += cell('전환매출 (참고)', n0(t.coupRev), avgSub(t.coupRev, dsub(t.coupRev, has ? pt.coupRev : 0, has)), 1);
      h += cell('ROAS (참고)', roasText(R(t.coupRev, t.coupCost)), rsub(R(t.coupRev, t.coupCost), has ? R(pt.coupRev, pt.coupCost) : null, 'r'), 1);
      h += cell('클릭', n0(t.coupClicks), 'CTR ' + pct1(R(t.coupClicks, t.coupImp)), 1);
      h += cell('전환수', n0(t.coupConv), '노출 ' + n0(t.coupImp), 1);
    } else {
      h += cell('스토어 광고비', n0(t.store), avgSub(t.store, dsub(t.store, has ? pt.store : 0, has)));
      h += cell('스토어 ROAS', roasText(R(t.nNet, t.store)), rsub(R(t.nNet, t.store), has ? R(pt.nNet, pt.store) : null, 'r'));
      h += cell('네이버 순매출', n0(t.nNet), dsub(t.nNet, has ? pt.nNet : 0, has));
      h += cell('매출 대비 광고비', t.nNet > 0 ? (t.store / t.nNet * 100).toFixed(1) + '%' : '-', '순매출 100원당 광고비');
      h += cell('메타 CTR', pct1(R(t.metaClicks, t.metaImp)), rsub(R(t.metaClicks, t.metaImp), has ? R(pt.metaClicks, pt.metaImp) : null, 'p'));
    }
    h += '</section>';
    var defs = {
      store: '스토어 광고비 = 네이버SA + 메타 + 애드부스트. 스토어 ROAS = 네이버 순매출 ÷ 스토어 광고비 (광고를 거치지 않은 매출도 포함된 값입니다).',
      sa: '전환매출과 ROAS는 네이버 광고가 직접 집계한 값입니다 (광고를 누른 뒤 일어난 구매).',
      meta: '메타는 구매가 네이버에서 일어나 전환을 잴 수 없습니다. 그래서 ROAS 대신 링크 CTR(노출 대비 링크 클릭)과 광고비 비중으로 소재를 봅니다. 링크 클릭 기록이 없는 옛 기간은 전체 클릭으로 대신합니다.',
      boost: '애드부스트는 집행한 날짜에만 기록이 있습니다.',
      coupang: '쿠팡애즈 전환매출은 쿠팡의 소비자 판매액입니다. 톰토미 실매출(쿠팡로켓)이 아니므로 참고로만 봅니다.' };
    h += '<span class="note tight">' + defs[md] + '</span>';
    if (md === 'meta') h += metaGalleryHtml(MA);

    // 추이: 막대는 광고비, 선은 매체별 대표 성과
    var spec = { store: ['nNet', 'store', '네이버 순매출', '원'], sa: ['saRev', 'saCost', 'SA 전환매출', '원'], meta: ['metaClicks', 'metaCost', '클릭', '회'],
      boost: ['boostClicks', 'boostCost', '클릭', '회'], coupang: ['coupRev', 'coupCost', '전환매출 (참고)', '원'] }[md];
    function series(rows) { return rows.map(function (o) { return { label: o.label, key: o.key, sales: o[spec[0]], ad: o[spec[1]] }; }); }
    var ctx = chartCtx(), crow = ctx ? C.adsBucket(C.adsDaily(DATA, ctx.from, ctx.to), 'day') : M.rows;
    h += '<section class="card" aria-label="광고비 추이"><div class="card-h"><h2>광고비와 ' + spec[2] + ' 추이</h2><div class="units">';
    [['auto', '자동'], ['day', '일'], ['week', '주'], ['month', '월']].forEach(function (u) { h += '<button type="button" class="chip" data-act="unit" data-key="' + u[0] + '" aria-pressed="' + (S.unit === u[0]) + '">' + u[1] + '</button>'; });
    h += '</div><span class="legend"><span class="lg-line"></span>' + spec[2] + ' (왼쪽 눈금)</span>';
    if (has && !ctx) h += '<span class="legend"><span class="lg-dash"></span>비교 기간</span>';
    if (ctx) h += '<span class="legend"><span class="lg-hl"></span>조회 기간</span>';
    h += '<span class="legend"><span class="lg-bar"></span>광고비 (오른쪽 눈금)</span></div>';
    h += chartSvg(series(crow), has && !ctx ? series(M.prows) : null, ctx ? hlRange(crow) : null, { line: spec[2], bar: '광고비', unit: spec[3] });
    h += '<span class="note">' + (ctx ? '조회 기간이 짧아 최근 14일 흐름을 함께 보여줍니다. 색칠된 부분이 조회 기간입니다.' : UNIT_NAME[M.unit] + ' 단위' + (S.unit === 'auto' ? ' (기간 길이에 맞춰 자동 선택)' : '') + '.') + ' 차트에 마우스를 올리면 그 날짜의 값이 보입니다.</span></section>';

    // 표
    var cols = adsColumns(md), list = tsSort('adp', dateOrder(M.rows.slice().reverse()), function (o, k) { return cols[+k] ? cols[+k][1](o) : null; }), pg = pageOf(list);
    h += '<div class="row"><section class="card grow3 flush" aria-label="기간별 광고 실적"><div class="card-h pad"><h2>' + UNIT_NAME[M.unit] + '별 실적</h2><span class="hint">합계는 조회 기간 전체</span><button type="button" class="chip" data-act="adcsv">일별 엑셀로 받기 (CSV)</button></div><div class="scroll">';
    h += '<table class="tbl"><thead><tr><th scope="col">' + (M.unit === 'day' ? '날짜' : '기간') + '</th>';
    cols.forEach(function (c, ci) { h += tsTh('adp', ci, c[0]); });
    h += '</tr></thead><tbody>';
    pg.rows.forEach(function (o) {
      h += '<tr><th scope="row">' + (M.unit === 'day' ? dot(o.key) : esc(o.label)) + '</th>';
      cols.forEach(function (c) { var v = c[1](o); h += '<td class="r num' + (c[3] ? ' b' : '') + '">' + (v === 0 ? '<span class="zero">0</span>' : fmtBy(v, c[2])) + '</td>'; });
      h += '</tr>';
    });
    h += '<tr class="sum"><th scope="row">합계</th>';
    cols.forEach(function (c) { h += '<td class="r num' + (c[3] ? ' b' : '') + '">' + fmtBy(c[1](t), c[2]) + '</td>'; });
    h += '</tr></tbody></table>';
    h += pagerHtml(pg);
    h += '</div></section>';

    // 옆 목록
    h += '<section class="card grow2 flush" aria-label="상세 목록">';
    if (md === 'store') {
      h += '<div class="card-h pad"><h2>매체별 광고비</h2><span class="hint">스토어 광고비 기준</span></div>';
      [['네이버SA', t.saCost], ['메타', t.metaCost], ['애드부스트', t.boostCost]].forEach(function (c) {
        var share = t.store > 0 ? c[1] / t.store : 0;
        h += '<div class="li"><span>' + c[0] + '</span><span class="num sub2">' + (share * 100).toFixed(1) + '%</span><b class="num">' + n0(c[1]) + '</b></div><div class="bar-track mx"><div class="bar-fill" style="width:' + (share * 100).toFixed(1) + '%"></div></div>';
      });
      h += '<div class="ref" style="margin:12px 18px 16px"><b>참고 숫자 (실매출 아님)</b><span>쿠팡애즈 광고비 ' + n0(t.coupCost) + '원, 전환매출 ' + n0(t.coupRev) + '원, ROAS ' + roasText(R(t.coupRev, t.coupCost)) + '</span></div>';
    } else if (md === 'boost') {
      h += '<div class="card-h pad"><h2>세부 구분</h2></div><p class="note pad">애드부스트는 하루 합계만 기록되어 세부 구분이 없습니다.</p>';
    } else {
      var bd = C.adsBreakdown(DATA, md, S.from, S.to), isMeta = md === 'meta';
      h += '<div class="card-h pad"><h2>' + (isMeta ? '광고 세트별' : '캠페인별') + '</h2><span class="hint">광고비 순, ' + (isMeta ? 'CTR' : 'ROAS') + '</span></div>';
      if (!bd.length) h += '<p class="note pad">이 기간에 집행 기록이 없습니다.</p>';
      bd.slice(0, 10).forEach(function (o) {
        var k = isMeta ? pct1(R(o.clicks, o.imp)) : roasText(R(o.rev, o.cost));
        h += '<div class="li"><span title="' + esc(o.name) + '">' + esc(o.name) + '</span><span class="num sub2">' + k + '</span><b class="num">' + n0(o.cost) + '</b></div>';
      });
      if (bd.length > 10) h += '<p class="note pad">광고비 상위 10개만 표시 (전체 ' + bd.length + '개)</p>';
      if (md === 'sa' && bd.some(function (o) { return o.name === '(구분 없음)'; })) h += '<p class="note pad">네이버SA는 2026-04-15 이후 하루 합계만 저장되어 캠페인 구분이 없습니다. 캠페인별로 보려면 저장 방식을 바꿔야 합니다.</p>';
      if (md === 'coupang' && bd.some(function (o) { return o.name === '(구분 없음)'; })) h += '<p class="note pad">일부 기간은 하루 합계만 저장되어 캠페인 구분이 없습니다.</p>';
    }
    h += '</section></div>';
    if (md === 'sa') h += saTrackHtml();
    if (md === 'sa' || md === 'coupang') h += S.adView === 'day' ? adDayHtml(md) : adTreeHtml(md);
    if (md === 'meta') h += S.adView === 'day' ? metaDayHtml() : metaHtml(M);
    return h;
  }
  /* ───────── 메타 소재 효율 (광고 > 메타) ─────────
   * 소재 표(광고비 비중, 링크 CTR, CPC, CPM, 7일 빈도, 꼬리표) + 고른 소재 추이 + 인스타/페북 유입 참고
   * 이미지: metaAdImg 채널 (SNS 대시보드 스크립트가 넣음, 처음 불러오기에서 제외)
   */
  var MT = { imgs: {}, state: 'idle' };
  var META_TAG = { hog: ['돈 먹는 중', 'bad'], tired: ['지침', 'mid'], good: ['잘함', 'good'] };
  function metaTagDesc(t) { var o = C.opt(); return t === 'hog' ? '광고비 비중은 평균보다 큰데 CTR이 평균의 ' + o.metaHog + '%가 안 됩니다' : t === 'tired' ? '최근 7일 CTR이 그 전 7일보다 ' + o.metaTiredDrop + '% 넘게 떨어졌습니다 (7일 빈도 ' + o.metaFreq + ' 이상)' : 'CTR이 평균의 ' + o.metaGood + '배를 넘습니다'; }
  function metaLoadImages() {
    if (MT.state !== 'idle' || !root.TTData.loadMetaImages) return; MT.state = 'loading';
    root.TTData.loadMetaImages().then(function (m) { MT.imgs = m; MT.state = 'ready'; }, function () { MT.state = 'fail'; }).then(function () { if ((S.view === 'ads' && S.ad === 'meta') || S.view === 'home') render(); });
  }
  function metaName(a) { return a.key.charAt(0) === 'X' ? '(소재 구분 없음: 하루 합계만 저장된 날)' : a.ad || (a.set ? '(세트 전체) ' + a.set : '(이름 없음)'); }
  function metaSorted(list) {
    var k = S.msort, l = list.slice();
    function v(a) { return k === 'ctr' ? (a.ctr === null ? -1 : a.ctr) : k === 'cpc' ? (a.cpc === null ? 1e15 : a.cpc) : k === 'imp' ? a.imp : a.cost; }
    l.sort(function (a, b) { return k === 'cpc' ? v(a) - v(b) : v(b) - v(a); });
    return l;
  }
  // 소재별 날짜 추이 (링크 CTR, 광고비). 소재 표에서 고른 것과 소재 갤러리에서 누른 카드가 같이 쓴다
  function metaTrendBody(MA, keys, from, to) {
    var lk = MA.basis === 'link' ? '링크 ' : '', labels = [], d; for (d = from; d <= to; d = C.addDays(d, 1)) labels.push(d);
    var items = keys.map(function (k) { var a = MA.list.filter(function (x) { return x.key === k; })[0]; return { id: k, name: metaName(a) }; });
    function ser(field) { var o = {}; keys.forEach(function (k) { var m = {}; C.metaDaily(DATA, k, from, to, MA.basis).forEach(function (r) { m[r.d] = r; }); o[k] = labels.map(function (d) { var r = m[d]; return !r ? 0 : field === 'ctr' ? (r.ctr === null ? 0 : r.ctr * 100) : r[field]; }); }); return o; }
    var h = '<div class="mgtr2"><div><h3 class="plh">' + lk + 'CTR (%)</h3>' + multiLine({ labels: labels, unit: 'day', series: ser('ctr'), fmt: function (v) { return v.toFixed(1) + '%'; }, aria: '고른 소재의 CTR 추이' }, items) + '</div>';
    h += '<div><h3 class="plh">광고비 (원)</h3>' + multiLine({ labels: labels, unit: 'day', series: ser('cost'), aria: '고른 소재의 광고비 추이' }, items) + '</div></div>';
    return h + '<span class="note">광고를 안 한 날은 0으로 그립니다.</span>';
  }
  /* 소재 갤러리 (2026-12-24 예영: 메타 라이브러리처럼 그래프 위에서 소재를 한눈에). 이미지는 광고 계정에서 이미 받아 둔 metaAdImg.
   * 카드 = 조회 기간에 돌아간 소재, 광고비 많은 순. 누르면 바로 아래에 날짜별 추이 (기간이 짧으면 최근 14일) */
  var META_LIB = 'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=KR&q=' + encodeURIComponent('톰토미') + '&search_type=keyword_unordered';
  function metaGalleryHtml(MA) {
    if (EXPORT_ALL) return '';
    metaLoadImages();
    var N = 6, lk = MA.basis === 'link' ? '링크 ' : '', list = MA.list.filter(function (a) { return a.ad && (a.cost > 0 || a.imp > 0); }), show = S.mgall ? list : list.slice(0, N);
    var h = '<section class="card" aria-label="집행 소재"><div class="card-h"><h2>집행 소재</h2><span class="hint">조회 기간 ' + list.length + '개, 광고비 많은 순</span><a class="chip" href="' + esc(META_LIB) + '" target="_blank" rel="noopener">메타 라이브러리에서 보기 ↗</a></div>';
    if (!list.length) return h + '<p class="note">조회 기간에 소재별 기록 없음</p></section>';
    h += '<div class="mgal">';
    show.forEach(function (a) {
      var on = S.mgsel === a.key, img = a.adId && MT.imgs[a.adId], run = C.metaDaily(DATA, a.key, DATA.first, DATA.last, MA.basis).filter(function (r) { return r.cost > 0 || r.imp > 0; });
      h += '<button type="button" class="mgc' + (on ? ' on' : '') + '" data-act="mgsel" data-key="' + esc(a.key) + '" aria-pressed="' + on + '" title="' + esc(metaName(a) + (a.set ? ' / ' + a.set : '')) + '">';
      h += '<span class="mgimg">' + (img ? '<img src="' + esc(img) + '" alt="">' : '<span class="mgno">' + (MT.state === 'loading' ? '불러오는 중' : '이미지 없음') + '</span>') + (a.tags.length ? '<span class="mgtags">' + a.tags.map(function (t) { return '<span class="mtag ' + META_TAG[t][1] + '">' + META_TAG[t][0] + '</span>'; }).join('') + '</span>' : '') + '</span>';
      h += '<span class="mgb"><b class="mgn">' + esc(metaName(a)) + '</b><small>' + (run.length ? '집행 ' + mdot(run[0].d) + ' ~ ' + mdot(run[run.length - 1].d) : '') + '</small>';
      h += '<span class="mgm"><span>광고비</span><b class="num">' + n0(a.cost) + '</b><span>' + lk + 'CTR</span><b class="num">' + (a.ctr === null ? '-' : pct1(a.ctr)) + '</b><span>' + lk + '클릭</span><b class="num">' + n0(a.link) + '</b><span>CPC</span><b class="num">' + fmtBy(a.cpc, 'n') + '</b></span></span></button>';
    });
    h += '</div>';
    if (list.length > N) h += '<div class="mgmore"><button type="button" class="chip" data-act="mgall">' + (S.mgall ? '접기' : '더 보기 (' + (list.length - N) + '개)') + '</button></div>';
    var sel = list.filter(function (a) { return a.key === S.mgsel; })[0];
    if (sel) {
      var cx = chartCtx() || { from: S.from, to: S.to };
      h += '<div class="mgtr"><div class="card-h"><h2>' + esc(metaName(sel)) + '</h2><span class="hint">날짜별 추이, ' + dot(cx.from) + ' ~ ' + dot(cx.to) + '</span><button type="button" class="chip" data-act="mgsel" data-key="' + esc(sel.key) + '">닫기</button></div>' + metaTrendBody(MA, [sel.key], cx.from, cx.to) + '</div>';
    }
    return h + '<span class="note">카드 클릭 시 날짜별 추이 표시. 영상 소재는 대표 장면 이미지</span></section>';
  }
  function metaHtml(M) {
    metaLoadImages();
    var MA = C.metaAds(DATA, S.from, S.to), lk = MA.basis === 'link' ? '링크 ' : '', h = '', cnt = { hog: 0, tired: 0, good: 0 };
    MA.list.forEach(function (a) { a.tags.forEach(function (t) { cnt[t]++; }); });
    h += '<section class="card flush" aria-label="소재 효율"><div class="card-h pad"><h2>소재 효율</h2><span class="hint">' + lk + 'CTR 평균 ' + pct1(MA.avgCtr) + ', 소재 ' + MA.list.filter(function (a) { return a.cost > 0; }).length + '개</span></div>';
    if (MA.nDays && MA.nDetail < MA.nDays) h += '<p class="note pad"><b class="warn">이 기간 광고 집행 ' + MA.nDays + '일 중 소재별 기록이 있는 날은 ' + MA.nDetail + '일입니다.</b> 나머지 날은 ' + (MA.list.some(function (a) { return a.key.charAt(0) === 'S'; }) ? '광고 세트 단위나 ' : '') + '하루 합계만 있어요. 메타 연동(SNS 대시보드)이 되면 지난 기간도 소재별로 채워집니다.</p>';
    var TR = C.metaTraffic(DATA, S.from, S.to);
    if (TR.has) h += '<div class="ref" style="margin:0 18px 12px"><b>참고: 같은 기간 인스타그램, 페이스북 → 스토어</b><span>방문 ' + n0(TR.visits) + ', 주문 ' + n0(TR.orders) + '건, 매출 ' + n0(TR.rev) + '원 (네이버 유입 데이터 기준, 광고가 아닌 게시물 유입도 섞여 있어 소재별로는 나눌 수 없습니다)</span></div>';
    h += '<div class="pchips pad" role="group" aria-label="꼬리표로 거르기"><button type="button" class="chip" data-act="mtag" data-key="" aria-pressed="' + (!S.mtag) + '">전체</button>';
    ['hog', 'tired', 'good'].forEach(function (t) { h += '<button type="button" class="chip" data-act="mtag" data-key="' + t + '" aria-pressed="' + (S.mtag === t) + '" title="' + esc(metaTagDesc(t)) + '"><span class="mtag ' + META_TAG[t][1] + '">' + META_TAG[t][0] + '</span> <small>' + cnt[t] + '</small></button>'; });
    h += '<span class="hint" style="margin-left:auto">표 머리글을 누르면 정렬돼요</span></div>';
    var list = tsSort('mt', metaSorted(MA.list.filter(function (a) { return a.cost > 0 || a.imp > 0; }).filter(function (a) { return !S.mtag || a.tags.indexOf(S.mtag) >= 0; })), function (a, k) { return k === 'freq' ? (a.f7 ? a.f7.freq : null) : a[k]; }), pg = pageOf(list, 10, 'mapage');
    h += '<div class="scroll"><table class="tbl wrap mtbl"><thead><tr><th scope="col"><span class="sr">고르기</span></th><th scope="col">이미지</th><th scope="col">소재</th>' + tsTh('mt', 'cost', '광고비') + tsTh('mt', 'share', '비중') + tsTh('mt', 'imp', '노출') + tsTh('mt', 'link', lk + '클릭') + tsTh('mt', 'ctr', lk + 'CTR') + tsTh('mt', 'cpc', 'CPC') + tsTh('mt', 'cpm', 'CPM') + tsTh('mt', 'freq', '7일 빈도') + '<th scope="col" class="r">결과</th><th scope="col">상태</th></tr></thead><tbody>';
    if (!list.length) h += '<tr><td colspan="13" class="none">' + (S.mtag ? '이 꼬리표가 붙은 소재가 없습니다.' : '이 기간에 메타 광고 기록이 없습니다.') + '</td></tr>';
    pg.rows.forEach(function (a) {
      var on = S.msel.indexOf(a.key) >= 0, img = a.adId && MT.imgs[a.adId], ct = a.ctr === null ? '-' : pct1(a.ctr);
      h += '<tr' + (on ? ' class="on"' : '') + '><td><input type="checkbox" data-act="msel" data-key="' + esc(a.key) + '"' + (on ? ' checked' : '') + ' aria-label="추이 보기: ' + esc(metaName(a)) + '"></td>';
      h += '<td class="iaimg">' + (EXPORT_ALL ? (img ? '있음' : '') : img ? '<img class="ithumb" src="' + img + '" alt="' + esc(metaName(a)) + '" data-big="1" tabindex="0">' : '<span class="ithumb none" aria-label="이미지 없음"></span>') + '</td>';
      h += '<th scope="row">' + esc(metaName(a)) + (a.ad && a.set && !EXPORT_ALL ? '<small class="iasub">' + esc(a.set) + '</small>' : '') + (!EXPORT_ALL ? '<small class="iasub">' + mdot(a.first) + ' ~ ' + mdot(a.last) + ', ' + a.nDays + '일</small>' : '') + '</th>';
      h += '<td class="r num b">' + n0(a.cost) + '</td><td class="r num">' + (a.share * 100).toFixed(1) + '%' + (EXPORT_ALL ? '' : '<div class="bar-track"><div class="bar-fill" style="width:' + Math.min(100, a.share * 100).toFixed(1) + '%"></div></div>') + '</td>';
      h += '<td class="r num">' + n0(a.imp) + '</td><td class="r num">' + n0(a.link) + '</td><td class="r num b">' + ct + (a.ctr7 !== undefined && a.ctr7 !== null && a.ctrP7 && Math.abs(a.ctr7 / a.ctrP7 - 1) >= 0.3 && !EXPORT_ALL ? '<small class="iasub">7일 ' + pct1(a.ctr7) + ' (전 ' + pct1(a.ctrP7) + ')</small>' : '') + '</td>';
      h += '<td class="r num">' + fmtBy(a.cpc, 'n') + '</td><td class="r num">' + fmtBy(a.cpm, 'n') + '</td><td class="r num">' + (a.f7 ? a.f7.freq.toFixed(2) : '-') + '</td>';
      h += '<td class="r num">' + (a.lpv ? '랜딩 ' + n0(a.lpv) : '') + '</td>';
      h += '<td>' + (a.tags.length ? a.tags.map(function (t) { return '<span class="mtag ' + META_TAG[t][1] + '" title="' + esc(metaTagDesc(t)) + '">' + META_TAG[t][0] + '</span>'; }).join(' ') : a.linkImp < C.opt().metaMinImp && a.key.charAt(0) !== 'X' ? '<span class="zero">노출 적음</span>' : '') + '</td></tr>';
    });
    if (list.length) {
      var T = { cost: 0, imp: 0, link: 0, linkImp: 0 }; list.forEach(function (a) { T.cost += a.cost; T.imp += a.imp; T.link += a.link; T.linkImp += a.linkImp; });
      h += '<tr class="sum"><td></td><td></td><th scope="row">' + (S.mtag ? '보이는 것 합계' : '합계') + '</th><td class="r num b">' + n0(T.cost) + '</td><td class="r num">' + (MA.tot.cost > 0 ? (T.cost / MA.tot.cost * 100).toFixed(1) + '%' : '-') + '</td><td class="r num">' + n0(T.imp) + '</td><td class="r num">' + n0(T.link) + '</td><td class="r num b">' + pct1(T.linkImp ? T.link / T.linkImp : null) + '</td><td class="r num">' + fmtBy(T.link ? T.cost / T.link : null, 'n') + '</td><td class="r num">' + fmtBy(T.imp ? T.cost / T.imp * 1000 : null, 'n') + '</td><td></td><td></td><td></td></tr>';
    }
    h += '</tbody></table>' + pagerHtml(pg, true) + '</div>';
    var MO = C.opt();
    h += '<p class="note pad">꼬리표: 돈 먹는 중 = 광고비 비중이 평균보다 큰데 ' + lk + 'CTR이 평균의 ' + MO.metaHog + '% 미만 / 지침 = 최근 7일 CTR이 그 전 7일보다 ' + MO.metaTiredDrop + '% 넘게 하락 + 7일 빈도 ' + MO.metaFreq + ' 이상(빈도를 모르면 CTR만) / 잘함 = ' + lk + 'CTR이 평균의 ' + MO.metaGood + '배 초과. 노출 ' + n0(MO.metaMinImp) + '회 미만은 판단하지 않습니다. 기준은 관리 > 기준값 설정에서 바꿀 수 있어요. 체크하면 아래에 날짜별 추이가 나옵니다 (최대 5개).</p></section>';
    // 추이
    var keys = S.msel.filter(function (k) { return MA.list.some(function (a) { return a.key === k; }); });
    if (keys.length && !EXPORT_ALL) {
      h += '<section class="card" aria-label="고른 소재 추이"><div class="card-h"><h2>고른 소재 추이</h2><span class="hint">일 단위, 조회 기간</span><button type="button" class="chip" data-act="mselclear">고른 것 지우기</button></div>';
      h += metaTrendBody(MA, keys, S.from, S.to) + '</section>';
    }
    return h;
  }
  /* ───────── 상품 기준 보기: 품목 하나 × 날짜 × 광고 ─────────
   * 기간 동안 몇 개가 팔렸고(전체 판매), 그중 광고로 몇 개가 팔렸는지(광고 판매)를 날짜별로 본다.
   */
  function dowOf(d) { var p = d.split('-'); return ['일', '월', '화', '수', '목', '금', '토'][new Date(+p[0], +p[1] - 1, +p[2]).getDay()]; }
  var AIC = { key: '', v: null };
  function aiCache(k, f) { if (AIC.key !== k) AIC = { key: k, v: f() }; return AIC.v; }
  function itemQtyRange(key, from, to) { // 그 품목의 전체 판매 수량, 매출 (네이버 + 쿠팡로켓 + 기타몰)
    if (key.indexOf('MULTI:') === 0) return null;
    var r = C.items(DATA, from, to).rows[key]; if (!r) return { qty: 0, rev: 0 };
    return { qty: r.ch.naver.qty + r.ch.coupang.qty + r.ch.other.qty, rev: r.ch.naver.rev + r.ch.coupang.rev + r.ch.other.rev };
  }
  function aiLabel(key) {
    if (key.indexOf('MULTI:') === 0) { var p = C.pageCodes(DATA)[key.slice(6)], cr = null; Object.keys(DATA.adDet.creatives).some(function (a) { if (DATA.adDet.creatives[a].mall === key.slice(6)) { cr = DATA.adDet.creatives[a]; return true; } return false; }); return '여러 품목: ' + (cr ? cr.name : '판매 페이지 ' + key.slice(6)) + (p ? ' (' + p.codes.slice(0, 4).join(', ') + ')' : ''); }
    return (C.isNoErp(key) ? '코드 없음' : key) + ' ' + itemName(itemModel(S.from, S.to), key);
  }
  // 품목 검색 결과: 이 기간 광고가 있었던 품목(광고비 순) 먼저, 그다음 나머지 품목
  function aiCandidates(list) {
    var seen = {}, out = [];
    list.forEach(function (o) { seen[o.key] = 1; out.push({ key: o.key, cost: o.cost }); });
    itemOrder().forEach(function (c) { if (!seen[c]) out.push({ key: c, cost: 0 }); });
    return out;
  }
  function aiSuggest(list) {
    var q = S.aiq.trim().toLowerCase(); if (!q) return '';
    var words = q.split(/\s+/), hits = aiCandidates(list).filter(function (o) { var t = aiLabel(o.key).toLowerCase(); return words.every(function (w) { return t.indexOf(w) >= 0; }); }).slice(0, 8);
    if (!hits.length) return '<div class="aisug-none">검색 결과가 없습니다</div>';
    return hits.map(function (o, i) { return '<button type="button" role="option" class="aisug-i' + (i === 0 ? ' first' : '') + '" data-act="aipick" data-key="' + esc(o.key) + '"><span>' + esc(aiLabel(o.key)) + '</span><small>' + (o.cost ? '광고비 ' + n0(o.cost) + '원' : '이 기간 광고 없음') + '</small></button>'; }).join('');
  }
  var AILIST = [];
  function viewAdItem() {
    var h = '', md = S.amd, cr = cmpRange(), has = !!cr;
    var list = aiCache('list|' + md + '|' + S.from + '|' + S.to, function () { return C.adItemList(DATA, S.from, S.to, md); }); AILIST = list;
    if (!S.aitem || !list.some(function (o) { return o.key === S.aitem; })) { if (!S.aitem && list.length) S.aitem = list[0].key; }
    var key = S.aitem;
    h += '<div class="tabs" role="tablist" aria-label="광고 매체">';
    [['all', '전체'], ['sa', '네이버 SA'], ['coupang', '쿠팡애즈']].forEach(function (c) { h += '<button type="button" role="tab" class="tab" data-act="amd" data-key="' + c[0] + '" aria-selected="' + (md === c[0]) + '">' + c[1] + '</button>'; });
    h += '</div>';
    h += '<section class="card" aria-label="품목 고르기"><div class="aipick"><label for="aiq">품목</label><div class="aibox">';
    h += '<input id="aiq" type="search" data-act="aiq" value="' + esc(S.aiq) + '" placeholder="품목코드나 품목명으로 검색 (예: 캐롤, SOCD-0320)" autocomplete="off" aria-autocomplete="list" aria-controls="aisug">';
    h += '<div id="aisug" class="aisug" role="listbox"' + (S.aiq.trim() ? '' : ' hidden') + '>' + aiSuggest(list) + '</div></div></div>';
    h += key ? '<p class="aicur">지금 보는 품목: <b>' + esc(aiLabel(key)) + '</b>' + (list.some(function (o) { return o.key === key; }) ? '' : ' <span class="zero">(이 기간 광고 없음)</span>') + '</p>' : '<p class="note">품목을 검색해서 골라 주세요.</p>';
    h += '</section>';
    // 상세(캠페인 ▸ 광고그룹 ▸ 상품)가 없는 날짜는 품목에 연결할 수 없어 0으로 보인다. 숫자가 0인 이유를 먼저 알려 준다
    var warn = '';
    (md === 'all' ? ['sa', 'coupang'] : [md]).forEach(function (m) { var c = adCoverHtml(m); if (c.indexOf('class="cover pad"') >= 0) warn += '<div class="covwrap"><b class="covname">' + (m === 'sa' ? '네이버 SA' : '쿠팡애즈') + '</b>' + c + '</div>'; });
    if (md !== 'coupang') warn += saCreativeNote();
    if (warn) h += '<section class="card flush" aria-label="상세 데이터 안내"><div class="card-h pad"><h2>⚠️ 이 기간에는 품목까지 연결되지 않는 광고가 있습니다</h2><span class="hint">아래 날짜의 광고비와 광고매출은 이 화면에 0으로 보입니다</span></div>' + warn + '</section>';
    if (!key) return h;

    var rows = aiCache('d|' + key + '|' + md + '|' + S.from + '|' + S.to, function () { return C.adItemDaily(DATA, key, S.from, S.to, md); });
    var prow = has ? aiCache('p|' + key + '|' + md + '|' + cr.from + '|' + cr.to, function () { return C.adItemDaily(DATA, key, cr.from, cr.to, md); }) : null;
    function sum(rs) { var t = { cost: 0, rev: 0, qty: 0, clicks: 0, imp: 0 }; (rs || []).forEach(function (o) { t.cost += o.cost; t.rev += o.rev; t.qty += o.qty; t.clicks += o.clicks; t.imp += o.imp; }); return t; }
    var t = sum(rows), pt = sum(prow), multi = key.indexOf('MULTI:') === 0;
    var tq = itemQtyRange(key, S.from, S.to), pq = has ? itemQtyRange(key, cr.from, cr.to) : null;
    var qName = md === 'sa' ? '광고 전환 (건)' : md === 'all' ? '광고로 팔린 수량' : '광고로 팔린 수량';
    h += '<section class="strip" aria-label="품목 광고 요약">';
    h += cell('전체 판매 수량', tq ? n0(tq.qty) + '개' : '-', tq && has ? dsub(tq.qty, pq.qty, true) : multi ? '여러 품목 판매 페이지라 전체 수량은 품목별로 봐 주세요' : '네이버 + 쿠팡로켓 + 기타몰');
    h += cell(qName, n0(t.qty) + (md === 'sa' ? '건' : '개'), dsub(t.qty, pt.qty, has));
    h += cell('광고 비중', tq && tq.qty > 0 ? pctOf(Math.min(t.qty, tq.qty), tq.qty) : '-', '전체 판매 중 광고로 팔린 몫');
    h += cell('광고비', n0(t.cost), avgSub(t.cost, dsub(t.cost, pt.cost, has)));
    h += cell('광고매출', n0(t.rev), avgSub(t.rev, dsub(t.rev, pt.rev, has)));
    h += cell('ROAS', roasText(C.ratio(t.rev, t.cost)), has ? '이전 ' + roasText(C.ratio(pt.rev, pt.cost)) : '');
    h += '</section>';
    h += '<span class="note tight">광고비는 이 품목을 광고한 비용, 광고매출과 광고 판매는 광고를 보고 이 품목이 실제로 팔린 것 (다른 상품 광고를 보고 산 경우 포함)' + (md !== 'coupang' ? '. 네이버 SA는 판매 수량 대신 전환수(건)로 셉니다.' : '.') + ' 전체 판매의 쿠팡 몫은 쿠팡로켓(발주) 수량이라 소비자 판매와 날짜가 다를 수 있습니다.</span>';

    // 차트: 전체 판매 수량(선, 비교 기간 점선) + 광고비(막대)
    var byMonth = rows.length > 62, ser = [], pser = [];
    function bucketize(rs, from) {
      var out = [], m = {};
      rs.forEach(function (o) { var k = byMonth ? o.d.slice(0, 7) : o.d; if (!m[k]) { m[k] = { label: byMonth ? k.slice(2, 4) + '.' + k.slice(5, 7) : o.d.slice(5, 7) + '.' + o.d.slice(8, 10), key: k, from: o.d, to: o.d, ad: 0, adq: 0 }; out.push(m[k]); } m[k].to = o.d; m[k].ad += o.cost; m[k].adq += o.qty; });
      return out;
    }
    ser = bucketize(rows); if (prow) pser = bucketize(prow);
    var qcache = aiCache('q|' + key + '|' + S.from + '|' + S.to + '|' + (cr ? cr.from : ''), function () {
      return { c: ser.map(function (b) { var q = itemQtyRange(key, b.from, b.to); return q ? q.qty : 0; }), p: pser.map(function (b) { var q = itemQtyRange(key, b.from, b.to); return q ? q.qty : 0; }) };
    });
    ser.forEach(function (b, i) { b.sales = qcache.c[i]; }); pser.forEach(function (b, i) { b.sales = qcache.p[i]; });
    h += '<section class="card" aria-label="품목 추이"><div class="card-h"><h2>' + esc(aiLabel(key)) + '</h2><span class="legend"><span class="lg-line"></span>전체 판매 수량</span>' + (has ? '<span class="legend"><span class="lg-dash"></span>비교 기간</span>' : '') + '<span class="legend"><span class="lg-bar"></span>광고비</span></div>';
    h += ser.length >= 2 ? chartSvg(ser, has ? pser : null, null, { line: '전체 판매', bar: '광고비', unit: '개', barUnit: '원' }) : '<p class="note">조회 기간이 하루라서 차트는 생략했습니다.</p>';
    h += '<span class="note">' + (byMonth ? '월별' : '날짜별') + (multi ? '. 여러 품목 판매 페이지는 전체 판매 수량을 품목별로 나눌 수 없어 0으로 보입니다.' : '') + '</span></section>';

    // 날짜별 표 (최근부터 10줄)
    var list2 = dateOrder(rows.slice().reverse()), pg = pageOf(list2, 10, 'apage');
    h += '<section class="card flush" aria-label="날짜별 광고 성과"><div class="card-h pad"><h2>날짜별</h2><span class="hint">날짜를 누르면 그날 어느 캠페인, 광고그룹이었는지 펼쳐집니다' + (has ? '. 비교 칸은 비교 기간의 같은 순번 날짜' : '') + '</span></div><div class="scroll">';
    h += '<table class="tbl wrap"><thead><tr><th scope="col">날짜</th><th scope="col" class="r">광고비</th><th scope="col" class="r">광고매출</th><th scope="col" class="r">ROAS</th><th scope="col" class="r">' + (md === 'sa' ? '광고 전환' : '광고 판매') + '</th><th scope="col" class="r">전체 판매</th><th scope="col" class="r">광고 비중</th>' + (has ? '<th scope="col" class="r">비교: 전체 / 광고 판매</th>' : '') + '</tr></thead><tbody>';
    pg.rows.forEach(function (o) {
      var q = itemQtyRange(key, o.d, o.d), open = EXPORT_ALL || !!S.aopen[o.d], idx = C.dayDiff(S.from, o.d), pd = has ? C.addDays(cr.from, idx) : null, po = prow && prow[idx], pq2 = pd && pd <= cr.to ? itemQtyRange(key, pd, pd) : null;
      var zero = !o.cost && !o.rev && !(q && q.qty);
      h += '<tr' + (zero ? ' class="zero-row"' : '') + '><th scope="row">' + (o.lines.length ? '<button type="button" class="exp" data-act="aopen" data-key="' + o.d + '" aria-expanded="' + open + '">' + (open ? '▾ ' : '▸ ') + dot(o.d) + ' ' + dowOf(o.d) + '</button>' : '<span class="iname">' + dot(o.d) + ' ' + dowOf(o.d) + '</span>') + '</th>';
      h += '<td class="r num b">' + n0(o.cost) + '</td><td class="r num">' + n0(o.rev) + '</td><td class="r num">' + roasText(C.ratio(o.rev, o.cost)) + '</td><td class="r num b">' + n0(o.qty) + '</td><td class="r num">' + (q ? n0(q.qty) : '-') + '</td><td class="r num">' + (q && q.qty > 0 ? pctOf(Math.min(o.qty, q.qty), q.qty) : '-') + '</td>';
      if (has) h += '<td class="r num">' + (pq2 ? n0(pq2.qty) : '-') + ' / ' + (po ? n0(po.qty) : '-') + ' <small class="zero">' + (pd && pd <= cr.to ? dot(pd).slice(5) : '') + '</small></td>';
      h += '</tr>';
      if (open) o.lines.forEach(function (l) { h += '<tr class="subrow"><th scope="row">└ ' + (l.medium === 'sa' ? '네이버' : '쿠팡') + ' / ' + esc(l.camp) + ' / ' + esc(l.group) + '</th><td class="r num">' + n0(l.cost) + '</td><td class="r num">' + n0(l.rev) + '</td><td class="r num">' + roasText(C.ratio(l.rev, l.cost)) + '</td><td class="r num">' + n0(l.qty) + '</td><td></td><td></td>' + (has ? '<td></td>' : '') + '</tr>'; });
    });
    h += '<tr class="sum"><th scope="row">합계</th><td class="r num b">' + n0(t.cost) + '</td><td class="r num">' + n0(t.rev) + '</td><td class="r num">' + roasText(C.ratio(t.rev, t.cost)) + '</td><td class="r num b">' + n0(t.qty) + '</td><td class="r num">' + (tq ? n0(tq.qty) : '-') + '</td><td class="r num">' + (tq && tq.qty > 0 ? pctOf(Math.min(t.qty, tq.qty), tq.qty) : '-') + '</td>' + (has ? '<td class="r num">' + (pq ? n0(pq.qty) : '-') + ' / ' + n0(pt.qty) + '</td>' : '') + '</tr>';
    h += '</tbody></table>' + pagerHtml(pg) + '</div></section>';
    return h;
  }

  /* ───────── 캠페인 ▸ 광고그룹 ▸ 상품 ───────── */
  var ATCACHE = { key: '', T: null };
  function adTreeModel(md) {
    var basis = md === 'coupang' ? S.acBasis : 'ad', key = md + '|' + basis + '|' + S.from + '|' + S.to;
    if (ATCACHE.key !== key) ATCACHE = { key: key, T: C.adTree(DATA, md, S.from, S.to, basis) };
    return ATCACHE.T;
  }
  function adItemLabel(T, key) {
    var X = itemModel(S.from, S.to), muted = function (t) { return '<span class="code muted">' + t + '</span> '; };
    if (key === 'PL') return muted('파워링크') + '글 광고 (상품 없음)';
    if (key.indexOf('MULTI:') === 0) { var p = T.pageCodes && T.pageCodes[key.slice(6)]; return muted('여러 품목') + esc(T.names[key] || '판매 페이지 ' + key.slice(6)) + (p ? '<br><small>' + esc(p.codes.slice(0, 6).join(', ') + (p.codes.length > 6 ? ' 외' : '')) + '</small>' : ''); }
    if (key.indexOf('AD:') === 0) { var id = key.slice(3); return muted('소재') + esc(id.replace(/^nad-a001-0\d-0*/, '…')) + (/삭제/.test(id) ? ' (삭제된 소재)' : ' (소재 목록에 없음)'); }
    if (key.indexOf(C.AD_OTHER + '|') === 0) return muted('타사 상품') + esc(key.split('|').slice(1).join('|').split(',')[0]);
    if (key.indexOf(C.NONE + '|') === 0) return muted('미지정') + esc(key.split('|').slice(1).join('|').split(',')[0]);
    if (key.charAt(0) === '(') return muted('-') + esc(key);
    return codeLabel(key) + ' ' + esc(itemName(X, key));
  }
  /* ───────── 광고 [일자 기준] (2026-11-27 예영: 일자 × 광고 × 상품을 날짜에서 출발해 보기) ─────────
   * 날짜 줄 → 캠페인 → 광고그룹 → 상품. 날짜 줄 합계와 펼친 표는 그날 하루로 계산한 adTree (보이는 쪽만 계산)
   */
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var ADCACHE = { key: '', m: {} };
  function adDayTree(md, d) {
    var basis = md === 'coupang' ? S.acBasis : 'ad', key = md + '|' + basis;
    if (ADCACHE.key !== key || ADCACHE.data !== DATA) ADCACHE = { key: key, data: DATA, m: {} };
    return ADCACHE.m[d] || (ADCACHE.m[d] = C.adTree(DATA, md, d, d, basis));
  }
  function adDayHtml(md) {
    if (!S.adOpen) S.adOpen = {};
    var cp = md === 'coupang', sold = cp && S.acBasis === 'sold', basis = cp ? S.acBasis : 'ad', h = '';
    var dser = C.adPathSeries(DATA, md, S.from, S.to, basis, {}).filter(function (o) { return o.cost || o.rev || o.clicks || o.imp; }), dmap = {};
    dser.forEach(function (o) { dmap[o.d] = o; });
    var days = dateOrder(dser.map(function (o) { return o.d; }).reverse());
    days = tsSort('add', days, function (d, k) { return tsM(dmap[d], k); });
    function srt(arr) { return tsSort('add', arr, function (x, k) { return tsM(x.m, k); }); }
    var pg = pageOf(days, 10, 'adpage');
    h += '<section class="card flush" aria-label="일자 기준"><div class="card-h pad"><h2>날짜 ▸ 캠페인 ▸ 광고그룹 ▸ 상품</h2><span class="hint">날짜를 누르면 그날 어떤 캠페인, 상품에 돈을 썼는지 펼쳐져요</span>';
    if (cp) [['ad', '광고한 상품 기준'], ['sold', '팔린 상품 기준']].forEach(function (b) { h += '<button type="button" class="chip" data-act="acbasis" data-key="' + b[0] + '" aria-pressed="' + (S.acBasis === b[0]) + '">' + b[1] + '</button>'; });
    h += '<button type="button" class="chip" data-act="adopenall">' + (pg.rows.every(function (d) { return S.adOpen['d|' + d]; }) && pg.rows.length ? '이 쪽 모두 접기' : '이 쪽 모두 펼치기') + '</button></div>' + adCoverHtml(md) + '<div class="scroll">';
    h += '<table class="tbl wrap adtree adday"><thead><tr><th scope="col">날짜 / 캠페인 / 광고그룹 / 상품</th>' + tsTh('add', 'cost', '광고비') + tsTh('add', 'rev', '광고매출') + tsTh('add', 'roas', 'ROAS') + tsTh('add', 'clicks', '클릭') + tsTh('add', 'ctr', 'CTR') + tsTh('add', 'conv', cp ? '주문' : '전환') + (cp ? tsTh('add', 'qty', '판매 수량') : '') + '</tr></thead><tbody>';
    function cells(m, lvl) {
      var hideCost = sold && lvl === 3;
      return '<td class="r num' + (lvl < 3 ? ' b' : '') + '">' + (hideCost ? '-' : n0(m.cost)) + '</td><td class="r num">' + n0(m.rev) + '</td><td class="r num">' + (hideCost ? '-' : roasText(C.ratio(m.rev, m.cost))) + '</td><td class="r num">' + (hideCost ? '-' : n0(m.clicks)) + '</td><td class="r num">' + (hideCost ? '-' : pct1(C.ratio(m.clicks, m.imp))) + '</td><td class="r num">' + n0(m.conv) + '</td>' + (cp ? '<td class="r num">' + n0(m.qty) + '</td>' : '');
    }
    if (!days.length) h += '<tr><td colspan="' + (cp ? 8 : 7) + '" class="none">이 기간에 집행 기록이 없습니다.</td></tr>';
    var tot = null;
    pg.rows.forEach(function (d) {
      var T = adDayTree(md, d), dk = 'd|' + d, dop = EXPORT_ALL || !!S.adOpen[dk];
      h += '<tr class="lv0"><th scope="row"><button type="button" class="exp" data-act="adopen" data-key="' + esc(dk) + '" aria-expanded="' + dop + '">' + (dop ? '▾ ' : '▸ ') + dot(d) + ' <small class="zero">' + DOW[new Date(d + 'T00:00:00').getDay()] + '</small></button></th>' + cells(T.total, 0) + '</tr>';
      if (!dop) return;
      srt(T.camps).forEach(function (c) {
        var ck = 'c|' + d + '|' + c.name, co = EXPORT_ALL || !!S.adOpen[ck];
        h += '<tr class="lv1"><th scope="row"><button type="button" class="exp" data-act="adopen" data-key="' + esc(ck) + '" aria-expanded="' + co + '">' + (co ? '▾ ' : '▸ ') + esc(c.name) + '</button></th>' + cells(c.m, 1) + '</tr>';
        if (!co) return;
        srt(c.groups).forEach(function (g) {
          var gk = 'g|' + d + '|' + c.name + '|' + g.name, go = EXPORT_ALL || !!S.adOpen[gk], hasI = g.items.length > 0;
          h += '<tr class="lv2"><th scope="row">' + (hasI ? '<button type="button" class="exp" data-act="adopen" data-key="' + esc(gk) + '" aria-expanded="' + go + '">' + (go ? '▾ ' : '▸ ') + esc(g.name) + '</button>' : '<span class="iname">' + esc(g.name) + '</span>') + '</th>' + cells(g.m, 2) + '</tr>';
          if (!go) return;
          srt(g.items).forEach(function (it) { h += '<tr class="lv3"><th scope="row">' + adItemLabel(T, it.key) + '</th>' + cells(it.m, 3) + '</tr>'; });
        });
      });
    });
    if (days.length) { var A = adTreeModel(md); h += '<tr class="sum"><th scope="row">조회 기간 합계 (' + days.length + '일)</th>' + cells(A.total, 0) + '</tr>'; }
    h += '</tbody></table>' + pagerHtml(pg) + '</div>';
    h += '<p class="note pad">엑셀 받기(지금 화면 전체)를 누르면 \'일자별 캠페인 상품\' 시트에 날짜 × 캠페인 × 광고그룹 × 상품이 한 줄씩 들어가요.</p></section>';
    return h;
  }
  // 메타 [일자 기준]: 날짜 → 소재
  function metaDayHtml() {
    if (!S.adOpen) S.adOpen = {};
    var basis = C.metaAds(DATA, S.from, S.to).basis, lk = basis === 'link' ? '링크 ' : '', h = '';
    function mg(a, k) { return a[k]; }
    var days = tsSort('mdd', dateOrder(C.metaDaily(DATA, null, S.from, S.to, basis).filter(function (o) { return o.cost || o.imp; }).map(function (o) { return o; }).reverse()), mg), pg = pageOf(days, 10, 'adpage');
    h += '<section class="card flush" aria-label="일자 기준"><div class="card-h pad"><h2>날짜 ▸ 소재</h2><span class="hint">날짜를 누르면 그날 소재별 광고비와 ' + lk + 'CTR이 펼쳐져요</span></div><div class="scroll">';
    h += '<table class="tbl wrap adtree adday"><thead><tr><th scope="col">날짜 / 소재</th>' + tsTh('mdd', 'cost', '광고비') + tsTh('mdd', 'imp', '노출') + tsTh('mdd', 'link', lk + '클릭') + tsTh('mdd', 'ctr', lk + 'CTR') + tsTh('mdd', 'cpc', 'CPC') + tsTh('mdd', 'cpm', 'CPM') + '</tr></thead><tbody>';
    function cells(a, b) { return '<td class="r num' + (b ? ' b' : '') + '">' + n0(a.cost) + '</td><td class="r num">' + n0(a.imp) + '</td><td class="r num">' + n0(a.link) + '</td><td class="r num">' + pct1(a.ctr) + '</td><td class="r num">' + fmtBy(a.cpc, 'n') + '</td><td class="r num">' + fmtBy(a.cpm, 'n') + '</td>'; }
    if (!days.length) h += '<tr><td colspan="7" class="none">이 기간에 메타 광고 기록이 없습니다.</td></tr>';
    pg.rows.forEach(function (o) {
      var dk = 'm|' + o.d, op = EXPORT_ALL || !!S.adOpen[dk];
      h += '<tr class="lv0"><th scope="row"><button type="button" class="exp" data-act="adopen" data-key="' + esc(dk) + '" aria-expanded="' + op + '">' + (op ? '▾ ' : '▸ ') + dot(o.d) + ' <small class="zero">' + DOW[new Date(o.d + 'T00:00:00').getDay()] + '</small></button></th>' + cells(o, true) + '</tr>';
      if (!op) return;
      tsSort('mdd', C.metaAds(DATA, o.d, o.d).list.filter(function (a) { return a.cost > 0 || a.imp > 0; }), mg).forEach(function (a) { h += '<tr class="lv2"><th scope="row">' + esc(metaName(a)) + (a.set && a.ad ? ' <small class="zero">' + esc(a.set) + '</small>' : '') + '</th>' + cells(a) + '</tr>'; });
    });
    h += '</tbody></table>' + pagerHtml(pg) + '</div></section>';
    return h;
  }
  function adTreeHtml(md) {
    var T = adTreeModel(md), cp = md === 'coupang', sold = cp && S.acBasis === 'sold', h = '';
    h += '<section class="card flush" aria-label="캠페인 분석"><div class="card-h pad"><h2>캠페인 ▸ 광고그룹 ▸ 상품</h2><span class="hint">이름을 누르면 펼치고, [추이]를 누르면 아래 차트가 그 줄로 바뀝니다</span>';
    if (cp) [['ad', '광고한 상품 기준'], ['sold', '팔린 상품 기준']].forEach(function (b) { h += '<button type="button" class="chip" data-act="acbasis" data-key="' + b[0] + '" aria-pressed="' + (S.acBasis === b[0]) + '">' + b[1] + '</button>'; });
    h += '<button type="button" class="chip" data-act="accsv">엑셀로 받기 (CSV)</button></div>' + adCoverHtml(md) + (md === 'sa' ? saCreativeNote() : '') + '<div class="scroll">';
    h += '<table class="tbl wrap adtree"><thead><tr><th scope="col">캠페인 / 광고그룹 / 상품</th>' + tsTh('adt', 'cost', '광고비') + tsTh('adt', 'rev', '광고매출') + tsTh('adt', 'roas', 'ROAS') + tsTh('adt', 'clicks', '클릭') + tsTh('adt', 'ctr', 'CTR') + tsTh('adt', 'conv', cp ? '주문' : '전환') + (cp ? tsTh('adt', 'qty', '판매 수량') : '') + '<th scope="col"></th></tr></thead><tbody>';
    function srt(arr) { return tsSort('adt', arr, function (x, k) { return tsM(x.m, k); }); }
    function cells(m, lvl) {
      var hideCost = sold && lvl === 3;
      return '<td class="r num' + (lvl < 3 ? ' b' : '') + '">' + (hideCost ? '-' : n0(m.cost)) + '</td><td class="r num">' + n0(m.rev) + '</td><td class="r num">' + (hideCost ? '-' : roasText(C.ratio(m.rev, m.cost))) + '</td><td class="r num">' + (hideCost ? '-' : n0(m.clicks)) + '</td><td class="r num">' + (hideCost ? '-' : pct1(C.ratio(m.clicks, m.imp))) + '</td><td class="r num">' + n0(m.conv) + '</td>' + (cp ? '<td class="r num">' + n0(m.qty) + '</td>' : '');
    }
    function selBtn(path) { var k = JSON.stringify(path), on = S.acSel && JSON.stringify(S.acSel) === k; return '<td><button type="button" class="chip mini" data-act="acsel" data-key="' + esc(k) + '" aria-pressed="' + !!on + '">추이</button></td>'; }
    if (!T.camps.length) h += '<tr><td colspan="9" class="none">이 기간에 집행 기록이 없습니다.</td></tr>';
    srt(T.camps).forEach(function (c) {
      var ck = 'c|' + c.name, co = EXPORT_ALL || !!S.acOpen[ck];
      h += '<tr class="lv1"><th scope="row"><button type="button" class="exp" data-act="acopen" data-key="' + esc(ck) + '" aria-expanded="' + co + '">' + (co ? '▾ ' : '▸ ') + esc(c.name) + '</button></th>' + cells(c.m, 1) + selBtn({ camp: c.name }) + '</tr>';
      if (!co) return;
      srt(c.groups).forEach(function (g) {
        var gk = 'g|' + c.name + '|' + g.name, go = EXPORT_ALL || !!S.acOpen[gk], hasI = g.items.length > 0;
        h += '<tr class="lv2"><th scope="row">' + (hasI ? '<button type="button" class="exp" data-act="acopen" data-key="' + esc(gk) + '" aria-expanded="' + go + '">' + (go ? '▾ ' : '▸ ') + esc(g.name) + '</button>' : '<span class="iname">' + esc(g.name) + '</span>') + '</th>' + cells(g.m, 2) + selBtn({ camp: c.name, group: g.name }) + '</tr>';
        if (!go) return;
        srt(g.items).forEach(function (it) { h += '<tr class="lv3"><th scope="row">' + adItemLabel(T, it.key) + '</th>' + cells(it.m, 3) + selBtn({ camp: c.name, group: g.name, item: it.key }) + '</tr>'; });
      });
    });
    if (T.camps.length) h += '<tr class="sum"><th scope="row">합계</th>' + cells(T.total, 1) + '<td></td></tr>';
    h += '</tbody></table></div>';
    // 고른 줄의 추이
    var path = S.acSel || {}, rows = C.adPathSeries(DATA, md, S.from, S.to, cp ? S.acBasis : 'ad', path), byMonth = rows.length > 62, ser = [], m = {};
    rows.forEach(function (o) { var k = byMonth ? o.d.slice(0, 7) : o.d; if (!m[k]) { m[k] = { label: byMonth ? k.slice(2, 4) + '.' + k.slice(5, 7) : o.d.slice(5, 7) + '.' + o.d.slice(8, 10), key: k, sales: 0, ad: 0 }; ser.push(m[k]); } m[k].sales += o.rev; m[k].ad += o.cost; });
    var title = !S.acSel ? '전체' : [path.camp, path.group, path.item ? adItemLabel(T, path.item).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : null].filter(Boolean).join(' ▸ ');
    h += '<div class="pad cmpchart"><div class="card-h"><h2 style="font-size:15px">추이: ' + esc(title) + '</h2>' + (S.acSel ? '<button type="button" class="chip" data-act="acsel" data-key="">전체로</button>' : '') + '<span class="legend"><span class="lg-line"></span>광고매출 (왼쪽 눈금)</span><span class="legend"><span class="lg-bar"></span>광고비 (오른쪽 눈금)</span></div>';
    h += ser.length >= 2 ? chartSvg(ser, null, null, { line: '광고매출', bar: '광고비', unit: '원' }) : '<p class="note">조회 기간이 하루라서 추이 차트는 생략했습니다. 기간을 넓히면 차트가 나옵니다.</p>';
    h += '<span class="note">' + (byMonth ? '월별' : '날짜별') + ' 합계' + (sold && path.item ? '. 팔린 상품 기준이라 광고비는 그 상품이 팔린 줄에 붙은 광고비만 잡힙니다.' : '') + '</span>';
    // 고른 줄의 날짜별 표 (2026-11-27 예영: 캠페인 기준 추이에도 날짜별 숫자)
    var drows = tsSort('atd', dateOrder(rows.filter(function (o) { return o.cost || o.rev || o.clicks || o.imp; }).reverse()), tsM), dpg = pageOf(drows, 10, 'atpage');
    h += '<h3 class="plh">날짜별: ' + esc(title) + '</h3><div class="scroll"><table class="tbl"><thead><tr><th scope="col">날짜</th>' + tsTh('atd', 'cost', '광고비') + tsTh('atd', 'rev', '광고매출') + tsTh('atd', 'roas', 'ROAS') + tsTh('atd', 'imp', '노출') + tsTh('atd', 'clicks', '클릭') + tsTh('atd', 'ctr', 'CTR') + tsTh('atd', 'conv', cp ? '주문' : '전환') + '</tr></thead><tbody>';
    if (!drows.length) h += '<tr><td colspan="8" class="none">이 기간에 기록이 없습니다.</td></tr>';
    dpg.rows.forEach(function (o) { h += '<tr><th scope="row" class="num">' + dot(o.d) + ' <small class="zero">' + DOW[new Date(o.d + 'T00:00:00').getDay()] + '</small></th><td class="r num b">' + n0(o.cost) + '</td><td class="r num">' + n0(o.rev) + '</td><td class="r num">' + roasText(C.ratio(o.rev, o.cost)) + '</td><td class="r num">' + n0(o.imp) + '</td><td class="r num">' + n0(o.clicks) + '</td><td class="r num">' + pct1(C.ratio(o.clicks, o.imp)) + '</td><td class="r num">' + n0(o.conv) + '</td></tr>'; });
    h += '</tbody></table>' + pagerHtml(dpg) + '</div></div>';
    var notes = [];
    if (md === 'sa') {
      notes.push('광고그룹과 소재(상품)는 광고그룹이 들어간 보고서를 올린 날짜만 나옵니다. 그 전 날짜는 캠페인까지만 있습니다.');
      if (!Object.keys(DATA.adDet.creatives).length) notes.push('<b>네이버 소재 목록 파일을 데이터 관리에 올리면 소재가 품목코드로 바뀝니다.</b>');
      notes.push('상품은 소재의 스마트스토어 상품번호로 연결합니다. 세트나 택1 판매 페이지는 품목을 나눌 수 없어 "여러 품목"으로 보입니다.');
    } else {
      notes.push('광고한 상품 기준: 그 상품 광고에 쓴 광고비와 그 광고로 생긴 매출. 팔린 상품 기준: 실제로 팔린 상품별 매출 (다른 상품 광고를 보고 산 경우 포함).');
      notes.push('쿠팡 광고 상품명은 이름 규칙으로 품목코드에 연결했습니다 (예영 확인 전 초안). 톰토미 상품이 아니면 "타사 상품"으로 보입니다.');
      notes.push('2026-04-16 이후는 상세를 다시 올린 날짜만 광고그룹, 상품이 나옵니다.');
    }
    h += '<p class="note pad">' + notes.join('<br>') + '</p></section>';
    return h;
  }
  // 이 기간 중 상세(캠페인 ▸ 광고그룹 ▸ 상품)가 있는 날짜와 다시 올려야 할 날짜
  function adCoverHtml(md) {
    var src = md === 'coupang' ? DATA.adDet.coupang : DATA.adDet.sa, act = {}, full = {}, campOnly = {};
    src.forEach(function (e) {
      if (e.d < S.from || e.d > S.to || !(e.cost || e.rev || e.clicks || e.imp)) return;
      act[e.d] = 1;
      if (!e.old) full[e.d] = 1;
      else if (md === 'coupang' ? (e.group && e.prod) : false) full[e.d] = 1;
      else if (e.camp) campOnly[e.d] = 1;
    });
    var days = Object.keys(act).sort(), nFull = days.filter(function (d) { return full[d]; }).length;
    if (!days.length) return '';
    var miss = days.filter(function (d) { return !full[d]; });
    if (!miss.length) return '<p class="cover ok pad">이 기간 광고 집행 ' + days.length + '일 모두 캠페인 ▸ 광고그룹 ▸ 상품까지 있습니다.</p>';
    // 이어지는 날짜는 묶어서 보여준다 (11.02 ~ 11.13)
    var ranges = [], a = miss[0], b = miss[0];
    for (var i = 1; i <= miss.length; i++) {
      if (i < miss.length && miss[i] === C.addDays(b, 1)) { b = miss[i]; continue; }
      ranges.push(a === b ? dot(a) : dot(a) + ' ~ ' + dot(b));
      if (i < miss.length) { a = miss[i]; b = miss[i]; }
    }
    var co = miss.filter(function (d) { return campOnly[d]; }).length;
    return '<div class="cover pad"><b>이 기간 광고 집행 ' + days.length + '일 중 상세(캠페인 ▸ 광고그룹 ▸ 상품)가 있는 날짜는 ' + nFull + '일입니다.</b>' +
      '<span>상세가 빠진 날짜' + (co ? ' (' + co + '일은 캠페인까지만 있음)' : '') + ': ' + esc(ranges.slice(0, 6).join(', ') + (ranges.length > 6 ? ' 외 ' + (ranges.length - 6) + '구간' : '')) + '</span>' +
      '<span>이 날짜들의 ' + (md === 'coupang' ? '쿠팡 광고 보고서(custom_report)' : '네이버 SA 보고서(광고그룹 항목 포함)') + '를 다시 받아 <button type="button" class="linkbtn" data-act="view" data-key="data">데이터 관리</button>에 올리면 채워집니다. v5로 올리면 합계만 남습니다.</span></div>';
  }
  // 네이버 소재 목록(소재 ID → 상품번호)이 없으면 SA 광고를 품목에 연결할 수 없다
  function saCreativeNote() {
    var hasSa = DATA.adDet.sa.some(function (e) { return e.d >= S.from && e.d <= S.to && e.ad && !/^nad-a001-01-/.test(e.ad); });
    if (!hasSa || Object.keys(DATA.adDet.creatives).length) return '';
    return '<div class="cover pad"><b>네이버 소재 목록 파일이 아직 없어서, 네이버 SA 광고가 어느 상품 광고인지 알 수 없습니다.</b><span>네이버 광고 관리 화면의 [소재] 탭에서 [다운로드]로 받은 엑셀 파일(캠페인마다 1개)을 <button type="button" class="linkbtn" data-act="view" data-key="data">데이터 관리</button>에 올리면 연결됩니다. 한 번만 올리면 되고, 소재를 새로 만들었을 때만 다시 올립니다.</span></div>';
  }
  function downloadAdTreeCsv() {
    var md = S.ad, T = adTreeModel(md), lines = [['캠페인', '광고그룹', '상품 구분', '품목코드', '품목명/상품명', '광고비', '광고매출', 'ROAS(%)', '노출', '클릭', '전환/주문', '판매 수량']];
    var X = itemModel(S.from, S.to);
    function row(c, g, it, m) {
      var code = '', nm = '', kind = '';
      if (it) { var k = it.key; if (k === 'PL') kind = '파워링크'; else if (k.indexOf('MULTI:') === 0) { kind = '여러 품목'; nm = T.names[k] || ''; code = (T.pageCodes && T.pageCodes[k.slice(6)] ? T.pageCodes[k.slice(6)].codes.join(' / ') : ''); } else if (k.indexOf('AD:') === 0) { kind = '소재'; nm = k.slice(3); } else if (k.indexOf('|') > 0) { kind = k.split('|')[0]; nm = k.split('|').slice(1).join('|'); } else if (k.charAt(0) === '(') kind = k; else { kind = '품목'; code = k; nm = itemName(X, k); } }
      lines.push([c, g, kind, code, nm, Math.round(m.cost), Math.round(m.rev), m.cost > 0 ? Math.round(m.rev / m.cost * 100) : '', m.imp, m.clicks, m.conv, m.qty]);
    }
    T.camps.forEach(function (c) { row(c.name, '', null, c.m); c.groups.forEach(function (g) { row(c.name, g.name, null, g.m); g.items.forEach(function (it) { row(c.name, g.name, it, it.m); }); }); });
    saveCsv(lines, 'tomtomi_adtree_' + md + (md === 'coupang' ? '_' + S.acBasis : '') + '_' + S.from + '_' + S.to + '.csv');
  }
  function downloadAdsCsv() {
    var M = dailyModel(adsModel), cols = adsColumns(S.ad), lines = [];
    function q(v) { v = String(v === null || v === undefined ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    function val(c, o) { var v = c[1](o); if (v === null) return ''; return c[2] === 'p' ? (v * 100).toFixed(2) + '%' : c[2] === 'r' ? Math.round(v * 100) + '%' : Math.round(v); }
    lines.push((M.unit === 'day' ? ['날짜'] : ['기간 시작', '기간 끝']).concat(cols.map(function (c) { return c[0]; })));
    M.rows.forEach(function (o) { lines.push((M.unit === 'day' ? [o.key] : [o.from, o.to]).concat(cols.map(function (c) { return val(c, o); }))); });
    lines.push((M.unit === 'day' ? ['합계'] : ['합계', '']).concat(cols.map(function (c) { return val(c, M.t); })));
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lines.map(function (r) { return r.map(q).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'tomtomi_ads_' + S.ad + '_일별_' + S.from + '_' + S.to + '.csv';
    document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(a.href); }, 1000);
  }

  /* ───────── 상품 ───────── */
  function rate(a, b) { return b > 0 ? (a / b * 100).toFixed(1) + '%' : '-'; }
  function miss(t) { return '<span class="miss">' + t + '</span>'; }
  var PCACHE = { key: '', M: null }, PCOUNT = 0;
  var CMP_COLORS = ['#4F46E5', '#D97706', '#0F7B4F', '#B42318', '#0284C7'], CMP_DASH = ['', '7 4', '2 4', '10 4 2 4', '1 5'], SEL_MAX = 5;
  function prodModel(from, to) {
    var key = from + '|' + to + '|' + (DATA.costVer ? DATA.costVer.ver : '');
    if (PCACHE.key !== key) PCACHE = { key: key, M: C.products(DATA, from, to) };
    return PCACHE.M;
  }
  // 검색: 띄어 쓴 낱말이 모두 들어 있으면 맞는 것으로 본다 (대소문자 무시)
  function qmatch(texts) {
    var q = S.q.trim().toLowerCase(); if (!q) return true;
    var t = texts.join(' ').toLowerCase();
    return q.split(/\s+/).every(function (w) { return t.indexOf(w) >= 0; });
  }
  function grow(cur, prev) {
    if (!prev) return cur ? '<span class="hint">이전 없음</span>' : '-';
    var d = C.delta(cur, prev);
    return '<span class="' + (d.diff > 0 ? 'up' : d.diff < 0 ? 'down' : '') + '">' + pctText(d.pct) + '</span>';
  }
  function prodTotals(list) {
    var t = { qty: 0, net: 0, cost: 0, margin: 0, netCosted: 0 };
    list.forEach(function (o) { t.qty += o.qty; t.net += o.net; if (o.margin !== null) { t.cost += o.cost; t.margin += o.margin; t.netCosted += o.net; } });
    return t;
  }
  // 품목 기준 모델: 기간이 바뀌어도 품목 목록과 순서는 그대로, 숫자만 바뀐다
  var ICACHE = { key: '', X: null }, IORDER = { key: '', list: null };
  var CH_NAME = { naver: '네이버', coupang: '쿠팡', other: '기타몰' }, CHS = ['naver', 'coupang', 'other'], ITEM_PAGE = 10;
  function itemModel(from, to) {
    var key = from + '|' + to + '|' + (DATA.costVer ? DATA.costVer.ver : '');
    if (ICACHE.key !== key) ICACHE = { key: key, X: C.items(DATA, from, to) };
    return ICACHE.X;
  }
  function itemOrder() {
    var key = DATA.costVer ? DATA.costVer.ver : '';
    if (IORDER.key !== key || !IORDER.list) IORDER = { key: key, list: C.itemOrder(DATA) };
    return IORDER.list;
  }
  function chList() { return S.pch === 'all' ? CHS : [S.pch]; }
  // 한 품목의 선택 채널 합계
  function iv(X, code) {
    var r = X.rows[code], o = { qty: 0, rev: 0, cost: 0, noCost: 0, est: false, chs: [], margin: null };
    if (!r) return o;
    chList().forEach(function (c) { var x = r.ch[c]; if (!x.n) return; o.qty += x.qty; o.rev += x.rev; o.cost += x.cost; o.noCost += x.noCost; if (x.est) o.est = true; o.chs.push(c); });
    o.margin = o.qty > 0 && o.noCost === 0 && code !== C.NONE ? o.rev - o.cost : null;
    return o;
  }
  function itemName(X, code) { var m = X.master[code]; return m && m.name ? m.name : ''; }
  function codeLabel(code) {
    if (code === C.NONE) return '<span class="code muted">미지정</span>';
    if (C.isNoErp(code)) return '<span class="code muted" title="ERP 품목코드 없음 (' + (code.indexOf('KK:') === 0 ? '카카오' : '쿠팡') + ' 상품번호 ' + esc(code.slice(3)) + ')">코드 없음</span>';
    return '<span class="code num">' + esc(code) + '</span>';
  }
  function itemLabel(X, code) { return codeLabel(code) + ' ' + esc(code === C.NONE ? '품목 미지정 (매핑 없음, 품번 빈칸)' : itemName(X, code)); }
  function revName() { return S.pch === 'naver' ? '순매출 (배분)' : S.pch === 'coupang' ? '입고 금액' : S.pch === 'other' ? '매출액' : '매출'; }
  function itemList() {
    var X = itemModel(S.from, S.to), list = itemOrder().slice();
    list.push(C.NONE); // 품목 미지정은 항상 맨 아래 (기간에 따라 목록이 흔들리지 않게)
    return list.filter(function (c) { return qmatch([c, itemName(X, c)]); });
  }
  // 표 부분만 따로 그린다 (검색어를 치는 동안 입력칸은 건드리지 않기 위해)
  function prodBody() {
    if (S.pch === 'naver' && S.pmode === 'page') return pageBody();
    var h = '', X = itemModel(S.from, S.to), cr = cmpRange(), PX = cr ? itemModel(cr.from, cr.to) : null, all = S.pch === 'all';
    var list = itemList(), sumName = S.q.trim() ? '검색 결과 합계' : '합계', nc = 4 + (all ? 1 : 0) + (cr ? 1 : 0);
    var t = { qty: 0, rev: 0, prev: 0 };
    list.forEach(function (c) { var o = iv(X, c); t.qty += o.qty; t.rev += o.rev; if (PX) t.prev += iv(PX, c).rev; });
    PCOUNT = list.length;
    h += '<table class="tbl wrap items"><thead><tr><th scope="col">품목코드</th><th scope="col">품목명</th>' + (all ? '<th scope="col">판매채널</th>' : '') + '<th scope="col" class="r">' + (S.pch === 'coupang' ? '입고 수량' : '수량') + '</th><th scope="col" class="r">' + revName() + '</th>' + (cr ? '<th scope="col" class="r">비교 기간 대비</th>' : '') + '</tr></thead><tbody>';
    if (!list.length) h += '<tr><td colspan="' + nc + '" class="none">검색 결과가 없습니다.</td></tr>';
    var pg = pageOf(list, ITEM_PAGE);
    pg.rows.forEach(function (c) {
      var o = iv(X, c), pv = PX ? iv(PX, c) : null, zero = !o.qty && !o.rev, none = c === C.NONE, on = S.sel.indexOf(c) >= 0;
      h += '<tr class="' + (zero ? 'zero-row' : '') + (on ? ' on' : '') + '"><th scope="row"><span class="pick">';
      h += none ? '<span class="nobox"></span>' : '<input type="checkbox" data-act="sel" data-key="' + esc(c) + '"' + (on ? ' checked' : '') + ' aria-label="함께 보기에 넣기: ' + esc(itemName(X, c) || c) + '">';
      h += none ? '<span class="iname">' + codeLabel(c) + '</span>' : '<button type="button" class="exp" data-act="pfocus" data-key="' + esc(c) + '" title="이 품목의 판매 흐름 보기">' + codeLabel(c) + '</button>';
      h += '</span></th><td class="nm">' + (none ? esc('품목 미지정 (매핑 없음, 품번 빈칸)') : '<button type="button" class="linkbtn" data-act="pfocus" data-key="' + esc(c) + '">' + esc(itemName(X, c)) + '</button>') + '</td>';
      if (all) h += '<td>' + (o.chs.length ? o.chs.map(function (k) { return '<span class="chtag ch-' + k + '">' + CH_NAME[k] + '</span>'; }).join(' ') : '<span class="zero">-</span>') + '</td>';
      h += '<td class="r num">' + n0(o.qty) + '</td><td class="r num b">' + (o.est ? '약 ' : '') + n0(o.rev) + '</td>';
      if (cr) h += '<td class="r num">' + (zero && !(pv && pv.rev) ? '-' : grow(o.rev, pv ? pv.rev : 0)) + '</td>';
      h += '</tr>';
    });
    if (list.length) h += '<tr class="sum"><th scope="row">' + sumName + '</th><td></td>' + (all ? '<td></td>' : '') + '<td class="r num">' + n0(t.qty) + '</td><td class="r num b">' + n0(t.rev) + '</td>' + (cr ? '<td class="r num">' + grow(t.rev, t.prev) + '</td>' : '') + '</tr>';
    h += '</tbody></table>' + pagerHtml(pg, true);
    if (S.pch !== 'coupang' && S.pch !== 'other') h += '<p class="note pad">"약": 여러 품목이 함께 팔린 판매 페이지의 매출을 수량 비율로 나눈 값입니다.</p>';
    return h;
  }
  // 네이버 판매 페이지(스마트스토어 상품번호) 기준 표
  function pageBody() {
    var h = '', sumName = S.q.trim() ? '검색 결과 합계' : '합계';
    var M = prodModel(S.from, S.to), cr = cmpRange(), PM = cr ? prodModel(cr.from, cr.to) : null;
    {
      var prev = {}; if (PM) PM.prods.forEach(function (o) { prev[o.prodId] = o; });
      var list = M.prods.filter(function (o) { return qmatch([o.name, o.prodId].concat(o.skuList.map(function (x) { return x.code + ' ' + x.name; }))); });
      var t = prodTotals(list), nc = cr ? 4 : 3, pn = 0;
      PCOUNT = list.length;
      h += '<table class="tbl wrap"><thead><tr><th scope="col">판매 페이지 (누르면 품목 펼침)</th><th scope="col" class="r">수량</th><th scope="col" class="r">순매출</th>' + (cr ? '<th scope="col" class="r">비교 기간 대비</th>' : '') + '</tr></thead><tbody>';
      if (!list.length) h += '<tr><td colspan="' + nc + '" class="none">' + (S.q.trim() ? '검색 결과가 없습니다.' : '이 기간에 판매된 상품이 없습니다.') + '</td></tr>';
      var pg = pageOf(list);
      pg.rows.forEach(function (o) {
        var open = S.open === o.prodId, pv = prev[o.prodId];
        h += '<tr><th scope="row"><span class="pick">';
        h += '<button type="button" class="exp" data-act="open" data-key="' + esc(o.prodId) + '" aria-expanded="' + open + '">' + (open ? '▾ ' : '▸ ') + esc(o.name || o.prodId) + '</button></span></th>';
        h += '<td class="r num">' + n0(o.qty) + '</td><td class="r num b">' + n0(o.net) + '</td>';
        if (cr) h += '<td class="r num">' + grow(o.net, pv ? pv.net : 0) + '</td>';
        h += '</tr>';
        if (open) {
          if (!o.skuList.length) h += '<tr class="subrow"><th scope="row" colspan="' + nc + '">이 기간에 주문조회 기록이 없어 SKU를 풀 수 없습니다.</th></tr>';
          o.skuList.forEach(function (x) {
            h += '<tr class="subrow"><th scope="row">└ <span class="num">' + esc(x.code) + '</span> ' + esc(x.name) + '</th><td class="r num">' + n0(x.qty) + '</td><td class="r num">' + (o.skuList.length > 1 ? '약 ' : '') + n0(x.rev) + '</td>' + (cr ? '<td></td>' : '');
            h += '</tr>';
          });
        }
      });
      if (PM) list.forEach(function (o) { pn += prev[o.prodId] ? prev[o.prodId].net : 0; });
      if (list.length) h += '<tr class="sum"><th scope="row">' + sumName + '</th><td class="r num">' + n0(t.qty) + '</td><td class="r num b">' + n0(t.net) + '</td>' + (cr ? '<td class="r num">' + grow(t.net, pn) + '</td>' : '') + '</tr>';
      return h + '</tbody></table>' + pagerHtml(pg, true);
    }
    return h;
  }
  // 품목 검색: 치는 동안 아래에 품목이 뜨고, 누르면 그 품목을 본다. [+ 함께]를 누르면 지금 보던 품목에 더한다 (최대 5개)
  function psugHtml() {
    var q = S.q.trim().toLowerCase(); if (!q || (S.pch === 'naver' && S.pmode === 'page')) return '';
    var X = itemModel(S.from, S.to), words = q.split(/\s+/), hits = itemOrder().filter(function (c) { var t = (c + ' ' + itemName(X, c)).toLowerCase(); return words.every(function (w) { return t.indexOf(w) >= 0; }); }).slice(0, 8);
    if (!hits.length) return '<div class="aisug-none">검색 결과가 없습니다</div>';
    return hits.map(function (c, i) {
      var on = S.sel.indexOf(c) >= 0, o = iv(X, c);
      return '<div class="aisug-row"><button type="button" role="option" class="aisug-i' + (i === 0 ? ' first' : '') + '" data-act="pfocus" data-key="' + esc(c) + '"><span>' + esc((C.isNoErp(c) ? '' : c + ' ') + itemName(X, c)) + '</span><small>' + n0(o.qty) + '개</small></button>' +
        (S.sel.length && !on ? '<button type="button" class="chip addbtn" data-act="padd" data-key="' + esc(c) + '" title="지금 보는 품목에 더해서 함께 보기">+ 함께</button>' : on ? '<span class="zero addbtn">보는 중</span>' : '') + '</div>';
    }).join('');
  }
  function searchBar() {
    var page = S.pch === 'naver' && S.pmode === 'page', X = itemModel(S.from, S.to);
    var ph = page ? '상품명, 상품번호, 품목코드로 검색' : (S.sel.length ? '다른 품목 검색 (누르면 바꿔 보기, + 함께는 더해서 보기)' : '품목코드나 품목명으로 검색 (예: 다다, SOMD-0011)');
    var h = '<div class="psearch"><div class="aibox"><input type="search" id="pq0" data-act="q" value="' + esc(S.q) + '" placeholder="' + ph + '" aria-label="품목 검색" autocomplete="off" aria-controls="psug0"><div id="psug0" class="aisug" role="listbox"' + (S.q.trim() && !page ? '' : ' hidden') + '>' + psugHtml() + '</div></div>';
    if (!page && S.sel.length) {
      h += '<div class="pchips">'; S.sel.forEach(function (c, i) { h += '<span class="pchip"><span class="dotc" style="background:' + CMP_COLORS[i] + '"></span>' + esc((C.isNoErp(c) ? '' : c + ' ') + itemName(X, c)) + '<button type="button" data-act="punsel" data-key="' + esc(c) + '" aria-label="빼기">×</button></span>'; });
      h += '<button type="button" class="chip" data-act="selclear">모두 닫고 목록으로</button></div>';
      if (S.selMsg) h += '<p class="note"><b class="warn">' + esc(S.selMsg) + '</b></p>';
    } else h += '<span class="hint">' + (page ? '결과 <b id="pcount" class="num">' + PCOUNT + '</b>개' : '검색해서 품목을 누르면 그 품목이 어디서, 언제, 얼마나 팔렸는지 보여줍니다. 아래 목록에서 바로 눌러도 됩니다') + '</span>';
    return h + '</div>';
  }
  /* ───────── 상품 보기: 고른 품목의 판매 흐름 (어디서, 언제, 얼마나) ───────── */
  var PV = { cache: {} };
  function pvUnit() { // 일별은 186일, 주별은 2년까지만 (그 이상은 묶음이 너무 많아 느려진다)
    var n = C.dayDiff(S.from, S.to) + 1, ok = { day: n <= 186, week: n <= 731, month: true }, u = S.ptunit;
    if (u === 'auto' || !ok[u]) u = n <= 62 ? 'day' : n <= 366 ? 'week' : 'month';
    return { unit: u, ok: ok };
  }
  function pvTrend(codes, unit) { var k = [codes.join(','), S.from, S.to, unit, DATA.last].join('|'); return PV.cache[k] || (PV.cache[k] = C.itemTrend(DATA, codes, S.from, S.to, unit)); }
  function pvDays(codes) { var k = ['d', codes.join(','), S.from, S.to, DATA.last].join('|'); return PV.cache[k] || (PV.cache[k] = C.itemDays(DATA, codes, S.from, S.to)); }
  function pvLabel(unit, key) { return unit === 'month' ? key.slice(0, 4) + '.' + key.slice(5, 7) : unit === 'week' ? dot(key) + ' 주' : dot(key) + ' ' + dowOf(key); }
  function dowOf(d) { return '일월화수목금토'.charAt(new Date(d + 'T00:00:00Z').getUTCDay()); }
  function prodDetailHtml() {
    var codes = S.sel.slice(), X = itemModel(S.from, S.to), chs = chList(), U = pvUnit(), unit = U.unit, T = pvTrend(codes, unit), met = S.ptmet === 'rev' ? 'rev' : 'qty';
    var unitName = { day: '일별', week: '주별', month: '월별' }, h = '';
    function sumOf(c, ch) { var a = { qty: 0, rev: 0, est: false }; T.rows[c][ch].forEach(function (x) { a.qty += x.qty; a.rev += x.rev; if (x.est) a.est = true; }); return a; }
    var tot = { qty: 0, rev: 0, est: false }, byCh = {}; chs.forEach(function (ch) { byCh[ch] = { qty: 0, rev: 0 }; });
    codes.forEach(function (c) { chs.forEach(function (ch) { var a = sumOf(c, ch); tot.qty += a.qty; tot.rev += a.rev; if (a.est) tot.est = true; byCh[ch].qty += a.qty; byCh[ch].rev += a.rev; }); });
    // 머리: 고른 품목
    h += '<section class="card" aria-label="고른 품목의 판매 흐름"><div class="card-h"><h2>' + (codes.length === 1 ? codeLabel(codes[0]) + ' ' + esc(itemName(X, codes[0])) : '고른 품목 ' + codes.length + '개 함께 보기') + '</h2><span class="hint">' + dot(S.from) + ' ~ ' + dot(S.to) + ', ' + (S.pch === 'all' ? '전체 채널' : CH_NAME[S.pch]) + '</span></div>';
    // ① 요약
    var best = null; T.buckets.forEach(function (b, i) { var q = 0; codes.forEach(function (c) { chs.forEach(function (ch) { q += T.rows[c][ch][i][met]; }); }); if (q > 0 && (!best || q > best.v)) best = { v: q, key: b.key }; });
    var days = pvDays(codes).map(function (o) { var q = 0; chs.forEach(function (ch) { q += o.ch[ch]; }); return { d: o.d, qty: q, ch: o.ch, bulk: o.bulk.filter(function (x) { return chs.indexOf(x.ch) >= 0; }) }; }).filter(function (o) { return o.qty > 0; });
    var bulkN = 0, bulkQ = 0; days.forEach(function (o) { o.bulk.forEach(function (x) { bulkN++; bulkQ += x.qty; }); });
    var topCh = null; if (chs.length > 1) chs.forEach(function (ch) { if (byCh[ch].qty > 0 && (!topCh || byCh[ch].qty > byCh[topCh].qty)) topCh = ch; });
    h += '<section class="strip" aria-label="요약">';
    h += cell(S.pch === 'coupang' ? '입고 수량' : '판매 수량', n0(tot.qty) + '개', bulkN ? '대량 주문 ' + bulkN + '건 (' + n0(bulkQ) + '개) 포함, 빼면 ' + n0(tot.qty - bulkQ) + '개' : '');
    h += cell(revName().replace(' (배분)', ''), (tot.est ? '약 ' : '') + n0(tot.rev), tot.qty > 0 ? '개당 평균 ' + n0(tot.rev / tot.qty) + '원' : '');
    if (chs.length > 1) h += cell('판매처 1위', topCh ? CH_NAME[topCh] : '-', topCh ? '수량의 ' + rate(byCh[topCh].qty, tot.qty) : '');
    h += cell('판매 1위 ' + (unit === 'month' ? '달' : unit === 'week' ? '주' : '날'), best ? pvLabel(unit, best.key) : '-', best ? (met === 'qty' ? n0(best.v) + '개' : n0(best.v) + '원') : '');
    h += '</section>';
    // ② 추이 그래프
    var single = codes.length === 1 && chs.length > 1, series = {}, lines = [];
    if (single) { lines = [{ id: '_t', name: '합계' }].concat(chs.map(function (ch) { return { id: ch, name: CH_NAME[ch] }; })); series._t = T.buckets.map(function (b, i) { var v = 0; chs.forEach(function (ch) { v += T.rows[codes[0]][ch][i][met]; }); return v; }); chs.forEach(function (ch) { series[ch] = T.rows[codes[0]][ch].map(function (x) { return x[met]; }); }); }
    else codes.forEach(function (c) { lines.push({ id: c, name: (C.isNoErp(c) ? '' : c + ' ') + itemName(X, c) }); series[c] = T.buckets.map(function (b, i) { var v = 0; chs.forEach(function (ch) { v += T.rows[c][ch][i][met]; }); return v; }); });
    h += '<div class="card-h" style="margin-top:20px"><h2>' + unitName[unit] + ' 판매 추이</h2>';
    h += '<span class="viewtoggle" role="group" aria-label="보는 값"><button type="button" class="chip" data-act="ptmet" data-key="qty" aria-pressed="' + (met === 'qty') + '">수량</button><button type="button" class="chip" data-act="ptmet" data-key="rev" aria-pressed="' + (met === 'rev') + '">매출</button></span>';
    h += '<span class="viewtoggle" role="group" aria-label="묶음 단위">' + ['day', 'week', 'month'].map(function (u) { return '<button type="button" class="chip" data-act="ptunit" data-key="' + u + '" aria-pressed="' + (unit === u) + '"' + (U.ok[u] ? '' : ' disabled title="기간이 길어 ' + unitName[u] + '로는 볼 수 없습니다"') + '>' + unitName[u].replace('별', '') + '</button>'; }).join('') + '</span></div>';
    if (T.buckets.length < 2) h += '<p class="note">조회 기간이 너무 짧아 그래프를 그릴 수 없습니다. 위에서 기간을 넓혀 주세요.</p>';
    else {
      h += '<div class="cmpchart">' + multiLine({ labels: T.buckets.map(function (b) { return b.key; }), unit: unit === 'month' ? 'month' : 'day', series: series }, lines) + '</div>';
      h += '<span class="note">' + (met === 'qty' ? '판매 수량' : revName()) + ' 기준.' + (unit === 'week' ? ' 주별은 월요일부터 일요일까지이고, 날짜는 그 주의 첫날입니다.' : '') + (bulkN ? ' 대량 주문이 있는 날은 선이 크게 튀어 보일 수 있습니다.' : '') + ' 선 위에 마우스를 올리면 값이 보입니다.</span>';
    }
    h += '</section>';
    // ③ 어디서
    var OM = C.itemOther(DATA, codes, S.from, S.to);
    h += '<div class="row"><section class="card flush grow1" aria-label="어디서 팔렸나"><div class="card-h pad"><h2>어디서 팔렸나</h2></div><div class="scroll"><table class="tbl"><thead><tr><th scope="col">판매처</th><th scope="col" class="r">수량</th><th scope="col" class="r">비중</th><th scope="col" class="r">매출</th></tr></thead><tbody>';
    codes.forEach(function (c) {
      if (codes.length > 1) h += '<tr class="subhead"><th scope="row" colspan="4">' + codeLabel(c) + ' ' + esc(itemName(X, c)) + '</th></tr>';
      var cq = 0; chs.forEach(function (ch) { cq += sumOf(c, ch).qty; });
      chs.forEach(function (ch) {
        var a = sumOf(c, ch);
        h += '<tr' + (a.qty || a.rev ? '' : ' class="zero-row"') + '><th scope="row">' + CH_NAME[ch] + (ch === 'coupang' ? ' <small>(입고)</small>' : '') + '</th><td class="r num">' + n0(a.qty) + '</td><td class="r num">' + (cq ? rate(a.qty, cq) : '-') + '</td><td class="r num">' + (a.est ? '약 ' : '') + n0(a.rev) + '</td></tr>';
        if (ch === 'other') Object.keys(OM[c] || {}).sort(function (x, y) { return OM[c][y].qty - OM[c][x].qty; }).forEach(function (m) { var o = OM[c][m]; h += '<tr class="subrow"><th scope="row">└ ' + esc(m) + '</th><td class="r num">' + n0(o.qty) + '</td><td class="r num">' + (cq ? rate(o.qty, cq) : '-') + '</td><td class="r num">' + n0(o.rev) + '</td></tr>'; });
      });
    });
    h += '</tbody></table></div></section>';
    // ④ 언제: 판매일 순위 Top 5
    days.sort(function (a, b) { return b.qty - a.qty || (a.d < b.d ? 1 : -1); });
    h += '<section class="card flush grow1" aria-label="판매일 순위"><div class="card-h pad"><h2>판매일 순위 Top 5</h2><span class="hint">주문 줄 기준 수량</span></div><div class="scroll"><table class="tbl"><thead><tr><th scope="col">날짜</th><th scope="col" class="r">수량</th><th scope="col">어디서</th></tr></thead><tbody>';
    if (!days.length) h += '<tr><td colspan="3" class="none">이 기간에 판매가 없습니다.</td></tr>';
    days.slice(0, 5).forEach(function (o) {
      var where = chs.filter(function (ch) { return o.ch[ch] > 0; }).map(function (ch) { return CH_NAME[ch] + ' ' + n0(o.ch[ch]); }).join(', ');
      h += '<tr><th scope="row" class="num">' + dot(o.d) + ' ' + dowOf(o.d) + '</th><td class="r num b">' + n0(o.qty) + '</td><td>' + esc(where) + o.bulk.map(function (x) { return ' <span class="chtag bulk">대량 ' + n0(x.qty) + '개</span>'; }).join('') + '</td></tr>';
    });
    h += '</tbody></table></div><p class="note pad">대량: 한 주문(한 줄)에 ' + C.opt().bulkQty + '개 이상. 쿠팡로켓는 원래 묶음 납품이라 표시하지 않습니다.</p></section></div>';
    // ⑤ 언제: 월별 표
    var MT = unit === 'month' ? T : pvTrend(codes, 'month'), mrows = MT.buckets.map(function (b, i) { var r = { key: b.key, q: {}, qty: 0, rev: 0 }; chs.forEach(function (ch) { r.q[ch] = 0; codes.forEach(function (c) { var x = MT.rows[c][ch][i]; r.q[ch] += x.qty; r.qty += x.qty; r.rev += x.rev; }); }); return r; });
    var mlist = dateOrder(mrows.slice().reverse()), mpg = pageOf(mlist, 10, 'mpage');
    h += '<section class="card flush" aria-label="월별 판매"><div class="card-h pad"><h2>월별 판매</h2></div><div class="scroll"><table class="tbl"><thead><tr><th scope="col">달</th>' + (chs.length > 1 ? chs.map(function (ch) { return '<th scope="col" class="r">' + CH_NAME[ch] + ' 수량</th>'; }).join('') : '') + '<th scope="col" class="r">수량 합계</th><th scope="col" class="r">' + revName() + '</th></tr></thead><tbody>';
    mpg.rows.forEach(function (r) { h += '<tr' + (r.qty || r.rev ? '' : ' class="zero-row"') + '><th scope="row" class="num">' + pvLabel('month', r.key) + '</th>' + (chs.length > 1 ? chs.map(function (ch) { return '<td class="r num">' + n0(r.q[ch]) + '</td>'; }).join('') : '') + '<td class="r num b">' + n0(r.qty) + '</td><td class="r num">' + n0(r.rev) + '</td></tr>'; });
    h += '</tbody></table>' + pagerHtml(mpg) + '</div></section>';
    return h;
  }
  function viewProducts() {
    var pch = CH_NAME[S.pch] || S.pch === 'all' ? S.pch : 'all'; S.pch = pch;
    S.sel = S.sel.filter(function (c) { return c !== C.NONE; });
    var h = '', body = prodBody(), X = itemModel(S.from, S.to), page = pch === 'naver' && S.pmode === 'page';
    h += '<div class="tabs" role="tablist" aria-label="채널">';
    [['all', '전체'], ['naver', '네이버'], ['coupang', '쿠팡'], ['other', '기타몰']].forEach(function (c) { h += '<button type="button" role="tab" class="tab" data-act="pch" data-key="' + c[0] + '" aria-selected="' + (c[0] === pch) + '">' + c[1] + '</button>'; });
    h += '</div>';
    h += '<section class="card psticky" aria-label="품목 검색" id="psearchcard">' + searchBar() + '</section>';
    if (S.sel.length && !page) h += prodDetailHtml();
    else {
      var t = { n: 0, qty: 0, rev: 0 };
      Object.keys(X.rows).forEach(function (c) { var o = iv(X, c); if (o.qty > 0 && c !== C.NONE) t.n++; t.qty += o.qty; t.rev += o.rev; });
      h += '<div class="sec-h"><h2>전체 품목 요약</h2><span>검색과 상관없이 ' + (pch === 'all' ? '모든 채널' : CH_NAME[pch]) + '의 모든 품목을 더한 값입니다</span></div>';
      h += '<section class="strip" aria-label="전체 품목 요약">';
      h += cell('팔린 품목 수', n0(t.n) + '개', '전체 ' + n0(itemOrder().length) + '개 중');
      h += cell(pch === 'coupang' ? '입고 수량 (전체 품목)' : '판매 수량 (전체 품목)', n0(t.qty), '');
      h += cell(revName().replace(' (배분)', '') + ' (전체 품목)', n0(t.rev), pch === 'all' ? '매출 메뉴의 실매출과 같은 기준' : '');
      h += '</section>';
    }
    var fold = S.sel.length && !page && !S.listOpen; // 품목을 보는 중에는 목록을 접어 둔다 (다른 품목은 위 검색으로)
    if (fold) return h + '<div class="pfold"><button type="button" class="chip" data-act="plist">▸ 전체 품목 목록 펼치기</button><span class="zero">다른 품목은 위 검색칸에서 바로 찾을 수 있습니다</span></div>';
    h += '<section class="card flush" aria-label="품목 목록"><div class="card-h pad"><h2>' + (page ? '판매 페이지 목록' : '품목 목록') + '</h2>' + (S.sel.length && !page ? '<button type="button" class="chip" data-act="plist">▾ 목록 접기</button>' : '') + '<span class="hint">순서는 기간과 상관없이 고정 (전체 기간 누적 매출순)</span>';
    if (pch === 'naver') [['item', '품목 기준'], ['page', '판매 페이지 기준']].forEach(function (m) { h += '<button type="button" class="chip" data-act="pmode" data-key="' + m[0] + '" aria-pressed="' + ((S.pmode === 'page' ? 'page' : 'item') === m[0]) + '">' + m[1] + '</button>'; });
    h += '<button type="button" class="chip" data-act="pcsv">엑셀로 받기 (CSV)</button></div><div class="scroll" id="pbody">' + body + '</div></section>';
    h += '<span class="note tight">매출 기준: 네이버 = 순매출, 쿠팡 = 입고 금액, 기타몰 = 매출액. 원가와 마진은 관리 > 상품 관리에서 봅니다.</span>';
    return h;
  }
  function multiLine(ps, items) {
    var mb = isMob(), W = mb ? 330 : 960, H = mb ? 200 : 260, L = mb ? 58 : 64, R = 16, T = 14, B = 30, n = ps.labels.length, max = 1, min = 0;
    items.forEach(function (it) { ps.series[it.id].forEach(function (v) { if (v > max) max = v; if (v < min) min = v; }); });
    function x(i) { return L + (W - L - R) * (n === 1 ? 0.5 : i / (n - 1)); }
    function y(v) { return T + (H - T - B) * (1 - (v - min) / (max - min)); }
    function lab(k) { return ps.unit === 'day' ? k.slice(5, 7) + '.' + k.slice(8, 10) : k.slice(2, 4) + '.' + k.slice(5, 7); }
    var g = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(ps.aria || '고른 상품의 순매출 추이') + '" class="mline">';
    [min, (min + max) / 2, max].forEach(function (v) { g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="grid"/><text x="' + (L - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end" class="ax">' + (ps.fmt || n0)(v) + '</text>'; });
    var step = Math.max(1, Math.ceil(n / (mb ? 5 : 8))), i;
    for (i = 0; i < n; i += step) g += '<text x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle" class="ax">' + lab(ps.labels[i]) + '</text>';
    items.forEach(function (it, k) {
      var pts = ps.series[it.id].map(function (v, j) { return x(j).toFixed(1) + ',' + y(v).toFixed(1); }).join(' ');
      g += '<polyline points="' + pts + '" fill="none" stroke="' + CMP_COLORS[k] + '" stroke-width="2.5" stroke-linejoin="round"' + (CMP_DASH[k] ? ' stroke-dasharray="' + CMP_DASH[k] + '"' : '') + '/>';
    });
    var bw = (W - L - R) / Math.max(1, n - 1);
    for (i = 0; i < n; i++) {
      var tip = [ps.unit === 'day' ? dot(ps.labels[i]) : ps.labels[i].replace('-', '.')].concat(items.map(function (it) { return it.name.slice(0, 22) + ': ' + (ps.fmt || n0)(ps.series[it.id][i]); })).join('|');
      g += '<rect class="hit" x="' + (x(i) - bw / 2) + '" y="' + T + '" width="' + bw + '" height="' + (H - T - B) + '" fill="transparent" data-tip="' + esc(tip) + '"/>';
    }
    g += '</svg><div class="legend">';
    items.forEach(function (it, k) { g += '<span><span class="dotc" style="background:' + CMP_COLORS[k] + '"></span>' + esc(it.name) + '</span>'; });
    return g + '</div>';
  }
  function refreshProdBody() {
    var el = document.getElementById('pbody'), c = document.getElementById('pcount'); if (!el) return;
    el.innerHTML = prodBody(); if (c) c.textContent = PCOUNT;
  }
  function saveCsv(lines, name) {
    function q(v) { v = String(v === null || v === undefined ? '' : v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + lines.map(function (r) { return r.map(q).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(a.href); }, 1000);
  }
  function downloadProductsCsv() {
    var lines = [], tag = S.from + '_' + S.to;
    if (S.pch === 'naver' && S.pmode === 'page') {
      var M = C.products(DATA, S.from, S.to);
      lines.push(['상품번호', '상품명', '품목코드', '품목명', '수량', '순매출']);
      M.prods.forEach(function (o) {
        lines.push([o.prodId, o.name, '', '', o.qty, Math.round(o.net)]);
        o.skuList.forEach(function (x) { lines.push([o.prodId, o.name, x.code, x.name, x.qty, Math.round(x.rev)]); });
      });
      return saveCsv(lines, 'tomtomi_naver_pages_' + tag + '.csv');
    }
    var X = itemModel(S.from, S.to);
    lines.push(['품목코드', '품목명', '채널', '수량', '매출', '배분 추정']);
    itemList().forEach(function (c) {
      var r = X.rows[c], code = c === C.NONE ? '' : C.isNoErp(c) ? '(코드 없음, ' + (c.indexOf('KK:') === 0 ? '카카오 ' : '쿠팡 ') + c.slice(3) + ')' : c, nm = c === C.NONE ? '품목 미지정' : itemName(X, c);
      chList().forEach(function (k) {
        var x = r ? r.ch[k] : null; if (!x || !x.n) { lines.push([code, nm, CH_NAME[k], 0, 0, '']); return; }
        lines.push([code, nm, CH_NAME[k], x.qty, Math.round(x.rev), x.est ? '추정' : '']);
      });
    });
    saveCsv(lines, 'tomtomi_items_' + S.pch + '_' + tag + '.csv');
  }

  /* ───────── 원가표 올리기 ───────── */
  function loadXlsx() {
    if (root.XLSX) return Promise.resolve();
    return new Promise(function (ok, fail) {
      var s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
      s.onload = function () { ok(); }; s.onerror = function () { fail(new Error('엑셀 읽기 도구를 불러오지 못했습니다. 네트워크를 확인해 주세요.')); };
      document.head.appendChild(s);
    });
  }
  // 엑셀 날짜 값(일련번호 또는 글자)을 YYYY-MM-DD로
  function xlDate(v) {
    if (v === '' || v === null || v === undefined) return '';
    if (typeof v === 'number') { var d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }
    return C.normDate(String(v).trim().replace(/[./]/g, '-')) || null;
  }
  function parseCostSheet(wb) {
    var ws = wb.Sheets['원가표'] || wb.Sheets[wb.SheetNames[0]];
    var aoa = root.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    var hr = -1, i;
    for (i = 0; i < aoa.length && hr < 0; i++) if (aoa[i].some(function (c) { return String(c).trim() === 'SKU코드'; })) hr = i;
    if (hr < 0) throw new Error('원가표 양식이 아닙니다. 제목 줄에 "SKU코드" 칸이 있어야 합니다.');
    function col(name) { var k = -1; aoa[hr].forEach(function (c, j) { if (k < 0 && String(c).trim().indexOf(name) === 0) k = j; }); return k; }
    var cCode = col('SKU코드'), cName = col('품명'), cCost = col('원가'), cFrom = col('적용 시작일'), cNote = col('비고');
    if (cCost < 0) throw new Error('원가표 양식이 아닙니다. 제목 줄에 "원가" 칸이 있어야 합니다.');
    var vat = '';
    for (i = 0; i < hr; i++) aoa[i].forEach(function (c) { c = String(c).trim(); if (c === 'VAT 제외') vat = 'excl'; else if (c === 'VAT 포함') vat = 'incl'; });
    if (!vat) throw new Error('원가 기준(VAT 포함 / VAT 제외) 칸을 찾지 못했습니다. B2 칸을 확인해 주세요.');
    var rows = [], bad = [], blank = 0, seen = {};
    for (i = hr + 1; i < aoa.length; i++) {
      var r = aoa[i], code = String(r[cCode] === undefined ? '' : r[cCode]).trim(); if (!code) continue;
      var raw = r[cCost];
      if (raw === '' || raw === null || raw === undefined) { // 원가 빈 줄: 품목 마스터(코드, 이름)로만 저장
        blank++; var bf = cFrom >= 0 ? xlDate(r[cFrom]) : '';
        if (bf !== null && !seen[code + '|' + bf]) { seen[code + '|' + bf] = 1; rows.push({ c: code, name: cName >= 0 ? String(r[cName] || '').trim() : '', cost: 0, from: bf, note: cNote >= 0 ? String(r[cNote] || '').trim() : '' }); }
        continue;
      }
      var cost = typeof raw === 'number' ? raw : (/^[\d,.\s원]+$/.test(String(raw)) ? C.num(String(raw).replace(/원/g, '')) : NaN);
      var from = cFrom >= 0 ? xlDate(r[cFrom]) : '';
      if (!(cost > 0) || from === null) { bad.push(code + (from === null ? ' (날짜)' : ' (원가)')); continue; }
      if (seen[code + '|' + from]) { bad.push(code + ' (같은 줄 중복)'); continue; }
      seen[code + '|' + from] = 1;
      rows.push({ c: code, name: cName >= 0 ? String(r[cName] || '').trim() : '', cost: Math.round(vat === 'excl' ? cost * 1.1 : cost), from: from, note: cNote >= 0 ? String(r[cNote] || '').trim() : '' });
    }
    return { vat: vat, rows: rows, bad: bad, blank: blank };
  }
  function readCostFile(file) {
    if (!file) return;
    S.costMsg = ''; S.draft = null;
    loadXlsx().then(function () { return file.arrayBuffer(); }).then(function (buf) {
      var p = parseCostSheet(root.XLSX.read(buf, { type: 'array' }));
      if (!p.rows.length) { S.costMsg = '원가가 입력된 줄이 없어 저장할 것이 없습니다.' + (p.bad.length ? ' 읽지 못한 줄: ' + p.bad.slice(0, 5).join(', ') : ''); render(); return; }
      p.merged = C.costMerge(DATA.costVer, p.rows);
      S.draft = p; render();
    }).catch(function (e) { S.costMsg = '원가표를 읽지 못했습니다. ' + (e && e.message || ''); render(); });
  }
  function stamp() { var d = new Date(); function z(n) { return ('0' + n).slice(-2); } return today() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()); }
  function saveCost() {
    var d = S.draft; if (!d || S.saving) return;
    var ver = { ver: stamp(), basis: d.vat, rows: d.merged.rows };
    S.saving = true; render();
    root.TTData.saveCost(ver).then(function () {
      DATA.costVer = ver; S.draft = null; S.saving = false; S.costMsg = '원가표를 저장했습니다 (' + ver.rows.length + '줄). 이전 저장본은 지우지 않고 남겨 두었습니다.'; render();
    }).catch(function (e) { S.saving = false; S.costMsg = '저장하지 못했습니다. 화면의 값은 바뀌지 않았습니다. ' + (e && e.message || ''); render(); });
  }

  /* ───────── 고객/유입 (네이버 visit 파일) ───────── */
  function pctOf(a, b) { return b > 0 ? (a / b * 100).toFixed(1) + '%' : '-'; }
  /* ───────── 검색어 유입 (네이버 query_, 2026-12 다시 제공) ─────────
   * 검색어 표(찾기, 묶음 거르기, 정렬, 10개씩) + 시기별 히트맵(검색어별 또는 묶음별 × 일/주/월)
   * 찾기 칸에 입력하면 #qybody만 다시 그려서 입력 중 포커스를 잃지 않게 함
   */
  function queryCardHtml() {
    var h = '<section class="card flush" aria-label="검색어 유입"><div class="card-h pad"><h2>검색어 유입</h2><span class="hint">네이버 검색으로 들어온 검색어, 조회 기간 기준</span><button type="button" class="chip" data-act="qmerge" aria-pressed="' + (S.qmerge !== false) + '">띄어쓰기 다른 검색어 합치기</button></div>';
    h += '<div class="qtools pad"><input id="qyq" type="search" data-act="qyq" value="' + esc(S.qyq || '') + '" placeholder="검색어 찾기 (예: 퍼즐, 위인)" autocomplete="off"><div class="units"><button type="button" class="chip" data-act="qgrp" data-key="" aria-pressed="' + !S.qgrp + '">전체</button>';
    C.QGROUPS.map(function (g) { return g[0]; }).concat(['기타']).forEach(function (g) { h += '<button type="button" class="chip" data-act="qgrp" data-key="' + esc(g) + '" aria-pressed="' + (S.qgrp === g) + '">' + esc(g) + '</button>'; });
    h += '</div></div><div id="qybody">' + queryBodyHtml() + '</div></section>';
    return h;
  }
  function queryBodyHtml() {
    var cr = cmpRange(), has = !!cr && cr.to >= DATA.first, qm = S.qmerge !== false, h = '';
    var q = C.queryTop(DATA, S.from, S.to, qm), qp = has ? C.queryTop(DATA, cr.from, cr.to, qm) : null;
    if (!q.span.first) return '<p class="note pad">검색어 데이터가 없습니다. 데이터 관리에 네이버 검색어 파일(query_)을 올려 주세요.</p>';
    var qPrev = {}; if (qp) qp.list.forEach(function (o) { qPrev[o.key] = o; });
    var gPrev = {}; if (qp) qp.groups.forEach(function (g) { gPrev[g.name] = g; });
    var cov = q.span.last < S.to || q.span.first > S.from;
    h += '<p class="note pad">브랜드 검색(검색어에 "톰토미" 포함) <b>' + n0(q.brand.visits) + '</b>회, 방문의 <b>' + pctOf(q.brand.visits, q.tot.visits) + '</b> (결제 ' + n0(q.brand.orders) + '건), 일반 검색 ' + n0(q.tot.visits - q.brand.visits) + '회 (결제 ' + n0(q.tot.orders - q.brand.orders) + '건)' + (qp && qp.tot.visits ? '. 이전 기간 브랜드 비중 ' + pctOf(qp.brand.visits, qp.tot.visits) : '') + (cov ? '<br><span class="warn">검색어 데이터는 ' + dot(q.span.first) + ' ~ ' + dot(q.span.last) + '만 있어 조회 기간 일부가 비어 있음</span>' : '') + '</p>';
    // 묶음 요약
    h += '<div class="scroll"><table class="tbl"><thead><tr><th scope="col" class="l">검색어 묶음</th><th scope="col" class="r">검색어 수</th><th scope="col" class="r">방문</th><th scope="col" class="r">비중</th><th scope="col" class="r">결제</th><th scope="col" class="r">전환율</th><th scope="col" class="r">결제금액</th>' + (has ? '<th scope="col" class="r">방문 증감</th>' : '') + '</tr></thead><tbody>';
    q.groups.forEach(function (g) {
      var pv = gPrev[g.name];
      h += '<tr' + (S.qgrp === g.name ? ' class="on"' : '') + '><th scope="row"><button type="button" class="linkbtn" data-act="qgrp" data-key="' + esc(S.qgrp === g.name ? '' : g.name) + '">' + esc(g.name) + '</button></th><td class="r num">' + n0(g.n) + '</td><td class="r num b">' + n0(g.visits) + '</td><td class="r num">' + pctOf(g.visits, q.tot.visits) + '</td><td class="r num">' + n0(g.orders) + '</td><td class="r num">' + pctOf(g.orders, g.visits) + '</td><td class="r num">' + n0(g.rev) + '</td>' + (has ? '<td class="r num">' + (pv ? grow(g.visits, pv.visits) : '-') + '</td>' : '') + '</tr>';
    });
    h += '</tbody></table></div>';
    // 검색어 표 (찾기, 묶음 거르기)
    var term = String(S.qyq || '').replace(/\s+/g, '').toLowerCase();
    var fl = q.list.filter(function (o) { return (!S.qgrp || o.group === S.qgrp) && (!term || o.variants.some(function (v) { return v.replace(/\s+/g, '').toLowerCase().indexOf(term) >= 0; })); });
    var fs = fl.reduce(function (a, o) { a.v += o.visits; a.o += o.orders; return a; }, { v: 0, o: 0 });
    var qList = tsSort('qy', fl, function (o, k) { return k === 'cvr' ? C.ratio(o.orders, o.visits) : k === 'share' ? o.visits : o[k]; });
    var qpg = pageOf(qList, 10, 'qpage');
    h += '<div class="card-h pad"><h3>검색어' + (S.qgrp || term ? ' <small>(' + [S.qgrp, term ? '"' + esc(S.qyq) + '"' : ''].filter(Boolean).join(', ') + ' ' + n0(fl.length) + '개, 방문 ' + n0(fs.v) + ', 결제 ' + n0(fs.o) + ')</small>' : '') + '</h3></div>';
    h += '<div class="scroll"><table class="tbl wrap"><thead><tr><th scope="col" class="l">검색어</th><th scope="col" class="l">묶음</th>' + tsTh('qy', 'visits', '방문') + tsTh('qy', 'share', '비중') + tsTh('qy', 'orders', '결제') + tsTh('qy', 'cvr', '전환율') + tsTh('qy', 'rev', '결제금액') + (has ? '<th scope="col" class="r">방문 증감</th>' : '') + '</tr></thead><tbody>';
    if (!qpg.rows.length) h += '<tr><td colspan="' + (has ? 8 : 7) + '" class="none">조건에 맞는 검색어가 없습니다.</td></tr>';
    qpg.rows.forEach(function (o) {
      var pv = qPrev[o.key];
      h += '<tr><th scope="row">' + esc(o.q) + (o.variants.length > 1 ? '<br><small>' + esc(o.variants.slice(1).join(', ')) + ' 포함</small>' : '') + (o.brand ? ' <span class="mtag">브랜드</span>' : '') + '</th><td><small>' + esc(o.group) + '</small></td><td class="r num b">' + n0(o.visits) + '</td><td class="r num">' + pctOf(o.visits, q.tot.visits) + '</td><td class="r num">' + n0(o.orders) + '</td><td class="r num">' + pctOf(o.orders, o.visits) + '</td><td class="r num">' + n0(o.rev) + '</td>' + (has ? '<td class="r num">' + (pv ? grow(o.visits, pv.visits) : '<small>새 검색어</small>') + '</td>' : '') + '</tr>';
    });
    h += '</tbody></table>' + pagerHtml(qpg, true) + '</div>';
    // 시기별 히트맵
    var byG = S.qview === 'grp', qu = S.unit === 'auto' ? C.autoUnit(S.from, S.to) : S.unit, qdays = C.dayDiff(S.from, S.to) + 1, qwide = false;
    if (qu === 'day' && qdays > 62) { qu = 'week'; qwide = true; } // 일 단위 칸이 너무 많아지면 주로
    if (qu === 'week' && qdays > 400) { qu = 'month'; qwide = true; }
    var rowsDef = byG ? q.groups.map(function (g) { return { key: g.name, q: g.name, visits: g.visits }; }) : fl.slice().sort(function (a, b) { return b.visits - a.visits; }).slice(0, S.qtopn || 15);
    var QT = C.queryTrend(DATA, S.from, S.to, qu, rowsDef.map(function (o) { return o.key; }), qm, byG);
    var qmax = 0; rowsDef.forEach(function (o) { QT.rows[o.key].forEach(function (c) { if (c.visits > qmax) qmax = c.visits; }); });
    h += '<div class="card-h pad"><h3>시기별 검색어</h3><span class="hint">' + (byG ? '묶음별' : '상위 ' + rowsDef.length + '개 검색어' + (S.qgrp || term ? ' (거른 결과 안에서)' : '')) + ', ' + UNIT_NAME[qu] + '별 방문, 진할수록 많음' + (qwide ? ' (기간이 길어 ' + UNIT_NAME[qu] + ' 단위로 묶음)' : '') + '</span><div class="units">';
    [['kw', '검색어별'], ['grp', '묶음별']].forEach(function (u) { h += '<button type="button" class="chip" data-act="qview" data-key="' + u[0] + '" aria-pressed="' + ((S.qview || 'kw') === u[0]) + '">' + u[1] + '</button>'; });
    h += '</div><div class="units">';
    [['auto', '자동'], ['day', '일'], ['week', '주'], ['month', '월']].forEach(function (u) { h += '<button type="button" class="chip" data-act="unit" data-key="' + u[0] + '" aria-pressed="' + (S.unit === u[0]) + '">' + u[1] + '</button>'; });
    h += '</div>' + (byG ? '' : '<div class="units">' + [15, 30].map(function (n) { return '<button type="button" class="chip" data-act="qtopn" data-key="' + n + '" aria-pressed="' + ((S.qtopn || 15) === n) + '">상위 ' + n + '개</button>'; }).join('') + '</div>') + '</div>';
    h += '<div class="scroll"><table class="tbl qheat"><thead><tr><th scope="col" class="l qh-name">' + (byG ? '묶음' : '검색어') + '</th>';
    QT.buckets.forEach(function (b) { h += '<th scope="col" class="r">' + (qu === 'month' ? esc(b.key.slice(2).replace('-', '.')) : mdot(b.from) + (qu === 'week' ? '~' : '')) + '</th>'; });
    h += '<th scope="col" class="r">합계</th></tr></thead><tbody>';
    if (!rowsDef.length) h += '<tr><td colspan="' + (QT.buckets.length + 2) + '" class="none">보여줄 검색어가 없습니다.</td></tr>';
    rowsDef.forEach(function (o) {
      h += '<tr><th scope="row" class="qh-name">' + esc(o.q) + '</th>';
      QT.rows[o.key].forEach(function (c, i) {
        var a = qmax > 0 ? c.visits / qmax : 0, b = QT.buckets[i];
        h += '<td class="r num qcell" style="background:rgba(79,70,229,' + (c.visits ? (0.08 + a * 0.72).toFixed(2) : 0) + ');' + (a > 0.55 ? 'color:#fff;' : '') + '" title="' + esc(o.q + ' ' + (b.from === b.to ? dot(b.from) : dot(b.from) + ' ~ ' + dot(b.to)) + ': 방문 ' + c.visits + ', 결제 ' + c.orders) + '">' + (c.visits ? n0(c.visits) : '') + '</td>';
      });
      h += '<td class="r num b">' + n0(o.visits) + '</td></tr>';
    });
    h += '<tr class="sum"><th scope="row" class="qh-name">전체 검색 유입</th>';
    QT.tot.forEach(function (v) { h += '<td class="r num">' + (v ? n0(v) : '') + '</td>'; });
    h += '<td class="r num b">' + n0(q.tot.visits) + '</td></tr></tbody></table></div>';
    h += '<p class="note pad">묶음은 검색어에 든 단어로 자동 분류 (예: "퍼즐" → 퍼즐, "스티커" → 스티커북). 한 검색어는 앞쪽 묶음 하나에만 들어감. ' + (qm ? '띄어쓰기만 다른 검색어는 합쳐서 보여줌. ' : '') + '칸에 마우스를 올리면 기간과 결제 건수가 보임. 시즌 비교는 조회 기간을 길게 잡고 주나 월로 보면 편함</p>';
    return h;
  }
  function viewCustomers() {
    var h = '', cr = cmpRange(), has = !!cr, tspan = (function () { var f = '', l = ''; DATA.traffic.forEach(function (e) { if (!f || e.d < f) f = e.d; if (e.d > l) l = e.d; }); return { first: f, last: l }; })();
    if (!tspan.first) return h + '<section class="card"><p class="note">아직 유입 데이터(visit 파일)가 없습니다.</p></section>';
    var cur = C.trafficTotal(C.trafficDaily(DATA, S.from, S.to)), prev = has ? C.trafficTotal(C.trafficDaily(DATA, cr.from, cr.to)) : null;
    var pHas = has && cr.to >= tspan.first;
    h += '<span class="note tight">네이버 스마트스토어 visit 파일 기준입니다 (' + dot(tspan.first) + ' ~ ' + dot(tspan.last) + '). 쿠팡은 입고 구조라 방문 데이터가 없습니다.' + (S.from < tspan.first ? ' <b>조회 기간 중 ' + dot(tspan.first) + ' 이전은 유입 데이터가 없어 0으로 잡힙니다.</b>' : '') + '</span>';
    h += '<section class="strip" aria-label="유입 요약">';
    h += cell('방문', n0(cur.visits), dsub(cur.visits, prev ? prev.visits : 0, pHas));
    h += cell('주문', n0(cur.orders), dsub(cur.orders, prev ? prev.orders : 0, pHas));
    var cv = cur.visits ? cur.orders / cur.visits : 0, pv = prev && prev.visits ? prev.orders / prev.visits : 0;
    h += cell('전환율 (주문 ÷ 방문)', pctOf(cur.orders, cur.visits), pHas && pv ? (cv - pv >= 0 ? '<span class="up">+' : '<span class="down">') + ((cv - pv) * 100).toFixed(1) + '%p</span> 이전 ' + pctOf(prev.orders, prev.visits) : '');
    h += cell('방문당 결제금액', cur.visits ? n0(cur.rev / cur.visits) : '-', pHas && prev.visits ? '이전 ' + n0(prev.rev / prev.visits) : '');
    h += '</section>';

    // 추이: 선 = 방문, 막대 = 주문
    var unit = S.unit === 'auto' ? C.autoUnit(S.from, S.to) : S.unit, ctx = chartCtx();
    function series(rows) { return rows.map(function (o) { return { label: o.label, key: o.key, sales: o.visits, ad: o.orders }; }); }
    var crow = C.trafficBucket(C.trafficDaily(DATA, ctx ? ctx.from : S.from, ctx ? ctx.to : S.to), ctx ? 'day' : unit);
    var prow = has && !ctx ? C.trafficBucket(C.trafficDaily(DATA, cr.from, cr.to), unit) : null;
    h += '<section class="card" aria-label="방문 추이"><div class="card-h"><h2>방문과 주문 추이</h2><div class="units">';
    [['auto', '자동'], ['day', '일'], ['week', '주'], ['month', '월']].forEach(function (u) { h += '<button type="button" class="chip" data-act="unit" data-key="' + u[0] + '" aria-pressed="' + (S.unit === u[0]) + '">' + u[1] + '</button>'; });
    h += '</div><span class="legend"><span class="lg-line"></span>방문 (왼쪽 눈금)</span>';
    if (prow) h += '<span class="legend"><span class="lg-dash"></span>비교 기간</span>';
    if (ctx) h += '<span class="legend"><span class="lg-hl"></span>조회 기간</span>';
    h += '<span class="legend"><span class="lg-bar"></span>주문 (오른쪽 눈금)</span></div>';
    h += chartSvg(series(crow), prow ? series(prow) : null, ctx ? hlRange(crow) : null, { line: '방문', bar: '주문', unit: '명', barUnit: '건' });
    h += '<span class="note">' + (ctx ? '조회 기간이 짧아 최근 14일 흐름을 함께 보여줍니다. 색칠된 부분이 조회 기간입니다.' : UNIT_NAME[unit] + ' 단위') + '</span></section>';

    // 유입경로
    var P = C.trafficPaths(DATA, S.from, S.to), PP = has ? C.trafficPaths(DATA, cr.from, cr.to) : [], pmap = {};
    PP.forEach(function (g) { pmap[g.name] = g; g.subList.forEach(function (x) { pmap[g.name + '|' + x.name] = x; }); });
    h += '<section class="card flush" aria-label="유입경로별"><div class="card-h pad"><h2>유입경로별</h2><span class="hint">경로를 누르면 세부 경로가 펼쳐집니다</span><button type="button" class="chip" data-act="tcsv">엑셀로 받기 (CSV)</button></div><div class="scroll">';
    h += trafficTable(P.map(function (g) { return { key: g.name, label: g.name, o: g, pv: pmap[g.name], subs: g.subList.map(function (x) { return { label: x.name, o: x, pv: pmap[g.name + '|' + x.name] }; }) }; }), cur.visits, has, '경로');
    h += '</div></section>';

    // 품목별 유입 (품목코드 중심, 목록 고정)
    var TI = C.trafficItems(DATA, S.from, S.to), TP = has ? C.trafficItems(DATA, cr.from, cr.to) : null, X = itemModel(S.from, S.to);
    var order = C.trafficOrder(DATA).concat([C.NONE]);
    h += '<section class="card flush" aria-label="품목별 유입"><div class="card-h pad"><h2>품목별 유입</h2><span class="hint">목록과 순서는 기간과 상관없이 고정 (전체 기간 누적 방문순), 10개씩</span></div><div class="scroll">';
    var pg = pageOf(order, 10, 'tpage');
    h += '<table class="tbl wrap items"><thead><tr><th scope="col">품목코드</th><th scope="col">품목명</th><th scope="col" class="r">방문</th><th scope="col" class="r">비중</th><th scope="col" class="r">주문</th><th scope="col" class="r">전환율</th><th scope="col" class="r">결제금액</th>' + (has ? '<th scope="col" class="r">방문 비교 대비</th>' : '') + '</tr></thead><tbody>';
    pg.rows.forEach(function (k) {
      var o = TI.rows[k] || { visits: 0, orders: 0, rev: 0 }, pv = TP && TP.rows[k], multi = k.indexOf('MULTI:') === 0, none = k === C.NONE, zero = !o.visits;
      var code = multi ? '<span class="code muted">여러 품목</span>' : codeLabel(k);
      var name = none ? '품목 미지정 (매핑표에 없는 판매 페이지)' : multi ? esc(multiName(TI, k)) + '<br><small>' + esc(multiCodes(TI, k)) + '</small>' : esc(itemName(X, k));
      h += '<tr' + (zero ? ' class="zero-row"' : '') + '><th scope="row">' + code + '</th><td class="nm">' + name + '</td><td class="r num b">' + n0(o.visits) + '</td><td class="r num">' + pctOf(o.visits, cur.visits) + '</td><td class="r num">' + n0(o.orders) + '</td><td class="r num">' + pctOf(o.orders, o.visits) + '</td><td class="r num">' + n0(o.rev) + '</td>';
      if (has) h += '<td class="r num">' + (zero && !(pv && pv.visits) ? '-' : grow(o.visits, pv ? pv.visits : 0)) + '</td>';
      h += '</tr>';
    });
    h += '</tbody></table>' + pagerHtml(pg, true) + '</div>';
    h += '<p class="note pad">판매 페이지 방문을 품목코드로 연결했습니다. 한 페이지의 주문 수량 중 한 품목이 80% 이상이면 그 품목으로 보고(예: 위인 SET 페이지 → SOMD-0020), 여러 품목이 고르게 팔리는 페이지(예: 스티커북 택1)는 방문을 품목별로 나눌 수 없어 "여러 품목"으로 따로 보여줍니다.</p></section>';

    h += queryCardHtml();
    var cd = C.custDemo(DATA);
    h += '<div class="row">';
    h += '<section class="card grow1 flush" aria-label="고객 보관 데이터"><div class="card-h pad"><h2>성별, 나이별 방문 고객</h2><span class="tag">보관 데이터</span></div>';
    h += '<p class="note pad">' + (cd.span.first ? dot(cd.span.first) + ' 주 ~ ' + dot(cd.span.last) + ' 주 합계. 7월 이후 데이터는 없습니다.' : '보관된 고객 데이터가 없습니다.') + '</p>';
    if (cd.list.length) {
      h += '<div class="scroll"><table class="tbl"><thead><tr><th scope="col">구분</th><th scope="col" class="r">방문 고객</th><th scope="col" class="r">비중</th><th scope="col" class="r">결제 고객</th><th scope="col" class="r">결제금액</th></tr></thead><tbody>';
      cd.list.forEach(function (o) { h += '<tr><th scope="row">' + esc(o.seg) + '</th><td class="r num b">' + n0(o.visitCust) + '</td><td class="r num">' + pctOf(o.visitCust, cd.total) + '</td><td class="r num">' + n0(o.payCust) + '</td><td class="r num">' + n0(o.rev) + '</td></tr>'; });
      h += '</tbody></table></div>';
    }
    h += '</section></div>';
    return h;
  }
  function multiName(TI, k) { var o = TI.rows[k]; return o && o.page ? o.page : '판매 페이지 ' + k.slice(6); }
  function multiCodes(TI, k) { var p = TI.pageCodes[k.slice(6)]; if (!p) return ''; var c = p.codes; return c.slice(0, 5).join(', ') + (c.length > 5 ? ' 외 ' + (c.length - 5) + '개' : ''); }
  // 유입경로 표 (큰 분류 + 펼치면 세부)
  function trafficTable(groups, total, has, label) {
    var h = '<table class="tbl wrap"><thead><tr><th scope="col">' + label + '</th><th scope="col" class="r">방문</th><th scope="col" class="r">비중</th><th scope="col" class="r">주문</th><th scope="col" class="r">전환율</th><th scope="col" class="r">결제금액</th>' + (has ? '<th scope="col" class="r">방문 비교 대비</th>' : '') + '</tr></thead><tbody>';
    if (!groups.length) h += '<tr><td colspan="' + (has ? 7 : 6) + '" class="none">이 기간에 유입 데이터가 없습니다.</td></tr>';
    var t = { visits: 0, orders: 0, rev: 0, prev: 0 };
    groups.forEach(function (g) {
      var open = S.topen === g.key, o = g.o;
      t.visits += o.visits; t.orders += o.orders; t.rev += o.rev; t.prev += g.pv ? g.pv.visits : 0;
      h += '<tr><th scope="row"><button type="button" class="exp" data-act="topen" data-key="' + esc(g.key) + '" aria-expanded="' + open + '">' + (open ? '▾ ' : '▸ ') + esc(g.label) + '</button></th>';
      h += '<td class="r num b">' + n0(o.visits) + '</td><td class="r num">' + pctOf(o.visits, total) + '</td><td class="r num">' + n0(o.orders) + '</td><td class="r num">' + pctOf(o.orders, o.visits) + '</td><td class="r num">' + n0(o.rev) + '</td>' + (has ? '<td class="r num">' + grow(o.visits, g.pv ? g.pv.visits : 0) + '</td>' : '') + '</tr>';
      if (open) g.subs.forEach(function (x) {
        h += '<tr class="subrow"><th scope="row">└ ' + esc(x.label) + '</th><td class="r num">' + n0(x.o.visits) + '</td><td class="r num">' + pctOf(x.o.visits, total) + '</td><td class="r num">' + n0(x.o.orders) + '</td><td class="r num">' + pctOf(x.o.orders, x.o.visits) + '</td><td class="r num">' + n0(x.o.rev) + '</td>' + (has ? '<td class="r num">' + grow(x.o.visits, x.pv ? x.pv.visits : 0) + '</td>' : '') + '</tr>';
      });
    });
    if (groups.length) h += '<tr class="sum"><th scope="row">합계</th><td class="r num b">' + n0(t.visits) + '</td><td class="r num">100%</td><td class="r num">' + n0(t.orders) + '</td><td class="r num">' + pctOf(t.orders, t.visits) + '</td><td class="r num">' + n0(t.rev) + '</td>' + (has ? '<td class="r num">' + grow(t.visits, t.prev) + '</td>' : '') + '</tr>';
    return h + '</tbody></table>';
  }
  function downloadTrafficCsv() {
    var lines = [['구분', '경로 또는 품목코드', '세부 경로 또는 품목명', '방문', '주문', '결제금액']];
    C.trafficPaths(DATA, S.from, S.to).forEach(function (g) {
      lines.push(['유입경로', g.name, '', g.visits, g.orders, Math.round(g.rev)]);
      g.subList.forEach(function (x) { lines.push(['유입경로', g.name, x.name, x.visits, x.orders, Math.round(x.rev)]); });
    });
    var TI = C.trafficItems(DATA, S.from, S.to), X = itemModel(S.from, S.to);
    C.trafficOrder(DATA).concat([C.NONE]).forEach(function (k) {
      var o = TI.rows[k] || { visits: 0, orders: 0, rev: 0 }, multi = k.indexOf('MULTI:') === 0;
      lines.push(['품목별 유입', multi ? '여러 품목 (' + multiCodes(TI, k) + ')' : k === C.NONE ? '' : k, multi ? multiName(TI, k) : k === C.NONE ? '품목 미지정' : itemName(X, k), o.visits, o.orders, Math.round(o.rev)]);
    });
    saveCsv(lines, 'tomtomi_traffic_' + S.from + '_' + S.to + '.csv');
  }

  /* ───────── 데이터 관리: 파일 올리기, 상태 점검, 백업 ─────────
   * 파일 읽기는 v5 파서를 그대로 쓴다(v6/parsers.js). 지금 클라우드 데이터의 복사본에 파일을 적용해 보고,
   * 바뀌는 (채널, 날짜)만 골라 보여준 뒤, 확인을 누르면 그 줄만 저장한다. 그날 첫 저장 전에는 백업을 자동으로 받는다.
   */
  var UP = { busy: false, msg: '', plan: null, saving: false };
  var CH_LABEL = { naver: '네이버 판매', naverProd: '네이버 상품별 판매', naverVisit: '유입경로', naverProdVisit: '상품별 유입', naverOrder: '주문조회', naverAd: '네이버 SA', naverAdDetail: '네이버 SA 상세 (캠페인, 광고그룹, 소재)', naverAdCreative: '네이버 소재 → 상품 연결표', coupAdDetail: '쿠팡애즈 상세 (캠페인, 광고그룹, 상품)', naverAdBoost: '애드부스트', kakaoOrder: '카카오 선물하기 주문', naverQuery: '네이버 검색어 유입', naverFee: '네이버 정산 수수료', courier: '택배 송장별 운임', metaAd: '메타', metaAdDetail: '메타 상세 (캠페인, 광고 세트, 소재)', coupAd: '쿠팡애즈', coupStock: '쿠팡로켓' };
  var BK_KEY = 'tt6_backup_day';
  function backupDay() { try { return localStorage.getItem(BK_KEY) || ''; } catch (e) { return ''; } }
  function canon(rows) { return JSON.stringify(rows.map(function (r) { return JSON.stringify(r, Object.keys(r).sort()); }).sort()); }
  function rowsOf(src, ch, d) { return (src[ch] || []).filter(function (e) { return (e && (e.d || e.date)) === d; }); }
  function readFile(f) {
    return new Promise(function (ok, fail) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = function () { fail(new Error('파일을 읽지 못했습니다: ' + f.name)); }; r.readAsArrayBuffer(f); });
  }
  function onUpload(files) {
    files = Array.prototype.slice.call(files || []); if (!files.length) return;
    UP.busy = true; UP.msg = ''; UP.plan = null; render();
    loadXlsx().then(function () {
      // 지금 클라우드 데이터의 복사본 (원본 RAW는 건드리지 않는다)
      var DB = JSON.parse(JSON.stringify(RAW)); ['naverAdRaw', 'metaAdRaw', 'coupAdRaw', 'naverRaw'].forEach(function (k) { DB[k] = DB[k] || []; });
      Object.keys(CH_LABEL).forEach(function (k) { DB[k] = DB[k] || []; });
      var P = root.TTParse.make(DB), list = [];
      return files.reduce(function (pr, f) {
        return pr.then(function () { return readFile(f); }).then(function (buf) {
          var name = f.name.normalize('NFC'), type = P.detect(name), item = { name: name, type: type, ok: false, keys: [], notes: [] };
          list.push(item);
          if (!type && /\.xlsx$/i.test(name)) { // 이름으로 모르는 xlsx: 카카오 선물하기 주문, 네이버 소재 목록인지 칸 이름으로 확인
            var cwb = root.XLSX.read(buf, { type: 'array' }), kko = root.TTAdDetail.kakao(cwb);
            var cjh = (root.XLSX.utils.sheet_to_json(cwb.Sheets[cwb.SheetNames[0]], { header: 1 })[0] || []).map(function (v) { return String(v || '').trim(); });
            if (cjh.indexOf('집배일자') >= 0 && cjh.indexOf('총운임') >= 0) { item.err = '택배 일별 합계 파일이라 톰토미 몫을 구분할 수 없음. 기업고객 정산현황의 송장별 엑셀을 올려 주세요'; return; }
            var cjr = root.TTAdDetail.courier(cwb);
            if (cjr && (cjr.length || cjr.skipped)) {
              var cjm = {}; cjr.forEach(function (e) { cjm[e.no] = e; });
              var cjgone = {}; DB.courier = (DB.courier || []).filter(function (e) { if (e && cjm[e.no]) { cjgone[e.d] = 1; return false; } return true; }).concat(Object.keys(cjm).map(function (k) { return cjm[k]; })); // 같은 운송장은 새 값으로
              var cjd = {}; cjr.forEach(function (e) { cjd[e.d] = 1; }); Object.keys(cjgone).forEach(function (d) { cjd[d] = 1; });
              item.keys = Object.keys(cjd).map(function (d) { P.touched['courier|' + d] = 1; return 'courier|' + d; });
              var cjds = cjr.map(function (e) { return e.d; }).sort(), cjf = cjr.reduce(function (a, e) { return a + e.fee; }, 0), cjc = cjr.filter(function (e) { return e.cp; }).length;
              item.type = 'courier'; item.label = '택배 송장별 정산 (톰토미 송장만)'; item.ok = cjr.length > 0;
              item.notes = [cjr.length ? '톰토미 송장 ' + cjr.length + '건 (쿠팡 입고 ' + cjc + '건), 운임 합계 ' + n0(cjf) + '원 (집화일 ' + cjds[0] + ' ~ ' + cjds[cjds.length - 1] + '). 톰토미 아닌 송장 ' + cjr.skipped + '건 제외. 받는 사람 정보는 저장하지 않음' : '톰토미 송장이 없습니다 (톰토미 아닌 송장 ' + cjr.skipped + '건)'];
              if (!cjr.length) item.err = item.notes[0];
              return;
            }
            var nfe = root.TTAdDetail.naverFee(cwb);
            if (nfe && nfe.length) {
              var fk = {}; nfe.forEach(function (e) { fk[root.TTAdDetail.feeKey(e)] = e; });
              var fgone = {}; DB.naverFee = (DB.naverFee || []).filter(function (e) { if (e && fk[root.TTAdDetail.feeKey(e)]) { fgone[e.d] = 1; return false; } return true; }).concat(Object.keys(fk).map(function (k) { return fk[k]; })); // 같은 건은 새 파일 값으로
              var fd = {}; nfe.forEach(function (e) { fd[e.d] = 1; }); Object.keys(fgone).forEach(function (d) { fd[d] = 1; });
              item.keys = Object.keys(fd).map(function (d) { P.touched['naverFee|' + d] = 1; return 'naverFee|' + d; });
              var fds = nfe.map(function (e) { return e.d; }).sort(), fsum = nfe.reduce(function (a, e) { return a + e.fee; }, 0), fords = {}; nfe.forEach(function (e) { fords[e.po] = 1; });
              item.type = 'naverFee'; item.label = '네이버 정산 수수료 (건별 수수료 상세)'; item.ok = true;
              item.notes = ['수수료 ' + nfe.length + '줄, 상품주문 ' + Object.keys(fords).length + '건, 수수료 합계 ' + n0(fsum) + '원 (주문일 ' + fds[0] + ' ~ ' + fds[fds.length - 1] + '). 구매자명은 저장하지 않음'];
              return;
            }
            if (kko && kko.length) {
              var ko = {}; kko.forEach(function (e) { ko[e.ord] = e; });
              var gone = {}; DB.kakaoOrder = (DB.kakaoOrder || []).filter(function (e) { if (e && ko[e.ord]) { gone[e.d] = 1; return false; } return true; }).concat(Object.keys(ko).map(function (k) { return ko[k]; })); // 같은 주문번호는 새 상태로
              var kd = {}; kko.forEach(function (e) { kd[e.d] = 1; }); Object.keys(gone).forEach(function (d) { kd[d] = 1; });
              item.keys = Object.keys(kd).map(function (d) { P.touched['kakaoOrder|' + d] = 1; return 'kakaoOrder|' + d; });
              var kc = kko.filter(function (e) { return /취소|환불|반품/.test(e.st) || e.cancel || e.refund; }).length, kds = kko.map(function (e) { return e.d; }).sort();
              item.type = 'kakao'; item.label = '카카오 선물하기 주문'; item.ok = true;
              item.notes = ['주문 ' + kko.length + '건 (' + kds[0] + ' ~ ' + kds[kds.length - 1] + ', 취소/환불 ' + kc + '건은 매출에서 뺌)'];
              return;
            }
            var cr = root.TTAdDetail.creatives(cwb);
            if (cr && cr.length) {
              var mp = {}; (DB.naverAdCreative || []).forEach(function (e) { mp[e.ad] = e; }); // 같은 업로드의 앞 파일까지 합친 상태에서 시작
              cr.forEach(function (e) { mp[e.ad] = e; }); // 같은 소재는 새 파일 값으로, 없던 소재는 추가 (기존 소재는 지우지 않음)
              DB.naverAdCreative = Object.keys(mp).sort().map(function (k) { return mp[k]; });
              P.touched['naverAdCreative|map'] = 1;
              item.type = 'adCreative'; item.label = '네이버 소재 목록 (소재 ID → 상품번호)'; item.ok = true; item.keys = ['naverAdCreative|map'];
              item.notes = ['소재 ' + cr.length + '개를 읽었습니다' + (cr.filter(function (e) { return !e.mall; }).length ? ' (상품번호를 못 찾은 소재 ' + cr.filter(function (e) { return !e.mall; }).length + '개)' : '')];
              return;
            }
          }
          if (!type && /\.xlsx$/i.test(name)) { // 기타몰 매출 양식이면 그 화면으로 안내
            var hw = root.XLSX.read(buf, { type: 'array' }), hr = (root.XLSX.utils.sheet_to_json(hw.Sheets[hw.SheetNames[0]], { header: 1 })[0] || []).map(function (v) { return String(v || '').trim(); });
            if (hr.indexOf('매출액') >= 0 && (hr.indexOf('몰') >= 0 || hr.indexOf('채널') >= 0)) { item.err = '기타몰 매출 파일이에요. 관리 > 기타몰 매출 화면에 올려 주세요 (그 화면에 끌어다 놓으면 돼요)'; return; }
          }
          if (!type) { item.err = '어떤 파일인지 알 수 없습니다 (파일 이름을 확인해 주세요)'; return; }
          if (type === 'skuMap') { item.err = '옵션 매핑표는 이 화면 아래쪽 [옵션 매핑표] 칸의 [매핑표 올리기]로 올려 주세요'; return; }
          if (type === 'naverQuery') { // 검색어 유입 (2026-12 네이버 다시 제공)
            var qr = root.TTAdDetail.query(root.XLSX.read(buf, { type: 'array', raw: true }));
            if (!qr || !qr.length) { item.err = '검색어 파일 양식이 달라 읽지 못했습니다'; return; }
            var qd = {}; qr.forEach(function (e) { qd[e.d] = 1; });
            DB.naverQuery = (DB.naverQuery || []).filter(function (e) { return !qd[e.d]; }).concat(qr); // 파일에 나온 날짜는 새로 씀
            item.keys = Object.keys(qd).map(function (d) { P.touched['naverQuery|' + d] = 1; return 'naverQuery|' + d; });
            var qds = Object.keys(qd).sort(), qv = qr.reduce(function (a, e) { return a + e.visits; }, 0), qn = {}; qr.forEach(function (e) { qn[e.query] = 1; });
            item.type = 'naverQuery'; item.label = '네이버 검색어 유입 (query_)'; item.ok = true;
            item.notes = ['검색어 ' + Object.keys(qn).length + '개, 방문 ' + n0(qv) + ' (' + qds[0] + ' ~ ' + qds[qds.length - 1] + ')'];
            return;
          }
          if (type === 'coupStock') { // 쿠팡 입고: 파일 기간은 이 파일 내용으로 통째로 (분할 입고 누락 방지, 2026-12-18)
            var cs = root.TTAdDetail.coupStock(root.XLSX.read(buf, { type: 'array', raw: true }));
            if (!cs) { item.err = '쿠팡 입고 파일 양식이 달라 읽지 못했습니다'; return; }
            var csGone = {}, csBefore = 0;
            DB.coupStock = (DB.coupStock || []).filter(function (e) { var d = e && e.d; if (d && d >= cs.from && d <= cs.to) { csGone[d] = 1; csBefore++; return false; } return true; }).concat(cs);
            var csd = {}; cs.forEach(function (e) { csd[e.d] = 1; }); Object.keys(csGone).forEach(function (d) { csd[d] = 1; });
            item.keys = Object.keys(csd).map(function (d) { P.touched['coupStock|' + d] = 1; return 'coupStock|' + d; });
            var csq = 0, csa = 0, csb = 0; cs.forEach(function (e) { if (e.div === '발주') { csq += e.qty; csa += e.a; } else if (e.div === '반출') csb++; });
            item.type = 'coupStock'; item.label = '쿠팡 입고 (coupang_stocked)'; item.ok = true;
            item.notes = ['쿠팡 입고 ' + cs.from + ' ~ ' + cs.to + ' 기간을 이 파일 내용으로 바꿈: 기존 ' + csBefore + '줄 → 톰토미 ' + cs.length + '줄, 발주 ' + n0(csq) + '개, 공급가액 ' + n0(csa) + '원' + (csb ? ', 반출 ' + csb + '줄' : '') + '. 같은 발주의 나눠 들어온 입고도 모두 반영'];
            return;
          }
          if (!root.TTParse.SUPPORTED[type]) { item.err = '이제 받지 않는 파일입니다 (상품성과, 고객 파일은 네이버 개편으로 더 이상 쓰지 않습니다)'; return; }
          var before = Object.keys(P.touched).length, nb = P.notes.length, ok;
          try {
            if (/\.csv$/i.test(name)) {
              var txt = new TextDecoder('utf-8').decode(buf);
              ok = P.parseCSV(txt, type);
              if (ok && type === 'naverAd') {
                root.TTAdDetail.naver(txt, DB, P.touched); // 캠페인, 광고그룹, 소재 상세도 저장
                // 광고그룹/소재 단위 보고서는 노출수가 캠페인 단위 보고서보다 적게 잡힌다(소재에 안 붙는 노출 제외).
                // 그래서 이미 저장된 날짜의 일별 합계는 그대로 두고, 합계가 없는 날짜만 이 파일로 채운다.
                if (root.TTAdDetail.isDetailCsv(txt)) {
                  var keep = {}; (RAW.naverAd || []).forEach(function (e) { keep[e.d] = 1; });
                  var kept = 0;
                  DB.naverAd = DB.naverAd.filter(function (e) { return !keep[e.d]; }).concat((RAW.naverAd || []).filter(function (e) { return keep[e.d] && P.touched['naverAd|' + e.d]; }).map(function (e) { kept++; return JSON.parse(JSON.stringify(e)); }));
                  // 파일에 없던 날짜인데 기존에만 있던 날짜도 원래대로
                  (RAW.naverAd || []).forEach(function (e) { if (!P.touched['naverAd|' + e.d] && !DB.naverAd.some(function (x) { return x.d === e.d; })) DB.naverAd.push(JSON.parse(JSON.stringify(e))); });
                  if (kept) P.notes.push('광고그룹/소재 단위 파일이라 이미 저장된 ' + kept + '일의 일별 합계(노출수 등)는 그대로 두고 상세만 저장합니다.');
                }
              }
            } else {
              var wb = root.XLSX.read(buf, { type: 'array', cellDates: true, raw: false });
              ok = P.parseXLSX(wb, type, name);
              if (ok && type === 'coupAdProd') root.TTAdDetail.coupang(wb, DB, P.touched); // 캠페인, 광고그룹, 상품 상세도 저장
              if (ok && type === 'metaAd') { var wbm = root.XLSX.read(buf, { type: 'array', raw: true }), mr = root.TTAdDetail.meta(wbm, DB, P.touched); if (root.TTAdDetail.meta.kept) P.notes.push('메타 API로 소재 단위가 이미 들어온 ' + root.TTAdDetail.meta.kept + '일은 파일로 덮어쓰지 않고 그대로 둡니다 (메타는 매일 아침 자동으로 들어와서 파일을 올릴 필요 없음)'); if (!mr) P.notes.push('광고 세트나 광고 이름 칸이 없어 하루 합계만 저장합니다. 소재별로 보려면 광고 단위로 내보낸 파일을 올려 주세요.'); }
            }
          } catch (e) { ok = false; item.err = '읽는 중 오류: ' + (e && e.message); }
          item.ok = !!ok; item.notes = P.notes.slice(nb);
          if (!ok && !item.err) item.err = '양식이 달라 읽지 못했습니다';
          item.keys = Object.keys(P.touched).slice(before);
        });
      }, Promise.resolve()).then(function () { UP.plan = makePlan(DB, list, P.touched); });
    }).catch(function (e) { UP.msg = '파일을 읽지 못했습니다: ' + (e && e.message); }).then(function () { UP.busy = false; render(); });
  }
  // 바뀌는 (채널, 날짜) 정리: 새 날짜 / 값이 바뀌는 날짜 / 같은 날짜
  function makePlan(DB, list, touched) {
    var meta = RAW._meta || {}, rows = [], st = { add: 0, change: 0, same: 0 }, blocked = {};
    var byKey = {};
    Object.keys(touched).forEach(function (k) {
      var sp = k.split('|'), ch = sp[0], d = sp[1];
      var a = rowsOf(RAW, ch, d), b = rowsOf(DB, ch, d), kind = !a.length ? 'add' : canon(a) === canon(b) ? 'same' : 'change';
      if (meta[ch] && meta[ch].odd) blocked[ch] = meta[ch].odd;
      byKey[k] = { ch: ch, d: d, kind: kind, before: a.length, after: b.length };
      st[kind]++;
      if (kind !== 'same') rows.push({ channel: ch, date: d, data: b });
    });
    list.forEach(function (it) {
      var g = {};
      it.keys.forEach(function (k) { var x = byKey[k]; if (!x) return; var o = g[x.ch] || (g[x.ch] = { ch: x.ch, from: x.d, to: x.d, add: 0, change: 0, same: 0, changes: [] }); if (x.d < o.from) o.from = x.d; if (x.d > o.to) o.to = x.d; o[x.kind]++; if (x.kind === 'change') o.changes.push(x); });
      it.groups = Object.keys(g).map(function (c) { return g[c]; });
    });
    return { files: list, rows: rows, st: st, blocked: blocked };
  }
  /* 올린 데이터 한 파일로 받기 (2026-12-31 예영). 시트 구성과 대조는 rawexport.js */
  var RX = { key: 'thisYear', from: '', to: '', busy: false, msg: '' };
  function rxRange() {
    if (RX.key === 'prevYear') { var py = +DATA.last.slice(0, 4) - 1; return { from: py + '-01-01', to: py + '-12-31' }; }
    if (RX.key && RX.key !== 'all') { var r = C.preset(RX.key, DATA.last, DATA.first); if (r) return { from: r.from, to: r.to }; }
    if (RX.key === 'all') { // 매출보다 먼저 시작한 기록도 빠지지 않게 모든 종류에서 가장 이른 날부터
      var f = DATA.first, t = DATA.last; Object.keys(RAW).forEach(function (k) { if (!Array.isArray(RAW[k])) return; RAW[k].forEach(function (e) { var d = e && C.normDate(e.d); if (d && /^20\d\d-/.test(d)) { if (d < f) f = d; if (d > t) t = d; } }); });
      return { from: f, to: t };
    }
    return { from: RX.from, to: RX.to };
  }
  function rawExportCardHtml() {
    var r = rxRange(), ps = [['thisMonth', '이번 달'], ['lastMonth', '지난달'], ['thisYear', '올해'], ['prevYear', '작년'], ['all', '전체 기간']];
    var h = '<section class="card" aria-label="올린 데이터 엑셀"><div class="card-h"><h2>올린 데이터 엑셀로 받기</h2><span class="hint">종류별 시트, 파일 하나</span></div><div class="rxrow">';
    ps.forEach(function (p) { h += '<button type="button" class="chip" data-act="rxp" data-key="' + p[0] + '" aria-pressed="' + (RX.key === p[0]) + '">' + p[1] + '</button>'; });
    h += '<label>시작 <input type="date" data-act="rxfrom" value="' + r.from + '"></label><label>끝 <input type="date" data-act="rxto" value="' + r.to + '"></label>';
    h += '<button type="button" class="chip rxgo" data-act="rxgo"' + (RX.busy ? ' disabled' : '') + '>' + (RX.busy ? '만드는 중…' : '엑셀로 받기') + '</button></div>';
    if (RX.msg) h += '<p class="note"><b>' + esc(RX.msg) + '</b></p>';
    return h + '<p class="note">네이버 판매, 주문조회, 유입, 검색어, 정산, SA, 메타, 애드부스트, 쿠팡애즈, 쿠팡 입고, 카카오, 기타몰, 택배. 첫 시트(안내)에 시트별 날짜 범위와 대시보드 숫자 대조 결과 포함</p></section>';
  }
  function rawExportGo() {
    if (RX.busy) return; var r = rxRange(); RX.busy = true; RX.msg = ''; render();
    loadXlsx().then(function () {
      var B = root.TTRawExport.build(RAW, DATA, r.from, r.to), bad = B.checks.filter(function (c) { return Math.abs(c.diff) > 1; });
      root.XLSX.writeFile(root.TTRawExport.toBook(root.XLSX, B), '톰토미_올린데이터_' + r.from + '_' + r.to + '.xlsx', { compression: true });
      RX.msg = '받기 완료: 데이터 시트 ' + B.sheets.length + '개, 대시보드 숫자와 ' + (bad.length ? '차이 있는 항목 ' + bad.length + '개 (안내 시트 확인): ' + bad.map(function (c) { return c.name; }).join(', ') : '모두 일치') + (B.empty.length ? '. 기간에 기록 없는 시트 제외: ' + B.empty.join(', ') : '');
    }).catch(function (e) { RX.msg = '만들지 못함: ' + (e && e.message); }).then(function () { RX.busy = false; render(); });
  }

  /* 백업: 그 순간의 클라우드 전체(웹훅, 상품 이미지 포함) + 기타몰(구글 시트)을 JSON 파일 하나로 받는다.
   * ARCHIVE는 v5 백업과 같은 모양(채널별 항목 목록)이고, v6.rows에 줄(채널, 날짜, 항목 수) 색인을 함께 넣어 복원할 때 줄 경계를 그대로 되살린다.
   * 클라우드를 못 읽으면 지금 화면에 불러온 데이터로 받는다(이미지 빠짐, 화면에 알림).
   */
  function backupFrom(rows, why) {
    var data = { ARCHIVE: {}, RAW: {}, v6: { at: new Date().toISOString(), why: why || '', rows: [] } };
    rows.forEach(function (r) { (data.ARCHIVE[r.channel] = data.ARCHIVE[r.channel] || []).push.apply(data.ARCHIVE[r.channel], r.data); data.v6.rows.push([r.channel, r.date, r.data.length]); });
    if (Array.isArray(RAW.other)) data.ARCHIVE.other = RAW.other; // 기타몰은 구글 시트에 있어 복원 대상은 아니지만 기록으로 남긴다
    return data;
  }
  function saveJson(data, tag) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = 'archive_' + today().replace(/-/g, '') + '_' + new Date().toTimeString().slice(0, 5).replace(':', '') + (tag ? '_' + tag : '') + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(a.href); }, 1500);
  }
  function downloadBackup(why, tag) {
    return root.TTData.snapshot().then(function (rows) {
      saveJson(backupFrom(rows, why), tag);
      try { localStorage.setItem(BK_KEY, today()); } catch (e) { /* 저장 못 하면 다음에도 백업을 받는다(안전한 쪽) */ }
      return { ok: true, rows: rows };
    }, function (e) { // 클라우드를 못 읽으면 저장도 실패할 가능성이 크지만, 그래도 지금 화면의 데이터는 남긴다
      var by = RAW._rowsBy || {}, rows = [];
      Object.keys(by).forEach(function (ch) { Object.keys(by[ch]).forEach(function (d) { rows.push({ channel: ch, date: d, data: by[ch][d] }); }); });
      saveJson(backupFrom(rows, (why || '') + ' (클라우드를 못 읽어 화면 데이터로 받음, 이미지 빠짐)'), (tag ? tag + '_' : '') + 'partial');
      return { ok: false, err: e && e.message };
    });
  }
  function backupAge() { var d = backupDay(); return d ? C.dayDiff(d, today()) : null; }
  function saveUpload() {
    var pl = UP.plan; if (!pl || !pl.rows.length || UP.saving) return;
    if (Object.keys(pl.blocked).length) { UP.msg = '저장 구조가 예상과 달라 저장을 멈췄습니다. 이 화면을 캡처해서 알려 주세요.'; render(); return; }
    var needBk = backupDay() !== today();
    UP.saving = true; render();
    (needBk ? downloadBackup('파일 올리기 전 자동 백업') : Promise.resolve()).then(function () { return root.TTData.saveRows(pl.rows); }).then(function (n) {
      UP.msg = '저장했습니다: ' + n + '줄 (새 날짜 ' + pl.st.add + ', 바뀐 날짜 ' + pl.st.change + ')' + (needBk ? '. 저장 전에 백업 파일을 받았습니다.' : '. 오늘 백업은 이미 받아서 건너뛰었습니다.');
      UP.plan = null;
      return reloadData();
    }).catch(function (e) { UP.msg = '저장하지 못했습니다. ' + (e && e.message) + ' (일부만 저장됐을 수 있으니 다시 올려 주세요. 같은 날짜는 덮어쓰기라 다시 올려도 겹치지 않습니다)'; })
      .then(function () { UP.saving = false; render(); });
  }
  function reloadData() {
    return root.TTData.load().then(function (raw) { RAW = raw; uicLoad(); DATA = C.normalize(raw); META = { otherOk: raw._otherOk }; PCACHE = { key: '', M: null }; ICACHE = { key: '', X: null }; IORDER = { key: '', list: null };
      // 파일을 올려 데이터 기준일이 바뀌면, 기간을 직접 고르지 않은 경우(최근 1일, 7일 같은 버튼) 새 기준일에 맞춰 다시 잡는다 (2026-11-25 예영: 올린 뒤에도 그저께로 남아 있었음)
      if (S.preset) applyPreset(S.preset); else clampDates();
    });
  }
  function viewData() {
    var h = '';
    // 파일 올리기
    h += '<section class="card" aria-label="파일 올리기"><div class="card-h"><h2>파일 올리기</h2><span class="hint">여러 개를 한 번에 올려도 됩니다. 저장 전에 무엇이 바뀌는지 먼저 보여줍니다</span></div>';
    h += '<label class="drop" data-drop="1"><input type="file" multiple accept=".xlsx,.csv" data-act="upfiles" hidden><b>' + (UP.busy ? '읽는 중…' : '여기로 파일을 끌어다 놓거나 눌러서 고르기') + '</b><span>받는 파일: ' + Object.keys(root.TTParse.SUPPORTED).map(function (k) { return root.TTParse.SUPPORTED[k]; }).join(', ') + ', 네이버 검색어 (query_), 카카오 선물하기 주문 내역 (엑셀), 네이버 소재 목록, 택배 송장별 정산, 네이버 정산 수수료 상세</span></label>';
    if (UP.msg) h += '<p class="note"><b>' + esc(UP.msg) + '</b></p>';
    var pl = UP.plan;
    if (pl) {
      h += '<div class="plan">';
      pl.files.forEach(function (it) {
        h += '<div class="pf"><div class="pf-h"><b>' + esc(it.name) + '</b><span>' + (it.err ? miss(esc(it.err)) : esc(it.label || root.TTParse.SUPPORTED[it.type])) + '</span></div>';
        (it.groups || []).forEach(function (g) {
          h += '<div class="pf-g"><span>' + esc(CH_LABEL[g.ch] || g.ch) + ' <small>' + dot(g.from) + (g.to !== g.from ? ' ~ ' + dot(g.to) : '') + '</small></span><span>' + (g.add ? '<b class="up">새 날짜 ' + g.add + '일</b> ' : '') + (g.change ? '<b class="warn">⚠️ 값이 바뀌는 날짜 ' + g.change + '일</b> ' : '') + (g.same ? '<span class="zero">이미 같은 값 ' + g.same + '일</span>' : '') + '</span></div>';
          if (g.change) h += '<div class="pf-c">' + g.changes.slice(0, 6).map(function (x) { return dot(x.d) + ' (' + x.before + '줄 → ' + x.after + '줄)'; }).join(', ') + (g.changes.length > 6 ? ' 외 ' + (g.changes.length - 6) + '일' : '') + '</div>';
        });
        if (it.ok && !(it.groups || []).length) h += '<div class="pf-g"><span class="zero">바뀌는 내용이 없습니다</span></div>';
        it.notes.forEach(function (n) { h += '<div class="pf-c">' + esc(n) + '</div>'; });
        h += '</div>';
      });
      var bk = backupDay() === today();
      if (Object.keys(pl.blocked).length) h += '<p class="note"><b class="down">저장 구조 점검에서 이상이 발견돼 저장할 수 없습니다: ' + esc(Object.keys(pl.blocked).join(', ')) + '</b></p>';
      h += '<div class="plan-f"><span>저장할 줄: <b>' + pl.rows.length + '</b> (새 날짜 ' + pl.st.add + ', 바뀌는 날짜 ' + pl.st.change + ', 같아서 건너뜀 ' + pl.st.same + ')</span>';
      h += pl.rows.length ? '<button type="button" class="btn" data-act="upsave"' + (UP.saving || Object.keys(pl.blocked).length ? ' disabled' : '') + '>' + (UP.saving ? '저장 중…' : bk ? '저장 (오늘 백업 받음)' : '백업 받고 저장') + '</button>' : '';
      h += ' <button type="button" class="chip" data-act="upcancel">취소</button></div>';
      if (pl.st.change) h += '<p class="note">⚠️ 값이 바뀌는 날짜는 기존 값을 새 파일 값으로 덮어씁니다. 같은 날짜를 다시 받은 파일이면 정상이고(환불 반영 등), 엉뚱한 파일이면 취소해 주세요.</p>';
      h += '</div>';
    }
    h += '</section>';

    // 데이터 상태
    var hl = C.health(DATA, today()), td = today();
    // 빠진 날짜는 어제까지만 센다: 오늘 치 파일은 아직 받을 수 없음 (쿠팡 입고처럼 오늘 날짜가 들어와 기준일이 오늘이 돼도 오늘은 빼고, 2026-12-21)
    var stEnd = DATA.last < C.addDays(td, -1) ? DATA.last : C.addDays(td, -1);
    function lastOf(rows) { var m = ''; rows.forEach(function (e) { if (e.d > m) m = e.d; }); return m; }
    // 빠진 날짜 목록. o.lag: 끝에서 며칠 빼고 셈(정산처럼 늦게 나오는 것), o.want(d): 있어야 하는 날만(주문 있는 날, 평일), o.since: 이 날 전은 안 셈(기록 시작 전)
    function missList(rows, n, o) { o = o || {}; var have = {}, out = [], d, end = o.lag ? C.addDays(stEnd, -o.lag) : stEnd, st = C.addDays(end, -(n - 1)); rows.forEach(function (e) { have[e.d] = 1; }); if (o.since && o.since > st) st = o.since; for (d = st; d <= end; d = C.addDays(d, 1)) if (!have[d] && (!o.want || o.want(d))) out.push(d); return out; }
    function missing(rows, n, o) { return missList(rows, n, o); }
    function firstOf(rows) { var m = ''; rows.forEach(function (e) { if (e.d && (!m || e.d < m)) m = e.d; }); return m; }
    var ordDay = {}; (DATA.naver || []).forEach(function (e) { if (e.orders > 0 || e.net > 0) ordDay[e.d] = 1; });
    function weekday(d) { var w = new Date(d + 'T00:00:00Z').getUTCDay(); return w > 0 && w < 6; }
    var feeRows = rawDays('naverFee'), cjRows = rawDays('courier');
    function rawDays(ch) { return (RAW[ch] || []).map(function (e) { return { d: e.d }; }); }
    var lines = [['네이버 판매 (sales_)', DATA.naver, true], ['유입 (visit_)', DATA.traffic, true], ['검색어 유입 (query_)', rawDays('naverQuery'), true], ['네이버 정산 (건별 수수료 상세)', feeRows, { lag: 14, want: function (d) { return ordDay[d]; }, since: firstOf(feeRows), note: '주문 있는 날 기준, 최근 14일은 정산 전이라 제외' }], ['택배 송장별 정산 (CJ)', cjRows, { lag: 1, want: weekday, since: firstOf(cjRows), note: '평일 집화일 기준, 첫 기록 전은 안 셈' }], ['주문조회', DATA.orders, true], ['네이버 SA', DATA.ads.sa, true], ['└ 네이버 SA 상세', rawDays('naverAdDetail'), true], ['메타', DATA.ads.meta, true], ['애드부스트', DATA.ads.boost, false], ['쿠팡애즈', DATA.ads.coupang, false], ['└ 쿠팡애즈 상세', rawDays('coupAdDetail'), false], ['쿠팡로켓', DATA.coupang, false]];
    h += '<section class="card flush" aria-label="데이터 상태"><div class="card-h pad"><h2>데이터 상태</h2><span class="hint">빠진 날짜는 ' + dot(stEnd) + '까지 최근 30일 기준 (오늘 치는 아직 받을 수 없어 제외)</span></div><div class="scroll"><table class="tbl"><thead><tr><th scope="col">데이터</th><th scope="col">마지막 날짜</th><th scope="col" class="r">빠진 날짜 (최근 30일)</th></tr></thead><tbody>';
    function mdList(a) { var sh = a.slice(0, 8).map(function (d) { return +d.slice(5, 7) + '/' + +d.slice(8, 10); }).join(', '); return sh + (a.length > 8 ? ' 외 ' + (a.length - 8) + '일' : ''); }
    lines.forEach(function (l) {
      var last = lastOf(l[1]), o = typeof l[2] === 'object' ? l[2] : null, m = l[2] ? (l[1].length || !o ? missing(l[1], 30, o) : null) : null;
      h += '<tr><th scope="row">' + l[0] + (o && o.note ? ' <small class="zero">(' + o.note + ')</small>' : '') + '</th><td class="num">' + (last ? dot(last) + ' <small class="zero">(' + C.dayDiff(last, td) + '일 전)</small>' : '-') + '</td><td class="r num">' + (m === null ? '<span class="zero">' + (o ? '아직 올린 기록 없음' : '집행한 날만 있음') + '</span>' : m.length ? '<b class="warn">' + m.length + '일</b> <small class="zero">' + mdList(m) + '</small>' : '없음') + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<div class="li"><span>주문조회와 판매 파일 대조 불일치</span><b class="num">' + (hl.mismatch === null ? '-' : hl.mismatch ? '<span class="warn">' + hl.mismatch + '일</span>' : '없음') + '</b></div>';
    h += '<div class="li"><span>매핑표에 없는 옵션</span><b class="num">' + (hl.unmapped === null ? '-' : hl.unmapped ? '<span class="warn">' + hl.unmapped + '종</span>' : '없음') + '</b></div>';
    h += '<div class="li"><span>기타마켓 (입력 + 카카오)</span><b class="num">' + (DATA.other.length ? DATA.other.length + '건, 마지막 ' + dot(lastOf(DATA.other)) : '-') + '</b></div>';
    h += '</section>';

    h += rawExportCardHtml();
    // 백업, 그 밖의 관리
    var bkd = backupDay();
    h += '<div class="row"><section class="card grow1" aria-label="백업"><div class="card-h"><h2>백업</h2></div><p class="note">그 순간의 클라우드 전체(프로모션, 가격, 원가표, 매핑표, 웹훅, 상품 이미지 포함)와 기타몰 데이터를 JSON 파일 하나로 받습니다. 파일 올리기나 매핑표를 저장하는 날은 그날 첫 저장 전에 자동으로 받습니다. 백업 파일은 공개 저장소(GitHub)에 올리지 말고 회사 드라이브 한 곳에 모아 두세요.</p><p class="note">이 브라우저에서 마지막 백업: <b>' + (bkd ? dot(bkd) + ' (' + (backupAge() === 0 ? '오늘' : backupAge() + '일 전') + ')' : '기록 없음') + '</b></p><div><button type="button" class="chip" data-act="backup"' + (RS.busy ? ' disabled' : '') + '>' + (RS.busy === '백업 받는 중…' ? '받는 중…' : '지금 백업 받기') + '</button></div></section>';
    h += '<section class="card grow1" aria-label="그 밖의 관리"><div class="card-h"><h2>그 밖의 관리</h2></div><div class="li"><span>원가, 정가, 판매가, 이미지</span><button type="button" class="chip" data-act="view" data-key="itemadmin">상품 관리로</button></div><div class="li"><span>슬랙 웹훅 주소</span><button type="button" class="chip" data-act="view" data-key="slack">슬랙 리포트로</button></div><div class="li"><span>쿠팡 상품번호 매핑</span><span class="zero">새 쿠팡 상품이 생기면 Claude에게 알려 주세요</span></div></section></div>';
    h += restoreCardHtml();
    h += mapCardHtml();
    h += kakaoCardHtml();
    h += logCardHtml();
    return h;
  }
  /* 카카오 선물하기: 저장된 주문 요약 + 카카오 상품번호 → 품목코드 연결 (kakaoMap 'map') */
  var KK = { form: {}, msg: '', err: '', saving: false };
  function kakaoProducts() {
    var by = {}, M = C.kakaoMapOf(RAW);
    DATA.kakao.forEach(function (e) { var o = by[e.pid] || (by[e.pid] = { pid: e.pid, name: e.name, file: '', item: e.item, n: 0, amt: 0 }); o.n++; if (e.ok) o.amt += e.amt; if (e.fileCode) o.file = e.fileCode; if (e.d >= (o.last || '')) { o.last = e.d; o.name = e.name; o.item = e.item; } });
    return Object.keys(by).map(function (k) { var o = by[k]; o.user = M[k] && M[k].src === 'user'; return o; }).sort(function (a, b) { return (a.item ? 1 : 0) - (b.item ? 1 : 0) || b.n - a.n; });
  }
  function kakaoCardHtml() {
    var L = DATA.kakao || [], h = '<section class="card" aria-label="카카오 선물하기"><div class="card-h"><h2>카카오 선물하기</h2>';
    if (!L.length) return h + '<span class="hint">아직 주문 파일이 없어요</span></div><p class="note">카카오톡 선물하기 판매자센터에서 받은 <b>주문 내역 엑셀</b>을 위의 [파일 올리기]에 올리면 기타마켓 매출로 들어가요. 파일을 처음 올리는 순간부터 구글 시트의 카카오 기록은 읽지 않아요 (두 번 세지 않게).</p></section>';
    var ok = L.filter(function (e) { return e.ok; }), sum = ok.reduce(function (s, e) { return s + e.amt; }, 0), P = kakaoProducts(), miss = P.filter(function (o) { return !o.item; }).length;
    h += '<span class="hint">주문 ' + L.length + '건 (' + dot(L[0].d) + ' ~ ' + dot(L[L.length - 1].d) + '), 매출 반영 ' + ok.length + '건 ' + n0(sum) + '원, 취소/환불 ' + (L.length - ok.length) + '건 제외</span></div>';
    h += '<p class="note">매출 = 정산기준금액(판매자 할인 뺀 값), 날짜 = 주문일. 수수료는 20%로 계산해 두지만 실매출에는 넣지 않아요. 구글 시트의 카카오 기록은 이제 읽지 않아요. 같은 주문번호를 다시 올리면 새 상태로 바뀌니 넉넉한 기간으로 받아 올려도 돼요.</p>';
    h += '<h3 class="plh">카카오 상품 → 품목코드 연결' + (miss ? ' <span class="chtag warn">연결 안 된 상품 ' + miss + '개</span>' : '') + '</h3>';
    h += '<div class="scroll"><table class="tbl wrap"><thead><tr><th scope="col">카카오 상품</th><th scope="col">상품번호</th><th scope="col">파일 품목코드</th><th scope="col">쓰는 품목코드</th><th scope="col" class="r">주문</th><th scope="col" class="r">매출</th></tr></thead><tbody>';
    P.forEach(function (o) {
      var v = KK.form[o.pid] !== undefined ? KK.form[o.pid] : o.item;
      h += '<tr' + (o.item ? '' : ' class="on"') + '><th scope="row">' + esc(o.name) + '</th><td class="num">' + esc(o.pid) + '</td><td>' + (o.file ? '<span class="code num">' + esc(o.file) + '</span>' : '<span class="zero">비어 있음</span>') + '</td>';
      h += '<td><input type="text" data-kk="' + esc(o.pid) + '" value="' + esc(v) + '" placeholder="예: SOMD-0016" autocomplete="off" style="width:150px">' + (o.user ? ' <small class="zero">직접 고침</small>' : '') + '</td><td class="r num">' + o.n + '</td><td class="r num">' + n0(o.amt) + '</td></tr>';
    });
    h += '</tbody></table></div><p class="note">파일 품목코드가 비어 있거나 틀리면 오른쪽 칸에 고쳐 넣고 [연결 저장]을 눌러요. 비우고 저장하면 파일 품목코드로 돌아가요. KK:로 시작하는 코드는 ERP 코드가 없는 카카오 단독 묶음이에요.</p>';
    if (KK.err) h += '<p class="note"><b class="warn">' + esc(KK.err) + '</b></p>'; else if (KK.msg) h += '<p class="note"><b>' + esc(KK.msg) + '</b></p>';
    return h + '<div class="plan-f"><span></span><button type="button" class="btn" data-act="kksave"' + (KK.saving ? ' disabled' : '') + '>' + (KK.saving ? '저장 중…' : '연결 저장') + '</button></div></section>';
  }
  function kakaoSave() {
    if (KK.saving) return;
    var P = kakaoProducts(), M = C.kakaoMapOf(RAW), cur = {}, ch = 0;
    (RAW.kakaoMap || []).forEach(function (e) { if (e && e.pid) cur[e.pid] = e; });
    P.forEach(function (o) {
      if (KK.form[o.pid] === undefined) return;
      var v = String(KK.form[o.pid]).trim().toUpperCase(), base = o.file || (C.KAKAO_MAP[o.pid] || '');
      if (v === o.item) return;
      if (!v || v === base) { if (cur[o.pid]) { cur[o.pid] = { d: 'map', pid: o.pid, code: '', name: o.name }; ch++; } return; }
      cur[o.pid] = { d: 'map', pid: o.pid, code: v, name: o.name }; ch++;
    });
    if (!ch) { KK.msg = '바뀐 연결이 없어요.'; KK.err = ''; render(); return; }
    var data = Object.keys(cur).map(function (k) { return cur[k]; });
    KK.saving = true; KK.err = ''; render();
    root.TTData.saveRows([{ channel: 'kakaoMap', date: 'map', data: data }]).then(function () {
      RAW.kakaoMap = data; DATA = C.normalize(RAW); PCACHE = { key: '', M: null }; ICACHE = { key: '', X: null }; IORDER = { key: '', list: null }; KK.form = {}; KK.msg = ch + '개 연결을 저장했어요. 모든 화면에 바로 적용돼요.';
    }, function (e) { KK.err = '저장하지 못했어요: ' + (e && e.message); }).then(function () { KK.saving = false; render(); });
  }
  // 업데이트 개선 로그 (v6/changelog.js). 기본 10줄, [전체 보기]로 모두
  function logCardHtml() {
    var L = root.TTLog ? root.TTLog.LOG : [], all = S.logAll || EXPORT_ALL, rows = all ? L : L.slice(0, 10), h;
    h = '<section class="card flush" aria-label="업데이트 개선 로그"><div class="card-h pad"><h2>업데이트 개선 로그</h2><span class="hint">지금 버전 v' + esc(root.TTLog ? root.TTLog.current : '-') + ', 전체 ' + L.length + '번</span>';
    if (L.length > 10) h += '<button type="button" class="chip" data-act="logall" aria-expanded="' + !!all + '">' + (all ? '최근 10개만' : '전체 보기') + '</button>';
    h += '</div><div class="scroll"><table class="tbl wrap"><thead><tr><th scope="col">버전</th><th scope="col">반영일</th><th scope="col">개선 내용</th></tr></thead><tbody>';
    rows.forEach(function (e, i) { h += '<tr><th scope="row" class="num">v' + esc(e.v) + (i === 0 ? ' <span class="chtag on">지금</span>' : '') + '</th><td class="num">' + dot(e.d) + '</td><td>' + esc(e.note) + '</td></tr>'; });
    return h + '</tbody></table></div></section>';
  }

  /* ───────── 프로모션 ─────────
   * 프로모션(기획전 등)을 등록해 두면 기간 매출, 평소 대비 증분, 비용, ROI를 계산한다. 계산 규칙은 calc.js promoCalc.
   * 저장: channel=promo, date=프로모션 id 한 줄. 지우기는 del 표시만 한다(줄을 없애지 않음).
   */
  var PR = { form: null, open: '', msg: '', saving: false, q: '', delAsk: false, delRow: '', cache: {} };
  var PKINDS = ['기획전', '기간 할인', '쿠폰', '사은품/증정', '라이브', '체험단', '기타'];
  var PCH = [['naver', '네이버'], ['coupang', '쿠팡'], ['other', '기타몰'], ['all', '전체 채널']];
  var PBASE = [['prev', '바로 앞 같은 길이'], ['lastYear', '작년 같은 기간'], ['custom', '직접 지정'], ['none', '비교하지 않음']];
  var PADMODE = [['full', '기간 광고비 전부'], ['extra', '평소보다 더 쓴 만큼만'], ['none', '넣지 않음']];
  function pName(list, key) { var f = list.filter(function (x) { return x[0] === key; })[0]; return f ? f[1] : list[0][1]; }
  function promoGet(id) { return DATA.promos.filter(function (p) { return p.id === id; })[0] || null; }
  function promoKey(p) { return p.id + '|' + (p.updated || '') + '|' + DATA.last + '|' + (DATA.costVer ? DATA.costVer.ver : ''); }
  function promoRes(p) { var k = promoKey(p); return PR.cache[k] || (PR.cache[k] = C.promoCalc(DATA, p)); }
  function pItemLabel(code) { return (C.isNoErp(code) ? '코드 없음' : code) + ' ' + itemName(itemModel(S.from, S.to), code); }
  function signed(v) { return (v > 0 ? '+' : '') + n0(v); }
  function roiText(v) { return v === null || v === undefined ? '-' : (v > 0 ? '+' : '') + n0(v * 100) + '%'; }
  function promoBlank() {
    var last = DATA.promos.filter(function (p) { return p.fee !== undefined && p.fee !== '' && p.ch !== 'coupang' && p.ch !== 'other'; })[0]; // 수수료율은 지난번 값을 먼저 채워 둔다
    return { id: '', name: '', kind: PKINDS[0], from: '', to: '', ch: 'naver', items: [], fee: last ? String(last.fee) : '', base: 'prev', baseFrom: '', ad: 'full', adExtra: '', coupon: '', gift: '', etc: '', memo: '' };
  }
  function promoToForm(p) {
    var c = p.costs || {};
    function t(v) { return v ? String(v) : ''; }
    return { id: p.id, name: p.name || '', kind: p.kind || PKINDS[0], from: p.from, to: p.to, ch: p.ch || 'all', items: (p.items || []).slice(), fee: p.fee === undefined ? '' : String(p.fee), base: p.base || 'prev', baseFrom: p.baseFrom || '', ad: p.ad || 'full', adExtra: t(c.adExtra), coupon: t(c.coupon), gift: t(c.gift), etc: t(c.etc), memo: p.memo || '' };
  }
  function promoSuggest() {
    var q = PR.q.trim().toLowerCase(); if (!q || !PR.form) return '';
    var words = q.split(/\s+/), have = {}; PR.form.items.forEach(function (c) { have[c] = 1; });
    var hits = itemOrder().filter(function (c) { if (have[c]) return false; var t = pItemLabel(c).toLowerCase(); return words.every(function (w) { return t.indexOf(w) >= 0; }); }).slice(0, 8);
    if (!hits.length) return '<div class="aisug-none">검색 결과가 없습니다</div>';
    return hits.map(function (c, i) { return '<button type="button" role="option" class="aisug-i' + (i === 0 ? ' first' : '') + '" data-act="ppick" data-key="' + esc(c) + '"><span>' + esc(pItemLabel(c)) + '</span><small>추가</small></button>'; }).join('');
  }
  function promoFormHtml() {
    var f = PR.form, h = '';
    function txt(label, field, ph, cls, hint) { return '<label' + (cls ? ' class="' + cls + '"' : '') + '><span>' + label + '</span><input type="text" data-pf="' + field + '" value="' + esc(f[field]) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + ' autocomplete="off">' + (hint ? '<small>' + hint + '</small>' : '') + '</label>'; }
    function won1(label, field, hint) { return '<label><span>' + label + '</span><input type="text" inputmode="numeric" data-pf="' + field + '" value="' + esc(f[field]) + '" placeholder="0" autocomplete="off">' + (hint ? '<small>' + hint + '</small>' : '') + '</label>'; }
    function date(label, field) { return '<label><span>' + label + '</span><input type="date" data-pf="' + field + '" value="' + esc(f[field]) + '"></label>'; }
    function sel(label, field, opts, hint) { return '<label><span>' + label + '</span><select data-pf="' + field + '">' + opts.map(function (o) { var v = Array.isArray(o) ? o[0] : o, n = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(v) + '"' + (f[field] === v ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>' + (hint ? '<small>' + hint + '</small>' : '') + '</label>'; }
    h += '<section class="card" aria-label="프로모션 등록"><div class="card-h"><h2>' + (f.id ? '프로모션 수정' : '프로모션 등록') + '</h2><span class="hint">기간이 미래여도 미리 등록할 수 있습니다</span></div>';
    h += '<div class="pform">' + txt('이름', 'name', '예: 11월 위인 기획전', 'w2') + sel('종류', 'kind', PKINDS) + sel('채널', 'ch', PCH, '어느 채널 매출로 볼지') + date('시작일', 'from') + date('종료일', 'to');
    h += sel('평소 매출 (비교 기준)', 'base', PBASE, '시즌 상품은 작년 같은 기간이 더 맞습니다') + (f.base === 'custom' ? date('비교 기간 시작일', 'baseFrom') : '') + '</div>';
    h += '<div class="pitems"><b>대상 품목</b><div class="pchips">';
    if (!f.items.length) h += '<span class="zero">고르지 않으면 이 채널의 전체 매출로 계산합니다</span>';
    f.items.forEach(function (c) { h += '<span class="pchip">' + esc(pItemLabel(c)) + '<button type="button" data-act="pitemdel" data-key="' + esc(c) + '" aria-label="' + esc(c) + ' 빼기">×</button></span>'; });
    h += '</div><div class="aibox"><input id="pq" type="search" data-act="pq" value="' + esc(PR.q) + '" placeholder="품목코드나 품목명으로 검색해서 추가 (예: 위인, SOMD-0018)" autocomplete="off" aria-controls="psug"><div id="psug" class="aisug" role="listbox"' + (PR.q.trim() ? '' : ' hidden') + '>' + promoSuggest() + '</div></div></div>';
    h += '<div class="pform">' + sel('광고비 (자동으로 가져옴)', 'ad', PADMODE, '대상 품목의 네이버 SA, 쿠팡애즈 광고비') + won1('그 밖의 광고비 (원)', 'adExtra', '메타, 인플루언서처럼 품목에 연결 안 되는 광고');
    h += won1('쿠폰/할인 부담액 (원)', 'coupon', '판매가를 낮춘 할인은 넣지 않습니다 (매출에 이미 반영)') + won1('사은품/증정 (원)', 'gift') + won1('기타 비용 (원)', 'etc', '참가비, 제작비 등');
    h += (f.ch === 'coupang' || f.ch === 'other' ? '' : txt('네이버 수수료율 (%)', 'fee', '예: 5.5', '', '이 프로모션 때의 수수료율. 저장해 두면 나중에 바뀌어도 이 값으로 계산')) + txt('메모', 'memo', '', 'w2') + '</div>';
    h += '<p class="note" id="pmsg"' + (PR.msg ? '' : ' hidden') + '><b class="warn">' + esc(PR.msg) + '</b></p>';
    h += '<div class="plan-f"><span></span>';
    if (f.id) h += PR.delAsk ? '<button type="button" class="chip" data-act="pdel"' + (PR.saving ? ' disabled' : '') + '>정말 삭제</button>' : '<button type="button" class="chip" data-act="pdelask">삭제</button>';
    h += '<button type="button" class="chip" data-act="pcancel">취소</button><button type="button" class="btn" data-act="psave"' + (PR.saving ? ' disabled' : '') + '>' + (PR.saving ? '저장 중…' : '저장') + '</button></div></section>';
    return h;
  }
  function promoWrite(rec, okMsg) {
    PR.saving = true; PR.msg = ''; render();
    root.TTData.saveRows([{ channel: 'promo', date: rec.id, data: [rec] }]).then(function () {
      RAW.promo = (RAW.promo || []).filter(function (p) { return p && p.id !== rec.id; }); RAW.promo.push(rec);
      DATA.promos = C.promoList(RAW.promo); PR.form = null; PR.q = ''; PR.delAsk = false; PR.open = rec.del ? '' : rec.id; PR.msg = okMsg; S.ppage = 0;
    }).catch(function (e) { PR.msg = '저장하지 못했습니다. ' + (e && e.message); })
      .then(function () { PR.saving = false; render(); });
  }
  function promoSave() {
    var f = PR.form; if (!f || PR.saving) return;
    var name = f.name.trim(), fee = f.fee.trim() === '' ? 0 : C.num(f.fee);
    function bad(m) { PR.msg = m; render(); }
    if (!name) return bad('이름을 적어 주세요.');
    if (!f.from || !f.to) return bad('시작일과 종료일을 골라 주세요.');
    if (f.from > f.to) return bad('종료일이 시작일보다 빠릅니다.');
    if (f.base === 'custom' && !f.baseFrom) return bad('비교 기간 시작일을 골라 주세요.');
    if (f.base === 'custom' && f.baseFrom <= f.to && C.addDays(f.baseFrom, C.dayDiff(f.from, f.to)) >= f.from) return bad('비교 기간이 프로모션 기간과 겹칩니다.');
    if (!(fee >= 0 && fee < 100)) return bad('수수료율은 0 이상 100 미만의 숫자(%)로 적어 주세요.');
    var costs = {}, neg = false;
    ['adExtra', 'coupon', 'gift', 'etc'].forEach(function (k) { var v = C.num(f[k]); if (v < 0 || (f[k].trim() && isNaN(parseFloat(f[k].replace(/,/g, ''))))) neg = true; costs[k] = v || 0; });
    if (neg) return bad('비용은 0 이상의 숫자로 적어 주세요.');
    var naverSide = f.ch !== 'coupang' && f.ch !== 'other';
    promoWrite({ d: f.id || 'p' + Date.now().toString(36), id: f.id || 'p' + Date.now().toString(36), name: name, kind: f.kind, from: f.from, to: f.to, ch: f.ch, items: f.items.slice(), fee: naverSide ? fee : 0, base: f.base, baseFrom: f.base === 'custom' ? f.baseFrom : '', ad: f.ad, costs: costs, memo: f.memo.trim(), updated: new Date().toISOString() }, '저장했습니다.');
  }
  function promoDelete(id) {
    var p = promoGet(id || (PR.form && PR.form.id) || ''); if (!p || PR.saving) return;
    PR.delRow = '';
    var rec = {}; Object.keys(p).forEach(function (k) { rec[k] = p[k]; }); rec.del = 1; rec.updated = new Date().toISOString();
    promoWrite(rec, '삭제했습니다.');
  }
  /* ───────── 광고 계획 세우기 (프로모션 메뉴 안) ─────────
   * 작년(기준 기간) 실적을 근거로 "목표 → 필요한 예산" 또는 "하루 예산 → 예상 판매"를 계산한다. 규칙은 calc.js adPlanRef, adPlanCalc.
   * 저장하지 않는 계산기이고, [이 계획으로 프로모션 등록]을 누르면 프로모션 등록 칸에 옮겨 적는다.
   */
  var PL = { open: false, item: '', md: 'coupang', from: '', to: '', rfrom: '', rto: '', refAuto: true, mode: 'goal', basis: 'growth', val: '10', budget: '', q: '', cache: {} };
  var PLMD = [['coupang', '쿠팡애즈'], ['sa', '네이버 SA'], ['all', '네이버 SA + 쿠팡애즈']];
  var PLBASIS = [['growth', '작년 대비 성장률 (%)'], ['ad', '광고 판매 수량'], ['total', '전체 판매 수량']];
  function planRefAuto() { if (!PL.from || !PL.to || PL.from > PL.to) return; var r = C.lastYear(PL.from, PL.to); PL.rfrom = r.from; PL.rto = r.to; }
  function planInit() { if (PL.from) return; PL.from = today(); PL.to = C.addDays(PL.from, 27); planRefAuto(); }
  function planOk() { return PL.item && PL.from && PL.to && PL.from <= PL.to && PL.rfrom && PL.rto && PL.rfrom <= PL.rto; }
  function planRef() { var k = [PL.item, PL.md, PL.rfrom, PL.rto, DATA.last].join('|'); return PL.cache[k] || (PL.cache[k] = C.adPlanRef(DATA, PL.item, PL.md, PL.rfrom, PL.rto)); }
  function planSuggest() {
    var q = PL.q.trim().toLowerCase(); if (!q) return '';
    var words = q.split(/\s+/), hits = itemOrder().filter(function (c) { var t = pItemLabel(c).toLowerCase(); return words.every(function (w) { return t.indexOf(w) >= 0; }); }).slice(0, 8);
    if (!hits.length) return '<div class="aisug-none">검색 결과가 없습니다</div>';
    return hits.map(function (c, i) { return '<button type="button" role="option" class="aisug-i' + (i === 0 ? ' first' : '') + '" data-act="plpick" data-key="' + esc(c) + '"><span>' + esc(pItemLabel(c)) + '</span><small>선택</small></button>'; }).join('');
  }
  function planOutHtml() {
    if (!PL.item) return '<p class="note">품목을 검색해서 골라 주세요.</p>';
    if (!planOk()) return '<p class="note"><b class="warn">계획 기간과 기준 기간의 시작일, 종료일을 확인해 주세요.</b></p>';
    var R = planRef(), u = PL.md === 'sa' ? '건' : '개', chName = PL.md === 'coupang' ? '쿠팡로켓' : PL.md === 'sa' ? '네이버 판매' : '전체 판매', h = '';
    var days = C.dayDiff(PL.from, PL.to) + 1;
    h += '<p class="plh"><b>근거: ' + dot(R.from) + ' ~ ' + dot(R.to) + ' (' + R.days + '일) 실적</b></p><section class="strip" aria-label="기준 기간 실적">';
    h += cell('광고비', n0(R.cost), '하루 평균 ' + n0(R.daily) + '원, 광고한 날 ' + R.adDays + '일');
    h += cell('광고 판매', n0(R.adQty) + u, R.cpa === null ? '광고 판매 없음' : '1' + u + '당 광고비 ' + n0(R.cpa) + '원');
    h += cell('광고매출', n0(R.rev), 'ROAS ' + roasText(R.roas));
    h += cell(chName + ' 수량', n0(R.total) + '개', R.share === null ? '광고 비중 계산 불가' : '광고 비중 ' + pctOf(R.adQty, Math.max(R.total, R.adQty)));
    h += '</section>';
    if (R.to > DATA.last || R.from < DATA.first) h += '<p class="note"><b class="warn">기준 기간이 데이터가 있는 범위(' + dot(DATA.first) + ' ~ ' + dot(DATA.last) + ')를 벗어납니다.</b></p>';
    var P = C.adPlanCalc(R, { mode: PL.mode, basis: PL.basis, val: PL.val, budget: PL.budget, days: days });
    if (!P.ok) return h + '<p class="note"><b class="warn">' + esc(P.why) + '</b>' + (R.cpa === null ? ' 광고 메뉴의 상품 기준 보기에서 이 품목에 광고 기록이 있는 기간을 찾아 기준 기간으로 넣어 주세요.' : '') + '</p>';
    function rng(lo, hi, unit) { return lo === undefined || lo === null ? '범위 계산 불가 (기준 기간이 짧음)' : n0(lo) + ' ~ ' + n0(hi) + unit; }
    var goal = PL.mode !== 'budget';
    h += '<p class="plh"><b>' + (goal ? '계산 결과: 목표를 채우려면' : '계산 결과: 이 예산이면') + '</b> <small>' + dot(PL.from) + ' ~ ' + dot(PL.to) + ' (' + days + '일)</small></p><section class="strip" aria-label="계획 계산 결과">';
    h += cell(goal ? '필요한 총 예산' : '총 예산', n0(P.budget), goal ? '범위 ' + rng(P.budgetLo, P.budgetHi, '원') : '하루 ' + n0(P.daily) + '원 × ' + days + '일');
    h += cell(goal ? '필요한 하루 예산' : '하루 예산', n0(P.daily), P.vsDaily === null ? '' : '작년 하루 평균의 ' + (Math.round(P.vsDaily * 10) / 10) + '배');
    h += cell(goal ? '목표 광고 판매' : '예상 광고 판매', '약 ' + n0(P.adQty) + u, goal ? '작년 ' + n0(R.adQty) + u : '범위 ' + rng(P.adQtyLo, P.adQtyHi, u));
    h += cell((goal ? '목표 ' : '예상 ') + chName, P.total === null ? '-' : '약 ' + n0(P.total) + '개', P.total === null ? '기준 기간 전체 판매 없음' : '광고 비중이 작년과 같다고 가정');
    h += cell('예상 광고매출', P.rev === null ? '-' : n0(P.rev), 'ROAS ' + roasText(R.roas) + ' 유지 가정');
    h += '</section>';
    var notes = ['1' + u + '당 광고비가 기준 기간과 같다는 가정으로 계산한 값입니다. 범위는 기준 기간에서 효율이 가장 좋았던 주와 나빴던 주 기준입니다.'];
    if (P.vsDaily !== null && P.vsDaily > C.opt().planWarn) notes.unshift('⚠️ 하루 예산이 작년의 ' + (Math.round(P.vsDaily * 10) / 10) + '배입니다. 예산을 크게 늘리면 보통 효율이 떨어져서 실제 판매는 계산보다 적게 나옵니다.');
    if (PL.md !== 'sa') notes.push('쿠팡 전체 판매는 입고(발주) 기준이라 소비자 판매와 날짜가 다를 수 있습니다.');
    if (PL.md !== 'coupang') notes.push('네이버 SA는 판매 수량이 아니라 전환 건수로 셉니다.');
    h += '<span class="note tight">' + notes.join(' ') + '</span>';
    h += '<div class="plan-f"><span></span><button type="button" class="btn" data-act="plpromo">이 계획으로 프로모션 등록</button></div>';
    return h;
  }
  function planHtml() {
    planInit();
    var h = '<section class="card" aria-label="광고 계획 세우기"><div class="card-h"><h2>광고 계획 세우기</h2><span class="hint">작년 실적을 근거로 예산과 판매를 계산합니다. 저장되지 않는 계산기입니다</span><button type="button" class="chip" data-act="plopen">닫기</button></div>';
    function date(label, field, hint) { return '<label><span>' + label + '</span><input type="date" data-pl="' + field + '" value="' + esc(PL[field]) + '">' + (hint ? '<small>' + hint + '</small>' : '') + '</label>'; }
    function sel(label, field, opts) { return '<label><span>' + label + '</span><select data-pl="' + field + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (PL[field] === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>'; }
    h += '<div class="pitems"><b>품목</b>' + (PL.item ? '<div class="pchips"><span class="pchip">' + esc(pItemLabel(PL.item)) + '</span></div>' : '') + '<div class="aibox"><input id="plq" type="search" data-act="plq" value="' + esc(PL.q) + '" placeholder="품목코드나 품목명으로 검색 (예: 캐롤, SOCD-0320)" autocomplete="off" aria-controls="plsug"><div id="plsug" class="aisug" role="listbox"' + (PL.q.trim() ? '' : ' hidden') + '>' + planSuggest() + '</div></div></div>';
    h += '<div class="pform">' + sel('광고 매체', 'md', PLMD) + date('계획 시작일', 'from') + date('계획 종료일', 'to') + date('기준 기간 시작일', 'rfrom', PL.refAuto ? '작년 같은 날짜로 자동 설정됨' : '직접 지정함') + date('기준 기간 종료일', 'rto', PL.refAuto ? '' : '<button type="button" class="linkbtn" data-act="plrefauto">작년 같은 날짜로 되돌리기</button>') + '</div>';
    h += '<div class="viewtoggle" role="group" aria-label="계산 방향" style="margin-top:18px"><button type="button" class="chip" data-act="plmode" data-key="goal" aria-pressed="' + (PL.mode !== 'budget') + '">목표 → 필요한 예산</button><button type="button" class="chip" data-act="plmode" data-key="budget" aria-pressed="' + (PL.mode === 'budget') + '">하루 예산 → 예상 판매</button></div>';
    h += '<div class="pform">';
    if (PL.mode === 'budget') h += '<label><span>하루 예산 (원)</span><input type="text" inputmode="numeric" data-pl="budget" value="' + esc(PL.budget) + '" placeholder="예: 10000" autocomplete="off"></label>';
    else h += sel('목표 기준', 'basis', PLBASIS) + '<label><span>' + (PL.basis === 'growth' ? '성장률 (%)' : '목표 수량') + '</span><input type="text" inputmode="numeric" data-pl="val" value="' + esc(PL.val) + '" placeholder="' + (PL.basis === 'growth' ? '예: 10' : '예: 100') + '" autocomplete="off"><small>' + (PL.basis === 'growth' ? '0이면 작년과 같은 수준, 10이면 작년보다 10% 더' : PL.basis === 'total' ? '광고 없이 팔리는 몫까지 포함한 수량' : '광고를 보고 팔리는 수량') + '</small></label>';
    h += '</div><div id="plout">' + planOutHtml() + '</div></section>';
    return h;
  }
  function planToPromo() {
    if (!planOk()) return;
    var R = planRef(), days = C.dayDiff(PL.from, PL.to) + 1, P = C.adPlanCalc(R, { mode: PL.mode, basis: PL.basis, val: PL.val, budget: PL.budget, days: days }); if (!P.ok) return;
    var f = promoBlank(), u = PL.md === 'sa' ? '건' : '개';
    f.name = itemName(itemModel(S.from, S.to), PL.item) + ' 광고 계획'; f.kind = '기타'; f.from = PL.from; f.to = PL.to; f.ch = PL.md === 'sa' ? 'naver' : PL.md === 'coupang' ? 'coupang' : 'all'; f.items = [PL.item]; f.base = 'lastYear';
    f.memo = '계획: 하루 예산 ' + n0(P.daily) + '원 × ' + days + '일 = ' + n0(P.budget) + '원, 광고 판매 약 ' + n0(P.adQty) + u + (P.total !== null ? ', 전체 약 ' + n0(P.total) + '개' : '') + ' (근거 ' + R.from + ' ~ ' + R.to + ', 1' + u + '당 광고비 ' + n0(R.cpa) + '원)';
    PR.form = f; PR.q = ''; PR.msg = ''; PR.delAsk = false; PL.open = false; render(); window.scrollTo(0, 0);
  }
  function promoPeriod(p) { return dot(p.from) + ' ~ ' + dot(p.to) + ' <small class="zero">(' + (C.dayDiff(p.from, p.to) + 1) + '일)</small>'; }
  function promoState(R) { return R.state === 'plan' ? '<span class="chtag wait">예정</span>' : R.state === 'run' ? '<span class="chtag on">진행 중</span>' : ''; }
  function roiWhy(R) {
    if (R.state === 'plan') return '아직 데이터 없음';
    if (!R.b) return '비교 기준 없음';
    if (!R.costOk) return '원가 미입력';
    if (!(R.cost > 0)) return '비용 0원';
    return '';
  }
  function promoDetailHtml(p) {
    var R = promoRes(p), h = '', X = itemModel(S.from, S.to);
    h += '<section class="card" aria-label="프로모션 요약"><div class="card-h"><h2>' + esc(p.name) + ' ' + promoState(R) + '</h2><span class="hint">' + esc(p.kind || '') + ', ' + pName(PCH, p.ch) + ', ' + dot(p.from) + ' ~ ' + dot(p.to) + '</span><button type="button" class="chip" data-act="pedit" data-key="' + esc(p.id) + '">수정</button></div>';
    if (p.memo) h += '<p class="note">메모: ' + esc(p.memo) + '</p>';
    if (R.state === 'plan') return h + '<p class="note">아직 이 기간의 판매 데이터가 없습니다. 데이터가 올라오면 자동으로 계산됩니다 (지금 데이터 기준일 ' + dot(DATA.last) + ').</p></section>';
    if (R.state === 'run') h += '<p class="note"><b>진행 중:</b> 데이터가 있는 ' + dot(R.range.to) + '까지 ' + (C.dayDiff(R.range.from, R.range.to) + 1) + '일치로 계산했고, 비교 기간도 같은 길이로 맞췄습니다. 직접 입력한 비용은 전체 금액이라 끝나기 전에는 ROI가 낮게 보입니다.</p>';
    h += '</section>';
    var why = roiWhy(R), cur = R.cur, b = R.b;
    h += '<section class="strip" aria-label="프로모션 성과">';
    h += cell('판매 수량', n0(cur.qty) + '개', b ? '평소 ' + n0(b.qty) + '개' : '');
    h += cell('매출', n0(cur.rev), 'ROAS ' + roasText(R.roas));
    h += cell('증분 매출', R.incRev === null ? '-' : signed(R.incRev), b ? '평소 ' + n0(b.rev) + '원 (' + dot(R.base.from).slice(2) + ' ~ ' + dot(R.base.to).slice(2) + ')' : '비교 기준 없음');
    h += cell('프로모션 비용', n0(R.cost), '광고 ' + n0(R.adCost) + ' + 직접 입력 ' + n0(R.manualSum));
    h += cell('증분 이익', R.incProfit === null ? '-' : signed(R.incProfit), R.incProfit === null ? (why || '') : '증분 매출 - 원가' + (R.rate ? ' - 수수료' : '') + ' - 비용');
    h += cell('ROI', roiText(R.roi), why || '증분 이익 ÷ 비용');
    h += '</section>';
    var notes = [];
    if (R.baseShort) notes.push('⚠️ 비교 기간(' + dot(R.base.from) + ' ~ ' + dot(R.base.to) + ')이 데이터 시작일 ' + dot(DATA.first) + '보다 앞이라 평소 매출이 실제보다 작게 잡혔을 수 있습니다.');
    if (!R.costOk) { var nc = {}; cur.noCostCodes.concat(b ? b.noCostCodes : []).forEach(function (c) { nc[c] = 1; }); var ncl = Object.keys(nc); notes.push('원가가 없어 ROI를 계산하지 않았습니다' + (ncl.length ? ': ' + ncl.slice(0, 8).join(', ') + (ncl.length > 8 ? ' 외 ' + (ncl.length - 8) + '개' : '') : '') + ((cur.unknown || (b && b.unknown)) ? (ncl.length ? ', ' : ': ') + '품목 미지정 매출 ' + n0(cur.unknown) + '원' : '') + '. 원가표를 올리면 자동으로 계산됩니다.'); }
    if (cur.est) notes.push('네이버 매출은 판매 페이지 순매출을 품목 수량 비율로 나눈 값(약)입니다.');
    notes.push('증분은 "프로모션이 없었다면 평소만큼 팔렸을 것"이라는 가정의 추정값입니다. 쿠팡은 입고(발주) 기준이라 소비자 판매와 날짜가 다를 수 있습니다.');
    h += '<span class="note tight">' + notes.join(' ') + '</span>';

    // 차트: 프로모션 기간(색칠) + 앞뒤, 평소 하루 평균(점선)
    var len = C.dayDiff(R.range.from, R.range.to) + 1, pad = Math.min(14, len), wf = C.addDays(R.range.from, -pad), wt = C.addDays(p.to, pad);
    if (wf < DATA.first) wf = DATA.first; if (wt > DATA.last) wt = DATA.last;
    var days = C.dayDiff(wf, wt) + 1;
    h += '<section class="card" aria-label="프로모션 추이"><div class="card-h"><h2>날짜별 매출</h2><span class="legend"><span class="lg-line"></span>대상 매출</span>' + (b ? '<span class="legend"><span class="lg-dash"></span>평소 하루 평균</span>' : '') + '<span class="legend"><span class="lg-bar"></span>광고비</span></div>';
    if (days > 120) h += '<p class="note">기간이 120일을 넘어 차트는 생략했습니다.</p>';
    else if (days < 2) h += '<p class="note">데이터가 하루뿐이라 차트는 생략했습니다.</p>';
    else {
      var dk = 'd|' + promoKey(p) + '|' + wf + '|' + wt, rows = PR.cache[dk] || (PR.cache[dk] = C.promoDaily(DATA, p, wf, wt));
      var ser = rows.map(function (o) { return { key: o.d, label: o.d.slice(5, 7) + '.' + o.d.slice(8, 10), sales: o.rev, ad: o.ad }; }), a = -1, z = -1;
      ser.forEach(function (o, i) { if (o.key >= R.range.from && o.key <= R.range.to) { if (a < 0) a = i; z = i; } });
      var avg = b ? b.rev / len : 0, prev = b ? ser.map(function () { return { label: '평소 하루 평균', sales: avg }; }) : null;
      h += chartSvg(ser, prev, a < 0 ? null : { a: a, b: z }, { line: '대상 매출', bar: '광고비' });
      h += '<span class="note">색칠한 구간이 프로모션 기간입니다. 앞뒤 ' + pad + '일을 함께 보여줍니다.</span>';
    }
    h += '</section>';

    // 품목별
    var codes = Object.keys(cur.rows); if (b) Object.keys(b.rows).forEach(function (c) { if (!cur.rows[c]) codes.push(c); });
    codes.sort(function (x, y) { return ((cur.rows[y] || {}).rev || 0) - ((cur.rows[x] || {}).rev || 0) || (x < y ? -1 : 1); });
    var pg = pageOf(codes, 10, 'ppage');
    h += '<div class="row"><section class="card flush grow2" aria-label="품목별 성과"><div class="card-h pad"><h2>품목별</h2><span class="hint">' + (p.items && p.items.length ? '대상 품목 ' + p.items.length + '개' : '대상 품목을 고르지 않아 채널 전체') + '</span></div><div class="scroll"><table class="tbl wrap items"><thead><tr><th scope="col">품목코드</th><th scope="col">품목명</th><th scope="col" class="r">수량</th><th scope="col" class="r">매출</th>' + (b ? '<th scope="col" class="r">평소 매출</th><th scope="col" class="r">증분</th>' : '') + '<th scope="col" class="r">원가 <small>VAT 포함</small></th><th scope="col" class="r">매출 - 원가</th></tr></thead><tbody>';
    function z0() { return { qty: 0, rev: 0, cost: 0, noCost: 0 }; }
    pg.rows.forEach(function (c) {
      var o = cur.rows[c] || z0(), bo = b ? (b.rows[c] || z0()) : null, okc = o.noCost === 0 && c !== C.NONE;
      h += '<tr><th scope="row">' + codeLabel(c) + '</th><td>' + esc(c === C.NONE ? '품목 미지정' : itemName(X, c)) + '</td><td class="r num">' + n0(o.qty) + '</td><td class="r num b">' + n0(o.rev) + '</td>' + (b ? '<td class="r num">' + n0(bo.rev) + '</td><td class="r num">' + signed(o.rev - bo.rev) + '</td>' : '') + '<td class="r num">' + (okc ? n0(o.cost) : miss('미입력')) + '</td><td class="r num">' + (okc ? n0(o.rev - o.cost) : '-') + '</td></tr>';
    });
    if (!codes.length) h += '<tr><td colspan="8" class="none">이 기간에 판매가 없습니다.</td></tr>';
    h += '<tr class="sum"><th scope="row">합계</th><td></td><td class="r num">' + n0(cur.qty) + '</td><td class="r num b">' + n0(cur.rev) + '</td>' + (b ? '<td class="r num">' + n0(b.rev) + '</td><td class="r num">' + signed(R.incRev) + '</td>' : '') + '<td class="r num">' + (cur.noCost === 0 ? n0(cur.cost) : miss('일부 미입력')) + '</td><td class="r num">' + (cur.noCost === 0 ? n0(cur.rev - cur.cost) : '-') + '</td></tr>';
    h += '</tbody></table>' + pagerHtml(pg, true) + '</div></section>';

    // 비용 내역
    h += '<section class="card flush grow1" aria-label="비용 내역"><div class="card-h pad"><h2>비용 내역</h2><span class="hint">광고비: ' + pName(PADMODE, R.adMode) + '</span></div>';
    function li(n, v, sub) { return '<div class="li"><span>' + n + (sub ? ' <small>' + sub + '</small>' : '') + '</span><b class="num">' + v + '</b></div>'; }
    if (R.adMode !== 'none') {
      R.adCur.lines.slice(0, 6).forEach(function (l) { h += li(esc(l.name), n0(l.cost)); });
      if (R.adCur.lines.length > 6) h += li('그 밖의 광고 ' + (R.adCur.lines.length - 6) + '개', n0(R.adCur.lines.slice(6).reduce(function (t, l) { return t + l.cost; }, 0)));
      if (!R.adCur.lines.length) h += li('자동으로 잡힌 광고비', '0', p.ch === 'other' ? '기타몰은 광고 데이터 없음' : '이 기간 대상 품목 광고 없음');
      if (R.adMode === 'extra' && R.adBase) h += li('평소 광고비 (뺌)', '-' + n0(Math.min(R.adBase.cost, R.adCur.cost)), '비교 기간 ' + n0(R.adBase.cost) + '원');
    }
    [['adExtra', '그 밖의 광고비'], ['coupon', '쿠폰/할인 부담액'], ['gift', '사은품/증정'], ['etc', '기타 비용']].forEach(function (k) { if (R.manual[k[0]]) h += li(k[1], n0(R.manual[k[0]]), '직접 입력'); });
    h += '<div class="li sumli"><span>프로모션 비용 합계</span><b class="num">' + n0(R.cost) + '</b></div>';
    if (R.rate) h += '<div class="ref" style="margin:12px 18px 16px"><b>네이버 수수료 ' + (R.rate * 100).toFixed(2).replace(/\.?0+$/, '') + '% (비용이 아니라 이익에서 뺌)</b><span>기간 네이버 매출 ' + n0(cur.naverRev) + '원의 수수료 약 ' + n0(R.fee) + '원' + (R.incFee !== null ? ', 증분 몫 ' + signed(R.incFee) + '원' : '') + '</span></div>';
    else if (p.ch !== 'coupang' && p.ch !== 'other') h += '<p class="note pad">네이버 수수료율이 0%로 저장돼 있습니다. 수정에서 넣으면 이익 계산에 반영됩니다.</p>';
    h += '</section></div>';
    return h;
  }
  /* ───────── 수익분석 (영업이익) ─────────
   * 질문 하나: 내 마케팅 활동(광고비)이 결국 영업이익을 내고 있나. 계산 규칙은 calc.js profit() 주석
   * 손익표(채널 × 매출 → 원가 → 매출총이익 → 광고비 → 영업이익), 추이, 품목별 기여, 수수료/배송비 가정
   */
  function pfMoney(v) { return v === null || v === undefined ? '-' : '<span class="' + (v < 0 ? 'down' : '') + '">' + n0(v) + '</span>'; }
  function pfPct(v) { return v === null || v === undefined ? '-' : (v * 100).toFixed(1) + '%'; }
  function pfRoi(v) { return v === null || v === undefined ? '-' : Math.round(v * 100).toLocaleString('ko-KR') + '%'; }
  // 플랫폼별 영업이익 기여: 도넛(흑자 채널의 영업이익 비중) + 채널별 매출 구조 막대(원가, 광고비, 수수료/배송비용, 영업이익)
  // 플랫폼 색 (예영 지정 2026-12-16): 네이버 연두, 쿠팡 파랑, 카카오 노랑, 기타 주황
  var PF_CH = [['naver', '네이버', '#6CC04A'], ['coupang', '쿠팡로켓', '#2D6BE4'], ['kakao', '카카오', '#F5C518'], ['other', '기타몰', '#F2862E']];
  function pfContribHtml(P) {
    var A = P.asm, useAdj = true, val = function (o) { return o.op; };
    var list = PF_CH.map(function (c) { var o = P.ch[c[0]]; return { k: c[0], name: c[1], color: c[2], o: o, v: val(o), extra: o.fee + o.logi - o.shipIn }; });
    var pos = list.filter(function (x) { return x.v > 0; }), posSum = pos.reduce(function (a, x) { return a + x.v; }, 0), tot = list.reduce(function (a, x) { return a + x.v; }, 0);
    var best = list.slice().sort(function (a, b) { return b.v - a.v; })[0];
    var R = 54, CIR = 2 * Math.PI * R, off = 0;
    var h = '<section class="card" aria-label="플랫폼별 영업이익 기여"><div class="card-h"><h2>플랫폼별 영업이익 기여</h2><span class="hint">VAT 제외, ' + '영업이익 기준' + '</span></div>';
    if (best && best.v > 0) h += '<p class="note">기여 1위 <b>' + best.name + '</b>: 영업이익 ' + n0(best.v) + '원, 흑자 합계의 ' + Math.round(best.v / posSum * 100) + '%</p>';
    h += '<div class="pfc">';
    // 도넛
    h += '<svg class="donut" viewBox="0 0 140 140" role="img" aria-label="플랫폼별 영업이익 비중 도넛"><circle cx="70" cy="70" r="' + R + '" fill="none" stroke="#EEF0F5" stroke-width="18"/>';
    if (posSum > 0) pos.forEach(function (x) {
      var len = x.v / posSum * CIR;
      h += '<circle cx="70" cy="70" r="' + R + '" fill="none" stroke="' + x.color + '" stroke-width="18" stroke-dasharray="' + len.toFixed(2) + ' ' + (CIR - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 70 70)"><title>' + esc(x.name) + ' ' + n0(x.v) + '원 (' + Math.round(x.v / posSum * 100) + '%)</title></circle>';
      off += len;
    });
    h += '<text x="70" y="66" text-anchor="middle" class="donut-l">영업이익 합계</text><text x="70" y="86" text-anchor="middle" class="donut-v"' + (tot < 0 ? ' style="fill:var(--down)"' : '') + '>' + shortWon(tot) + '</text></svg>';
    // 채널별 매출 구조
    h += '<div class="pfbars">';
    list.forEach(function (x) {
      var o = x.o, rev = o.rev, used = o.cost + o.ad + x.extra, base = Math.max(rev, used) || 1;
      function seg(v, cls, label) { return v > 0 ? '<span class="pseg ' + cls + '" style="width:' + (v / base * 100).toFixed(2) + '%' + (cls === 'pop' ? ';background:' + x.color : '') + '" title="' + esc(label + ' ' + n0(v) + '원 (매출의 ' + pfPct(rev > 0 ? v / rev : null) + ')') + '"></span>' : ''; }
      var roiCh = o.ad > 0 ? x.v / o.ad : null;
      h += '<div class="pfrow"><div class="pfl"><b><span class="sw" style="background:' + x.color + '"></span>' + x.name + '</b><small>매출 ' + n0(rev) + '원</small></div>';
      h += '<div class="pfbar' + (x.v < 0 ? ' loss' : '') + '">' + seg(o.cost, 'pcost', '원가') + seg(o.ad, 'pad', '광고비') + seg(x.extra, 'pfee', '수수료, 물류비') + seg(x.v, 'pop', '영업이익') + '</div>';
      h += '<div class="pfv num"><b class="' + (x.v < 0 ? 'down' : '') + '">' + n0(x.v) + '</b><small>이익률 ' + pfPct(rev > 0 ? x.v / rev : null) + (roiCh !== null ? ', 광고비 1원당 ' + roiCh.toFixed(2) + '원' : '') + '</small></div></div>';
    });
    h += '<div class="legendrow"><span class="legend"><span class="dotc" style="background:#D5D8DE"></span>원가</span><span class="legend"><span class="dotc" style="background:#7C8494"></span>광고비</span>' + '<span class="legend"><span class="dotc" style="background:#3F4551"></span>수수료, 물류비</span>' + '<span class="legend">채널 색 = 영업이익</span></div>';
    h += '</div></div>';
    var neg = list.filter(function (x) { return x.v < 0; });
    h += '<p class="note">도넛 = 흑자 채널의 영업이익 비중' + (neg.length ? ' (영업손실 채널 ' + neg.map(function (x) { return x.name + ' ' + n0(x.v) + '원'; }).join(', ') + '은 도넛에서 제외, 합계에는 포함)' : '') + '. 막대 = 매출 100% 기준 비용 구조, 막대 끝 채널 색 부분이 영업이익. 영업손실이면 비용 합계 기준 막대, 빨간 테두리</p></section>';
    return h;
  }
  // 영업이익 추이: 채널별로 쌓은 막대 (흑자는 0 위로, 적자는 0 아래로), 검은 가로선 = 그 기간 합계
  function pfChart(T, asm) {
    var mb = isMob(), W = mb ? 330 : 760, H = mb ? 220 : 250, L = mb ? 48 : 56, R = mb ? 10 : 16, Tp = 14, B = 30, pw = W - L - R, ph = H - Tp - B, n = T.length;
    if (!n) return '';
    var mx = 0, mn = 0;
    T.forEach(function (o) {
      var up = 0, dn = 0; PF_CH.forEach(function (c) { var v = o.ch[c[0]]; if (v > 0) up += v; else dn += v; });
      o._up = up; o._dn = dn; o._tot = asm ? o.op2 : o.op;
      if (up > mx) mx = up; if (dn < mn) mn = dn;
    });
    if (mx === mn) mx = mn + 1;
    function y(v) { return Tp + (mx - v) / (mx - mn) * ph; }
    var step = pw / n, bw = Math.max(3, Math.min(34, step * 0.6)), s = '<svg class="chart" role="img" aria-label="채널별 영업이익 추이 막대 차트" viewBox="0 0 ' + W + ' ' + H + '">';
    [mx, (mx + mn) / 2, mn].forEach(function (v) { s += '<text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + shortWon(v) + '</text>'; });
    var every = Math.max(1, Math.ceil(n / (mb ? 5 : 8)));
    T.forEach(function (o, i) {
      var cx = L + step * (i + 0.5), up = 0, dn = 0;
      PF_CH.forEach(function (c) {
        var v = o.ch[c[0]]; if (!v) return;
        var a = v > 0 ? up : dn, b2 = a + v; if (v > 0) up = b2; else dn = b2;
        var top = Math.min(y(a), y(b2)), hgt = Math.abs(y(b2) - y(a));
        s += '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, hgt).toFixed(1) + '" fill="' + c[2] + '"' + (v < 0 ? ' fill-opacity=".45" stroke="var(--down)" stroke-width="1"' : '') + '></rect>';
      });
      s += '<line x1="' + (cx - bw / 2 - 4).toFixed(1) + '" x2="' + (cx + bw / 2 + 4).toFixed(1) + '" y1="' + y(o._tot).toFixed(1) + '" y2="' + y(o._tot).toFixed(1) + '" stroke="var(--text)" stroke-width="2"></line>';
      var lab = o.from === o.to ? mdot(o.from) : mdot(o.from) + '~' + mdot(o.to);
      if (i % every === 0) s += '<text x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(o.key.length === 7 ? o.key.replace('-', '.') : mdot(o.from)) + '</text>';
      var tip = [lab, '영업이익 합계 ' + won(o._tot) + '원'].concat(PF_CH.map(function (c) { return c[1] + ' ' + won(o.ch[c[0]]) + '원'; })).concat(['광고비 ' + won(o.ad) + '원']);
      s += '<rect class="hit" x="' + (L + step * i).toFixed(1) + '" y="' + Tp + '" width="' + step.toFixed(1) + '" height="' + ph + '" data-tip="' + esc(tip.join('|')) + '"></rect>';
    });
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(0) + '" y2="' + y(0) + '" stroke="var(--text)" stroke-width="1" stroke-opacity=".5"></line>';
    return s + '</svg>';
  }
  // 계산 흐름 (얇은 가로 도식): 무엇이 어디에 들어가는지
  function pfFlowHtml(A) {
    function box(t, d, cls) { return '<div class="pfstep' + (cls ? ' ' + cls : '') + '"><b>' + t + '</b><small>' + d + '</small></div>'; }
    function op(t) { return '<span class="pfop">' + t + '</span>'; }
    var h = '<section class="pfflow" aria-label="수익분석 계산 흐름">';
    h += box('매출', '네이버 순매출, 쿠팡 입고 금액(공급가, 반출 차감), 카카오, 기타몰');
    h += op('−') + box('원가', '상품 관리 원가 × 판매 수량, 세트는 구성품 합');
    h += op('=') + box('매출총이익', '', 'mid');
    h += op('−') + '<div class="pfgroup"><span class="pfgl">영업비용</span><div class="pfgin">' + box('광고비', '네이버 SA, 메타, 애드부스트, 쿠팡애즈') + op('+') + box('플랫폼 수수료', (A.actual ? '네이버 정산서 실제' : '네이버 가정 ' + A.naverFee + '%') + ', 카카오 20%, 기타몰 가정 ' + A.otherFee + '%') + op('+') + box('물류비', (A.logiActual ? '택배 송장 실제 운임' + (A.ship > 0 ? ', 그 밖 기간 건당 ' + n0(A.ship) + '원 가정' : '') : A.shipOn ? '택배비 ' + n0(A.ship) + '원 × 주문 건수 (가정)' : '택배 송장, 택배비 미입력, 미반영') + (A.shipOn ? ' − 고객 결제 배송비' : '')) + '</div></div>';
    h += op('=') + box('영업이익', '', 'key');
    h += '<p class="pfnote">전부 VAT 제외 금액. 원가 모르는 판매는 매출, 원가 모두 제외. 인건비, 임대료 등 고정비 미포함</p></section>';
    return h;
  }
  function viewProfit() {
    var cr = cmpRange(), has = !!cr && cr.to >= DATA.first, P = C.profit(DATA, S.from, S.to), Q = has ? C.profit(DATA, cr.from, cr.to) : null;
    var t = P.tot, q = Q ? Q.tot : null, A = P.asm, h = '';
    // 판단 문장
    var verdict;
    if (!(t.rev > 0)) verdict = '원가 확인 매출 없음, 영업이익 계산 불가';
    else if (t.ad > 0 && t.op >= 0) verdict = '광고비 <b>' + n0(t.ad) + '원</b> 집행, 영업이익 <b>' + n0(t.op) + '원</b> (광고비 1원당 영업이익 <b>' + (t.op / t.ad).toFixed(2) + '원</b>)';
    else if (t.rev > 0 && t.op < 0) verdict = '<b class="warn">영업손실 ' + n0(-t.op) + '원</b>: 영업비용(' + n0(t.opex) + '원)이 매출총이익(' + n0(t.gp) + '원) 초과';
    else verdict = '광고비 집행 없음, 영업이익 <b>' + n0(t.op) + '원</b>';
    if (t.rev > 0 && t.ad > 0) verdict += '<br>손익분기 광고비 <b>' + n0(t.breakEvenAd) + '원</b> (수수료, 물류비 차감 후 기준, 초과 시 영업손실)';
    if (A.naverFeeMissing) verdict += '<br><b class="warn">네이버 정산서 없는 구간의 수수료 미반영</b> (정산서 업로드 또는 기준값 설정에 네이버 수수료율 입력)';
    else if (A.feeAssumedShare > 0.005) verdict += '<br>플랫폼 수수료 중 가정값 ' + Math.round(A.feeAssumedShare * 100) + '% (정산서 없는 구간)';
    if (q && q.rev > 0) verdict += '<br>비교 기간 대비 영업이익 <b class="' + (t.op - q.op >= 0 ? 'up' : 'down') + '">' + signed(t.op - q.op) + '원</b>';
    h += '<section class="card" aria-label="수익분석"><div class="card-h"><h2>수익분석</h2><span class="hint">마케팅 활동의 영업이익 기여 판단, <b>VAT 제외 기준</b></span></div><p class="note">' + verdict + '</p>';
    if (P.exclCodes.length || P.unknown > 0) {
      var ex = t.excl;
      h += '<p class="note"><b class="warn">원가 미확인 매출 ' + n0(ex) + '원 이익 계산 제외</b><br>' + (P.exclCodes.length ? '원가 미입력 품목: ' + esc(P.exclCodes.slice(0, 8).join(', ')) + (P.exclCodes.length > 8 ? ' 외 ' + (P.exclCodes.length - 8) + '개' : '') + '<br>' : '') + (P.unknown > 0 ? '품목 미지정 매출 ' + n0(P.unknown) + '원 포함<br>' : '') + '광고비는 전액 차감, 실제보다 보수적인 값. 원가 입력: <button type="button" class="linkbtn" data-act="view" data-key="itemadmin">상품 관리</button></p>';
    }
    h += '</section>';
    h += pfFlowHtml(A);
    // 요약 숫자
    h += '<section class="strip" aria-label="수익 요약">';
    h += cell('매출', n0(t.rev), dsub(t.rev, q ? q.rev : 0, has));
    h += cell('원가', n0(t.cost), '매출의 ' + pfPct(t.rev > 0 ? t.cost / t.rev : null));
    h += cell('매출총이익', pfMoney(t.gp), '마진율 ' + pfPct(t.gpRate));
    h += cell('영업비용', n0(t.opex), '광고비 ' + n0(t.ad) + ', 수수료 ' + n0(t.fee) + (A.shipOn ? ', 물류비 ' + n0(t.logi - t.shipIn) : ''));
    h += cell('영업이익', pfMoney(t.op), '이익률 ' + pfPct(t.opRate) + (has ? ', 이전 ' + n0(q.op) : ''), 1);
    h += cell('광고 ROI', pfRoi(t.roi), '영업이익 ÷ 광고비' + (has && q.roi !== null ? ', 이전 ' + pfRoi(q.roi) : ''));
    h += '</section>';
    h += pfContribHtml(P);
    // 손익표
    var cols = PF_CH;
    function line(label, get, cls, fmt) {
      var r = '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th scope="row">' + label + '</th>';
      cols.forEach(function (c) { r += '<td class="r num">' + (fmt || pfMoney)(get(P.ch[c[0]], c[0])) + '</td>'; });
      r += '<td class="r num b">' + (fmt || pfMoney)(get(t, 'tot')) + '</td>';
      if (has) r += '<td class="r num">' + (fmt || pfMoney)(get(q, 'tot')) + '</td>';
      return r + '</tr>';
    }
    function rate(a, b) { return b > 0 ? a / b : null; }
    h += '<section class="card flush" aria-label="손익표"><div class="card-h pad"><h2>채널별 손익</h2><span class="hint">VAT 제외 기준, 매출 → 원가 → 영업비용 순차 차감</span></div><div class="scroll"><table class="tbl"><thead><tr><th scope="col">항목</th>' + cols.map(function (c) { return '<th scope="col" class="r">' + c[1] + '</th>'; }).join('') + '<th scope="col" class="r">합계</th>' + (has ? '<th scope="col" class="r">비교 기간</th>' : '') + '</tr></thead><tbody>';
    h += line('매출', function (o) { return o.rev; });
    h += line('(-) 원가', function (o) { return o.cost; });
    h += line('매출총이익', function (o) { return o.rev - o.cost; }, 'sum');
    h += line('마진율', function (o) { return rate(o.rev - o.cost, o.rev); }, '', pfPct);
    h += line('(-) 광고비', function (o) { return o.ad; });
    h += line('(-) 플랫폼 수수료' + (A.actual ? ' <small>네이버 정산 실제 ' + Math.round(A.actual.share * 100) + '%</small>' : ' <small>가정</small>'), function (o) { return o.fee; });
    if (A.shipOn) { h += line('(-) 물류비 <small>' + (A.logiActual ? '택배 송장 실제' + (A.ship > 0 ? ' + 가정' : '') : '택배비 가정') + '</small>', function (o) { return o.logi; }); h += line('(+) 고객 결제 배송비', function (o) { return o.shipIn; }); }
    h += line('영업비용 합계', function (o) { return o.opex; }, 'sum');
    h += line('영업이익', function (o) { return o.op; }, 'sum');
    h += line('이익률', function (o) { return rate(o.op, o.rev); }, '', pfPct);
    h += '</tbody></table></div><p class="note pad">네이버 광고비 = SA + 메타 + 애드부스트, 쿠팡로켓 광고비 = 쿠팡애즈 (직매입이라 수수료 없음, 물류비는 쿠팡 입고 택배 송장분). 카카오, 기타몰은 광고비 없음. 매출은 원가 확인 판매분 기준.' + (A.on ? ' 가정 비용은 이익 계산 포함 매출 비율만큼 차감.' : '') + '</p></section>';
    // 추이
    var unit = C.profitUnit(S.from, S.to), T = C.profitTrend(DATA, S.from, S.to, unit);
    h += '<section class="card" aria-label="영업이익 추이"><div class="card-h"><h2>채널별 영업이익 추이</h2><span class="hint">' + UNIT_NAME[unit] + ' 단위, 막대에 마우스를 올리면 상세 표시</span></div>' + pfChart(T, false);
    h += '<div class="legendrow">' + PF_CH.map(function (c) { return '<span class="legend"><span class="dotc" style="background:' + c[2] + '"></span>' + c[1] + '</span>'; }).join('') + '<span class="legend">0 아래 = 영업손실, 검은 가로선 = 합계</span></div>';
    if (unit !== 'month') h += '<p class="note">쿠팡로켓은 입고(발주)일 기준 매출이라 ' + UNIT_NAME[unit] + '별 변동 큼. 판단은 기간 합계 기준.</p>';
    h += '</section>';
    // 품목별
    var rows = tsSort('pf', P.rows, function (o, k) { return k === 'mg' ? rate(o.gp, o.rev) : o[k]; });
    var pg = pageOf(rows, 10, 'pfpage'), X = itemModel(S.from, S.to);
    h += '<section class="card flush" aria-label="품목별 영업이익 기여"><div class="card-h pad"><h2>품목별 영업이익 기여</h2><span class="hint">기본 순서: 품목 이익 큰 순, 제목 클릭 시 정렬</span></div><div class="scroll"><table class="tbl wrap items"><thead><tr><th scope="col">품목코드</th><th scope="col">품목명</th><th scope="col">채널</th>' + tsTh('pf', 'revAll', '매출') + tsTh('pf', 'cost', '원가') + tsTh('pf', 'gp', '매출총이익') + tsTh('pf', 'mg', '마진율') + tsTh('pf', 'ad', '직접 광고비') + tsTh('pf', 'op', '품목 이익') + '</tr></thead><tbody>';
    if (!rows.length) h += '<tr><td colspan="9" class="none">기간 내 판매 품목 없음</td></tr>';
    pg.rows.forEach(function (o) {
      var chs = Object.keys(o.ch).map(function (c) { return CH_NAME[c]; }).join(', ');
      h += '<tr><th scope="row">' + codeLabel(o.code) + '</th><td class="nm">' + esc(itemName(X, o.code)) + '</td><td>' + (chs || '<small class="zero">판매 없음</small>') + '</td><td class="r num">' + n0(o.revAll) + '</td>';
      h += '<td class="r num">' + n0(o.cost) + '</td><td class="r num">' + pfMoney(o.gp) + '</td><td class="r num">' + pfPct(rate(o.gp, o.rev)) + '</td><td class="r num">' + n0(o.ad) + '</td><td class="r num b">' + pfMoney(o.op) + '</td>';
      h += '</tr>';
    });
    h += '<tr class="sum"><th scope="row" colspan="3">공통 비용 <small>(공통 광고비 ' + n0(P.commonAd) + ', 플랫폼 수수료 ' + n0(t.fee) + (A.shipOn ? ', 물류비 ' + n0(t.logi - t.shipIn) : '') + ')</small></th><td colspan="4"></td><td class="r num">' + n0(P.commonAd) + '</td><td class="r num">' + pfMoney(-P.commonCost) + '</td></tr>';
    h += '</tbody></table>' + pagerHtml(pg, true) + '</div><p class="note pad">품목 이익 = 매출총이익 - 직접 광고비. 직접 광고비 = 해당 품목 광고(네이버 SA 소재, 쿠팡애즈) 비용. 공통 광고비(메타, 애드부스트, 품목을 알 수 없는 SA, 쿠팡애즈), 플랫폼 수수료, 물류비는 품목 배분 없음. 품목 이익 합계 - 공통 비용 = 영업이익.</p></section>';
    // 가정
    h += '<section class="card" aria-label="수수료, 배송비 가정"><div class="card-h"><h2>영업비용 반영 기준</h2><button type="button" class="chip" data-act="view" data-key="settings">기준값 설정에서 바꾸기</button></div>';
    var NF = C.feeSpan(DATA);
    h += '<p class="note"><b>네이버 수수료</b>: ' + (NF ? '정산서 실제 금액 (주문일 ' + dot(NF.from) + ' ~ ' + dot(NF.to) + '), 그 밖의 기간은 가정 ' + A.naverFee + '%' + (NF.to < NF.lastOrder ? '<br>' + dot(C.addDays(NF.to, 1)) + ' 이후 주문은 구매확정 전 정산 미완료 구간으로 보고 가정값 적용 (마지막 정산기준일 ' + dot(NF.lastSettle) + ' 14일 전까지만 실제)' : '') : '정산서 없음, 가정 ' + A.naverFee + '% 적용. 데이터 관리에 [정산내역 > 건별 정산내역 > 수수료 상세] 엑셀 업로드 시 실제 금액으로 대체') + '</p>';
    h += '<p class="note"><b>기타몰 수수료</b>: 카카오 선물하기 20% (주문 파일 기준), 그 밖의 몰 가정 ' + A.otherFee + '%</p>';
    h += '<p class="note"><b>물류비</b>: ' + (function () { var CS = C.courierSpan(DATA); return (CS ? '택배 송장 실제 운임 (집화일 ' + dot(CS.from) + ' ~ ' + dot(CS.to) + ', 톰토미 송장만). 고객 배송분은 같은 기간 네이버, 카카오, 기타몰 주문 건수 비율로 나누고, 쿠팡 입고 송장은 쿠팡로켓으로. 그 밖의 기간은 ' + (A.ship > 0 ? '주문 1건당 ' + n0(A.ship) + '원 가정' : '물류비 미반영 (건당 택배비 미입력)') : (A.ship > 0 ? '주문 1건당 택배비 ' + n0(A.ship) + '원(가정) × 주문 건수' : '미반영. 데이터 관리에 택배 송장별 엑셀 업로드 또는 기준값 설정에 건당 택배비 입력')) + (A.shipOn ? '. 고객 결제 배송비(이 기간 네이버 ' + n0(A.shipRev) + '원)는 차감, 그 배송비 수수료는 플랫폼 수수료에 포함' : ''); })() + '<br>무료배송 주문은 고객 결제 배송비가 0원이라 택배비 전액이 회사 부담으로 반영. 쿠팡로켓은 직매입이라 해당 없음</p>';
    h += '<p class="note"><b>VAT 기준</b>: 전부 VAT 제외. 네이버 순매출, 기타몰 매출, 원가, 고객 결제 배송비 ÷ 1.1. 쿠팡로켓 입고 금액은 공급가액(원래 VAT 제외), 반출(회송)은 차감. 광고비는 매체 보고서 금액 그대로(VAT 제외로 봄). 택배 운임은 송장 금액 그대로(VAT 제외로 봄). 수수료는 정산서, 주문 파일 금액 그대로</p><p class="note">영업이익 정의: 매출 - 원가 - 영업비용(광고비, 플랫폼 수수료, 물류비). 인건비, 임대료 등 고정비 제외로 회계상 영업이익과 차이 있음. 택배비는 고객 결제 배송비가 아닌 택배사 지급 비용.</p></section>';
    return h;
  }
  function viewPromo() {
    var h = '', list = DATA.promos;
    h += '<section class="card" aria-label="프로모션"><div class="card-h"><h2>프로모션 성과</h2><span class="hint">기획전, 할인, 쿠폰, 사은품 행사를 등록하면 평소 대비 얼마나 더 팔렸고 얼마가 남았는지 계산합니다</span>' + (PL.open ? '' : '<button type="button" class="chip" data-act="plopen">광고 계획 세우기</button>') + (PR.form ? '' : '<button type="button" class="btn" data-act="pnew">+ 프로모션 등록</button>') + '</div>';
    if (PR.msg && !PR.form) h += '<p class="note"><b>' + esc(PR.msg) + '</b></p>';
    h += '<p class="note">증분 매출 = 프로모션 기간 매출 - 평소 매출(비교 기간). ROAS = 매출 ÷ 비용. ROI = (증분 매출 - 증분 원가 - 네이버 수수료 - 비용) ÷ 비용. 원가를 모르는 품목이 섞이면 ROI는 비워 둡니다.</p></section>';
    if (PR.form) h += promoFormHtml();
    if (PL.open) h += planHtml();
    h += '<section class="card flush" aria-label="프로모션 목록"><div class="card-h pad"><h2>등록한 프로모션</h2><span class="hint">이름을 누르면 아래에 자세히 나옵니다. 오른쪽 [수정], [삭제]로 고치거나 지울 수 있습니다</span></div><div class="scroll"><table class="tbl wrap"><thead><tr><th scope="col">이름</th><th scope="col">종류</th><th scope="col">기간</th><th scope="col">채널</th><th scope="col" class="r">매출</th><th scope="col" class="r">증분 매출</th><th scope="col" class="r">비용</th><th scope="col" class="r">ROAS</th><th scope="col" class="r">ROI</th><th scope="col" class="r">관리</th></tr></thead><tbody>';
    if (!list.length) h += '<tr><td colspan="10" class="none">아직 등록한 프로모션이 없습니다. 위의 [+ 프로모션 등록]으로 시작해 주세요.</td></tr>';
    list.forEach(function (p) {
      var R = promoRes(p), open = PR.open === p.id, plan = R.state === 'plan', why = roiWhy(R);
      h += '<tr' + (open ? ' class="on"' : '') + '><th scope="row"><button type="button" class="exp" data-act="popen" data-key="' + esc(p.id) + '" aria-expanded="' + open + '">' + (open ? '▾ ' : '▸ ') + esc(p.name) + '</button> ' + promoState(R) + '</th><td>' + esc(p.kind || '') + '</td><td class="num">' + promoPeriod(p) + '</td><td>' + pName(PCH, p.ch) + '</td>';
      h += '<td class="r num b">' + (plan ? '-' : n0(R.cur.rev)) + '</td><td class="r num">' + (plan || R.incRev === null ? '-' : signed(R.incRev)) + '</td><td class="r num">' + n0(R.cost) + '</td><td class="r num">' + (plan ? '-' : roasText(R.roas)) + '</td><td class="r num b">' + (R.roi === null || R.roi === undefined ? '<small class="zero">' + why + '</small>' : roiText(R.roi)) + '</td>';
      h += '<td class="r pact">' + (PR.delRow === p.id
        ? '<button type="button" class="chip danger" data-act="prowdel" data-key="' + esc(p.id) + '"' + (PR.saving ? ' disabled' : '') + '>정말 삭제</button><button type="button" class="chip" data-act="prowdelno">취소</button>'
        : '<button type="button" class="chip" data-act="pedit" data-key="' + esc(p.id) + '">수정</button><button type="button" class="chip" data-act="prowdelask" data-key="' + esc(p.id) + '">삭제</button>') + '</td></tr>';
    });
    h += '</tbody></table></div></section>';
    var op = PR.open ? promoGet(PR.open) : null;
    if (op) h += promoDetailHtml(op);
    return h;
  }

  /* ───────── 상품 관리 (관리 메뉴) ─────────
   * 품목마다 이미지, 품목코드, 품목명, 원가, 정가, 채널별 판매가를 한 표로 본다. 가격 규칙은 calc.js itemInfo, priceAt, priceMerge.
   * 저장: 가격 = channel itemInfo (품목 1개 = 1줄, 이력을 쌓음), 몰 목록 = itemInfo의 '_malls' 줄, 이미지 = channel itemImg (줄인 사진),
   *       원가 = 기존 원가표(skuCost)에 새 판으로 추가 (상품 메뉴의 원가표 올리기와 같은 방식).
   */
  var IA = { q: '', edit: '', hist: '', form: null, msg: '', err: '', saving: false, imgs: {}, imgState: 'idle', plan: null, mallAsk: '', avg: null };
  var IA_BASE = [['naver', '네이버'], ['coupang', '쿠팡(로켓)']];
  function iaCols() { return IA_BASE.concat(DATA.itemInfo.malls.map(function (m) { return [m, m]; })); }
  function iaHist(code) { return DATA.itemInfo.by[code] || []; }
  function iaCur(code) { return C.priceAt(DATA.itemInfo, code, today()); }
  function iaCost(code) { return C.costAt(C.costIndex(DATA.costVer), code, today()); }
  // 표시용 원가: 직접 입력한 원가 → 없으면 세트 구성품 원가 합 (VAT 포함 값, 화면에서 costEx)
  function iaCostShow(code) { var c = iaCost(code); if (c) return { v: c, parts: false }; var p = C.partsOf(code) ? C.itemCostAt(DATA, code, today()) : null; return p ? { v: p, parts: true } : null; }
  // 원가 화면 기준: VAT 제외 (2026-12-16 예영). 저장은 지금처럼 VAT 포함(× 1.1)이라 다른 계산은 그대로
  var VATX = 1.1;
  function costEx(v) { return v / VATX; }
  function costIn(v) { return Math.round(v * VATX * 100) / 100; }
  function iaNum(t) { t = String(t === undefined || t === null ? '' : t).trim(); if (!t) return null; var n = parseFloat(t.replace(/[,원\s]/g, '')); return isNaN(n) ? NaN : n; }
  function iaIsSet(code, name) { return !!C.partsOf(code) || C.isNoErp(code) || /세트|\+/.test(name); }
  function iaLoadImages() {
    if (IA.imgState !== 'idle') return;
    IA.imgState = 'loading';
    root.TTData.loadImages().then(function (m) { IA.imgs = m; IA.imgState = 'ready'; }).catch(function (e) { IA.imgState = 'fail'; IA.err = e && e.message; }).then(function () { if (S.view === 'itemadmin') iaRefresh(); else if (S.view === 'home') render(); });
  }
  // 최근 90일 실제 평균 판매가 (매출 ÷ 수량): 설정한 판매가와 실제가 얼마나 다른지 보는 참고 값
  function iaAvg() {
    var key = DATA.last + '|' + DATA.itemInfo.malls.join(',');
    if (IA.avg && IA.avg.key === key) return IA.avg.m;
    var from = C.addDays(DATA.last, -89), X = C.items(DATA, from, DATA.last).rows, m = {};
    Object.keys(X).forEach(function (c) { var r = X[c]; m[c] = {}; ['naver', 'coupang'].forEach(function (ch) { if (r.ch[ch].qty > 0 && r.ch[ch].rev > 0) m[c][ch] = r.ch[ch].rev / r.ch[ch].qty; }); });
    var T = {}; DATA.other.forEach(function (e) { if (e.d < from || e.d > DATA.last || !e.code || !(e.qty > 0)) return; var k = e.code + '|' + e.market, o = T[k] || (T[k] = { q: 0, a: 0, c: e.code, m: e.market }); o.q += e.qty; o.a += e.amount; });
    Object.keys(T).forEach(function (k) { var o = T[k]; (m[o.c] = m[o.c] || {})[o.m] = o.a / o.q; });
    IA.avg = { key: key, m: m }; return m;
  }
  function iaList() {
    var X = itemModel(S.from, S.to), q = IA.q.trim().toLowerCase(), words = q ? q.split(/\s+/) : [];
    return itemOrder().filter(function (c) { if (c === C.NONE) return false; if (!words.length) return true; var t = (c + ' ' + itemName(X, c)).toLowerCase(); return words.every(function (w) { return t.indexOf(w) >= 0; }); });
  }
  function iaFormOf(code) {
    var cur = iaCur(code), cost = iaCost(code), f = { code: code, from: today(), parts: C.partsOf(code), cost: cost ? String(Math.round(costEx(cost))) : '', list: cur && cur.list ? String(cur.list) : '' };
    iaCols().forEach(function (c) { f['p:' + c[0]] = cur && cur.prices[c[0]] ? String(cur.prices[c[0]]) : ''; });
    return f;
  }
  function iaTableHtml() {
    var X = itemModel(S.from, S.to), cols = iaCols(), list = iaList(), avg = iaAvg(), nc = 7 + cols.length, h = '';
    // 머리글 정렬 (표 이름 ia): 누를 때마다 내림차순 → 오름차순 → 해제. 값 없는 품목은 맨 아래
    list = tsSort('ia', list, function (code, k) {
      if (k === 'img') return IA.imgs[code] ? 1 : 0;
      if (k === 'code') return code;
      if (k === 'name') return itemName(X, code);
      if (k === 'cost') { var cs = iaCostShow(code); return cs ? cs.v : null; }
      var cur = iaCur(code);
      if (k === 'list') return cur && cur.list ? cur.list : null;
      if (k.indexOf('p:') === 0) return cur && cur.prices[k.slice(2)] ? cur.prices[k.slice(2)] : null;
      return null;
    });
    var pg = pageOf(list, 10, 'ipage');
    h += '<div class="scroll"><table class="tbl wrap iatbl"><thead><tr>' + tsTh('ia', 'img', '이미지', 'l') + tsTh('ia', 'code', '품목코드', 'l') + tsTh('ia', 'name', '품목명', 'l') + tsTh('ia', 'cost', '원가 <small>VAT 제외</small>') + tsTh('ia', 'list', '정가');
    cols.forEach(function (c) { h += tsTh('ia', 'p:' + c[0], esc(c[1])); });
    h += '<th scope="col">적용 시작일</th><th scope="col" class="r">관리</th></tr></thead><tbody>';
    if (!list.length) h += '<tr><td colspan="' + nc + '" class="none">검색 결과가 없습니다.</td></tr>';
    pg.rows.forEach(function (code) {
      var name = itemName(X, code), cur = iaCur(code), cs = iaCostShow(code), cost = cs ? cs.v : null, img = IA.imgs[code], a = avg[code] || {};
      h += '<tr' + (IA.edit === code ? ' class="on"' : '') + '><td class="iaimg">' + (EXPORT_ALL ? (img ? '있음' : '') : img ? '<img class="ithumb" src="' + img + '" alt="' + esc(name) + '" data-big="1" tabindex="0">' : '<span class="ithumb none" aria-label="이미지 없음"></span>') + '</td>';
      h += '<th scope="row">' + codeLabel(code) + '</th><td>' + esc(name) + (iaIsSet(code, name) ? ' <span class="chtag wait">세트</span>' : '') + '</td>';
      h += '<td class="r num">' + (cost ? n0(costEx(cost)) + (cs.parts && !EXPORT_ALL ? '<small class="iasub">구성품 합</small>' : '') : miss('미입력')) + '</td><td class="r num b">' + (cur && cur.list ? n0(cur.list) : '<span class="zero">-</span>') + '</td>';
      cols.forEach(function (c) {
        var v = cur && cur.prices[c[0]], sub = [];
        if (v && cost) sub.push('마진 ' + pctOf(v - cost, v));
        if (a[c[0]]) sub.push('실제 ' + n0(a[c[0]]));
        h += '<td class="r num">' + (v ? n0(v) : '<span class="zero">-</span>') + (sub.length && !EXPORT_ALL ? '<small class="iasub">' + sub.join(', ') + '</small>' : '') + '</td>';
      });
      var nx = iaHist(code).filter(function (e) { return e.from > today(); })[0]; // 아직 시작 전인 가격
      h += '<td class="num">' + (cur ? dot(cur.from) : '<span class="zero">-</span>') + (nx ? '<small class="iasub">' + dot(nx.from) + '부터 바뀔 예정</small>' : '') + '</td>';
      h += '<td class="r pact"><button type="button" class="chip" data-act="iaedit" data-key="' + esc(code) + '">수정</button><button type="button" class="chip" data-act="iahist" data-key="' + esc(code) + '" aria-expanded="' + (IA.hist === code) + '">이력</button></td></tr>';
      if (EXPORT_ALL) return;
      if (IA.edit === code && IA.form) {
        var f = IA.form;
        var inp = function (label, field, hint) { return '<label><span>' + label + '</span><input type="text" inputmode="numeric" data-ia="' + esc(field) + '" value="' + esc(f[field]) + '" placeholder="비워 두면 없음" autocomplete="off">' + (hint ? '<small>' + hint + '</small>' : '') + '</label>'; };
        h += '<tr class="iaform"><td colspan="' + nc + '"><div class="pform"><label><span>적용 시작일</span><input type="date" data-ia="from" value="' + esc(f.from) + '"><small>이 날짜부터 아래 가격을 씁니다. 이전 가격은 이력에 남습니다</small></label>';
        if (iaIsSet(code, name)) h += '<label class="wide"><span>구성 품목코드 (세트)</span><input type="text" data-ia="parts" value="' + esc(f.parts || '') + '" placeholder="예: SOCD-0321 + SOCD-0320" autocomplete="off"><small>원가를 비워 두면 구성품 원가 합으로 계산. 같은 품목 2개는 SOMD-0006 * 2. 지우면 구성 없음</small></label>';
        h += inp('원가 (VAT 제외)', 'cost', '비워 두면 원가는 그대로' + (iaIsSet(code, name) ? ' (세트는 구성품 합)' : '') + '. VAT 제외 금액 (예: 3,070)') + inp('정가 (소비자가)', 'list');
        cols.forEach(function (c) { h += inp(esc(c[1]) + ' 판매가', 'p:' + c[0]); });
        h += '<label><span>이미지</span><input type="file" accept="image/*" data-act="iaimg" data-key="' + esc(code) + '"><small>사진을 고르면 작게 줄여서 바로 저장합니다</small></label></div>';
        h += '<p class="note" id="iamsg"' + (IA.err ? '' : ' hidden') + '><b class="warn">' + esc(IA.err) + '</b></p>';
        h += '<div class="plan-f"><span></span><button type="button" class="chip" data-act="iacancel">취소</button><button type="button" class="btn" data-act="iasave"' + (IA.saving ? ' disabled' : '') + '>' + (IA.saving ? '저장 중…' : '저장') + '</button></div></td></tr>';
      }
      if (IA.hist === code) {
        var hs = iaHist(code).slice().reverse(), cr = ((DATA.costVer && DATA.costVer.rows) || []).filter(function (r) { return r.c === code && C.num(r.cost) > 0; });
        h += '<tr class="iaform"><td colspan="' + nc + '"><b class="plh">가격 이력</b>';
        if (!hs.length) h += '<p class="note">아직 등록한 가격이 없습니다.</p>';
        else { h += '<table class="tbl"><thead><tr><th scope="col">적용 시작일</th><th scope="col" class="r">정가</th>' + cols.map(function (c) { return '<th scope="col" class="r">' + esc(c[1]) + '</th>'; }).join('') + '</tr></thead><tbody>'; hs.forEach(function (e, i) { h += '<tr><th scope="row">' + dot(e.from) + (i === 0 ? ' <span class="chtag on">최신</span>' : '') + '</th><td class="r num">' + (e.list ? n0(e.list) : '-') + '</td>' + cols.map(function (c) { return '<td class="r num">' + (e.prices[c[0]] ? n0(e.prices[c[0]]) : '-') + '</td>'; }).join('') + '</tr>'; }); h += '</tbody></table>'; }
        h += '<p class="note">원가 이력: ' + (cr.length ? cr.map(function (r) { return (r.from ? dot(r.from) + '부터 ' : '처음부터 ') + n0(costEx(C.num(r.cost))) + '원'; }).join(' / ') + ' (VAT 제외)' : '원가 미입력') + '</p></td></tr>';
      }
    });
    return h + '</tbody></table>' + pagerHtml(pg, true) + '</div>';
  }
  function iaRefresh() { var t = document.getElementById('iatbl'); if (t) t.innerHTML = iaTableHtml(); else render(); }
  function viewItemAdmin() {
    iaLoadImages();
    var h = '', malls = DATA.itemInfo.malls, n = itemOrder().filter(function (c) { return c !== C.NONE; }), priced = n.filter(function (c) { return iaCur(c); }).length, costed = n.filter(function (c) { return iaCostShow(c); }).length, imgd = n.filter(function (c) { return IA.imgs[c]; }).length;
    h += '<section class="card" aria-label="상품 관리"><div class="card-h"><h2>상품 관리</h2><span class="hint">품목 ' + n.length + '개 중 가격 등록 ' + priced + '개, 원가 입력 ' + costed + '개, 이미지 ' + (IA.imgState === 'loading' ? '불러오는 중' : imgd + '개') + '</span></div>';
    h += '<div class="aipick"><label for="iaq">검색</label><div class="aibox"><input id="iaq" type="search" data-act="iaq" value="' + esc(IA.q) + '" placeholder="품목코드나 품목명 (예: 캐롤, SOMD-0018)" autocomplete="off"></div>';
    h += '<button type="button" class="chip" data-act="iatpl">엑셀 양식 받기</button><label class="chip filebtn">엑셀로 한 번에 올리기<input type="file" accept=".xlsx,.xls" data-act="iaxls" hidden></label></div>';
    h += '<div class="pitems"><b>판매 몰</b><div class="pchips"><span class="pchip">네이버</span><span class="pchip">쿠팡(로켓)</span>';
    malls.forEach(function (m) { h += '<span class="pchip">' + esc(m) + (IA.mallAsk === m ? ' <button type="button" class="chip danger" data-act="iamalldel" data-key="' + esc(m) + '">정말 빼기</button><button type="button" class="chip" data-act="iamallno">취소</button>' : '<button type="button" data-act="iamallask" data-key="' + esc(m) + '" aria-label="' + esc(m) + ' 빼기">×</button>') + '</span>'; });
    h += '<span class="mallnew"><input type="text" id="iamall" placeholder="몰 이름 (예: 11번가)" autocomplete="off" maxlength="20"><button type="button" class="chip" data-act="iamalladd">몰 추가</button></span></div></div>';
    if (IA.msg) h += '<p class="note"><b>' + esc(IA.msg) + '</b></p>';
    if (IA.err && !IA.edit) h += '<p class="note"><b class="warn">' + esc(IA.err) + '</b></p>';
    h += '<p class="note">판매가 아래의 작은 글씨: 마진 = (판매가 - 원가) ÷ 판매가 (둘 다 VAT 포함으로 계산), 실제 = 최근 90일 실제 평균 판매가(매출 ÷ 수량). 이미지에 마우스를 올리면 크게 보입니다. 몰을 빼도 그 몰의 가격 기록은 지워지지 않습니다.</p></section>';
    if (IA.plan) {
      var P = IA.plan;
      h += '<section class="card" aria-label="엑셀 올리기 확인"><div class="card-h"><h2>엑셀 올리기 확인</h2><span class="hint">' + esc(P.name) + '</span></div><div class="plan"><p><b>가격이 바뀌는 품목 ' + P.price.length + '개</b>, 원가가 바뀌는 품목 ' + P.cost.length + '개 (' + (P.costIncl ? '원가 칸을 VAT 포함으로 읽음' : '원가 칸을 VAT 제외로 읽음') + '), 그대로 ' + P.same + '개' + (P.unknown.length ? ', 모르는 품목코드 ' + P.unknown.length + '개 (건너뜀): ' + esc(P.unknown.slice(0, 6).join(', ')) : '') + '</p>';
      if (P.bad.length) h += '<p><b class="warn">숫자가 아니라서 건너뛴 칸: ' + esc(P.bad.slice(0, 6).join(', ')) + (P.bad.length > 6 ? ' 외 ' + (P.bad.length - 6) + '개' : '') + '</b></p>';
      if (P.newMalls.length) h += '<p>양식에 새 몰 칸이 있습니다: ' + esc(P.newMalls.join(', ')) + ' → 판매 몰에 추가합니다.</p>';
      h += '<p class="zero">빈칸은 "그대로 둔다"는 뜻입니다. 이전 가격은 이력에 남습니다.</p></div><div class="plan-f"><span></span><button type="button" class="chip" data-act="iaplanno">취소</button><button type="button" class="btn" data-act="iaplansave"' + (IA.saving || !(P.price.length + P.cost.length + P.newMalls.length) ? ' disabled' : '') + '>' + (IA.saving ? '저장 중…' : '저장') + '</button></div></section>';
    }
    h += '<section class="card flush" aria-label="품목 목록"><div id="iatbl">' + iaTableHtml() + '</div></section>';
    return h;
  }
  function iaInfoRow(code, hist) { return { channel: 'itemInfo', date: code, data: [{ d: code, code: code, hist: hist, updated: new Date().toISOString() }] }; }
  function iaApplyRows(rows) { // 저장에 성공한 줄을 화면 데이터에 반영
    rows.forEach(function (r) { var rec = r.data[0]; RAW.itemInfo = (RAW.itemInfo || []).filter(function (e) { return e && e.d !== rec.d; }); RAW.itemInfo.push(rec); });
    DATA.itemInfo = C.itemInfo(RAW.itemInfo); IA.avg = null;
  }
  function iaSaveCost(costRows) { // 원가는 기존 원가표에 새 판으로 추가 (이전 판은 남는다)
    if (!costRows.length) return Promise.resolve();
    var vs = stamp(); if (DATA.costVer && vs <= String(DATA.costVer.ver)) vs = String(DATA.costVer.ver) + '~'; // 같은 초에 두 번 저장해도 판 번호가 겹치지 않게
    var ver = { ver: vs, basis: (DATA.costVer && DATA.costVer.basis) || 'incl', rows: C.costMerge(DATA.costVer, costRows).rows };
    return root.TTData.saveCost(ver).then(function () { DATA.costVer = ver; (RAW.skuCost = RAW.skuCost || []).push(ver); PR.cache = {}; });
  }
  function iaCostRow(code, cost, from) { return { c: code, name: itemName(itemModel(S.from, S.to), code), cost: cost, from: iaCost(code) || ((DATA.costVer && DATA.costVer.rows) || []).some(function (r) { return r.c === code && C.num(r.cost) > 0; }) ? from : '', note: '' }; } // 첫 원가는 처음부터 적용, 바꾸는 원가는 적용 시작일부터
  function iaSave() {
    var f = IA.form; if (!f || IA.saving) return;
    function bad(m) { IA.err = m; iaRefresh(); }
    if (!f.from) return bad('적용 시작일을 골라 주세요.');
    var cur = iaCur(f.code), entry = { from: f.from, prices: {} }, v, wrong = false;
    v = iaNum(f.list); if (v !== null && !(v >= 0)) wrong = true; entry.list = v === null ? (cur && cur.list ? 0 : null) : v;
    iaCols().forEach(function (c) { var x = iaNum(f['p:' + c[0]]); if (x !== null && !(x >= 0)) wrong = true; entry.prices[c[0]] = x === null ? (cur && cur.prices[c[0]] ? 0 : null) : x; });
    var cost = iaNum(f.cost); if (cost !== null && !(cost > 0)) wrong = true;
    if (cost !== null && cost > 0) cost = costIn(cost); // 입력은 VAT 제외, 저장은 VAT 포함
    if (wrong) return bad('가격과 원가는 0 이상의 숫자로 적어 주세요.');
    var mg = C.priceMerge(iaHist(f.code), entry), rows = mg.changed ? [iaInfoRow(f.code, mg.hist)] : [], oc = iaCost(f.code);
    // 세트 구성 품목코드: 있는 품목코드인지, 자기 자신이 아닌지 확인
    var partsNew = f.parts === undefined ? null : String(f.parts || '').trim().replace(/\s*\+\s*/g, ' + ');
    if (partsNew !== null && partsNew !== C.partsOf(f.code)) {
      var known = {}; itemOrder().forEach(function (c) { known[c] = 1; });
      var badP = C.parseParts(partsNew).filter(function (x) { return !known[x.c] || x.c === f.code; }).map(function (x) { return x.c; });
      if (badP.length) return bad('구성 품목코드를 확인해 주세요: ' + badP.join(', ') + ' (없는 코드이거나 자기 자신)');
      var pm = {}; (RAW.itemParts || []).forEach(function (e) { if (e && e.c) pm[e.c] = e; }); pm[f.code] = { c: f.code, parts: partsNew, updated: new Date().toISOString() };
      rows.push({ channel: 'itemParts', date: 'map', data: Object.keys(pm).sort().map(function (k) { return pm[k]; }), _parts: true });
    }
    var costRows = cost !== null && Math.round(cost) !== Math.round(oc || 0) ? [iaCostRow(f.code, cost, f.from)] : [];
    if (!rows.length && !costRows.length) { IA.edit = ''; IA.form = null; IA.err = ''; IA.msg = '바뀐 값이 없습니다.'; render(); return; }
    IA.saving = true; IA.err = ''; iaRefresh();
    var pRow = rows.filter(function (r) { return r._parts; })[0]; rows = rows.filter(function (r) { return !r._parts; });
    var all = rows.concat(pRow ? [{ channel: pRow.channel, date: pRow.date, data: pRow.data }] : []);
    (all.length ? root.TTData.saveRows(all) : Promise.resolve()).then(function () {
      iaApplyRows(rows);
      if (pRow) { RAW.itemParts = pRow.data; DATA = C.normalize(RAW); PR.cache = {}; PCACHE = { key: '', M: null }; ICACHE = { key: '', X: null }; IORDER = { key: '', list: null }; }
      return iaSaveCost(costRows);
    })
      .then(function () { IA.edit = ''; IA.form = null; IA.msg = f.code + ' 저장했습니다.'; })
      .catch(function (e) { IA.err = '저장하지 못했습니다. ' + (e && e.message); })
      .then(function () { IA.saving = false; render(); });
  }
  function iaSaveMalls(list, msg) {
    var row = { channel: 'itemInfo', date: '_malls', data: [{ d: '_malls', malls: list, updated: new Date().toISOString() }] };
    IA.err = ''; IA.mallAsk = '';
    root.TTData.saveRows([row]).then(function () { iaApplyRows([row]); IA.msg = msg; IA.edit = ''; IA.form = null; }).catch(function (e) { IA.err = '저장하지 못했습니다. ' + (e && e.message); }).then(render);
  }
  // 사진을 긴 쪽 480px로 줄여 JPEG로 저장 (품목 1개에 수십 KB)
  function iaImage(code, file) {
    if (!file) return;
    var rd = new FileReader();
    rd.onload = function () {
      var im = new Image();
      im.onload = function () {
        var k = Math.min(1, 480 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
        var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(im, 0, 0, cv.width, cv.height);
        var url = cv.toDataURL('image/jpeg', 0.82);
        root.TTData.saveRows([{ channel: 'itemImg', date: code, data: [{ d: code, code: code, img: url, updated: new Date().toISOString() }] }])
          .then(function () { IA.imgs[code] = url; IA.err = ''; IA.msg = code + ' 이미지를 저장했습니다.'; })
          .catch(function (e) { IA.err = '이미지를 저장하지 못했습니다. ' + (e && e.message); }).then(iaRefresh);
      };
      im.onerror = function () { IA.err = '이미지 파일을 읽지 못했습니다.'; iaRefresh(); };
      im.src = rd.result;
    };
    rd.readAsDataURL(file);
  }
  var IA_HEAD = ['품목코드', '품목명', '원가(VAT 제외)', '정가'];
  function iaTemplate() {
    loadXlsx().then(function () {
      var X = root.XLSX, M = itemModel(S.from, S.to), cols = iaCols(), rows = [IA_HEAD.concat(cols.map(function (c) { return c[1]; })).concat(['적용 시작일'])];
      itemOrder().forEach(function (code) { if (code === C.NONE) return; var cur = iaCur(code), cost = iaCost(code); rows.push([code, itemName(M, code), cost ? Math.round(costEx(cost)) : '', cur && cur.list ? cur.list : ''].concat(cols.map(function (c) { return cur && cur.prices[c[0]] ? cur.prices[c[0]] : ''; })).concat([''])); });
      var ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = [{ wch: 14 }, { wch: 44 }, { wch: 16 }, { wch: 10 }].concat(cols.map(function () { return { wch: 12 }; })).concat([{ wch: 14 }]);
      var guide = X.utils.aoa_to_sheet([['쓰는 법'], ['1. 바꿀 칸만 고치세요. 빈칸은 "그대로 둔다"는 뜻입니다.'], ['2. 적용 시작일은 2026-11-17 형식으로 적습니다. 비워 두면 올리는 날짜가 됩니다.'], ['3. 이전 가격은 지워지지 않고 이력에 남습니다.'], ['4. 맨 오른쪽 "적용 시작일" 칸 앞에 새 칸을 만들고 첫 줄에 몰 이름을 적으면 그 몰이 추가됩니다.'], ['5. 품목코드와 품목명은 고쳐도 반영되지 않습니다.']]); guide['!cols'] = [{ wch: 90 }];
      var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, '상품'); X.utils.book_append_sheet(wb, guide, '쓰는 법');
      X.writeFile(wb, '톰토미_상품관리_' + today().replace(/-/g, '') + '.xlsx');
    }).catch(function (e) { IA.err = e && e.message; render(); });
  }
  function iaXlsDate(v) { if (v instanceof Date && !isNaN(v)) return v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2); var m = String(v || '').trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/); return m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : ''; }
  function iaUpload(file) {
    if (!file) return;
    IA.err = ''; IA.msg = ''; IA.plan = null;
    loadXlsx().then(function () { return readFile(file); }).then(function (buf) {
      var X = root.XLSX, wb = X.read(buf, { type: 'array', cellDates: true }), rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      var hd = (rows[0] || []).map(function (v) { return String(v || '').trim(); }), ci = hd.indexOf('품목코드');
      if (ci < 0) throw new Error('첫 줄에 "품목코드" 칸이 없습니다. [엑셀 양식 받기]로 받은 파일을 써 주세요.');
      var known = {}; itemOrder().forEach(function (c) { known[c] = 1; });
      var map = {}, newMalls = [], skip = { '품목코드': 1, '품목명': 1 }, costIncl = false; // 원가 칸 제목에 '포함'이 있으면 예전 양식(VAT 포함), 아니면 VAT 제외
      hd.forEach(function (name, i) {
        if (!name || skip[name]) return;
        if (name.indexOf('원가') === 0) { map[i] = 'cost'; costIncl = /포함/.test(name); } else if (name.indexOf('정가') === 0) map[i] = 'list'; else if (name.indexOf('적용') === 0) map[i] = 'from';
        else if (name === '네이버') map[i] = 'p:naver'; else if (name.indexOf('쿠팡') === 0) map[i] = 'p:coupang';
        else { map[i] = 'p:' + name; if (DATA.itemInfo.malls.indexOf(name) < 0 && newMalls.indexOf(name) < 0) newMalls.push(name); }
      });
      var P = { name: file.name.normalize('NFC'), price: [], cost: [], same: 0, unknown: [], bad: [], newMalls: newMalls, costIncl: costIncl };
      rows.slice(1).forEach(function (r) {
        var code = String(r[ci] || '').trim(); if (!code) return;
        if (!known[code]) { P.unknown.push(code); return; }
        var entry = { from: today(), prices: {} }, cost = null;
        Object.keys(map).forEach(function (i) {
          var k = map[i], raw = r[i];
          if (k === 'from') { var d = iaXlsDate(raw); if (d) entry.from = d; else if (String(raw).trim()) P.bad.push(code + ' 적용 시작일'); return; }
          var v = iaNum(raw); if (v === null) return;
          if (!(v >= 0)) { P.bad.push(code + ' ' + hd[i]); return; }
          if (k === 'cost') cost = v > 0 && !costIncl ? costIn(v) : v; else if (k === 'list') entry.list = v; else entry.prices[k.slice(2)] = v;
        });
        var mg = C.priceMerge(iaHist(code), entry), oc = iaCost(code), cc = cost !== null && cost > 0 && Math.round(cost) !== Math.round(oc || 0);
        if (mg.changed) P.price.push(iaInfoRow(code, mg.hist));
        if (cc) P.cost.push(iaCostRow(code, cost, entry.from));
        if (!mg.changed && !cc) P.same++;
      });
      IA.plan = P;
    }).catch(function (e) { IA.err = '엑셀을 읽지 못했습니다: ' + (e && e.message); }).then(render);
  }
  function iaPlanSave() {
    var P = IA.plan; if (!P || IA.saving) return;
    var rows = P.price.slice();
    if (P.newMalls.length) rows.push({ channel: 'itemInfo', date: '_malls', data: [{ d: '_malls', malls: DATA.itemInfo.malls.concat(P.newMalls), updated: new Date().toISOString() }] });
    IA.saving = true; IA.err = ''; render();
    (rows.length ? root.TTData.saveRows(rows) : Promise.resolve()).then(function () { iaApplyRows(rows); return iaSaveCost(P.cost); })
      .then(function () { IA.msg = '저장했습니다 (가격 ' + P.price.length + '개, 원가 ' + P.cost.length + '개).'; IA.plan = null; })
      .catch(function (e) { IA.err = '저장하지 못했습니다. ' + (e && e.message); })
      .then(function () { IA.saving = false; render(); });
  }
  // 이미지에 마우스를 올리면(또는 누르면) 크게 보여 준다
  function onBig(ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest('img[data-big]') : null, pop = document.getElementById('ipop');
    if (!el) { if (pop) pop.hidden = true; return; }
    if (!pop) { pop = document.createElement('img'); pop.id = 'ipop'; pop.alt = ''; document.body.appendChild(pop); }
    var r = el.getBoundingClientRect(), size = 320, x = r.right + 12, y = Math.max(8, Math.min(window.innerHeight - size - 8, r.top - 40));
    if (x + size > window.innerWidth - 8) x = Math.max(8, r.left - size - 12);
    pop.src = el.src; pop.style.left = x + 'px'; pop.style.top = y + 'px'; pop.hidden = false;
  }

  /* ───────── 백업에서 되돌리기 (데이터 관리 안) ─────────
   * 원칙: 비교 먼저, 되돌리기 직전에 지금 클라우드를 자동 백업, 지우는 일은 없음(백업 뒤에 생긴 데이터는 그대로).
   *  - 없는 것만 채우기: 클라우드에서 사라진 (채널, 날짜)만 백업에서 가져온다. 지금 있는 값은 바꾸지 않는다
   *  - 백업 값으로 되돌리기: 고른 종류와 날짜 범위에서 값이 다른 줄을 백업 값으로 덮어쓴다. 확인 글자를 쳐야 실행
   * 규칙은 calc.js backupRows, restoreDiff.
   */
  var RS = { name: '', bk: null, cloud: null, diff: null, err: '', msg: '', busy: '', mode: 'fill', ch: '', from: '', to: '', open: '', confirm: '' };
  var RS_SKIP = { other: 1, roi: 1 }; // roi는 v5 백업에만 있던 화면 설정 // 기타몰은 구글 시트가 원본이라 클라우드로 되돌리지 않는다
  var RS_NAME = { promo: '프로모션', itemInfo: '상품 가격', itemImg: '상품 이미지', skuMap: '옵션 매핑표', skuCost: '원가표', slackConfig: '슬랙 웹훅', naverAdCreative: '네이버 소재 목록', naverQuery: '네이버 검색어 유입', naverCustNew: '고객 (보관 데이터)', naverCustDemo: '고객 연령/성별 (보관 데이터)', feedback: '제보', supply: '소모품, 비품', supplyImg: '소모품, 비품 이미지', metaAdImg: '메타 소재 이미지', metaAdStat: '메타 소재 최근 7일 빈도', uiConfig: '화면 편집, 기준값 설정', kakaoMap: '카카오 상품 연결', otherSale: '기타몰 매출 입력' };
  function rsName(ch) { return RS_NAME[ch] || CH_LABEL[ch] || ch; }
  function rsIsDate(k) { return /^\d{4}-\d{2}-\d{2}$/.test(k); }
  function rsInRange(k) { if (!rsIsDate(k)) return true; return (!RS.from || k >= RS.from) && (!RS.to || k <= RS.to); } // 날짜가 아닌 줄(매핑표 등)은 범위와 상관없이 고른 종류면 대상
  function rsTargets() {
    if (!RS.diff) return [];
    var out = [];
    RS.diff.forEach(function (t) {
      if (RS.mode === 'fill') t.missing.forEach(function (d) { out.push([t.ch, d, 'missing']); });
      else if (t.ch === RS.ch) t.missing.concat(t.diff).forEach(function (d) { if (rsInRange(d)) out.push([t.ch, d, t.missing.indexOf(d) >= 0 ? 'missing' : 'diff']); });
    });
    return out;
  }
  function rsCloudBy(rows) { var by = {}; rows.forEach(function (r) { (by[r.channel] = by[r.channel] || {})[r.date] = r.data; }); return by; }
  function rsLoad(file) {
    if (!file) return;
    RS.err = ''; RS.msg = ''; RS.bk = null; RS.diff = null; RS.open = ''; RS.confirm = ''; RS.name = file.name.normalize('NFC'); RS.busy = '백업 파일을 읽고 클라우드와 비교하는 중…'; render();
    file.text().then(function (t) {
      var j; try { j = JSON.parse(t); } catch (e) { throw new Error('JSON 파일이 아닙니다.'); }
      var bk = C.backupRows(j); if (!bk) throw new Error('대시보드 백업 파일(archive_….json)이 아닙니다.');
      RS.bk = bk;
      return root.TTData.snapshot();
    }).then(function (rows) {
      RS.cloud = rsCloudBy(rows);
      RS.diff = C.restoreDiff(RS.bk.rows, RS.cloud, RS_SKIP).filter(function (t) { return t.missing.length || t.diff.length || t.same || t.cloudOnly; });
      var first = RS.diff.filter(function (t) { return t.diff.length; })[0] || RS.diff[0]; RS.ch = first ? first.ch : '';
      RS.mode = 'fill'; RS.from = ''; RS.to = '';
    }).catch(function (e) { RS.err = e && e.message; RS.bk = null; }).then(function () { RS.busy = ''; render(); });
  }
  function rsRun() {
    if (RS.busy) return;
    var tg = rsTargets();
    if (!tg.length) return;
    if (RS.mode === 'over' && RS.confirm.trim() !== '되돌리기') { RS.err = '확인 칸에 "되돌리기"를 정확히 적어 주세요.'; render(); return; }
    RS.err = ''; RS.msg = ''; RS.busy = '되돌리기 전에 지금 상태를 백업하는 중…'; render();
    downloadBackup('되돌리기 직전 자동 백업 (' + RS.name + ')', 'before_restore').then(function (r) {
      if (!r.ok) throw new Error('되돌리기 전 백업을 받지 못해서 멈췄습니다 (클라우드 연결을 확인해 주세요). ' + (r.err || ''));
      RS.busy = '되돌리는 중… (' + n0(tg.length) + '줄)'; render();
      return root.TTData.saveRows(tg.map(function (x) { return { channel: x[0], date: x[1], data: RS.bk.rows[x[0]][x[1]] }; }));
    }).then(function () {
      var cnt = {}; tg.forEach(function (x) { cnt[x[0]] = (cnt[x[0]] || 0) + 1; });
      RS.msg = '되돌렸습니다: ' + Object.keys(cnt).map(function (k) { return rsName(k) + ' ' + cnt[k] + '줄'; }).join(', ') + '. 되돌리기 직전 상태는 before_restore 백업 파일로 받아 두었습니다.';
      RS.bk = null; RS.diff = null; RS.confirm = '';
      return reloadData().then(function () { IA.imgState = 'idle'; IA.imgs = {}; PR.cache = {}; });
    }).catch(function (e) { RS.err = (e && e.message) + ' (일부 줄만 들어갔을 수 있습니다. 같은 백업 파일로 다시 비교하면 남은 줄이 보입니다)'; })
      .then(function () { RS.busy = ''; render(); });
  }
  function rsPreview(ch, d) {
    var B = (RS.bk.rows[ch] || {})[d] || [], Cl = (RS.cloud[ch] || {})[d];
    function short(arr) { return arr.slice(0, 3).map(function (e) { var t = C.canonJson(e); return esc(t.length > 220 ? t.slice(0, 220) + '…' : t); }).join('<br>') + (arr.length > 3 ? '<br>… 외 ' + (arr.length - 3) + '개' : ''); }
    return '<tr class="iaform"><td colspan="4"><div class="rsprev"><div><b>백업</b> (' + B.length + '개)<code>' + short(B) + '</code></div><div><b>지금 클라우드</b> (' + (Cl ? Cl.length + '개' : '없음') + ')<code>' + (Cl ? short(Cl) : '-') + '</code></div></div></td></tr>';
  }
  function restoreCardHtml() {
    var h = '<section class="card" aria-label="백업에서 되돌리기"><div class="card-h"><h2>백업에서 되돌리기</h2><span class="hint">백업 파일을 고르면 지금 클라우드와 먼저 비교합니다. 고르기만 해서는 아무것도 바뀌지 않습니다</span></div>';
    h += '<div class="aipick"><label class="chip filebtn">백업 파일 고르기 (archive_….json)<input type="file" accept=".json,application/json" data-act="rsfile" hidden></label>' + (RS.name && RS.bk ? '<span class="zero">' + esc(RS.name) + (RS.bk.at ? ' (' + esc(RS.bk.at.slice(0, 16).replace('T', ' ')) + ' UTC에 받은 백업)' : '') + '</span>' : '') + '</div>';
    if (RS.busy) h += '<p class="note"><b>' + esc(RS.busy) + '</b></p>';
    if (RS.msg) h += '<p class="note"><b>' + esc(RS.msg) + '</b></p>';
    if (RS.err) h += '<p class="note"><b class="warn">' + esc(RS.err) + '</b></p>';
    if (!RS.diff) return h + '</section>';
    if (!RS.bk.exact) h += '<p class="note">옛 형식 백업이라 항목의 날짜로 묶어 비교했습니다. 저장 구조가 다른 채널은 "값이 다름"이 실제보다 많게 보일 수 있습니다.' + (Object.keys(RS.bk.nokey).length ? ' 날짜가 없어 비교에서 뺀 항목: ' + Object.keys(RS.bk.nokey).map(function (k) { return rsName(k) + ' ' + RS.bk.nokey[k] + '개'; }).join(', ') : '') + '</p>';
    var tm = 0, td = 0; RS.diff.forEach(function (t) { tm += t.missing.length; td += t.diff.length; });
    h += '<div class="scroll"><table class="tbl"><thead><tr><th scope="col">종류</th><th scope="col" class="r">클라우드에 없음</th><th scope="col" class="r">값이 다름</th><th scope="col" class="r">같음</th><th scope="col" class="r">백업 뒤에 생김 (그대로 둠)</th></tr></thead><tbody>';
    RS.diff.forEach(function (t) {
      var op = RS.open === t.ch;
      h += '<tr' + (op ? ' class="on"' : '') + '><th scope="row">' + (t.missing.length || t.diff.length ? '<button type="button" class="exp" data-act="rsopen" data-key="' + esc(t.ch) + '" aria-expanded="' + op + '">' + (op ? '▾ ' : '▸ ') + esc(rsName(t.ch)) + '</button>' : esc(rsName(t.ch))) + '</th><td class="r num' + (t.missing.length ? ' b' : '') + '">' + (t.missing.length ? '<span class="warn">' + n0(t.missing.length) + '</span>' : '0') + '</td><td class="r num">' + n0(t.diff.length) + '</td><td class="r num">' + n0(t.same) + '</td><td class="r num">' + n0(t.cloudOnly) + '</td></tr>';
      if (op) {
        var list = t.missing.map(function (d) { return [d, 'missing']; }).concat(t.diff.map(function (d) { return [d, 'diff']; })).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
        h += '<tr class="iaform"><td colspan="5"><table class="tbl"><thead><tr><th scope="col">날짜 (줄 이름)</th><th scope="col">상태</th><th scope="col" class="r">백업 항목 수</th><th scope="col" class="r">지금 항목 수</th></tr></thead><tbody>';
        list.slice(0, 60).forEach(function (x) {
          var key = t.ch + '|' + x[0], po = RS.prev === key, Cl = (RS.cloud[t.ch] || {})[x[0]];
          h += '<tr><th scope="row"><button type="button" class="exp" data-act="rsprev" data-key="' + esc(key) + '">' + (po ? '▾ ' : '▸ ') + esc(rsIsDate(x[0]) ? dot(x[0]) : x[0]) + '</button></th><td>' + (x[1] === 'missing' ? '<span class="warn">클라우드에 없음</span>' : '값이 다름') + '</td><td class="r num">' + RS.bk.rows[t.ch][x[0]].length + '</td><td class="r num">' + (Cl ? Cl.length : '-') + '</td></tr>';
          if (po) h += rsPreview(t.ch, x[0]);
        });
        if (list.length > 60) h += '<tr><td colspan="4" class="none">앞의 60줄만 보여 줍니다 (전체 ' + n0(list.length) + '줄)</td></tr>';
        h += '</tbody></table></td></tr>';
      }
    });
    h += '</tbody></table></div>';
    if (!tm && !td) return h + '<p class="note"><b>클라우드에 이 백업의 데이터가 모두 그대로 있습니다. 되돌릴 것이 없습니다.</b></p></section>';
    // 방식 고르기
    h += '<div class="viewtoggle" role="group" aria-label="되돌리는 방식" style="margin-top:18px"><button type="button" class="chip" data-act="rsmode" data-key="fill" aria-pressed="' + (RS.mode === 'fill') + '">없는 것만 채우기 (안전)</button><button type="button" class="chip" data-act="rsmode" data-key="over" aria-pressed="' + (RS.mode === 'over') + '">백업 값으로 되돌리기</button></div>';
    if (RS.mode === 'fill') h += '<p class="note">클라우드에서 사라진 줄 ' + n0(tm) + '개만 백업에서 가져옵니다. 지금 있는 값은 하나도 바꾸지 않습니다.</p>';
    else {
      var chs = RS.diff.filter(function (t) { return t.missing.length || t.diff.length; });
      if (!chs.some(function (t) { return t.ch === RS.ch; })) RS.ch = chs[0].ch;
      h += '<p class="note"><b class="warn">고른 종류와 날짜 범위에서, 값이 다른 줄을 백업 값으로 덮어씁니다.</b> 잘못된 파일을 올려서 숫자가 망가졌을 때 쓰세요. 백업 뒤에 생긴 날짜는 건드리지 않습니다.</p>';
      h += '<div class="pform"><label><span>종류</span><select data-rs="ch">' + chs.map(function (t) { return '<option value="' + esc(t.ch) + '"' + (t.ch === RS.ch ? ' selected' : '') + '>' + esc(rsName(t.ch)) + ' (없음 ' + t.missing.length + ', 다름 ' + t.diff.length + ')</option>'; }).join('') + '</select></label>';
      h += '<label><span>시작일 (비우면 처음부터)</span><input type="date" data-rs="from" value="' + esc(RS.from) + '"></label><label><span>종료일 (비우면 끝까지)</span><input type="date" data-rs="to" value="' + esc(RS.to) + '"><small>매핑표, 원가표처럼 날짜가 없는 줄은 범위와 상관없이 포함</small></label>';
      h += '<label><span>확인: "되돌리기"라고 적기</span><input type="text" data-rs="confirm" value="' + esc(RS.confirm) + '" autocomplete="off" placeholder="되돌리기"></label></div>';
    }
    var tg = rsTargets(), cm = 0, cd = 0; tg.forEach(function (x) { if (x[2] === 'missing') cm++; else cd++; });
    h += '<div class="plan-f"><span>' + (tg.length ? '대상: 채우기 ' + n0(cm) + '줄' + (cd ? ', 덮어쓰기 <b class="warn">' + n0(cd) + '줄</b>' : '') + '. 실행 직전에 지금 상태를 자동으로 백업합니다' : '고른 조건에 해당하는 줄이 없습니다') + '</span><button type="button" class="chip" data-act="rscancel">취소</button><button type="button" class="btn" data-act="rsrun"' + (RS.busy || !tg.length ? ' disabled' : '') + '>' + (RS.mode === 'fill' ? '없는 것만 채우기' : '백업 값으로 되돌리기') + '</button></div>';
    return h + '</section>';
  }
  /* ───────── 옵션 → SKU 매핑표 (데이터 관리 안, v5에서 옮김) ─────────
   * [매핑표 받기] → 엑셀에서 "확정 SKU코드" 칸만 채우기 → [매핑표 올리기] → 바뀌는 줄 확인 → 저장.
   * v5는 올린 파일로 통째 교체했지만 v6는 합친다(파일에 없는 줄은 그대로). 저장 위치는 v5와 같은 skuMap 채널의 'map' 줄.
   */
  var MP = { plan: null, msg: '', err: '', saving: false, ed: null, edErr: '', open: false, q: '', delAsk: '' };
  function mapCardHtml() {
    var un = DATA.skuMap.length ? C.skuUnmappedList(DATA) : [], h = '';
    h += '<section class="card" id="mpcard" aria-label="옵션 매핑표"><div class="card-h"><h2>옵션 매핑표</h2><span class="hint">네이버 주문의 옵션을 품목코드(SKU)로 바꾸는 표입니다. 새 옵션이 생겼을 때만 고치면 됩니다</span></div>';
    h += '<div class="li"><span>지금 매핑</span><b class="num">' + n0(DATA.skuMap.length) + '줄</b></div><div class="li"><span>매핑표에 없는 옵션</span><b class="num">' + (un.length ? '<span class="warn">' + un.length + '종</span>' : '없음') + '</b></div>';
    h += '<div class="aipick" style="margin-top:14px"><button type="button" class="chip" data-act="mptpl">매핑표 받기 (엑셀)</button><label class="chip filebtn">매핑표 올리기<input type="file" accept=".xlsx,.xls" data-act="mpxls" hidden></label><span class="zero">한꺼번에 많이 고칠 때는 엑셀, 몇 줄만 고칠 때는 아래에서 바로</span></div>';
    if (MP.msg) h += '<p class="note"><b>' + esc(MP.msg) + '</b></p>';
    if (MP.err) h += '<p class="note"><b class="warn">' + esc(MP.err) + '</b></p>';
    h += mpEditHtml(un);
    if (MP.plan) {
      var st = MP.plan.merged.stat, P = MP.plan.P, ch = st.added + st.changed;
      h += '<div class="plan"><p><b>' + esc(MP.plan.name) + '</b></p><p><b>새로 추가 ' + st.added + '줄, SKU코드가 바뀌는 줄 ' + st.changed + '줄</b>, 같은 값 ' + st.same + '줄, 파일에 없어서 그대로 두는 줄 ' + st.kept + '줄</p>';
      var skip = []; if (P.empty) skip.push('SKU코드가 빈 줄 ' + P.empty + '개'); if (P.dup) skip.push('중복 ' + P.dup + '줄'); if (P.bad) skip.push('상품번호가 이상한 줄 ' + P.bad + '개');
      if (skip.length) h += '<p class="zero">건너뜀: ' + skip.join(', ') + '</p>';
      if (MP.plan.changes.length) h += '<p class="zero">' + MP.plan.changes.slice(0, 6).map(esc).join(' / ') + (MP.plan.changes.length > 6 ? ' 외 ' + (MP.plan.changes.length - 6) + '줄' : '') + '</p>';
      h += '</div><div class="plan-f"><span>' + (backupDay() !== today() ? '저장 전에 백업 파일을 자동으로 받습니다' : '') + '</span><button type="button" class="chip" data-act="mpno">취소</button><button type="button" class="btn" data-act="mpsave"' + (MP.saving || !ch ? ' disabled' : '') + '>' + (MP.saving ? '저장 중…' : ch ? '저장' : '바뀌는 줄 없음') + '</button></div>';
    }
    return h + '</section>';
  }
  function mapTemplate() {
    loadXlsx().then(function () {
      var X = root.XLSX, st = C.skuMapStats(DATA), aoa = [['확인', '구분', '네이버 상품번호', '상품명', '옵션값', '옵션 원문 예시', '2년 판매수량', '최근 주문일', '확정 SKU코드 (여기만 수정)', '코드명 (참고)', '근거', '비고']];
      C.skuUnmappedList(DATA).forEach(function (u) { aoa.push(['⚠️ 새 옵션', '', u.prodId, u.name, u.val, u.raw, u.qty, u.last, '', '', '', '매핑표에 없는 옵션: SKU코드를 채워 주세요']); });
      DATA.skuMap.forEach(function (r) { var x = st[r.k] || { q: 0, last: '', raw: '' }; aoa.push([(r.codes && r.codes.length) ? '✅' : '미상', r.typ || '', r.prodId, r.pname || '', r.val, x.raw, x.q, x.last, C.skuCodeText(r), (r.names || []).join(' + '), '', r.note || '']); });
      var ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = [6, 12, 15, 44, 26, 44, 11, 12, 30, 40, 10, 48].map(function (w) { return { wch: w }; });
      for (var i = 1; i < aoa.length; i++) { var c = ws[X.utils.encode_cell({ r: i, c: 2 })]; if (c) { c.t = 's'; c.v = String(c.v); } }
      var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, '매핑초안');
      X.writeFile(wb, '톰토미_옵션_SKU_매핑_' + today().replace(/-/g, '') + '.xlsx');
    }).catch(function (e) { MP.err = e && e.message; render(); });
  }
  function mapUpload(file) {
    if (!file) return;
    MP.err = ''; MP.msg = ''; MP.plan = null;
    loadXlsx().then(function () { return readFile(file); }).then(function (buf) {
      var X = root.XLSX, wb = X.read(buf, { type: 'array' }), sn = wb.SheetNames.filter(function (n) { return n.indexOf('매핑') >= 0; })[0] || wb.SheetNames[0];
      var P = C.skuMapParse(X.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: '', raw: false }));
      if (!P) throw new Error('"네이버 상품번호", "옵션값", "확정 SKU코드" 칸을 찾지 못했습니다. [매핑표 받기]로 받은 파일을 써 주세요.');
      if (!P.rows.length) throw new Error('읽을 수 있는 줄이 없습니다 (SKU코드가 채워진 줄이 없음).');
      var prev = {}; DATA.skuMap.forEach(function (r) { prev[r.k] = r; });
      var changes = P.rows.filter(function (r) { return !prev[r.k] || C.skuCodeText(prev[r.k]) !== C.skuCodeText(r); }).map(function (r) { return r.prodId + ' ' + r.val + ': ' + (prev[r.k] ? C.skuCodeText(prev[r.k]) + ' → ' : '새로 ') + C.skuCodeText(r); });
      MP.plan = { name: file.name.normalize('NFC'), P: P, merged: C.skuMapMerge(DATA.skuMap, P.rows), changes: changes };
    }).catch(function (e) { MP.err = '매핑표를 읽지 못했습니다: ' + (e && e.message); }).then(render);
  }
  function mapSave() {
    var pl = MP.plan; if (!pl || MP.saving) return;
    var needBk = backupDay() !== today();
    MP.saving = true; MP.err = ''; render();
    (needBk ? downloadBackup('매핑표 저장 전 자동 백업') : Promise.resolve()).then(function () { return root.TTData.saveRows([{ channel: 'skuMap', date: 'map', data: pl.merged.rows }]); }).then(function () {
      MP.msg = '매핑표를 저장했습니다 (전체 ' + pl.merged.rows.length + '줄, 추가 ' + pl.merged.stat.added + ', 변경 ' + pl.merged.stat.changed + ')' + (needBk ? '. 저장 전에 백업 파일을 받았습니다.' : '.'); MP.plan = null;
      return reloadData();
    }).catch(function (e) { MP.err = '저장하지 못했습니다. ' + (e && e.message); }).then(function () { MP.saving = false; render(); });
  }
  /* ───────── 옵션 매핑 바로 고치기 (엑셀 없이) ─────────
   * 새 옵션 채우기, 기존 줄 고치기, 줄 지우기. 저장은 엑셀 올리기와 같은 skuMap 'map' 줄에 전체 목록을 다시 쓴다
   * (고친 한 줄만 바뀌고 나머지 줄은 그대로). 그날 첫 저장이면 먼저 백업을 받는다.
   * 품목 후보: 품목 목록(원가표, 기본 품목, 기존 매핑, 기타몰) 전체. 쿠팡 전용 묶음 코드(CP:)는 뺀다.
   */
  function mpCands() { return itemOrder().filter(function (c) { return c.indexOf('CP:') !== 0; }); }
  function mpName(c) { var m = C.itemMaster(DATA)[c]; return m && m.name ? m.name : ''; }
  function mpLabel(c) { return (C.isNoErp(c) ? '코드 없음' : c) + ' ' + mpName(c); }
  function mpPartsText(parts) { return (parts || []).map(function (x) { return esc(mpLabel(x.c).trim()) + (x.q > 1 ? ' <b>×' + x.q + '</b>' : ''); }).join(' + '); }
  function mpRefresh() { var el = document.getElementById('mpcard'); if (el) el.outerHTML = mapCardHtml(); else render(); }
  function mpSug() {
    var q = (MP.ed && MP.ed.sq || '').trim().toLowerCase(); if (!q) return '';
    var words = q.split(/\s+/), have = {}; MP.ed.parts.forEach(function (x) { have[x.c] = 1; });
    var hits = mpCands().filter(function (c) { if (have[c]) return false; var t = (c + ' ' + mpName(c)).toLowerCase(); return words.every(function (w) { return t.indexOf(w) >= 0; }); }).slice(0, 8);
    if (!hits.length) return '<div class="aisug-none">검색 결과가 없습니다</div>';
    return hits.map(function (c, i) { return '<button type="button" role="option" class="aisug-i' + (i === 0 ? ' first' : '') + '" data-act="mppick" data-key="' + esc(c) + '"><span>' + esc(mpLabel(c)) + '</span><small>추가</small></button>'; }).join('');
  }
  function mpFormHtml(nc) {
    var e = MP.ed, h = '<tr class="iaform"><td colspan="' + nc + '"><b class="plh">' + (e.isNew ? '새 옵션 채우기' : '매핑 고치기') + '<small>' + esc(e.prodId + ' / ' + e.val) + '</small></b>';
    h += '<p class="note">이 옵션 1개가 팔리면 어떤 품목이 몇 개 나가는지 넣어 주세요. 세트 상품은 품목을 여러 개 넣으면 됩니다.</p>';
    if (e.parts.length) {
      h += '<div class="mpparts">';
      e.parts.forEach(function (x, i) { h += '<div class="mppart"><span>' + esc(mpLabel(x.c)) + '</span><label>수량 <input type="number" min="1" step="1" inputmode="numeric" data-mpq="' + i + '" value="' + x.q + '" aria-label="' + esc(mpLabel(x.c)) + ' 수량"></label><button type="button" class="chip" data-act="mpprm" data-key="' + i + '">빼기</button></div>'; });
      h += '</div>';
    } else h += '<p class="zero">아직 넣은 품목이 없습니다.</p>';
    h += '<div class="aibox mpsearch"><input type="search" data-act="mpsq" value="' + esc(e.sq || '') + '" placeholder="' + (e.parts.length ? '+ 품목 추가: ' : '') + '품목코드나 품목명으로 검색 (예: 사운드, SOMD-0018)" autocomplete="off" aria-controls="mpsug"><div id="mpsug" class="aisug" role="listbox"' + ((e.sq || '').trim() ? '' : ' hidden') + '>' + mpSug() + '</div></div>';
    if (MP.edErr) h += '<p class="note"><b class="warn">' + esc(MP.edErr) + '</b></p>';
    h += '<div class="plan-f"><span>' + (backupDay() !== today() ? '저장 전에 백업 파일을 자동으로 받습니다' : '') + '</span><button type="button" class="chip" data-act="mpedno">취소</button><button type="button" class="btn" data-act="mpedsave"' + (MP.saving || !e.parts.length ? ' disabled' : '') + '>' + (MP.saving ? '저장 중…' : '저장') + '</button></div>';
    return h + '</td></tr>';
  }
  function mpEditHtml(un) {
    var h = '';
    if (un.length) {
      h += '<b class="plh">새 옵션 채우기<small>매핑표에 없는 옵션 ' + un.length + '종 (판매 수량 많은 순). 이 옵션의 판매는 지금 "품목 미지정"으로 잡힙니다</small></b>';
      h += '<div class="scroll"><table class="tbl wrap"><thead><tr><th scope="col">상품번호</th><th scope="col">상품명</th><th scope="col">옵션 원문</th><th scope="col" class="r">판매 수량</th><th scope="col">최근 주문</th><th scope="col" class="r">관리</th></tr></thead><tbody>';
      un.forEach(function (u) {
        var on = MP.ed && MP.ed.k === u.k;
        h += '<tr' + (on ? ' class="on"' : '') + '><td class="num">' + esc(u.prodId) + '</td><td>' + esc(u.name) + '</td><td>' + esc(u.raw) + '</td><td class="r num">' + n0(u.qty) + '</td><td class="num">' + dot(u.last) + '</td><td class="r pact"><button type="button" class="chip" data-act="mpnew" data-key="' + esc(u.k) + '">SKU 채우기</button></td></tr>';
        if (on) h += mpFormHtml(6);
      });
      h += '</tbody></table></div>';
    }
    if (!DATA.skuMap.length) return h;
    h += '<div class="aipick" style="margin-top:14px"><button type="button" class="chip" data-act="mpopen" aria-expanded="' + !!MP.open + '">' + (MP.open ? '기존 매핑 접기' : '기존 매핑 ' + n0(DATA.skuMap.length) + '줄 보기, 고치기') + '</button>';
    if (MP.open) h += '<div class="aibox"><input type="search" data-act="mpq" value="' + esc(MP.q || '') + '" placeholder="상품명, 옵션, SKU코드로 찾기" autocomplete="off" aria-label="기존 매핑 찾기"></div>';
    h += '</div>';
    if (MP.open) h += '<div id="mptbl">' + mpTableHtml() + '</div>';
    return h;
  }
  function mpList() {
    var q = (MP.q || '').trim().toLowerCase(), words = q ? q.split(/\s+/) : [];
    return DATA.skuMap.filter(function (r) {
      if (!words.length) return true;
      var t = [r.prodId, r.pname, r.val, C.skuCodeText(r), (r.names || []).join(' '), (r.codes || []).map(function (c) { return mpName(c.c); }).join(' ')].join(' ').toLowerCase();
      return words.every(function (w) { return t.indexOf(w) >= 0; });
    });
  }
  function mpTableHtml() {
    var list = mpList(), pg = pageOf(list, 10, 'mpage'), st = C.skuMapStats(DATA), nc = 5, h = '';
    h += '<div class="scroll"><table class="tbl wrap"><thead><tr><th scope="col">상품번호</th><th scope="col">상품명 / 옵션</th><th scope="col">품목 (SKU)</th><th scope="col" class="r">2년 판매</th><th scope="col" class="r">관리</th></tr></thead><tbody>';
    if (!list.length) h += '<tr><td colspan="' + nc + '" class="none">검색 결과가 없습니다.</td></tr>';
    pg.rows.forEach(function (r) {
      var x = st[r.k] || { q: 0 }, on = MP.ed && MP.ed.k === r.k;
      h += '<tr' + (on ? ' class="on"' : '') + '><td class="num">' + esc(r.prodId) + '</td><td>' + (r.pname ? esc(r.pname) + '<small class="iasub">' : '<small class="iasub">') + esc(r.val) + '</small></td><td>' + (r.codes && r.codes.length ? mpPartsText(r.codes.map(function (c) { return { c: c.c, q: c.q || 1 }; })) : '<span class="zero">-</span>') + '</td><td class="r num">' + n0(x.q) + '</td>';
      h += '<td class="r pact">' + (MP.delAsk === r.k ? '<button type="button" class="chip danger" data-act="mpdel" data-key="' + esc(r.k) + '">정말 지우기</button><button type="button" class="chip" data-act="mpdelno">취소</button>'
        : '<button type="button" class="chip" data-act="mpedit" data-key="' + esc(r.k) + '">고치기</button><button type="button" class="chip" data-act="mpdelask" data-key="' + esc(r.k) + '">지우기</button>') + '</td></tr>';
      if (MP.delAsk === r.k) h += '<tr class="iaform"><td colspan="' + nc + '"><p class="note"><b class="warn">이 줄을 지우면 이 옵션의 판매(' + n0(x.q) + '개)가 다시 "품목 미지정"으로 잡힙니다.</b> 잘못 지우면 위의 [새 옵션 채우기]에 다시 나타나니 거기서 다시 채우면 됩니다.</p></td></tr>';
      if (on) h += mpFormHtml(nc);
    });
    h += '</tbody></table></div>' + pagerHtml(pg, list);
    return h;
  }
  function mpStart(k, isNew) {
    MP.edErr = ''; MP.delAsk = ''; MP.msg = ''; MP.err = '';
    if (isNew) {
      var u = C.skuUnmappedList(DATA).filter(function (x) { return x.k === k; })[0]; if (!u) return;
      MP.ed = { k: k, isNew: true, prodId: u.prodId, val: u.val, pname: u.name, parts: [], sq: '' };
    } else {
      var r = DATA.skuMap.filter(function (x) { return x.k === k; })[0]; if (!r) return;
      MP.ed = { k: k, isNew: false, prodId: r.prodId, val: r.val, pname: r.pname || '', parts: (r.codes || []).map(function (c) { return { c: c.c, q: c.q || 1 }; }), sq: '' };
    }
  }
  function mpWrite(rows, msg) {
    if (MP.saving) return;
    var needBk = backupDay() !== today();
    MP.saving = true; MP.err = ''; mpRefresh();
    (needBk ? downloadBackup('매핑표 저장 전 자동 백업') : Promise.resolve()).then(function () { return root.TTData.saveRows([{ channel: 'skuMap', date: 'map', data: rows }]); }).then(function () {
      MP.msg = msg + (needBk ? ' 저장 전에 백업 파일을 받았습니다.' : ''); MP.ed = null; MP.delAsk = '';
      return reloadData();
    }).catch(function (e) { MP.err = '저장하지 못했습니다. ' + (e && e.message); }).then(function () { MP.saving = false; render(); });
  }
  function mpEdSave() {
    var e = MP.ed; if (!e || MP.saving) return;
    var cand = {}; mpCands().forEach(function (c) { cand[c] = 1; });
    var bad = e.parts.filter(function (x) { return !cand[x.c]; });
    if (!e.parts.length) { MP.edErr = '품목을 하나 이상 넣어 주세요.'; mpRefresh(); return; }
    if (bad.length) { MP.edErr = '품목 목록에 없는 코드라 저장하지 않았습니다: ' + bad.map(function (x) { return x.c; }).join(', '); mpRefresh(); return; }
    if (e.parts.some(function (x) { return !(x.q >= 1 && Math.floor(x.q) === x.q); })) { MP.edErr = '수량은 1 이상의 정수로 넣어 주세요.'; mpRefresh(); return; }
    var codes = e.parts.map(function (x) { return { c: x.c, q: x.q }; }), names = e.parts.map(function (x) { return mpName(x.c); });
    if (names.some(function (n) { return !n; })) names = [];
    var rows, prev = DATA.skuMap.filter(function (r) { return r.k === e.k; })[0];
    if (prev) rows = DATA.skuMap.map(function (r) { return r.k === e.k ? Object.assign({}, r, { codes: codes, names: names }) : r; });
    else rows = DATA.skuMap.concat([{ k: e.k, prodId: e.prodId, val: e.val, typ: '', pname: e.pname, codes: codes, names: names, note: '대시보드에서 직접 입력 ' + today() }]);
    mpWrite(rows, (prev ? '고쳤습니다' : '새 옵션을 채웠습니다') + ': ' + e.prodId + ' ' + e.val + ' → ' + C.skuCodeText({ codes: codes }) + '.');
  }
  function mpDel(k) {
    var r = DATA.skuMap.filter(function (x) { return x.k === k; })[0]; if (!r) return;
    mpWrite(DATA.skuMap.filter(function (x) { return x.k !== k; }), '지웠습니다: ' + r.prodId + ' ' + r.val + ' (' + C.skuCodeText(r) + ').');
  }
  /* ───────── 슬랙 웹훅 주소 등록 (슬랙 리포트 안, v5에서 옮김) ───────── */
  var WH = { state: 'idle', url: '', msg: '', err: '', saving: false };
  function hookLoad() { if (WH.state !== 'idle') return; WH.state = 'loading'; root.TTData.loadWebhook().then(function (u) { WH.url = u || ''; }).catch(function () { WH.url = ''; }).then(function () { WH.state = 'ready'; if (S.view === 'slack') { var el = document.getElementById('whstat'); if (el) el.innerHTML = hookStat(); } }); }
  function hookStat() { return WH.state !== 'ready' ? '확인 중…' : WH.url ? '설정됨: ' + esc(WH.url.slice(0, 46)) + '…' : '<b class="warn">아직 설정되지 않았습니다</b>'; }
  function hookCardHtml() {
    hookLoad();
    var h = '<section class="card" aria-label="슬랙 웹훅 주소"><div class="card-h"><h2>슬랙 웹훅 주소</h2><span class="hint">리포트를 보낼 슬랙 채널의 주소입니다. 한 번만 등록하면 됩니다</span></div>';
    h += '<p class="note">지금 상태: <span id="whstat">' + hookStat() + '</span></p>';
    h += '<div class="aipick"><div class="aibox"><input id="whurl" type="url" placeholder="https://hooks.slack.com/services/… (바꿀 때만 붙여넣기)" autocomplete="off"></div><button type="button" class="btn" data-act="whsave"' + (WH.saving ? ' disabled' : '') + '>' + (WH.saving ? '저장 중…' : '저장') + '</button></div>';
    if (WH.msg) h += '<p class="note"><b>' + esc(WH.msg) + '</b></p>';
    if (WH.err) h += '<p class="note"><b class="warn">' + esc(WH.err) + '</b></p>';
    return h + '<p class="note">이 주소를 아는 사람은 누구나 그 채널에 글을 보낼 수 있으니 다른 곳에 붙여넣지 마세요.</p></section>';
  }
  var WF = { state: 'idle', url: '', msg: '', err: '', saving: false };
  function fbHookLoad() { if (WF.state !== 'idle') return; WF.state = 'loading'; root.TTData.loadFeedbackHook().then(function (u) { WF.url = u || ''; }).then(function () { WF.state = 'ready'; if (S.view === 'feedback') { var el = document.getElementById('wfstat'); if (el) el.innerHTML = fbHookStat(); } }); }
  function fbHookStat() { return WF.state !== 'ready' ? '확인 중…' : WF.url ? '설정됨: ' + esc(WF.url.slice(0, 46)) + '…' : '아직 없음 (제보는 저장되지만 슬랙 알림은 가지 않습니다)'; }
  function fbHookCardHtml() {
    fbHookLoad();
    var h = '<section class="card" aria-label="제보 알림 받을 곳"><div class="card-h"><h2>제보 알림 받을 곳 (슬랙 웹훅)</h2><span class="hint">제보가 들어오면 여기로만 알림이 갑니다. 리포트 채널로는 보내지 않습니다</span></div>';
    h += '<p class="note">지금 상태: <span id="wfstat">' + fbHookStat() + '</span></p>';
    h += '<div class="aipick"><div class="aibox"><input id="wfurl" type="url" placeholder="https://hooks.slack.com/… (DM이나 나만 있는 채널의 웹훅)" autocomplete="off"></div><button type="button" class="btn" data-act="wfsave"' + (WF.saving ? ' disabled' : '') + '>' + (WF.saving ? '저장 중…' : '저장') + '</button>' + (WF.url ? '<button type="button" class="chip" data-act="wfoff">알림 끄기</button>' : '') + '</div>';
    if (WF.msg) h += '<p class="note"><b>' + esc(WF.msg) + '</b></p>';
    if (WF.err) h += '<p class="note"><b class="warn">' + esc(WF.err) + '</b></p>';
    return h + '</section>';
  }
  function fbHookSave(u) {
    WF.msg = ''; WF.err = '';
    if (u && u.indexOf('https://hooks.slack.com/') !== 0) { WF.err = '슬랙 웹훅 주소는 https://hooks.slack.com/ 으로 시작합니다.'; render(); return; }
    WF.saving = true; render();
    root.TTData.saveRows([{ channel: 'slackConfig', date: 'feedback', data: [{ fbUrl: u }] }]).then(function () { WF.url = u; WF.state = 'ready'; WF.msg = u ? '저장했습니다. 이제 제보 알림은 여기로만 갑니다.' : '제보 슬랙 알림을 껐습니다. 제보는 그대로 저장됩니다.'; }, function (e) { WF.err = '저장하지 못했습니다. ' + (e && e.message); }).then(function () { WF.saving = false; render(); });
  }
  function hookSave() {
    var el = document.getElementById('whurl'), u = el ? el.value.trim() : '';
    WH.msg = ''; WH.err = '';
    if (u.indexOf('https://hooks.slack.com/services/') !== 0) { WH.err = '슬랙 웹훅 주소는 https://hooks.slack.com/services/ 로 시작합니다. 주소를 다시 확인해 주세요.'; render(); return; }
    WH.saving = true; render();
    root.TTData.saveRows([{ channel: 'slackConfig', date: 'webhook', data: [{ url: u }] }]).then(function () {
      try { localStorage.setItem('tt_slack_webhook', u); } catch (e) { /* 브라우저 저장은 안 돼도 클라우드에 있으면 된다 */ }
      WH.url = u; WH.state = 'ready'; WH.msg = '웹훅 주소를 저장했습니다.';
    }).catch(function (e) { WH.err = '저장하지 못했습니다. ' + (e && e.message); }).then(function () { WH.saving = false; render(); });
  }

  /* ───────── 기타몰 매출 입력 (관리 메뉴, 2026-11-27 구글 시트 대신) ─────────
   * 저장: channel otherSale, date = 입력 id, data [{ d(판매일), id, m(몰), product, code, qty, a(매출액), memo, updated, del }]
   * 지우기는 del 표시만. 엑셀 올리기는 같은 줄(날짜, 몰, 상품명, 품목코드, 수량, 매출액)이 이미 있으면 건너뜀
   */
  var OS = { form: null, edit: '', delAsk: '', mall: '', msg: '', err: '', saving: false, plan: null };
  var OS_HEAD = ['날짜', '몰', '상품명', '품목코드', '수량', '매출액', '메모'];
  function osRaw(id) { var r = null; (RAW.otherSale || []).forEach(function (e) { if (e && e.id === id && (!r || String(e.updated || '') >= String(r.updated || ''))) r = e; }); return r; }
  function osFormOf(e) { return e ? { id: e.id, d: e.d, m: e.m === '(몰 미지정)' ? '' : e.m, product: e.product, code: e.code, qty: String(e.qty || ''), a: String(e.a || ''), memo: e.memo || '' } : { id: '', d: today(), m: OS.mall || '', product: '', code: '', qty: '1', a: '', memo: '' }; }
  function osKey(e) { return [C.normDate(e.d), String(e.m || '').trim(), String(e.product || '').trim(), String(e.code || '').trim().toUpperCase(), C.num(e.qty), C.num(e.a)].join('|'); }
  function osFormHtml(f, colspan) {
    var malls = {}; DATA.otherSale.forEach(function (e) { malls[e.m] = 1; }); ['이베이', '11번가'].forEach(function (m) { malls[m] = 1; });
    function inp(label, field, ph, type, extra) { return '<label><span>' + label + '</span><input type="' + (type || 'text') + '" data-os="' + field + '" value="' + esc(f[field]) + '" placeholder="' + esc(ph || '') + '" autocomplete="off"' + (extra || '') + '></label>'; }
    var h = '<div class="pform">' + inp('판매일', 'd', '', 'date') + inp('몰', 'm', '예: 이베이', 'text', ' list="osmalls"') + '<datalist id="osmalls">' + Object.keys(malls).filter(function (m) { return m !== '(몰 미지정)'; }).map(function (m) { return '<option value="' + esc(m) + '">'; }).join('') + '</datalist>';
    h += inp('상품명', 'product', '') + inp('품목코드', 'code', '예: SOMD-0006') + inp('수량', 'qty', '1', 'text', ' inputmode="numeric"') + inp('매출액 (원)', 'a', '0', 'text', ' inputmode="numeric"') + inp('메모', 'memo', '');
    h += '</div><p class="note" id="osmsg"' + (OS.err ? '' : ' hidden') + '><b class="warn">' + esc(OS.err) + '</b></p>';
    h += '<div class="plan-f"><span></span><button type="button" class="chip" data-act="oscancel">취소</button><button type="button" class="btn" data-act="ossave"' + (OS.saving ? ' disabled' : '') + '>' + (OS.saving ? '저장 중…' : '저장') + '</button></div>';
    return colspan ? '<tr class="iaform"><td colspan="' + colspan + '">' + h + '</td></tr>' : h;
  }
  function viewOtherSale() {
    var all = DATA.otherSale, list = all.filter(function (e) { return !OS.mall || e.m === OS.mall; }), pg = pageOf(list, 10, 'ospage'), malls = {}, tot = { n: 0, a: 0 }, h = '';
    all.forEach(function (e) { var o = malls[e.m] || (malls[e.m] = { n: 0, a: 0 }); o.n++; o.a += e.a; });
    list.forEach(function (e) { tot.n++; tot.a += e.a; });
    h += '<section class="card" aria-label="기타몰 매출"><div class="card-h"><h2>기타몰 매출</h2><span class="hint">카카오 선물하기를 뺀 몰(이베이, 11번가 등)의 주문을 여기에 적어요. 매출, 상품 화면의 기타마켓으로 들어가요</span>' + (OS.form && !OS.form.id ? '' : '<button type="button" class="btn" data-act="osnew">+ 새로 입력</button>') + '</div>';
    h += '<div class="aipick"><button type="button" class="chip" data-act="ostpl">엑셀 양식 받기</button><label class="chip filebtn">엑셀로 한 번에 올리기<input type="file" accept=".xlsx,.xls" data-act="osxls" hidden></label><span class="hint">이 화면 아무 데나 엑셀 파일을 끌어다 놓아도 돼요</span></div>';
    h += '<div class="pchips spboxes" role="group" aria-label="몰"><button type="button" class="chip" data-act="osmall" data-key="" aria-pressed="' + (!OS.mall) + '">전체 몰 <small>' + all.length + '</small></button>' + Object.keys(malls).sort().map(function (m) { return '<button type="button" class="chip" data-act="osmall" data-key="' + esc(m) + '" aria-pressed="' + (OS.mall === m) + '">' + esc(m) + ' <small>' + malls[m].n + '</small></button>'; }).join('') + '</div>';
    if (OS.msg) h += '<p class="note"><b>' + esc(OS.msg) + '</b></p>';
    if (OS.err && !OS.form) h += '<p class="note"><b class="warn">' + esc(OS.err) + '</b></p>';
    h += '</section>';
    if (OS.form && !OS.form.id) h += '<section class="card" aria-label="새로 입력"><div class="card-h"><h2>새로 입력</h2></div>' + osFormHtml(OS.form) + '</section>';
    if (OS.plan) {
      var P = OS.plan;
      h += '<section class="card" aria-label="엑셀 올리기 확인"><div class="card-h"><h2>엑셀 올리기 확인</h2><span class="hint">' + esc(P.name) + '</span></div><div class="plan"><p><b>새로 추가 ' + P.recs.length + '건</b>, 이미 있는 줄 ' + P.same + '건은 건너뜀</p>' + (P.bad.length ? '<p><b class="warn">건너뛴 줄: ' + esc(P.bad.slice(0, 6).join(', ')) + (P.bad.length > 6 ? ' 외 ' + (P.bad.length - 6) + '개' : '') + '</b></p>' : '') + '</div><div class="plan-f"><span></span><button type="button" class="chip" data-act="osplanno">취소</button><button type="button" class="btn" data-act="osplansave"' + (OS.saving || !P.recs.length ? ' disabled' : '') + '>' + (OS.saving ? '저장 중…' : '저장') + '</button></div></section>';
    }
    var nc = 8;
    h += '<section class="card flush" aria-label="기타몰 주문 목록"><div class="scroll"><table class="tbl wrap"><thead><tr><th scope="col">날짜</th><th scope="col">몰</th><th scope="col">상품명</th><th scope="col">품목코드</th><th scope="col" class="r">수량</th><th scope="col" class="r">매출액</th><th scope="col">메모</th><th scope="col" class="r">관리</th></tr></thead><tbody>';
    if (!list.length) h += '<tr><td colspan="' + nc + '" class="none">아직 입력한 주문이 없어요. [+ 새로 입력]이나 [엑셀로 한 번에 올리기]로 시작해 주세요.</td></tr>';
    pg.rows.forEach(function (e) {
      h += '<tr' + (OS.edit === e.id ? ' class="on"' : '') + '><th scope="row" class="num">' + dot(e.d) + '</th><td>' + esc(e.m) + '</td><td>' + esc(e.product) + '</td><td>' + (e.code ? '<span class="code num">' + esc(e.code) + '</span>' : '<span class="zero">-</span>') + '</td><td class="r num">' + n0(e.qty) + '</td><td class="r num b">' + n0(e.a) + '</td><td>' + esc(e.memo) + '</td>';
      h += '<td class="r pact">' + (EXPORT_ALL ? '' : OS.delAsk === e.id ? '<button type="button" class="chip danger" data-act="osdel" data-key="' + esc(e.id) + '">정말 삭제</button><button type="button" class="chip" data-act="osdelno">취소</button>' : '<button type="button" class="chip" data-act="osedit" data-key="' + esc(e.id) + '">수정</button><button type="button" class="chip" data-act="osdelask" data-key="' + esc(e.id) + '">삭제</button>') + '</td></tr>';
      if (!EXPORT_ALL && OS.edit === e.id && OS.form) h += osFormHtml(OS.form, nc);
    });
    if (list.length) h += '<tr class="sum"><th scope="row">' + (OS.mall ? '보이는 것 합계' : '합계') + '</th><td></td><td>' + tot.n + '건</td><td></td><td></td><td class="r num b">' + n0(tot.a) + '</td><td></td><td></td></tr>';
    h += '</tbody></table>' + pagerHtml(pg, true) + '</div></section>';
    return h;
  }
  function osWrite(recs, okMsg) {
    OS.saving = true; OS.err = ''; render();
    return root.TTData.saveRows(recs.map(function (r) { return { channel: 'otherSale', date: r.id, data: [r] }; })).then(function () {
      recs.forEach(function (r) { RAW.otherSale = (RAW.otherSale || []).filter(function (e) { return e && e.id !== r.id; }); RAW.otherSale.push(r); });
      DATA = C.normalize(RAW); PCACHE = { key: '', M: null }; ICACHE = { key: '', X: null }; IORDER = { key: '', list: null };
      OS.msg = okMsg; OS.form = null; OS.edit = ''; OS.delAsk = ''; OS.plan = null;
    }).catch(function (e) { OS.err = '저장하지 못했어요. ' + (e && e.message); }).then(function () { OS.saving = false; render(); });
  }
  function osRecord(f) {
    var now = new Date();
    var r = { d: C.normDate(f.d), id: f.id || 'os' + now.getTime().toString(36) + Math.random().toString(36).slice(2, 5), m: String(f.m || '').trim(), product: String(f.product || '').trim(), code: String(f.code || '').trim().toUpperCase(), qty: C.num(f.qty), a: C.num(f.a), memo: String(f.memo || '').trim(), updated: now.toISOString() };
    return r;
  }
  function osCheck(f) {
    if (!C.normDate(f.d)) return '판매일을 넣어 주세요.';
    if (!String(f.m || '').trim()) return '몰 이름을 넣어 주세요.';
    if (!String(f.product || '').trim() && !String(f.code || '').trim()) return '상품명이나 품목코드 중 하나는 넣어 주세요.';
    var a = Number(String(f.a).replace(/[,\s원]/g, '')), q = Number(String(f.qty).replace(/[,\s개]/g, ''));
    if (!isFinite(a) || a < 0 || String(f.a).trim() === '') return '매출액을 0 이상의 숫자로 넣어 주세요.';
    if (!isFinite(q) || q < 0) return '수량을 0 이상의 숫자로 넣어 주세요.';
    return '';
  }
  function osSave() {
    var f = OS.form; if (!f || OS.saving) return;
    var bad = osCheck(f); if (bad) { OS.err = bad; render(); return; }
    var rec = osRecord(f);
    if (!f.id && DATA.otherSale.some(function (e) { return osKey(e) === osKey(rec); })) { OS.err = '같은 날짜, 몰, 상품, 수량, 금액의 주문이 이미 있어요. 정말 같은 주문이 두 건이면 메모에 구분을 적어 주세요.'; if (!rec.memo) { render(); return; } }
    osWrite([rec], (f.id ? '고쳤어요: ' : '입력했어요: ') + rec.d + ' ' + rec.m + ' ' + n0(rec.a) + '원');
  }
  function osDelete(id) { var r = osRaw(id); if (!r) return; var rec = JSON.parse(JSON.stringify(r)); rec.del = 1; rec.updated = new Date().toISOString(); osWrite([rec], '삭제했어요: ' + (r.d || '') + ' ' + (r.m || '')); }
  function osTemplate() {
    loadXlsx().then(function () {
      var X = root.XLSX, rows = [OS_HEAD];
      DATA.otherSale.slice().reverse().forEach(function (e) { rows.push([e.d, e.m, e.product, e.code, e.qty, e.a, e.memo]); });
      if (rows.length === 1) rows.push([today(), '이베이', '톰토미 노래하는 공룡 아기 스티커북 (예시, 지우고 쓰세요)', 'SOMD-0006', 1, 12000, '']);
      var ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = [{ wch: 12 }, { wch: 10 }, { wch: 44 }, { wch: 12 }, { wch: 6 }, { wch: 10 }, { wch: 20 }];
      var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, '기타몰 매출');
      X.writeFile(wb, '톰토미_기타몰매출_' + today().replace(/-/g, '') + '.xlsx');
    }).catch(function (e) { OS.err = e && e.message; render(); });
  }
  function osUpload(file) {
    if (!file) return;
    OS.err = ''; OS.msg = ''; OS.plan = null;
    loadXlsx().then(function () { return readFile(file); }).then(function (buf) {
      var X = root.XLSX, wb = X.read(buf, { type: 'array', cellDates: false }), rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false });
      var hd = (rows[0] || []).map(function (v) { return String(v || '').trim(); }), col = function (k) { return hd.indexOf(k); };
      var c = { d: col('날짜'), m: col('몰') >= 0 ? col('몰') : col('채널'), product: col('상품명'), code: col('품목코드') >= 0 ? col('품목코드') : col('품번'), qty: col('수량'), a: col('매출액'), memo: col('메모') };
      if (c.d < 0 || c.m < 0 || c.a < 0) throw new Error('첫 줄에 "날짜", "몰", "매출액" 칸이 없어요. [엑셀 양식 받기]로 받은 파일을 써 주세요.');
      var have = {}; DATA.otherSale.forEach(function (e) { have[osKey(e)] = 1; });
      var P = { name: file.name.normalize('NFC'), recs: [], same: 0, bad: [] }, seen = {};
      rows.slice(1).forEach(function (r, i) {
        function g(k) { return c[k] >= 0 ? String(r[c[k]] === undefined ? '' : r[c[k]]).trim() : ''; }
        if (!g('d') && !g('product') && !g('a')) return;
        var f = { d: g('d').replace(/\s/g, ''), m: g('m'), product: g('product'), code: g('code'), qty: g('qty') || '1', a: g('a'), memo: g('memo') };
        var mdy = f.d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/); if (mdy) f.d = (mdy[3].length === 2 ? '20' + mdy[3] : mdy[3]) + '-' + mdy[1] + '-' + mdy[2]; // 엑셀이 미국식 날짜로 바꾼 경우
        var bad = osCheck(f); if (bad) { P.bad.push((i + 2) + '번째 줄 (' + bad.replace(/[.]$/, '') + ')'); return; }
        var rec = osRecord(f), k = osKey(rec);
        if (have[k] && !seen[k]) { P.same++; return; }
        seen[k] = 1; P.recs.push(rec);
      });
      OS.plan = P;
    }).catch(function (e) { OS.err = '엑셀을 읽지 못했어요: ' + (e && e.message); }).then(render);
  }
  /* ───────── 소모품, 비품 관리 (관리 메뉴) ─────────
   * 창고(박스)가 가장 큰 분류. 표: 창고(박스) | 이미지 | 품목명 | 코드 | 구매가 | 수량 | 금액 | 관리
   * 저장: channel supply (비품 1개 = 1줄, 구매가/수량이 바뀌면 hist에 이전 값을 쌓음, 삭제는 del 표시), 이미지 = channel supplyImg (480px)
   */
  var SP = { q: '', box: '', edit: '', hist: '', form: null, msg: '', err: '', saving: false, imgs: {}, imgState: 'idle', delAsk: '', plan: null };
  function spLoadImages() {
    if (SP.imgState !== 'idle') return; SP.imgState = 'loading';
    root.TTData.loadSupplyImages().then(function (m) { SP.imgs = m; SP.imgState = 'ready'; }, function () { SP.imgState = 'fail'; }).then(function () { if (S.view === 'supply') spRefresh(); });
  }
  function spGet(id) { return DATA.supply.filter(function (e) { return e.id === id; })[0] || null; }
  function spRaw(id) { var r = null; (RAW.supply || []).forEach(function (e) { if (e && e.id === id && (!r || String(e.updated || '') >= String(r.updated || ''))) r = e; }); return r; }
  function spList() {
    var q = SP.q.trim().toLowerCase(), words = q ? q.split(/\s+/) : [];
    return DATA.supply.filter(function (e) { if (SP.box && e.box !== SP.box) return false; if (!words.length) return true; var t = (e.box + ' ' + e.name + ' ' + e.code + ' ' + e.memo).toLowerCase(); return words.every(function (w) { return t.indexOf(w) >= 0; }); });
  }
  function spFormHtml(f, colspan) {
    var boxes = C.supplyBoxes(DATA.supply).map(function (b) { return b.box; }).filter(function (b) { return b !== '(창고 미지정)'; });
    function inp(label, field, ph, hint, num) { return '<label><span>' + label + '</span><input type="text"' + (num ? ' inputmode="numeric"' : '') + ' data-sp="' + field + '" value="' + esc(f[field]) + '" placeholder="' + esc(ph || '') + '" autocomplete="off"' + (field === 'box' ? ' list="spboxes"' : '') + '>' + (hint ? '<small>' + hint + '</small>' : '') + '</label>'; }
    var h = '<div class="pform">' + inp('창고 (박스)', 'box', '예: 1번 박스, 사무실 선반', '가장 큰 분류입니다. 있던 이름은 목록에서 고를 수 있어요') + '<datalist id="spboxes">' + boxes.map(function (b) { return '<option value="' + esc(b) + '">'; }).join('') + '</datalist>';
    h += inp('품목명', 'name', '예: 박스테이프') + inp('코드 (선택)', 'code', '') + inp('구매가 (원, 1개)', 'price', '0', '', true) + inp('수량', 'qty', '0', '', true) + inp('메모', 'memo', '');
    h += f.id ? '<label><span>이미지</span><input type="file" accept="image/*" data-act="spimg" data-key="' + esc(f.id) + '"><small>사진을 고르면 줄여서 바로 저장합니다</small></label>' : '<label><span>이미지</span><small>먼저 저장한 뒤 [수정]에서 넣을 수 있어요</small></label>';
    h += '</div><p class="note" id="spmsg"' + (SP.err ? '' : ' hidden') + '><b class="warn">' + esc(SP.err) + '</b></p>';
    h += '<div class="plan-f"><span></span><button type="button" class="chip" data-act="spcancel">취소</button><button type="button" class="btn" data-act="spsave"' + (SP.saving ? ' disabled' : '') + '>' + (SP.saving ? '저장 중…' : '저장') + '</button></div>';
    return colspan ? '<tr class="iaform"><td colspan="' + colspan + '">' + h + '</td></tr>' : h;
  }
  function spTableHtml() {
    var list = spList(), pg = pageOf(list, 10, 'spage'), nc = 8, h = '', prevBox = null, t = { qty: 0, amount: 0 };
    list.forEach(function (e) { t.qty += e.qty; t.amount += e.price * e.qty; });
    h += '<div class="scroll"><table class="tbl wrap iatbl sptbl"><thead><tr><th scope="col">창고 (박스)</th><th scope="col">이미지</th><th scope="col">품목명</th><th scope="col">코드</th><th scope="col" class="r">구매가</th><th scope="col" class="r">수량</th><th scope="col" class="r">금액</th><th scope="col" class="r">관리</th></tr></thead><tbody>';
    if (!list.length) h += '<tr><td colspan="' + nc + '" class="none">' + (DATA.supply.length ? '검색 결과가 없습니다.' : '아직 등록한 소모품, 비품이 없습니다. 위의 [+ 새로 등록]이나 [엑셀로 한 번에 올리기]로 시작해 주세요.') + '</td></tr>';
    pg.rows.forEach(function (e) {
      var img = SP.imgs[e.id], first = e.box !== prevBox; prevBox = e.box;
      h += '<tr' + (SP.edit === e.id ? ' class="on"' : '') + '><td class="spbox' + (first ? '' : ' same') + '">' + (first || EXPORT_ALL ? esc(e.box) : '') + '</td>';
      h += '<td class="iaimg">' + (EXPORT_ALL ? (img ? '있음' : '') : img ? '<img class="ithumb" src="' + img + '" alt="' + esc(e.name) + '" data-big="1" tabindex="0">' : '<span class="ithumb none" aria-label="이미지 없음"></span>') + '</td>';
      h += '<th scope="row">' + esc(e.name) + (e.memo && !EXPORT_ALL ? '<small class="iasub">' + esc(e.memo) + '</small>' : '') + '</th><td>' + (e.code ? esc(e.code) : '<span class="zero">-</span>') + '</td>';
      h += '<td class="r num">' + n0(e.price) + '</td><td class="r num b">' + n0(e.qty) + '</td><td class="r num">' + n0(e.price * e.qty) + '</td>';
      h += '<td class="r pact">' + (SP.delAsk === e.id ? '<button type="button" class="chip danger" data-act="spdel" data-key="' + esc(e.id) + '">정말 삭제</button><button type="button" class="chip" data-act="spdelno">취소</button>'
        : '<button type="button" class="chip" data-act="spedit" data-key="' + esc(e.id) + '">수정</button><button type="button" class="chip" data-act="sphist" data-key="' + esc(e.id) + '" aria-expanded="' + (SP.hist === e.id) + '">이력</button><button type="button" class="chip" data-act="spdelask" data-key="' + esc(e.id) + '">삭제</button>') + '</td></tr>';
      if (EXPORT_ALL) return;
      if (SP.edit === e.id && SP.form) h += spFormHtml(SP.form, nc);
      if (SP.hist === e.id) {
        var hs = (e.hist || []).slice().reverse();
        h += '<tr class="iaform"><td colspan="' + nc + '"><b class="plh">구매가, 수량 이력</b>' + (hs.length ? '<table class="tbl"><thead><tr><th scope="col">바꾼 때</th><th scope="col" class="r">구매가</th><th scope="col" class="r">수량</th></tr></thead><tbody><tr><th scope="row">지금 <span class="chtag on">최신</span></th><td class="r num">' + n0(e.price) + '</td><td class="r num">' + n0(e.qty) + '</td></tr>' + hs.map(function (x) { return '<tr><th scope="row" class="num">' + esc(x.at || '') + ' 전까지</th><td class="r num">' + n0(x.price) + '</td><td class="r num">' + n0(x.qty) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="note">아직 바뀐 적이 없습니다.</p>') + '</td></tr>';
      }
    });
    if (list.length) h += '<tr class="sum"><th scope="row">' + (SP.q.trim() || SP.box ? '보이는 것 합계' : '합계') + '</th><td></td><td>' + list.length + '개 품목</td><td></td><td></td><td class="r num">' + n0(t.qty) + '</td><td class="r num b">' + n0(t.amount) + '</td><td></td></tr>';
    return h + '</tbody></table>' + pagerHtml(pg, true) + '</div>';
  }
  function spRefresh() { var t = document.getElementById('sptbl'); if (t) t.innerHTML = spTableHtml(); else render(); }
  function viewSupply() {
    spLoadImages();
    var boxes = C.supplyBoxes(DATA.supply), tot = { n: DATA.supply.length, amount: 0 }, h = '';
    boxes.forEach(function (b) { tot.amount += b.amount; });
    h += '<section class="card" aria-label="소모품, 비품 관리"><div class="card-h"><h2>소모품, 비품 관리</h2><span class="hint">창고 ' + boxes.length + '곳, 품목 ' + tot.n + '개, 금액 합계 ' + n0(tot.amount) + '원</span>' + (SP.form && !SP.form.id ? '' : '<button type="button" class="btn" data-act="spnew">+ 새로 등록</button>') + '</div>';
    h += '<div class="aipick"><label for="spq">검색</label><div class="aibox"><input id="spq" type="search" data-act="spq" value="' + esc(SP.q) + '" placeholder="창고, 품목명, 코드, 메모로 검색" autocomplete="off"></div>';
    h += '<button type="button" class="chip" data-act="sptpl">엑셀 양식 받기</button><label class="chip filebtn">엑셀로 한 번에 올리기<input type="file" accept=".xlsx,.xls" data-act="spxls" hidden></label></div>';
    h += '<div class="pchips spboxes" role="group" aria-label="창고 (박스)"><button type="button" class="chip" data-act="spbox" data-key="" aria-pressed="' + (!SP.box) + '">전체 창고</button>' + boxes.map(function (b) { return '<button type="button" class="chip" data-act="spbox" data-key="' + esc(b.box) + '" aria-pressed="' + (SP.box === b.box) + '">' + esc(b.box) + ' <small>' + b.n + '</small></button>'; }).join('') + '</div>';
    if (SP.msg) h += '<p class="note"><b>' + esc(SP.msg) + '</b></p>';
    if (SP.err && !SP.form) h += '<p class="note"><b class="warn">' + esc(SP.err) + '</b></p>';
    h += '</section>';
    if (SP.form && !SP.form.id) h += '<section class="card" aria-label="새로 등록"><div class="card-h"><h2>새로 등록</h2></div>' + spFormHtml(SP.form) + '</section>';
    if (SP.plan) {
      var P = SP.plan;
      h += '<section class="card" aria-label="엑셀 올리기 확인"><div class="card-h"><h2>엑셀 올리기 확인</h2><span class="hint">' + esc(P.name) + '</span></div><div class="plan"><p><b>새로 추가 ' + P.add + '개, 바뀌는 것 ' + P.change + '개</b>, 그대로 ' + P.same + '개</p>' + (P.bad.length ? '<p><b class="warn">건너뛴 줄: ' + esc(P.bad.slice(0, 6).join(', ')) + (P.bad.length > 6 ? ' 외 ' + (P.bad.length - 6) + '개' : '') + '</b></p>' : '') + '<p class="zero">같은 창고, 같은 품목명이면 같은 품목으로 봅니다. 엑셀에 없는 품목은 지우지 않습니다.</p></div><div class="plan-f"><span></span><button type="button" class="chip" data-act="spplanno">취소</button><button type="button" class="btn" data-act="spplansave"' + (SP.saving || !(P.add + P.change) ? ' disabled' : '') + '>' + (SP.saving ? '저장 중…' : '저장') + '</button></div></section>';
    }
    h += '<section class="card flush" aria-label="소모품, 비품 목록"><div id="sptbl">' + spTableHtml() + '</div></section>';
    h += '<span class="note tight">금액 = 구매가 × 수량. 이미지에 마우스를 올리면 크게 보입니다. 구매가나 수량을 바꾸면 이전 값은 [이력]에 남습니다.</span>';
    return h;
  }
  function spRecord(f, prev) { // 저장할 줄 하나 만들기. 구매가/수량이 바뀌면 이전 값을 이력에 쌓는다
    var price = iaNum(f.price), qty = iaNum(f.qty), now = new Date(), at = today() + ' ' + now.toTimeString().slice(0, 5);
    var rec = { d: f.id || 'sp' + now.getTime().toString(36) + Math.random().toString(36).slice(2, 5), box: f.box.trim(), name: f.name.trim(), code: f.code.trim(), price: price || 0, qty: qty || 0, memo: f.memo.trim(), hist: prev ? (prev.hist || []).slice() : [], updated: now.toISOString() };
    rec.id = rec.d;
    if (prev && (C.num(prev.price) !== rec.price || C.num(prev.qty) !== rec.qty)) rec.hist.push({ at: at, price: C.num(prev.price), qty: C.num(prev.qty) });
    return rec;
  }
  function spWrite(recs, okMsg) {
    SP.saving = true; SP.err = ''; render();
    return root.TTData.saveRows(recs.map(function (r) { return { channel: 'supply', date: r.id, data: [r] }; })).then(function () {
      recs.forEach(function (r) { RAW.supply = (RAW.supply || []).filter(function (e) { return e && e.id !== r.id; }); RAW.supply.push(r); });
      DATA.supply = C.supplyList(RAW.supply); SP.msg = okMsg; SP.form = null; SP.edit = ''; SP.delAsk = ''; SP.plan = null;
    }).catch(function (e) { SP.err = '저장하지 못했습니다. ' + (e && e.message); }).then(function () { SP.saving = false; render(); });
  }
  function spSave() {
    var f = SP.form; if (!f || SP.saving) return;
    function bad(m) { SP.err = m; if (f.id) spRefresh(); else render(); }
    if (!f.box.trim()) return bad('창고(박스)를 적어 주세요.');
    if (!f.name.trim()) return bad('품목명을 적어 주세요.');
    var p = iaNum(f.price), q = iaNum(f.qty);
    if ((p !== null && !(p >= 0)) || (q !== null && !(q >= 0))) return bad('구매가와 수량은 0 이상의 숫자로 적어 주세요.');
    if (!f.id && DATA.supply.some(function (e) { return e.box === f.box.trim() && e.name === f.name.trim(); })) return bad('같은 창고에 같은 이름의 품목이 이미 있습니다. 그 품목의 [수정]을 눌러 주세요.');
    spWrite([spRecord(f, f.id ? spRaw(f.id) : null)], (f.id ? '고쳤습니다: ' : '등록했습니다: ') + f.name.trim());
  }
  function spDelete(id) { var r = spRaw(id); if (!r) return; var rec = {}; Object.keys(r).forEach(function (k) { rec[k] = r[k]; }); rec.del = 1; rec.updated = new Date().toISOString(); spWrite([rec], '삭제했습니다: ' + r.name); }
  function spFormOf(e) { return e ? { id: e.id, box: e.box === '(창고 미지정)' ? '' : e.box, name: e.name, code: e.code, price: String(e.price || ''), qty: String(e.qty || ''), memo: e.memo || '' } : { id: '', box: SP.box || '', name: '', code: '', price: '', qty: '', memo: '' }; }
  function spImage(id, file) {
    if (!file) return;
    fbShrink(file, 480).then(function (url) {
      return root.TTData.saveRows([{ channel: 'supplyImg', date: id, data: [{ d: id, id: id, img: url, updated: new Date().toISOString() }] }]).then(function () { SP.imgs[id] = url; SP.err = ''; SP.msg = '이미지를 저장했습니다.'; });
    }).catch(function (e) { SP.err = '이미지를 저장하지 못했습니다. ' + (e && e.message); }).then(spRefresh);
  }
  var SP_HEAD = ['창고 (박스)', '품목명', '코드', '구매가', '수량', '메모'];
  function spTemplate() {
    loadXlsx().then(function () {
      var X = root.XLSX, rows = [SP_HEAD];
      DATA.supply.forEach(function (e) { rows.push([e.box === '(창고 미지정)' ? '' : e.box, e.name, e.code, e.price, e.qty, e.memo]); });
      if (rows.length === 1) rows.push(['1번 박스', '박스테이프 (예시, 지우고 쓰세요)', '', 1500, 10, '']);
      var ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = [{ wch: 18 }, { wch: 36 }, { wch: 12 }, { wch: 10 }, { wch: 8 }, { wch: 30 }];
      var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, '소모품 비품');
      X.writeFile(wb, '톰토미_소모품비품_' + today().replace(/-/g, '') + '.xlsx');
    }).catch(function (e) { SP.err = e && e.message; render(); });
  }
  function spUpload(file) {
    if (!file) return;
    SP.err = ''; SP.msg = ''; SP.plan = null;
    loadXlsx().then(function () { return readFile(file); }).then(function (buf) {
      var X = root.XLSX, wb = X.read(buf, { type: 'array' }), rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
      var hd = (rows[0] || []).map(function (v) { return String(v || '').trim(); }), col = function (k) { for (var i = 0; i < hd.length; i++) if (hd[i].indexOf(k) === 0) return i; return -1; };
      var iB = col('창고'), iN = col('품목명'), iC = col('코드'), iP = col('구매가'), iQ = col('수량'), iM = col('메모');
      if (iB < 0 || iN < 0) throw new Error('첫 줄에 "창고 (박스)", "품목명" 칸이 없습니다. [엑셀 양식 받기]로 받은 파일을 써 주세요.');
      var by = {}; DATA.supply.forEach(function (e) { by[e.box + '|' + e.name] = e; });
      var P = { name: file.name.normalize('NFC'), recs: [], add: 0, change: 0, same: 0, bad: [] }, seen = {};
      rows.slice(1).forEach(function (r, i) {
        var box = String(r[iB] || '').trim(), name = String(r[iN] || '').trim(); if (!box && !name) return;
        if (!box || !name) { P.bad.push((i + 2) + '번째 줄 (창고나 품목명 빈칸)'); return; }
        if (seen[box + '|' + name]) { P.bad.push((i + 2) + '번째 줄 (같은 품목이 두 번)'); return; } seen[box + '|' + name] = 1;
        var cur = by[box + '|' + name], f = cur ? spFormOf(cur) : spFormOf(null);
        f.box = box; f.name = name;
        function take(idx, k) { if (idx < 0) return; var v = String(r[idx] === undefined ? '' : r[idx]).trim(); if (v !== '') f[k] = v; }
        take(iC, 'code'); take(iP, 'price'); take(iQ, 'qty'); take(iM, 'memo');
        var p = iaNum(f.price), q = iaNum(f.qty); if ((p !== null && !(p >= 0)) || (q !== null && !(q >= 0))) { P.bad.push((i + 2) + '번째 줄 (구매가나 수량이 숫자가 아님)'); return; }
        var rec = spRecord(f, cur ? spRaw(cur.id) : null);
        if (cur && rec.code === cur.code && rec.price === cur.price && rec.qty === cur.qty && rec.memo === (cur.memo || '')) { P.same++; return; }
        if (cur) P.change++; else P.add++;
        P.recs.push(rec);
      });
      SP.plan = P;
    }).catch(function (e) { SP.err = '엑셀을 읽지 못했습니다: ' + (e && e.message); }).then(render);
  }
  /* ───────── 버그, 개선 제보 ─────────
   * 어느 화면에서든 왼쪽 [제보하기] → 종류, 내용, 캡처(파일 고르기 또는 Cmd+V 붙여넣기) → 저장.
   * 지금 보던 메뉴, 조회 기간, 버전 등은 자동으로 붙는다. 저장: channel feedback, date = 제보 id (캡처는 긴 쪽 1280px JPEG로 줄여 같은 줄에)
   * 저장되면 슬랙 웹훅으로 한 줄 알림 (실패해도 제보는 저장된 상태)
   */
  var FB = { open: false, kind: 'bug', text: '', img: '', msg: '', err: '', saving: false, list: null, state: 'idle', filter: 'open', openId: '', big: '' };
  var FB_STATUS = ['접수', '진행 중', '완료', '보류'];
  function fbVersion() { var sc = document.querySelector('script[src*="ui.js"]'); var m = sc && sc.src.match(/v=([\d.]+)/); return m ? m[1] : ''; }
  function fbContext() {
    var cur = VIEWS.filter(function (v) { return v.id === S.view; })[0] || VIEWS[0], c = { view: cur.label, version: fbVersion(), last: DATA.last, ua: navigator.userAgent.slice(0, 160), size: window.innerWidth + 'x' + window.innerHeight };
    if (S.view !== 'data' && S.view !== 'promo' && S.view !== 'itemadmin' && S.view !== 'feedback' && S.view !== 'supply' && S.view !== 'settings' && S.view !== 'othersale') { c.period = S.from + ' ~ ' + S.to; c.cmp = cmpRange() ? cmpRange().from + ' ~ ' + cmpRange().to : '없음'; }
    if (S.view === 'products') { c.channel = CH_NAME[S.pch] || '전체'; c.items = S.sel.join(', '); if (S.q) c.search = S.q; }
    if (S.view === 'ads') { c.ad = S.ad; c.adView = S.adView; if (S.adView === 'item') c.item = S.aitem; }
    if (S.view === 'sales') c.channel = CH_NAME[S.ch] || S.ch;
    return c;
  }
  function fbModalHtml() {
    var h = '<div class="fbback" data-act="fbclose"></div><div class="fbmodal" role="dialog" aria-modal="true" aria-label="버그, 개선 제보"><div class="card-h"><h2>제보하기</h2><button type="button" class="chip" data-act="fbclose">닫기</button></div>';
    h += '<div class="viewtoggle" role="group" aria-label="종류"><button type="button" class="chip" data-act="fbkind" data-key="bug" aria-pressed="' + (FB.kind === 'bug') + '">🐞 버그 (이상해요)</button><button type="button" class="chip" data-act="fbkind" data-key="idea" aria-pressed="' + (FB.kind === 'idea') + '">💡 개선 (이랬으면 좋겠어요)</button></div>';
    h += '<label class="fbl"><span>내용</span><textarea id="fbtext" data-fb="text" rows="6" placeholder="' + (FB.kind === 'bug' ? '무엇을 했더니 어떻게 됐는지 적어 주세요. 예: 상품에서 다다 검색 후 Enter를 눌렀는데 그래프가 안 나와요' : '어떻게 바뀌면 좋을지 적어 주세요') + '">' + esc(FB.text) + '</textarea></label>';
    h += '<div class="fbl"><span>캡처 (선택)</span>' + (FB.img ? '<div class="fbimg"><img src="' + FB.img + '" alt="첨부한 캡처"><button type="button" class="chip" data-act="fbimgdel">캡처 빼기</button></div>' : '<div class="fbdrop">Cmd+Shift+4로 캡처한 뒤 이 창에서 <b>Cmd+V</b>로 붙여넣거나, <label class="linkbtn">파일 고르기<input type="file" accept="image/*" data-act="fbfile" hidden></label></div>') + '</div>';
    var c = fbContext();
    h += '<p class="note">자동으로 같이 저장: ' + esc(c.view) + (c.period ? ', 조회 기간 ' + c.period : '') + (c.items ? ', 품목 ' + c.items : '') + ', 버전 ' + esc(c.version) + '</p>';
    if (FB.err) h += '<p class="note"><b class="warn">' + esc(FB.err) + '</b></p>';
    h += '<div class="plan-f"><span></span><button type="button" class="chip" data-act="fbclose">취소</button><button type="button" class="btn" data-act="fbsave"' + (FB.saving ? ' disabled' : '') + '>' + (FB.saving ? '보내는 중…' : '제보 보내기') + '</button></div></div>';
    return h;
  }
  function fbShrink(file, max) { // 사진을 긴 쪽 max px JPEG로 줄인다
    return new Promise(function (ok, fail) {
      var rd = new FileReader();
      rd.onload = function () { var im = new Image(); im.onload = function () { var k = Math.min(1, max / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k); var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(im, 0, 0, cv.width, cv.height); ok(cv.toDataURL('image/jpeg', 0.8)); }; im.onerror = function () { fail(new Error('이미지 파일을 읽지 못했습니다.')); }; im.src = rd.result; };
      rd.onerror = function () { fail(new Error('파일을 읽지 못했습니다.')); }; rd.readAsDataURL(file);
    });
  }
  function fbAttach(file) { if (!file || !/^image\//.test(file.type)) return; fbShrink(file, 1280).then(function (u) { FB.img = u; FB.err = ''; }, function (e) { FB.err = e.message; }).then(render); }
  function fbSave() {
    if (FB.saving) return;
    var el = document.getElementById('fbtext'); if (el) FB.text = el.value;
    if (!FB.text.trim()) { FB.err = '내용을 한 줄이라도 적어 주세요.'; render(); return; }
    var now = new Date(), id = 'fb' + now.getTime().toString(36), rec = { d: id, id: id, kind: FB.kind, text: FB.text.trim(), img: FB.img, ctx: fbContext(), status: '접수', created: now.toISOString(), at: today() + ' ' + now.toTimeString().slice(0, 5) };
    FB.saving = true; FB.err = ''; render();
    root.TTData.insertRows([{ channel: 'feedback', date: id, data: [rec] }]).then(function () {
      FB.open = false; FB.text = ''; FB.img = ''; FB.kind = 'bug';
      if (FB.list) FB.list.unshift(rec);
      FB.msg = '제보를 저장했습니다. 관리 > 제보 목록에서 볼 수 있어요.';
      var line = (rec.kind === 'bug' ? '🐞 대시보드 버그 제보' : '💡 대시보드 개선 제보') + ' (' + rec.at + ')\n' + rec.text.slice(0, 300) + (rec.text.length > 300 ? '…' : '') + '\n화면: ' + rec.ctx.view + (rec.ctx.period ? ', 기간 ' + rec.ctx.period : '') + (rec.img ? ', 캡처 있음' : '') + '\n📎 대시보드: ' + location.href.split(/[?#]/)[0];
      // 제보 알림은 리포트 채널이 아니라 따로 등록한 곳(예영 DM 등)으로만 보낸다. 등록 전이면 보내지 않는다
      return root.TTData.loadFeedbackHook().then(function (url) { if (!url) { FB.msg += ' (제보 알림 받을 곳이 아직 없어 슬랙 알림은 보내지 않았습니다)'; return; } return root.TTData.sendSlack(url, line).then(function () { FB.msg += ' 슬랙 알림도 보냈습니다.'; }); }).catch(function () { FB.msg += ' (슬랙 알림은 보내지 못했습니다)'; });
    }).catch(function (e) { FB.err = '저장하지 못했습니다. ' + (e && e.message); })
      .then(function () { FB.saving = false; render(); setTimeout(function () { if (FB.msg) { FB.msg = ''; render(); } }, 7000); });
  }
  function fbLoad() {
    if (FB.state === 'loading') return;
    FB.state = 'loading';
    root.TTData.loadFeedback().then(function (l) { FB.list = l; FB.state = 'ready'; }, function (e) { FB.state = 'fail'; FB.err = e && e.message; }).then(function () { if (S.view === 'feedback') render(); });
  }
  function fbSetStatus(id, st) {
    var r = (FB.list || []).filter(function (x) { return x.id === id; })[0]; if (!r || r.status === st) return;
    var rec = {}; Object.keys(r).forEach(function (k) { rec[k] = r[k]; }); rec.status = st; rec.updated = new Date().toISOString();
    root.TTData.saveRows([{ channel: 'feedback', date: id, data: [rec] }]).then(function () { FB.list = FB.list.map(function (x) { return x.id === id ? rec : x; }); }, function (e) { FB.err = '상태를 바꾸지 못했습니다. ' + (e && e.message); }).then(render);
  }
  function viewFeedback() {
    if (!FB.list && FB.state !== 'loading' && FB.state !== 'fail') fbLoad();
    var h = '<section class="card" aria-label="제보 목록"><div class="card-h"><h2>제보 목록</h2><span class="hint">대시보드를 쓰다가 남긴 버그, 개선 제보입니다. Claude에게 "제보 확인해줘"라고 하면 읽고 처리합니다</span><button type="button" class="btn" data-act="fbopen">+ 새 제보</button></div>';
    if (FB.err && !FB.open) h += '<p class="note"><b class="warn">' + esc(FB.err) + '</b></p>';
    if (!FB.list) return h + '<p class="note">' + (FB.state === 'fail' ? '불러오지 못했습니다. 새로고침해 주세요.' : '불러오는 중…') + '</p></section>' + fbHookCardHtml();
    var cnt = { open: 0, all: FB.list.length }; FB.list.forEach(function (r) { if (r.status !== '완료' && r.status !== '보류') cnt.open++; });
    h += '<div class="viewtoggle" role="group" aria-label="보기"><button type="button" class="chip" data-act="fbfilter" data-key="open" aria-pressed="' + (FB.filter === 'open') + '">처리할 것 ' + cnt.open + '</button><button type="button" class="chip" data-act="fbfilter" data-key="all" aria-pressed="' + (FB.filter === 'all') + '">전체 ' + cnt.all + '</button></div></section>' + fbHookCardHtml();
    var list = FB.list.filter(function (r) { return FB.filter === 'all' || (r.status !== '완료' && r.status !== '보류'); });
    h += '<section class="card flush" aria-label="제보"><div class="scroll"><table class="tbl wrap fbtbl"><thead><tr><th scope="col">받은 때</th><th scope="col">종류</th><th scope="col">내용</th><th scope="col">화면</th><th scope="col">상태</th></tr></thead><tbody>';
    if (!list.length) h += '<tr><td colspan="5" class="none">' + (FB.list.length ? '처리할 제보가 없습니다.' : '아직 제보가 없습니다. 왼쪽 아래 [버그, 개선 제보하기]로 남길 수 있어요.') + '</td></tr>';
    list.forEach(function (r) {
      var op = FB.openId === r.id;
      h += '<tr' + (op ? ' class="on"' : '') + '><th scope="row" class="num">' + esc(r.at || '') + '</th><td>' + (r.kind === 'bug' ? '<span class="chtag bulk">버그</span>' : '<span class="chtag on">개선</span>') + '</td><td><button type="button" class="exp fbtxt" data-act="fbrow" data-key="' + esc(r.id) + '" aria-expanded="' + op + '">' + (op ? '▾ ' : '▸ ') + esc(r.text.length > 70 && !op ? r.text.slice(0, 70) + '…' : r.text.split('\n')[0]) + (r.img ? ' 📷' : '') + '</button></td><td>' + esc((r.ctx && r.ctx.view) || '') + '</td>';
      h += '<td><select data-fbst="' + esc(r.id) + '" aria-label="상태">' + FB_STATUS.map(function (x) { return '<option' + (r.status === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></td></tr>';
      if (op) {
        var c = r.ctx || {};
        h += '<tr class="iaform"><td colspan="5"><p class="fbfull">' + esc(r.text).replace(/\n/g, '<br>') + '</p>';
        h += '<p class="note">' + Object.keys(c).filter(function (k) { return k !== 'ua' && c[k]; }).map(function (k) { return '<b>' + esc({ view: '화면', version: '버전', last: '데이터 기준일', size: '창 크기', period: '조회 기간', cmp: '비교 기간', channel: '채널', items: '품목', search: '검색어', ad: '광고 매체', adView: '광고 보기', item: '광고 품목' }[k] || k) + '</b> ' + esc(c[k]); }).join(', ') + '</p>';
        if (r.img) h += '<img class="fbshot" src="' + r.img + '" alt="첨부한 캡처" data-act="fbbig" data-key="' + esc(r.id) + '">';
        h += '</td></tr>';
      }
    });
    h += '</tbody></table></div></section>';
    if (FB.big) { var br = FB.list.filter(function (x) { return x.id === FB.big; })[0]; if (br && br.img) h += '<div class="fbback" data-act="fbbigclose"></div><img class="fbbigimg" src="' + br.img + '" alt="캡처 크게 보기" data-act="fbbigclose">'; }
    return h;
  }
  /* ───────── 슬랙 리포트 ─────────
   * 데일리는 위의 조회 기간과 비교 기간을 쓰고, 위클리와 먼슬리는 데이터 기준일까지 끝난 한 주, 한 달을 쓴다.
   * 문구는 보내기 전에 고칠 수 있고, 맨 아래에 대시보드 주소가 붙는다.
   */
  var SL = { kind: 'daily', text: '', key: '', online: null, onlineAt: '', onlineLoading: false, msg: '', sending: false, edited: false };
  function slackKey() { var cr = cmpRange(); return SL.kind + '|' + S.from + '|' + S.to + '|' + (cr ? cr.from + cr.to : '') + '|' + DATA.last + '|' + SL.onlineAt; }
  function slackText() {
    var R = root.TTReport, cr = cmpRange();
    if (SL.kind === 'weekly') return R.weekly(DATA, SL.online);
    if (SL.kind === 'monthly') return R.monthly(DATA, SL.online);
    if (SL.kind === 'competitor') return R.competitor(SL.online);
    return R.daily(DATA, S.from, S.to, cr, SL.online);
  }
  function slOnlineInfo() {
    var o = SL.online || {}, ms = {}, fl = '';
    Object.keys(o.competitor || {}).forEach(function (b) { o.competitor[b].dates.forEach(function (m) { ms[m] = 1; }); });
    var lm = Object.keys(ms).sort().pop();
    Object.keys(o.crm || {}).forEach(function (k) { var a = o.crm[k]; if (a.length && a[a.length - 1].date > fl) fl = a[a.length - 1].date; });
    return '경쟁사 ' + (lm ? lm + '까지' : '못 읽음') + ', 팔로워 ' + (fl ? dot(fl) + '까지' : '못 읽음') + ' (' + SL.onlineAt + ' 불러옴)';
  }
  function viewSlack() {
    if (!SL.online && !SL.onlineLoading) {
      SL.onlineLoading = true;
      root.TTData.loadOnline().then(function (o) { SL.online = o; }).catch(function () { SL.online = { crm: null, competitor: null }; }).then(function () { var nw = new Date(); SL.onlineAt = ('0' + nw.getHours()).slice(-2) + ':' + ('0' + nw.getMinutes()).slice(-2) + ':' + ('0' + nw.getSeconds()).slice(-2); SL.onlineLoading = false; if (S.view === 'slack' && !SL.edited) render(); });
    }
    var k = slackKey(); if (k !== SL.key && !SL.edited) { SL.text = slackText(); SL.key = k; }
    var R = root.TTReport, w = R.lastWeek(DATA.last), m = R.lastMonth(DATA.last), h = '';
    var desc = { daily: '위의 조회 기간 (' + dot(S.from) + (S.to !== S.from ? ' ~ ' + dot(S.to) : '') + ')과 비교 기간 기준', weekly: '데이터 기준일까지 끝난 한 주 ' + dot(w.from) + ' ~ ' + dot(w.to) + ', 전주 대비', monthly: m.y + '년 ' + m.m + '월, 전월 대비 (경쟁사 동향 포함)', competitor: '온라인 대시보드 구글 시트의 경쟁사 검색량, 전월 대비' }[SL.kind];
    h += '<section class="card" aria-label="슬랙 리포트"><div class="card-h"><h2>슬랙 리포트</h2><div class="units">';
    [['daily', '데일리'], ['weekly', '위클리'], ['monthly', '먼슬리'], ['competitor', '경쟁사']].forEach(function (x) { h += '<button type="button" class="chip" data-act="slkind" data-key="' + x[0] + '" aria-pressed="' + (SL.kind === x[0]) + '">' + x[1] + '</button>'; });
    h += '</div></div><p class="note">' + esc(desc) + '. 문구는 보내기 전에 자유롭게 고칠 수 있고, 맨 아래에 대시보드 주소가 들어갑니다.' + (SL.onlineLoading ? ' (SNS 팔로워, 경쟁사 데이터 불러오는 중…)' : SL.online && !SL.online.crm ? ' SNS 팔로워 시트를 읽지 못해 그 줄은 빠졌습니다.' : '') + '</p>';
    h += '<p class="note">구글 시트(SNS 팔로워, 경쟁사): ' + (SL.onlineLoading ? '불러오는 중…' : esc(slOnlineInfo()) + ' <button type="button" class="chip" data-act="slreload">시트 다시 불러오기</button>') + '</p>';
    h += '<textarea class="sl-text" data-act="sltext" rows="22" aria-label="리포트 문구">' + esc(SL.text) + '</textarea>';
    h += '<div class="plan-f"><span>' + (SL.edited ? '직접 고친 문구입니다. <button type="button" class="chip" data-act="slreset">처음 문구로 되돌리기</button>' : '') + '</span>';
    h += '<button type="button" class="chip" data-act="slcopy">복사하기</button> <button type="button" class="btn" data-act="slsend"' + (SL.sending ? ' disabled' : '') + '>' + (SL.sending ? '보내는 중…' : '슬랙으로 보내기') + '</button></div>';
    if (SL.msg) h += '<p class="note"><b>' + esc(SL.msg) + '</b></p>';
    h += '</section>' + hookCardHtml();
    return h;
  }
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { return true; }, function () { return false; });
    try { var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); var ok = document.execCommand('copy'); ta.remove(); return Promise.resolve(ok); } catch (e) { return Promise.resolve(false); }
  }
  function sendSlack() {
    var el = document.querySelector('textarea[data-act="sltext"]'); if (el) SL.text = el.value;
    if (!SL.text.trim()) { SL.msg = '보낼 문구가 없습니다.'; render(); return; }
    SL.sending = true; SL.msg = ''; render();
    root.TTData.loadWebhook().then(function (url) {
      if (!url) throw new Error('슬랙 웹훅 주소가 설정되어 있지 않습니다 (이 화면 아래의 [슬랙 웹훅 주소] 칸에서 등록해 주세요)');
      return root.TTData.sendSlack(url, SL.text);
    }).then(function () { SL.msg = '슬랙으로 보냈습니다.'; }, function (e) {
      return copyText(SL.text).then(function (ok) { SL.msg = '보내지 못했습니다: ' + (e && e.message) + (ok ? '. 문구는 클립보드에 복사해 두었으니 슬랙에 붙여넣어 주세요.' : ''); });
    }).then(function () { SL.sending = false; render(); });
  }

  function viewSoon(label) {
    return '<div class="empty"><b>' + esc(label) + ' 메뉴는 준비 중입니다</b><span>v6는 홈부터 순서대로 옮기고 있습니다. 그동안은 기존 화면에서 볼 수 있습니다.</span><a class="more" href="index.html">기존 화면(v5) 열기</a></div>';
  }

  /* ───────── 그리기 ───────── */
  function viewHtml(cur) {
    return cur.id === 'home' ? viewHome() : cur.id === 'sales' ? viewSales() : cur.id === 'ads' ? viewAds() : cur.id === 'products' ? viewProducts() : cur.id === 'customers' ? viewCustomers() : cur.id === 'promo' ? viewPromo() : cur.id === 'profit' ? viewProfit() : cur.id === 'data' ? viewData() : cur.id === 'itemadmin' ? viewItemAdmin() : cur.id === 'feedback' ? viewFeedback() : cur.id === 'supply' ? viewSupply() : cur.id === 'othersale' ? viewOtherSale() : cur.id === 'settings' ? viewSettings() : cur.id === 'slack' ? viewSlack() : viewSoon(cur.label);
  }
  /* ───────── 지금 화면 전체를 엑셀로 ─────────
   * 지금 보는 메뉴를 "모든 줄, 다 펼친 상태"로 한 번 더 그린 뒤, 그 안의 요약 칸과 표를 시트로 옮긴다.
   * 화면과 같은 계산을 그대로 쓰므로 화면 숫자와 엑셀 숫자가 달라질 수 없다. 표 하나 = 시트 하나.
   */
  var EXPORTABLE = { home: 1, sales: 1, ads: 1, products: 1, customers: 1, promo: 1, itemadmin: 1, supply: 1, othersale: 1 }, XMSG = '';
  function xText(el) { return el.textContent.replace(/[▸▾]/g, '').replace(/\s+/g, ' ').trim(); }
  function xVal(t) { // 쉼표 숫자는 숫자로, 나머지(날짜, %, 코드)는 글자 그대로
    if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) || /^[+-]?\d+(\.\d+)?$/.test(t) && !/^0\d/.test(t) && t.length < 12) return parseFloat(t.replace(/[,+]/g, ''));
    return t;
  }
  // 엑셀 받기용 "일자 × 채널 × 품목" 표. 네이버 매출 배분이 화면과 같도록 하루씩 items()로 계산한다
  function xCube(view) {
    var chs, codes = null, M = itemModel(S.from, S.to);
    if (view === 'sales') chs = S.ch === 'all' ? CHS : [S.ch];
    else if (view === 'home') chs = CHS;
    else if (view === 'products') { chs = chList(); if (S.sel.length) codes = S.sel.slice(); }
    else if (view === 'ads' && (S.ad === 'sa' || S.ad === 'coupang') && S.adView !== 'item') {
      var amd = S.ad, acp = amd === 'coupang', abasis = acp ? S.acBasis : 'ad', ar = [['날짜', '캠페인', '광고그룹', '상품', '광고비', '광고매출', 'ROAS', '노출', '클릭', acp ? '주문' : '전환', '판매 수량']];
      C.adPathSeries(DATA, amd, S.from, S.to, abasis, {}).forEach(function (o) {
        if (!(o.cost || o.rev || o.clicks || o.imp)) return;
        var T = adDayTree(amd, o.d);
        T.camps.forEach(function (c) { c.groups.forEach(function (g) {
          var its = g.items.length ? g.items : [{ key: '', m: g.m }];
          its.forEach(function (it) { var m = it.m; ar.push([o.d, c.name, g.name, it.key ? adItemLabel(T, it.key).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '', Math.round(m.cost), Math.round(m.rev), m.cost ? Math.round(m.rev / m.cost * 100) + '%' : '', m.imp, m.clicks, m.conv, m.qty || '']); });
        }); });
      });
      if (ar.length === 1) ar.push(['이 기간에 집행 기록이 없습니다']);
      return { name: '일자별 캠페인 상품', rows: ar };
    }
    else if (view === 'ads' && S.ad === 'meta' && S.adView !== 'item') {
      var mr = [['날짜', '캠페인', '광고 세트', '소재', '광고 ID', '광고비', '노출', '도달', '클릭(전체)', '링크 클릭', '링크 CTR', '랜딩 페이지 조회', '결과', '결과 유형', '비고']];
      DATA.adDet.meta.filter(function (e) { return e.d >= S.from && e.d <= S.to; }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : b.cost - a.cost; }).forEach(function (e) {
        mr.push([e.d, e.camp, e.set, e.ad, e.adId, Math.round(e.cost), e.imp, e.reach, e.clicks, e.link === null ? '' : e.link, e.link === null || !e.imp ? '' : +(e.link / e.imp * 100).toFixed(2) + '%', e.lpv || '', e.res || '', e.resType, e.old ? (e.set ? '옛 기록 (광고 세트 단위)' : '옛 기록 (하루 합계)') : '']);
      });
      if (mr.length === 1) mr.push(['이 기간에 메타 광고 기록이 없습니다']);
      return { name: '일자별 소재', rows: mr };
    }
    else return null;
    var rows = [['날짜', '채널', '품목코드', '품목명', '수량', '매출', '비고']], d, n = 0;
    for (d = S.from; d <= S.to; d = C.addDays(d, 1)) {
      var R = C.items(DATA, d, d).rows;
      Object.keys(R).sort().forEach(function (c) {
        if (codes && codes.indexOf(c) < 0) return;
        chs.forEach(function (ch) {
          var x = R[c].ch[ch]; if (!x || (!x.qty && !Math.round(x.rev))) return;
          rows.push([d, CH_NAME[ch], c === C.NONE ? '' : C.isNoErp(c) ? '(코드 없음)' : c, c === C.NONE ? '품목 미지정' : itemName(M, c), x.qty, Math.round(x.rev), x.est ? '배분 추정' : '']); n++;
        });
      });
    }
    if (n === 0) rows.push(['이 기간에 판매가 없습니다']);
    return { name: '일자별 품목', rows: rows };
  }
  function exportView() {
    var cur = VIEWS.filter(function (v) { return v.id === S.view; })[0] || VIEWS[0];
    if (!EXPORTABLE[cur.id] || XMSG === '만드는 중…') return;
    XMSG = '만드는 중…'; render();
    loadXlsx().then(function () {
      var X = root.XLSX, wb = X.utils.book_new(), box = document.createElement('div'), used = {}, html;
      EXPORT_ALL = true; try { html = viewHtml(cur); } finally { EXPORT_ALL = false; }
      box.innerHTML = html;
      function sheetName(n) { n = String(n || '표').replace(/[\\\/\?\*\[\]:]/g, ' ').trim().slice(0, 28) || '표'; var b = n, i = 2; while (used[n]) n = b.slice(0, 25) + ' ' + (i++); used[n] = 1; return n; }
      function add(name, rows, widths) { var ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = (widths || rows[0] || []).map(function (c, i) { var w = 8; rows.forEach(function (r) { var l = String(r[i] === undefined || r[i] === null ? '' : r[i]).length; if (l > w) w = l; }); return { wch: Math.min(60, w * 1.6 + 2) }; }); X.utils.book_append_sheet(wb, ws, sheetName(name)); }
      // 1) 요약 시트: 어떤 화면, 어떤 기간인지 + 요약 칸
      var cr = cmpRange(), info = [['메뉴', cur.label], ['데이터 기준일', DATA.last], ['받은 시각', new Date().toLocaleString('ko-KR')]];
      if (cur.id !== 'promo' && cur.id !== 'itemadmin' && cur.id !== 'supply' && cur.id !== 'othersale') { info.push(['조회 기간', S.from + ' ~ ' + S.to, (C.dayDiff(S.from, S.to) + 1) + '일']); info.push(['비교 기간', cr ? cr.from + ' ~ ' + cr.to : '없음', cr ? (C.dayDiff(cr.from, cr.to) + 1) + '일' : '']); }
      var on = [].map.call(box.querySelectorAll('[role="tab"][aria-selected="true"], .viewtoggle [aria-pressed="true"]'), xText).filter(Boolean);
      if (on.length) info.push(['보는 방식', on.join(' / ')]);
      var cur2 = box.querySelector('.aicur b'); if (cur2) info.push(['품목', xText(cur2)]);
      info.push([]); info.push(['항목', '값', '설명']);
      [].forEach.call(box.querySelectorAll('.cell, .kpi'), function (c) { var l = c.querySelector('.lab'), v = c.querySelector('.val'); if (!l || !v) return; var rest = [].filter.call(c.children, function (x) { return x !== l && x !== v; }).map(xText).filter(Boolean).join(' '); info.push([xText(l), xVal(xText(v).replace(/원$/, '')), rest]); });
      add('요약', info, [0, 0, 0]);
      // 2) 표마다 시트 하나
      [].forEach.call(box.querySelectorAll('table'), function (t) {
        [].forEach.call(t.querySelectorAll('button.chip, input, small.zero'), function (b) { b.parentNode.removeChild(b); });
        var sec = t.closest('section'), name = sec ? (sec.getAttribute('aria-label') || (sec.querySelector('h2') ? xText(sec.querySelector('h2')) : '')) : '';
        var rows = [].map.call(t.querySelectorAll('tr'), function (tr) {
          var out = []; [].forEach.call(tr.children, function (td) { var v = td.tagName === 'TH' && tr.parentNode.tagName === 'THEAD' ? xText(td) : xVal(xText(td)); out.push(v); for (var k = 1; k < (td.colSpan || 1); k++) out.push(''); });
          var lv = /\blv3\b/.test(tr.className) ? '      └ ' : /\blv2\b/.test(tr.className) ? '   └ ' : ''; // 펼친 줄은 들여쓰기로 단계 표시
          if (lv && typeof out[0] === 'string') out[0] = lv + out[0];
          return out;
        }).filter(function (r) { return r.some(function (v) { return v !== ''; }); });
        if (rows.length > 1) add(name, rows);
      });
      // 3) 일자 × 채널 × 품목 (매출, 홈, 상품 화면): 날짜마다 품목별 수량과 매출을 한 줄씩
      var cube = xCube(cur.id);
      if (cube) add(cube.name, cube.rows);
      X.writeFile(wb, '톰토미_' + cur.label.replace(/[\/]/g, '_') + (cur.id === 'promo' || cur.id === 'itemadmin' || cur.id === 'supply' || cur.id === 'othersale' ? '_' + today() : '_' + S.from + '_' + S.to) + '.xlsx');
      XMSG = '받았습니다 (시트 ' + wb.SheetNames.length + '개)';
    }).catch(function (e) { XMSG = '만들지 못했습니다: ' + (e && e.message); }).then(function () { render(); setTimeout(function () { if (XMSG !== '만드는 중…') { XMSG = ''; render(); } }, 6000); });
  }

  /* ───────── 화면 편집, 기준값 설정 (2026-11-23 예영 요청) ─────────
   * 저장: channel uiConfig, date 'layout' (카드 순서, 숨김, 표 칸, 메뉴) / 'settings' (기준값 + 바꾼 기록). 클라우드에 저장해 어느 PC에서나 같게
   * 화면 편집은 화면을 다 그린 뒤 #vbody 안의 카드 묶음을 옮기거나 숨기는 방식이라 각 화면 코드는 건드리지 않는다.
   * 엑셀 받기(exportView)는 이 단계를 거치지 않아 늘 전부 나온다.
   */
  var LY = { data: { views: {}, menu: { order: [], hidden: [] } }, msg: '', timer: null };
  var ST = { vals: {}, hist: [], form: null, msg: '', err: '', saving: false };
  function uicLoad() {
    var rows = (RAW && RAW.uiConfig) || [], lay = null, set = null;
    rows.forEach(function (e) { if (!e) return; if (e.d === 'layout' && (!lay || String(e.updated || '') >= String(lay.updated || ''))) lay = e; if (e.d === 'settings' && (!set || String(e.updated || '') >= String(set.updated || ''))) set = e; });
    if (lay) LY.data = { views: lay.views || {}, menu: { order: (lay.menu && lay.menu.order) || [], hidden: (lay.menu && lay.menu.hidden) || [] } };
    if (set) { ST.vals = set.vals || {}; ST.hist = set.hist || []; }
    C.setOpts(ST.vals);
  }
  function uicSave(kind) {
    var rec = kind === 'layout' ? { d: 'layout', views: LY.data.views, menu: LY.data.menu, updated: new Date().toISOString() } : { d: 'settings', vals: ST.vals, hist: ST.hist.slice(-200), updated: new Date().toISOString() };
    RAW.uiConfig = (RAW.uiConfig || []).filter(function (e) { return e && e.d !== kind; }).concat([rec]);
    return root.TTData.saveRows([{ channel: 'uiConfig', date: kind, data: [rec] }]);
  }
  function layoutSaveSoon() {
    LY.msg = '저장 중…'; clearTimeout(LY.timer);
    LY.timer = setTimeout(function () { uicSave('layout').then(function () { LY.msg = '저장됨'; }, function (e) { LY.msg = '저장 실패: ' + (e && e.message); }).then(function () { var el = document.querySelector('.edst'); if (el) el.textContent = LY.msg; }); }, 700);
  }
  function navList(group, curId) {
    var list = VIEWS.filter(function (v) { return v.group === group; }), ord = LY.data.menu.order || [], hid = LY.data.menu.hidden || [];
    list = list.map(function (v, i) { var k = ord.indexOf(v.id); return { v: v, k: k < 0 ? 1000 + i : k }; }).sort(function (a, b) { return a.k - b.k; }).map(function (x) { return x.v; });
    return S.edit ? list : list.filter(function (v) { return hid.indexOf(v.id) < 0 || v.id === curId; });
  }
  function menuMove(id, dir) {
    var all = VIEWS.slice(), ord = LY.data.menu.order || [];
    var grp = VIEWS.filter(function (v) { return v.id === id; })[0].group, list = navList(grp, '').map(function (v) { return v.id; });
    if (S.edit) list = (function () { var l = VIEWS.filter(function (v) { return v.group === grp; }); return l.map(function (v, i) { var k = ord.indexOf(v.id); return { id: v.id, k: k < 0 ? 1000 + i : k }; }).sort(function (a, b) { return a.k - b.k; }).map(function (x) { return x.id; }); })();
    var i = list.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= list.length) return;
    list.splice(j, 0, list.splice(i, 1)[0]);
    var other = all.filter(function (v) { return v.group !== grp; }).map(function (v) { return v.id; });
    var keepOther = ord.filter(function (k) { return other.indexOf(k) >= 0; });
    LY.data.menu.order = grp === 'view' ? list.concat(keepOther.length ? keepOther : other) : (keepOther.length ? keepOther : other).concat(list);
    layoutSaveSoon(); render();
  }
  function viewLayout(vid) { var v = LY.data.views[vid]; if (!v) v = LY.data.views[vid] = { order: [], hidden: [], cols: {} }; v.order = v.order || []; v.hidden = v.hidden || []; v.cols = v.cols || {}; return v; }
  // #vbody의 맨 위 요소를 카드 묶음으로 나눈다: 이름(aria-label)이 있는 section, div.row = 새 묶음. 이름 없는 요소(설명 문구 등)는 앞 묶음에 붙는다
  function layoutGroups(body) {
    var heads = [], groups = [];
    Array.prototype.slice.call(body.children).forEach(function (el) {
      var id = null;
      if (el.matches('div.row')) id = Array.prototype.slice.call(el.querySelectorAll(':scope > section[aria-label]')).map(function (x) { return x.getAttribute('aria-label'); }).join(' + ') || null;
      else if (el.matches('section[aria-label]')) id = el.getAttribute('aria-label');
      if (id) groups.push({ id: id, els: [el] });
      else if (groups.length) groups[groups.length - 1].els.push(el);
      else heads.push(el);
    });
    return groups;
  }
  function layoutApply(vid) {
    var body = document.getElementById('vbody'); if (!body) return;
    var L = LY.data.views[vid] || { order: [], hidden: [], cols: {} }, groups = layoutGroups(body);
    LY.cur = { vid: vid, ids: groups.map(function (g) { return g.id; }) };
    // 순서: 저장된 순서에 있는 묶음끼리만 자리를 바꾸고, 처음 보는 묶음은 제자리
    var ord = L.order || [], known = groups.filter(function (g) { return ord.indexOf(g.id) >= 0; }).sort(function (a, b) { return ord.indexOf(a.id) - ord.indexOf(b.id); }), ki = 0;
    var seq = groups.map(function (g) { return ord.indexOf(g.id) >= 0 ? known[ki++] : g; });
    var anchor = groups.length ? groups[0].els[0] : null, frag = document.createDocumentFragment(), hidN = 0, hid = L.hidden || [];
    if (!anchor) { applyCols(vid); return; }
    var mark = document.createComment('ly'); body.insertBefore(mark, anchor);
    seq.forEach(function (g, i) {
      var off = hid.indexOf(g.id) >= 0;
      g.els.forEach(function (el) { el.parentNode.removeChild(el); });
      if (S.edit) {
        var bar = document.createElement('div'); bar.className = 'edbar' + (off ? ' off' : '');
        bar.innerHTML = '<b>' + esc(g.id) + '</b>' + (off ? '<small>숨김</small>' : '') + '<button type="button" class="chip" data-act="edup" data-key="' + esc(g.id) + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="위로">▲</button><button type="button" class="chip" data-act="eddown" data-key="' + esc(g.id) + '"' + (i === seq.length - 1 ? ' disabled' : '') + ' aria-label="아래로">▼</button><button type="button" class="chip" data-act="edhide" data-key="' + esc(g.id) + '">' + (off ? '보이기' : '숨기기') + '</button>';
        frag.appendChild(bar);
        if (off) return;
        g.els.forEach(function (el) { frag.appendChild(el); });
        // 한 줄에 카드 두 개가 있으면 카드마다 숨기기
        g.els.forEach(function (el) {
          if (!el.matches('div.row')) return;
          Array.prototype.slice.call(el.querySelectorAll(':scope > section[aria-label]')).forEach(function (sec) {
            var nm = sec.getAttribute('aria-label'), o2 = hid.indexOf(nm) >= 0, mini = document.createElement('div');
            mini.className = 'edmini'; mini.innerHTML = '<button type="button" class="chip" data-act="edhide" data-key="' + esc(nm) + '">' + (o2 ? nm + ' 보이기' : '이 카드 숨기기') + '</button>';
            sec.insertBefore(mini, sec.firstChild); if (o2) sec.classList.add('edoff');
          });
        });
      } else {
        if (off) { hidN++; return; }
        g.els.forEach(function (el) {
          if (el.matches('div.row')) Array.prototype.slice.call(el.querySelectorAll(':scope > section[aria-label]')).forEach(function (sec) { if (hid.indexOf(sec.getAttribute('aria-label')) >= 0) { sec.parentNode.removeChild(sec); hidN++; } });
          frag.appendChild(el);
        });
      }
    });
    body.insertBefore(frag, mark); body.removeChild(mark);
    if (!S.edit && hidN) { var tail = document.createElement('p'); tail.className = 'note edtail'; tail.innerHTML = '이 화면에 숨긴 카드 ' + hidN + '개 <button type="button" class="chip" data-act="edit">화면 편집에서 다시 보이기</button>'; body.appendChild(tail); }
    applyCols(vid);
  }
  // 표 칸 숨기기: 첫 칸 제외, 칸 이름으로 저장. 합쳐진 칸(colspan)은 줄여서 맞춘다
  function tableKey(tbl) { var sec = tbl.closest('#vbody section[aria-label]'), name = sec ? sec.getAttribute('aria-label') : '표'; var all = sec ? Array.prototype.slice.call(sec.querySelectorAll('table')) : []; return name + '#' + Math.max(0, all.indexOf(tbl)); }
  function tableHeads(tbl) { var tr = tbl.tHead && tbl.tHead.rows.length ? tbl.tHead.rows[tbl.tHead.rows.length - 1] : null; return tr ? Array.prototype.slice.call(tr.cells).map(function (c) { return c.textContent.replace(/\s+/g, ' ').trim(); }) : []; }
  function applyCols(vid) {
    var body = document.getElementById('vbody'); if (!body) return;
    var L = LY.data.views[vid || S.view] || {}, cols = L.cols || {};
    Array.prototype.slice.call(body.querySelectorAll('table')).forEach(function (tbl) {
      if (tbl.closest('.edcols')) return;
      var key = tableKey(tbl), heads = tableHeads(tbl), hidden = {}; if (heads.length < 3) return;
      (cols[key] || []).forEach(function (name) { var i = heads.indexOf(name); if (i > 0) hidden[i] = 1; });
      Array.prototype.slice.call(tbl.rows).forEach(function (tr) {
        var pos = 0;
        Array.prototype.slice.call(tr.cells).forEach(function (cell) {
          var span = cell.colSpan || 1;
          if (cell.dataset.span0 === undefined) cell.dataset.span0 = span; else span = +cell.dataset.span0;
          var n = 0; for (var k = pos; k < pos + span; k++) if (hidden[k]) n++;
          if (n >= span) cell.style.display = 'none'; else { cell.style.display = ''; if (span > 1) cell.colSpan = span - n; }
          pos += span;
        });
      });
      if (S.edit && heads.length >= 3 && !(tbl.previousElementSibling && tbl.previousElementSibling.classList.contains('edcolsbtn'))) {
        var b = document.createElement('div'); b.className = 'edcolsbtn';
        var nHid = Object.keys(hidden).length;
        b.innerHTML = '<button type="button" class="chip" data-act="edcols" data-key="' + esc(key) + '">칸 고르기' + (nHid ? ' (' + nHid + '개 숨김)' : '') + '</button>';
        tbl.parentNode.insertBefore(b, tbl);
        if (LY.colsOpen === key) {
          var box = document.createElement('div'); box.className = 'edcols';
          box.innerHTML = heads.slice(1).map(function (hname, i) { return hname ? '<label><input type="checkbox" data-act="edcol" data-key="' + esc(key) + '" value="' + esc(hname) + '"' + (hidden[i + 1] ? '' : ' checked') + '> ' + esc(hname) + '</label>' : ''; }).join('') + '<button type="button" class="chip" data-act="edcols" data-key="' + esc(key) + '">닫기</button>';
          b.appendChild(box);
        }
      }
    });
  }
  var LY_OBS = null;
  function layoutWatch() { // 화면 일부만 다시 그리는 곳(검색 등)에서도 숨긴 칸이 유지되게
    if (LY_OBS || !root.MutationObserver) return;
    var pend = false;
    LY_OBS = new MutationObserver(function () { if (pend) return; pend = true; Promise.resolve().then(function () { pend = false; applyCols(); }); });
    LY_OBS.observe(document.getElementById('app'), { childList: true, subtree: true });
  }
  function edMove(id, dir) {
    var L = viewLayout(S.view), ids = (LY.cur && LY.cur.vid === S.view ? LY.cur.ids : []).slice();
    // 지금 보이는 순서(저장된 순서 반영)로 목록을 만든 뒤 바꾼다
    var ord = L.order, known = ids.filter(function (g) { return ord.indexOf(g) >= 0; }).sort(function (a, b) { return ord.indexOf(a) - ord.indexOf(b); }), ki = 0;
    var seq = ids.map(function (g) { return ord.indexOf(g) >= 0 ? known[ki++] : g; });
    var i = seq.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= seq.length) return;
    seq.splice(j, 0, seq.splice(i, 1)[0]);
    L.order = seq.concat(ord.filter(function (g) { return seq.indexOf(g) < 0; })); // 다른 탭에서만 나오는 카드 순서도 잃지 않게
    layoutSaveSoon(); render();
  }
  function edToggle(list, id) { var i = list.indexOf(id); if (i >= 0) list.splice(i, 1); else list.push(id); }

  var SETTINGS = [
    ['광고 > 네이버SA 소재 꼬리표', [
      ['saGood', '효자: ROAS가 평균의 몇 배를 넘으면', '배', 1, 10, '이 기간 SA 전체 ROAS가 평균이에요'],
      ['saMinClicks', '이 클릭보다 적은 소재는 판단 보류', '회', 1, 10000, '돈만 씀, 꺾이는 중도 이 클릭 수를 넘어야 붙어요'],
      ['saDrop', '꺾이는 중: 최근 7일 ROAS가 그 전 7일보다 몇 % 넘게 떨어지면', '%', 5, 95, '']]],
    ['광고 > 메타 소재 꼬리표', [
      ['metaHog', '돈 먹는 중: CTR이 평균의 몇 % 미만이면', '%', 10, 100, '광고비 비중이 평균보다 크면서 CTR이 이 기준보다 낮은 소재'],
      ['metaGood', '잘함: CTR이 평균의 몇 배를 넘으면', '배', 1, 5, ''],
      ['metaTiredDrop', '지침: 최근 7일 CTR이 그 전 7일보다 몇 % 넘게 떨어지면', '%', 5, 90, ''],
      ['metaFreq', '지침: 최근 7일 빈도가 몇 이상이면', '', 1, 10, '메타 연동으로 들어온 소재만 빈도를 알 수 있어요'],
      ['metaMinImp', '이 노출보다 적은 소재는 판단하지 않음', '회', 0, 1000000, '노출이 적으면 CTR이 우연히 튀기 쉬워요']]],
    ['상품', [
      ['bulkQty', '대량 주문 꼬리표: 한 주문에 몇 개 이상', '개', 2, 100000, '상품 화면 판매일 순위의 "대량" 표시'],
      ['mainShare', '판매 페이지를 한 품목으로 볼 비율', '%', 50, 100, '한 판매 페이지에서 한 품목이 이 비율 이상 팔리면 그 품목으로 봐요 (유입, 광고 상품 연결)']]],
    ['프로모션 > 광고 계획', [
      ['planGrowth', '작년 대비 기본 성장률', '%', -90, 500, '계획을 처음 열 때 들어가는 값'],
      ['planWarn', '하루 예산이 작년의 몇 배를 넘으면 경고', '배', 1, 20, '']]],
    ['수익분석 > 수수료, 배송비 가정', [
      ['pfNaverFee', '네이버 수수료율 (결제 수수료 + 매출 연동 수수료)', '%', 0, 30, '정산서가 없는 기간에만 적용. 0이면 미반영'],
      ['pfOtherFee', '기타몰 수수료율 (카카오 선물하기 제외)', '%', 0, 50, '카카오는 주문 파일 기준 20% 고정'],
      ['pfShip', '물류비: 주문 1건당 택배비 (택배사 지급, VAT 제외)', '원', 0, 20000, '택배 송장 데이터가 없는 기간에만 적용 (네이버 결제 건수, 카카오, 기타몰 주문 수 × 단가). 2026.9~12 톰토미 송장 평균 약 2,700원']]],
    ['백업', [
      ['backupDays', '백업한 지 며칠이 지나면 왼쪽 아래에 경고', '일', 1, 90, '']]]
  ];
  function stLabel(k) { var r = null; SETTINGS.forEach(function (g) { g[1].forEach(function (x) { if (x[0] === k) r = x; }); }); return r; }
  function viewSettings() {
    var O = C.opt(), D = C.OPT_DEFAULT;
    if (!ST.form) { ST.form = {}; Object.keys(D).forEach(function (k) { ST.form[k] = String(O[k]); }); }
    var h = '<section class="card" aria-label="기준값 설정"><div class="card-h"><h2>기준값 설정</h2><span class="hint">바꾸면 모든 화면과 꼬리표에 바로 적용돼요. 실매출, 순매출 같은 숫자 정의는 일부러 여기서 못 바꾸게 했어요.</span></div>';
    SETTINGS.forEach(function (g) {
      h += '<h3 class="plh">' + esc(g[0]) + '</h3><div class="stlist">';
      g[1].forEach(function (x) {
        var k = x[0], changed = String(ST.form[k]) !== String(O[k]), isDef = Number(O[k]) === D[k];
        h += '<div class="strow' + (changed ? ' chg' : '') + '"><label for="st-' + k + '"><b>' + esc(x[1]) + '</b>' + (x[5] ? '<small>' + esc(x[5]) + '</small>' : '') + '</label>';
        h += '<span class="stin"><input id="st-' + k + '" type="text" inputmode="decimal" data-st="' + k + '" value="' + esc(ST.form[k]) + '" autocomplete="off"><span>' + esc(x[2]) + '</span></span>';
        h += '<span class="stdef">기본값 ' + D[k] + esc(x[2]) + (isDef ? '' : ' <button type="button" class="chip" data-act="stdef" data-key="' + k + '">기본값으로</button>') + '</span></div>';
      });
      h += '</div>';
    });
    h += '<p class="note" id="stmsg">' + (ST.err ? '<b class="warn">' + esc(ST.err) + '</b>' : ST.msg ? '<b>' + esc(ST.msg) + '</b>' : '') + '</p>';
    h += '<div class="plan-f"><span></span><button type="button" class="chip" data-act="streset">입력 되돌리기</button><button type="button" class="btn" data-act="stsave"' + (ST.saving ? ' disabled' : '') + '>' + (ST.saving ? '저장 중…' : '저장') + '</button></div></section>';
    var hs = ST.hist.slice().reverse().slice(0, 30);
    h += '<section class="card flush" aria-label="바꾼 기록"><div class="card-h pad"><h2>바꾼 기록</h2><span class="hint">최근 30개</span></div><div class="scroll"><table class="tbl wrap"><thead><tr><th scope="col">바꾼 때</th><th scope="col">기준</th><th scope="col" class="r">전</th><th scope="col" class="r">후</th></tr></thead><tbody>';
    if (!hs.length) h += '<tr><td colspan="4" class="none">아직 바꾼 적이 없어요. 지금은 모두 기본값이에요.</td></tr>';
    hs.forEach(function (r) { var x = stLabel(r.k); h += '<tr><th scope="row" class="num">' + esc(r.at) + '</th><td>' + esc(x ? x[1] : r.k) + '</td><td class="r num">' + esc(String(r.from)) + (x ? esc(x[2]) : '') + '</td><td class="r num b">' + esc(String(r.to)) + (x ? esc(x[2]) : '') + '</td></tr>'; });
    return h + '</tbody></table></div></section>';
  }
  function stSave() {
    if (ST.saving) return;
    var O = C.opt(), next = {}, changes = [], bad = [];
    Object.keys(C.OPT_DEFAULT).forEach(function (k) {
      var x = stLabel(k), raw = String(ST.form[k] === undefined ? O[k] : ST.form[k]).replace(/[,%\s배일개회]/g, ''), v = Number(raw);
      if (raw === '' || !isFinite(v) || v < x[3] || v > x[4]) { bad.push(x[1] + ' (' + x[3] + ' ~ ' + x[4] + ')'); return; }
      next[k] = v; if (v !== O[k]) changes.push({ k: k, from: O[k], to: v });
    });
    if (bad.length) { ST.err = '숫자를 확인해 주세요: ' + bad.join(', '); ST.msg = ''; render(); return; }
    if (!changes.length) { ST.err = ''; ST.msg = '바뀐 값이 없어요.'; render(); return; }
    var at = today() + ' ' + new Date().toTimeString().slice(0, 5), prevVals = ST.vals, prevHist = ST.hist;
    ST.vals = {}; Object.keys(next).forEach(function (k) { if (next[k] !== C.OPT_DEFAULT[k]) ST.vals[k] = next[k]; });
    ST.hist = ST.hist.concat(changes.map(function (c) { return { at: at, k: c.k, from: c.from, to: c.to }; }));
    ST.saving = true; ST.err = ''; render();
    uicSave('settings').then(function () { C.setOpts(ST.vals); ST.msg = changes.length + '개를 바꿨어요. 모든 화면에 바로 적용돼요.'; ST.form = null; PCACHE = { key: '', M: null }; ICACHE = { key: '', X: null }; },
      function (e) { ST.vals = prevVals; ST.hist = prevHist; ST.err = '저장하지 못했어요: ' + (e && e.message); }).then(function () { ST.saving = false; render(); });
  }
  /* ───────── 로그인한 사람, 역할 (editor 마스터 / viewer 열람용) ───────── */
  function me() { return root.TTAuth && root.TTAuth.user ? root.TTAuth.user() : null; }
  function isViewer() { var u = me(); return !!u && u.role !== 'editor'; }
  var VIEWER_BLOCK = { pnew: 1, pedit: 1, psave: 1, pdel: 1, pdelask: 1, prowdel: 1, prowdelask: 1, plpromo: 1, edit: 1, edup: 1, eddown: 1, edhide: 1, edcols: 1, edreset: 1, mnup: 1, mndown: 1, mnhide: 1, kksave: 1, stsave: 1, upsave: 1, mpnew: 1, mpedit: 1, mpedsave: 1, mppick: 1, mpdel: 1, mpdelask: 1, mpsave: 1 };
  // 오류 화면: 어떤 계정으로 들어왔는지 + 로그아웃 (잘못된 계정으로 들어왔을 때 빠져나갈 수 있게)
  function errScreen(msg) {
    var u = me(), app = document.getElementById('app');
    app.innerHTML = '<div class="main"><div class="error">' + esc(msg) + '</div>' + (u ? '<p class="note">지금 로그인한 계정: <b>' + esc(u.email) + '</b> ' + (u.role === 'editor' ? '(마스터)' : u.role === 'viewer' ? '(열람용)' : '(' + esc(u.role || '역할 없음') + ')') + '</p>' : '') + '<div class="aipick"><button type="button" class="btn" id="errOut">로그아웃하고 다른 계정으로 로그인</button><button type="button" class="chip" id="errReload">새로고침</button></div></div>';
    var o = document.getElementById('errOut'), r = document.getElementById('errReload');
    if (o) o.addEventListener('click', function () { root.TTAuth.signOut().then(function () { location.reload(); }); });
    if (r) r.addEventListener('click', function () { location.reload(); });
  }
  function whoHtml() {
    var u = me(); if (!u) return '';
    return '<div class="whoami"><span>' + (u.role === 'editor' ? '마스터' : '열람용') + ' 계정</span><b>' + esc(u.email) + '</b><button type="button" class="chip" data-act="logout">로그아웃</button></div>';
  }
  function render() {
    var app = document.getElementById('app');
    if (isViewer() && VIEWS.some(function (v) { return v.id === S.view && v.group === 'manage'; })) S.view = 'home';
    var cur = VIEWS.filter(function (v) { return v.id === S.view; })[0] || VIEWS[0];
    var hl = C.health(DATA, today());
    var ok = (hl.mismatch === 0 || hl.mismatch === null) && (hl.unmapped === 0 || hl.unmapped === null);
    var h = '<div class="app' + (S.mmore ? ' mmore' : '') + '"><nav class="side" id="side" aria-label="주 메뉴"><button type="button" class="brand" data-act="view" data-key="home" aria-label="홈으로 가기"><b>톰토미</b><span>마케팅 대시보드 v6</span></button>';
    h += '<div class="nav"><span class="nav-h">보기</span>';
    function navBtn(v) {
      if (S.edit) { var hid = (LY.data.menu.hidden || []).indexOf(v.id) >= 0; return '<div class="ednav' + (hid ? ' off' : '') + '"><span>' + v.label + '</span><button type="button" data-act="mnup" data-key="' + v.id + '" aria-label="' + v.label + ' 위로">▲</button><button type="button" data-act="mndown" data-key="' + v.id + '" aria-label="' + v.label + ' 아래로">▼</button><button type="button" data-act="mnhide" data-key="' + v.id + '">' + (hid ? '보이기' : '숨기기') + '</button></div>'; }
      return navBtnPlain(v);
    }
    function navBtnPlain(v) { return '<button type="button" data-act="view" data-key="' + v.id + '"' + (v.id === cur.id ? ' aria-current="page"' : '') + '>' + v.label + (READY[v.id] ? '' : '<small>준비 중</small>') + '</button>'; }
    navList('view', cur.id).forEach(function (v) { h += navBtn(v); });
    if (!isViewer()) {
      h += '</div><div class="nav"><span class="nav-h">관리</span>';
      navList('manage', cur.id).forEach(function (v) { h += navBtn(v); });
    }
    h += '</div><div class="nav"><span class="nav-h">바로가기</span><a href="' + SNS_URL + '" target="_blank" rel="noopener">SNS 라이브러리<small>새 탭 ↗</small></a>';
    h += '</div><button type="button" class="fbbtn" data-act="fbopen">🐞 버그, 개선 제보하기</button>' + whoHtml() + '<div class="side-status"><b class="' + (ok ? 'ok' : 'chk') + '">' + (ok ? '데이터 정상' : '확인 필요') + '</b><span>네이버 판매 ' + mdot(hl.lastNaver) + '까지</span><span>주문 ' + mdot(hl.lastOrders) + '까지</span>' + (function () { var a = backupAge(); return a === null ? '<button type="button" class="bkwarn" data-act="view" data-key="data">이 브라우저 백업 기록 없음</button>' : a > C.opt().backupDays ? '<button type="button" class="bkwarn" data-act="view" data-key="data">백업한 지 ' + a + '일 지남</button>' : ''; })() + '</div></nav>';
    var canX = !!EXPORTABLE[cur.id];
    h += '<main class="main"><header class="head"><div class="head-t"><h1>' + cur.label + '</h1><span>데이터 기준일 ' + dot(DATA.last) + '</span></div>' + '<div class="head-x">' + (isViewer() ? '<span class="rotag">열람 전용</span>' : '<button type="button" class="chip" data-act="edit" aria-pressed="' + !!S.edit + '">' + (S.edit ? '편집 끝내기' : '화면 편집') + '</button>') + (canX ? '<button type="button" class="chip" data-act="xall"' + (XMSG === '만드는 중…' ? ' disabled' : '') + '>지금 화면 전체를 엑셀로 받기</button>' + (XMSG ? '<small>' + esc(XMSG) + '</small>' : '') : '') + '</div></header>';
    if (S.edit) h += '<div class="edbanner" role="status"><b>화면 편집 중</b><span>카드 위 ▲ ▼로 순서를 바꾸고 [숨기기]로 감춰요. 표는 [칸 고르기]로 칸을 끌 수 있어요. 왼쪽 메뉴도 같은 방법으로 바꿀 수 있어요. 바뀐 내용은 바로 저장돼요 (엑셀 받기는 늘 전부 나와요).</span><span class="edst">' + esc(LY.msg) + '</span><button type="button" class="chip" data-act="edreset">이 화면 처음 상태로</button><button type="button" class="btn" data-act="edit">완료</button></div>';
    if (cur.id !== 'data' && cur.id !== 'promo' && cur.id !== 'itemadmin' && cur.id !== 'feedback' && cur.id !== 'supply' && cur.id !== 'settings' && cur.id !== 'othersale') h += periodBar(); // 데이터 관리, 프로모션은 위의 조회 기간과 상관없음
    h += '<div id="vbody">' + viewHtml(cur) + '</div>';
    h += '</main></div>';
    var vis = navList('view', cur.id).map(function (v) { return v.id; }), mb = MBAR.filter(function (m) { return vis.indexOf(m[0]) >= 0; }), inBar = mb.some(function (m) { return m[0] === cur.id; });
    h += '<nav class="mbar" aria-label="빠른 메뉴">' + mb.map(function (m) { return '<button type="button" data-act="view" data-key="' + m[0] + '"' + (m[0] === cur.id && !S.mmore ? ' aria-current="page"' : '') + '><i aria-hidden="true">' + m[2] + '</i>' + m[1] + '</button>'; }).join('') + '<button type="button" data-act="mmore" aria-expanded="' + !!S.mmore + '" aria-controls="side"' + (S.mmore || !inBar ? ' class="on"' : '') + '><i aria-hidden="true">' + (S.mmore ? '✕' : '☰') + '</i>' + (S.mmore ? '닫기' : '더보기') + '</button></nav>';
    h += FB.open ? fbModalHtml() : '';
    app.innerHTML = h;
    layoutApply(cur.id);
    navTrack();
  }
  /* ───────── 브라우저 뒤로/앞으로 (2026-12-24 예영: 뒤로 누르면 대시보드 밖으로 나가 버림) ─────────
   * 메뉴나 메뉴 안의 탭이 바뀔 때만 방문 기록을 하나 남긴다. 기간, 정렬, 쪽 넘김은 기록을 늘리지 않고 지금 기록에 최신 값만 적어 둔다.
   * 뒤로 가면 그 화면의 메뉴, 탭, 조회/비교 기간, 스크롤 위치를 되살린다. */
  var NAV_F = ['view', 'ch', 'ad', 'adView', 'pch', 'pmode', 'from', 'to', 'preset', 'cmp', 'cmpFrom', 'cmpTo'];
  var NAV = { key: null, snap: null, y: 0, pop: false };
  function navSnap() { var o = {}; NAV_F.forEach(function (k) { o[k] = S[k]; }); return o; }
  function navKey(o) { return o.view + '|' + (o.view === 'sales' ? o.ch : o.view === 'ads' ? (o.adView === 'item' ? 'item' : o.ad + '|' + o.adView) : o.view === 'products' ? o.pch + '|' + o.pmode : ''); }
  function navTrack() {
    try {
      var n = navSnap(), k = navKey(n);
      if (NAV.key !== null && NAV.key !== k && !NAV.pop) {
        NAV.snap.y = NAV.y; history.replaceState({ tt6: NAV.snap }, ''); // 떠나는 화면의 스크롤 위치
        history.pushState({ tt6: n }, '');
      } else if (!NAV.snap || NAV.pop || JSON.stringify(n) !== JSON.stringify(Object.assign({}, NAV.snap, { y: undefined }))) history.replaceState({ tt6: n }, '');
      NAV.key = k; NAV.snap = n;
    } catch (e) { /* 방문 기록을 못 남겨도 화면은 동작 */ }
  }
  function onPop(ev) {
    var o = ev.state && ev.state.tt6; if (!o || !VIEWS.some(function (v) { return v.id === o.view; })) return;
    NAV_F.forEach(function (k) { if (o[k] !== undefined) S[k] = o[k]; });
    S.open = ''; S.page = 0; S.tpage = 0; S.apage = 0; S.mmore = false; clampDates();
    if (S.view === 'slack' && !SL.onlineLoading) SL.online = null; // 메뉴로 들어올 때와 같게 시트를 새로 읽는다
    ['tip', 'ipop'].forEach(function (id) { var t = document.getElementById(id); if (t) t.hidden = true; });
    save(); NAV.pop = true; try { render(); } finally { NAV.pop = false; }
    window.scrollTo(0, o.y || 0);
  }

  function onClick(ev) {
    var el = ev.target.closest('[data-act]'); if (!el || el.tagName === 'INPUT') return;
    var act = el.getAttribute('data-act'), key = el.getAttribute('data-key');
    if (act === 'page') { var pf = el.getAttribute('data-field') || 'page'; S[pf] = (S[pf] || 0) + (key === 'older' ? 1 : -1); render(); return; }
    if (act === 'dsort') { S.dsort = key === 'old' ? 'old' : 'new'; PFIELDS.forEach(function (f) { S[f] = 0; }); save(); render(); return; }
    if (act === 'xall') { exportView(); return; }
    if (act === 'adview') { S.adView = key; render(); return; }
    if (act === 'aipick') { S.aitem = key; S.aiq = ''; S.apage = 0; S.aopen = {}; save(); render(); return; }
    if (act === 'amd') { S.amd = key; S.apage = 0; S.aopen = {}; render(); return; }
    if (act === 'aopen') { if (S.aopen[key]) delete S.aopen[key]; else S.aopen[key] = 1; render(); return; }
    if (act === 'adopen') { if (!S.adOpen) S.adOpen = {}; if (S.adOpen[key]) delete S.adOpen[key]; else S.adOpen[key] = 1; render(); return; }
    if (act === 'adopenall') { if (!S.adOpen) S.adOpen = {}; var md0 = S.ad, all0 = (md0 === 'meta' ? [] : []), pgDays = Array.prototype.slice.call(document.querySelectorAll('[data-act="adopen"][data-key^="d|"], [data-act="adopen"][data-key^="m|"]')).map(function (b) { return b.getAttribute('data-key'); }), openAll = !pgDays.every(function (k) { return S.adOpen[k]; }); pgDays.forEach(function (k) { if (openAll) S.adOpen[k] = 1; else delete S.adOpen[k]; }); render(); return; }
    if (act === 'acopen') { if (S.acOpen[key]) delete S.acOpen[key]; else S.acOpen[key] = 1; render(); return; }
    if (act === 'acsel') { S.acSel = key ? JSON.parse(key) : null; render(); return; }
    if (act === 'acbasis') { S.acBasis = key; S.acSel = null; render(); return; }
    if (act === 'accsv') { downloadAdTreeCsv(); return; }
    if (act === 'rsopen') { RS.open = RS.open === key ? '' : key; RS.prev = ''; render(); return; }
    if (act === 'rsprev') { RS.prev = RS.prev === key ? '' : key; render(); return; }
    if (act === 'rsmode') { RS.mode = key === 'over' ? 'over' : 'fill'; RS.confirm = ''; RS.err = ''; render(); return; }
    if (act === 'rscancel') { RS.bk = null; RS.diff = null; RS.name = ''; RS.err = ''; RS.confirm = ''; render(); return; }
    if (act === 'rsrun') { rsRun(); return; }
    if (act === 'osnew') { OS.form = osFormOf(null); OS.edit = ''; OS.err = ''; OS.msg = ''; render(); return; }
    if (act === 'osedit') { if (OS.edit === key) { OS.edit = ''; OS.form = null; } else { OS.edit = key; OS.form = osFormOf(DATA.otherSale.filter(function (e) { return e.id === key; })[0]); } OS.err = ''; OS.msg = ''; render(); return; }
    if (act === 'oscancel') { OS.form = null; OS.edit = ''; OS.err = ''; render(); return; }
    if (act === 'ossave') { osSave(); return; }
    if (act === 'osdelask') { OS.delAsk = key; render(); return; }
    if (act === 'osdelno') { OS.delAsk = ''; render(); return; }
    if (act === 'osdel') { osDelete(key); return; }
    if (act === 'osmall') { OS.mall = key; S.ospage = 0; render(); return; }
    if (act === 'ostpl') { osTemplate(); return; }
    if (act === 'osplanno') { OS.plan = null; render(); return; }
    if (act === 'osplansave') { if (OS.plan && OS.plan.recs.length) osWrite(OS.plan.recs, '엑셀에서 ' + OS.plan.recs.length + '건을 넣었어요.'); return; }
    if (act === 'spnew') { SP.form = spFormOf(null); SP.edit = ''; SP.err = ''; SP.msg = ''; render(); return; }
    if (act === 'spedit') { if (SP.edit === key) { SP.edit = ''; SP.form = null; } else { SP.edit = key; SP.form = spFormOf(spGet(key)); SP.hist = ''; } SP.err = ''; SP.msg = ''; spRefresh(); return; }
    if (act === 'sphist') { SP.hist = SP.hist === key ? '' : key; if (SP.hist) { SP.edit = ''; SP.form = null; } spRefresh(); return; }
    if (act === 'spcancel') { SP.form = null; SP.edit = ''; SP.err = ''; render(); return; }
    if (act === 'spsave') { spSave(); return; }
    if (act === 'spdelask') { SP.delAsk = key; spRefresh(); return; }
    if (act === 'spdelno') { SP.delAsk = ''; spRefresh(); return; }
    if (act === 'spdel') { spDelete(key); return; }
    if (act === 'spbox') { SP.box = key; S.spage = 0; render(); return; }
    if (act === 'sptpl') { spTemplate(); return; }
    if (act === 'spplanno') { SP.plan = null; render(); return; }
    if (act === 'spplansave') { if (SP.plan && SP.plan.recs.length) spWrite(SP.plan.recs, '엑셀에서 ' + SP.plan.add + '개 추가, ' + SP.plan.change + '개 고쳤습니다.'); return; }
    if (act === 'logout') { root.TTAuth.signOut().then(function () { location.reload(); }); return; }
    if (isViewer() && VIEWER_BLOCK[act]) return;
    if (act === 'fbopen') { FB.open = true; S.mmore = false; FB.err = ''; render(); var t = document.getElementById('fbtext'); if (t) t.focus(); return; }
    if (act === 'fbclose') { var tx = document.getElementById('fbtext'); if (tx) FB.text = tx.value; FB.open = false; FB.err = ''; render(); return; }
    if (act === 'fbkind') { var tk = document.getElementById('fbtext'); if (tk) FB.text = tk.value; FB.kind = key === 'idea' ? 'idea' : 'bug'; render(); return; }
    if (act === 'fbimgdel') { var ti = document.getElementById('fbtext'); if (ti) FB.text = ti.value; FB.img = ''; render(); return; }
    if (act === 'fbsave') { fbSave(); return; }
    if (act === 'fbfilter') { FB.filter = key === 'all' ? 'all' : 'open'; render(); return; }
    if (act === 'fbrow') { FB.openId = FB.openId === key ? '' : key; render(); return; }
    if (act === 'fbbig') { FB.big = key; render(); return; }
    if (act === 'fbbigclose') { FB.big = ''; render(); return; }
    if (act === 'mptpl') { mapTemplate(); return; }
    if (act === 'mpno') { MP.plan = null; render(); return; }
    if (act === 'mpsave') { mapSave(); return; }
    if (act === 'mpnew' || act === 'mpedit') { mpStart(key, act === 'mpnew'); mpRefresh(); var ms = document.querySelector('#mpcard input[data-act="mpsq"]'); if (ms) ms.focus(); return; }
    if (act === 'mpedno') { MP.ed = null; MP.edErr = ''; mpRefresh(); return; }
    if (act === 'mppick') { if (MP.ed) { MP.ed.parts.push({ c: key, q: 1 }); MP.ed.sq = ''; MP.edErr = ''; } mpRefresh(); var mq = document.querySelector('#mpcard input[data-act="mpsq"]'); if (mq) mq.focus(); return; }
    if (act === 'mpprm') { if (MP.ed) MP.ed.parts.splice(+key, 1); mpRefresh(); return; }
    if (act === 'mpedsave') { mpEdSave(); return; }
    if (act === 'mpopen') { MP.open = !MP.open; mpRefresh(); return; }
    if (act === 'mpdelask') { MP.delAsk = key; MP.ed = null; mpRefresh(); return; }
    if (act === 'mpdelno') { MP.delAsk = ''; mpRefresh(); return; }
    if (act === 'mpdel') { mpDel(key); return; }
    if (act === 'whsave') { hookSave(); return; }
    if (act === 'wfsave') { var wi = document.getElementById('wfurl'); fbHookSave(wi ? wi.value.trim() : ''); return; }
    if (act === 'wfoff') { fbHookSave(''); return; }
    if (act === 'iaedit') { if (IA.edit === key) { IA.edit = ''; IA.form = null; } else { IA.edit = key; IA.form = iaFormOf(key); IA.hist = ''; } IA.err = ''; IA.msg = ''; iaRefresh(); return; }
    if (act === 'iahist') { IA.hist = IA.hist === key ? '' : key; if (IA.hist) { IA.edit = ''; IA.form = null; } iaRefresh(); return; }
    if (act === 'iacancel') { IA.edit = ''; IA.form = null; IA.err = ''; iaRefresh(); return; }
    if (act === 'iasave') { iaSave(); return; }
    if (act === 'iatpl') { iaTemplate(); return; }
    if (act === 'iaplanno') { IA.plan = null; render(); return; }
    if (act === 'iaplansave') { iaPlanSave(); return; }
    if (act === 'iamallask') { IA.mallAsk = key; render(); return; }
    if (act === 'iamallno') { IA.mallAsk = ''; render(); return; }
    if (act === 'iamalldel') { iaSaveMalls(DATA.itemInfo.malls.filter(function (m) { return m !== key; }), key + ' 몰을 뺐습니다. 가격 기록은 남아 있습니다.'); return; }
    if (act === 'iamalladd') { var mi = document.getElementById('iamall'), mn = mi ? mi.value.trim() : ''; if (!mn) { IA.err = '몰 이름을 적어 주세요.'; render(); return; } if (mn === '네이버' || mn.indexOf('쿠팡') === 0 || DATA.itemInfo.malls.indexOf(mn) >= 0) { IA.err = '이미 있는 몰입니다.'; render(); return; } iaSaveMalls(DATA.itemInfo.malls.concat([mn]), mn + ' 몰을 추가했습니다.'); return; }
    if (act === 'plopen') { PL.open = !PL.open; PL.q = ''; if (PL.open && PL.basis === 'growth' && PL.val === '10') PL.val = String(C.opt().planGrowth); render(); return; }
    if (act === 'plmode') { PL.mode = key === 'budget' ? 'budget' : 'goal'; render(); return; }
    if (act === 'plpick') { PL.item = key; PL.q = ''; render(); return; }
    if (act === 'plrefauto') { PL.refAuto = true; planRefAuto(); render(); return; }
    if (act === 'plpromo') { planToPromo(); return; }
    if (act === 'pnew') { PR.form = promoBlank(); PR.q = ''; PR.msg = ''; PR.delAsk = false; render(); return; }
    if (act === 'pedit') { var pe = promoGet(key); if (pe) { PR.form = promoToForm(pe); PR.q = ''; PR.msg = ''; PR.delAsk = false; render(); window.scrollTo(0, 0); } return; }
    if (act === 'pcancel') { PR.form = null; PR.q = ''; PR.msg = ''; PR.delAsk = false; render(); return; }
    if (act === 'psave') { promoSave(); return; }
    if (act === 'pdelask') { PR.delAsk = true; render(); return; }
    if (act === 'pdel') { promoDelete(); return; }
    if (act === 'prowdelask') { PR.delRow = key; render(); return; }
    if (act === 'prowdelno') { PR.delRow = ''; render(); return; }
    if (act === 'prowdel') { promoDelete(key); return; }
    if (act === 'popen') { PR.open = PR.open === key ? '' : key; S.ppage = 0; if (!PR.form) PR.msg = ''; render(); return; }
    if (act === 'ppick') { if (PR.form && PR.form.items.indexOf(key) < 0) PR.form.items.push(key); PR.q = ''; render(); var pq = document.getElementById('pq'); if (pq) pq.focus(); return; }
    if (act === 'pitemdel') { if (PR.form) PR.form.items = PR.form.items.filter(function (c) { return c !== key; }); render(); return; }
    if (act === 'slkind') { SL.kind = key; SL.edited = false; SL.msg = ''; SL.key = ''; render(); return; }
    if (act === 'hcrch') { S.hcrCh = key; S.hcrpage = 0; render(); return; }
    if (act === 'hcrsort') { var cs = S.hcrSort; S.hcrSort = !key ? null : !cs || cs.k !== key ? { k: key, dir: 'desc' } : cs.dir === 'desc' ? { k: key, dir: 'asc' } : null; S.hcrpage = 0; render(); return; }
    if (act === 'slreload') { if (!SL.onlineLoading) { SL.online = null; render(); } return; }
    if (act === 'slreset') { SL.edited = false; SL.key = ''; SL.msg = ''; render(); return; }
    if (act === 'slcopy') { var te = document.querySelector('textarea[data-act="sltext"]'); if (te) SL.text = te.value; copyText(SL.text).then(function (ok) { SL.msg = ok ? '복사했습니다. 슬랙에 붙여넣으면 됩니다.' : '복사하지 못했습니다. 문구를 직접 선택해서 복사해 주세요.'; render(); }); return; }
    if (act === 'slsend') { sendSlack(); return; }
    if (act === 'upsave') { saveUpload(); return; }
    if (act === 'upcancel') { UP.plan = null; UP.msg = ''; render(); return; }
    if (act === 'backup') { if (RS.busy) return; RS.busy = '백업 받는 중…'; render(); downloadBackup('직접 받음').then(function (r) { UP.msg = r.ok ? '백업 파일을 받았습니다 (클라우드 ' + n0(r.rows.length) + '줄, 상품 이미지 포함).' : '클라우드를 읽지 못해 지금 화면의 데이터로 받았습니다 (이미지 빠짐): ' + r.err; }).then(function () { RS.busy = ''; render(); }); return; }
    if (act === 'topen') { S.topen = S.topen === key ? '' : key; render(); return; }
    if (act === 'tcsv') { downloadTrafficCsv(); return; }
    if (act === 'open') { S.open = S.open === key ? '' : key; refreshProdBody(); return; }
    if (act === 'selclear') { S.sel = []; S.selMsg = ''; S.listOpen = false; render(); return; }
    if (act === 'pfocus' || act === 'padd') {
      if (act === 'padd' && S.sel.indexOf(key) < 0) { if (S.sel.length >= SEL_MAX) { S.selMsg = '함께 보기는 최대 ' + SEL_MAX + '개까지입니다. 하나를 빼고 다시 더해 주세요.'; render(); return; } S.sel.push(key); }
      else if (act === 'pfocus') S.sel = [key];
      S.selMsg = ''; S.mpage = 0; S.q = ''; S.listOpen = false; render();
      var sc = document.getElementById('psearchcard'); if (sc) window.scrollTo({ top: Math.max(0, sc.getBoundingClientRect().top + window.scrollY - 12), behavior: 'smooth' });
      return;
    }
    if (act === 'plist') { S.listOpen = !S.listOpen; render(); return; }
    if (act === 'punsel') { S.sel = S.sel.filter(function (c) { return c !== key; }); S.selMsg = ''; render(); return; }
    if (act === 'ptmet') { S.ptmet = key === 'rev' ? 'rev' : 'qty'; save(); render(); return; }
    if (act === 'ptunit') { S.ptunit = key; S.mpage = 0; save(); render(); return; }
    if (act === 'pcsv') { downloadProductsCsv(); return; }
    if (act === 'costsave') { saveCost(); return; }
    if (act === 'costcancel') { S.draft = null; S.costMsg = ''; render(); return; }
    if (act === 'pch' || act === 'pmode') { if (act === 'pch') S.pch = key; else S.pmode = key; S.open = ''; S.page = 0; save(); render(); return; }
    if (act === 'mmore') { S.mmore = !S.mmore; render(); var sd = document.getElementById('side'); if (sd) sd.scrollTop = 0; return; }
    if (act === 'rxp') { RX.key = key; RX.msg = ''; render(); return; }
    if (act === 'rxgo') { rawExportGo(); return; }
    if (act === 'rxfrom' || act === 'rxto') return;
    if (act === 'mper') { S.mper = !S.mper; render(); return; }
    if (act === 'preset') S.mper = false;
    if (act === 'view') { S.open = ''; S.mmore = false; S.mper = false; if (isMob()) setTimeout(function () { window.scrollTo(0, 0); }, 0); }
    if (act !== 'csv' && act !== 'adcsv') { S.page = 0; S.tpage = 0; S.apage = 0; } // 기간, 메뉴, 채널이 바뀌면 첫 쪽으로
    if (act === 'view' && key === 'slack' && !SL.onlineLoading) SL.online = null; // 슬랙 리포트에 들어올 때마다 시트를 새로 읽는다 (시트를 고친 뒤 새로고침 없이도 반영)
    if (act === 'view') S.view = key;
    else if (act === 'preset') applyPreset(key);
    else if (act === 'pshift') { var r1 = C.shiftRange(S.from, S.to, +key, DATA.first, DATA.last); if (r1) { S.from = r1.from; S.to = r1.to; S.preset = ''; } }
    else if (act === 'cshift') { var cr1 = cmpRange(), r2 = cr1 && C.shiftRange(cr1.from, cr1.to, +key, DATA.first, DATA.last); if (r2) { S.cmp = 'custom'; S.cmpFrom = r2.from; S.cmpTo = r2.to; } }
    else if (act === 'cmp') {
      if (key === 'custom') { var r = cmpRange() || C.prevPeriod(S.from, S.to); S.cmpFrom = r.from; S.cmpTo = r.to; }
      S.cmp = key;
    } else if (act === 'ch') S.ch = key;
    else if (act === 'ad') S.ad = key;
    else if (act === 'mtag') { S.mtag = key; S.mapage = 0; }
    else if (act === 'stag') { S.stag = key; S.sapage = 0; }
    else if (act === 'sselclear') S.ssel = [];
    else if (act === 'msort') { S.msort = key; S.mapage = 0; }
    else if (act === 'tsort') { var tb = key.split('|')[0], tk = key.split('|')[1]; if (!S.ts) S.ts = {}; var cur = S.ts[tb]; S.ts[tb] = !cur || cur.k !== tk ? { k: tk, dir: 'desc' } : cur.dir === 'desc' ? { k: tk, dir: 'asc' } : null; S.page = 0; S.adpage = 0; S.mapage = 0; S.atpage = 0; S.pfpage = 0; S.ipage = 0; S.qpage = 0; }
    else if (act === 'mselclear') S.msel = [];
    else if (act === 'mgsel') S.mgsel = S.mgsel === key ? '' : key;
    else if (act === 'mgall') S.mgall = !S.mgall;
    else if (act === 'logall') S.logAll = !S.logAll;
    else if (act === 'kksave') { kakaoSave(); return; }
    else if (act === 'edit') { S.edit = !S.edit; LY.colsOpen = ''; if (!S.edit) LY.msg = ''; }
    else if (act === 'edup' || act === 'eddown') { edMove(key, act === 'edup' ? -1 : 1); return; }
    else if (act === 'edhide') { edToggle(viewLayout(S.view).hidden, key); layoutSaveSoon(); }
    else if (act === 'edcols') LY.colsOpen = LY.colsOpen === key ? '' : key;
    else if (act === 'edreset') { delete LY.data.views[S.view]; LY.colsOpen = ''; layoutSaveSoon(); }
    else if (act === 'mnup' || act === 'mndown') { menuMove(key, act === 'mnup' ? -1 : 1); return; }
    else if (act === 'mnhide') { LY.data.menu.hidden = LY.data.menu.hidden || []; edToggle(LY.data.menu.hidden, key); layoutSaveSoon(); }
    else if (act === 'stsave') { stSave(); return; }
    else if (act === 'streset') { ST.form = null; ST.err = ''; ST.msg = ''; }
    else if (act === 'stdef') { if (!ST.form) ST.form = {}; ST.form[key] = String(C.OPT_DEFAULT[key]); ST.msg = '기본값을 넣었어요. [저장]을 눌러야 적용돼요.'; }
    else if (act === 'adcsv') { downloadAdsCsv(); return; }
    else if (act === 'unit') S.unit = key;
    else if (act === 'qmerge') { S.qmerge = S.qmerge === false; S.qpage = 0; }
    else if (act === 'qtopn') S.qtopn = +key || 15;
    else if (act === 'qgrp') { S.qgrp = key || ''; S.qpage = 0; }
    else if (act === 'qview') S.qview = key === 'grp' ? 'grp' : 'kw';
    else if (act === 'csv') { downloadCsv(); return; }
    else if (act === 'hgoad') { // 홈 소재 줄 → 광고 메뉴 그 채널, 캠페인 기준 (2026-12-24 예영)
      S.view = 'ads'; S.ad = key; S.adView = 'camp'; S.open = ''; save(); render(); setTimeout(function () { var ip = document.getElementById('ipop'); if (ip) ip.hidden = true; }, 0); try { window.scrollTo(0, 0); } catch (e) {} return;
    }
    else if (act === 'hgoch') { S.view = 'sales'; S.ch = key; S.open = ''; save(); render(); try { window.scrollTo(0, 0); } catch (e) {} return; }
    else if (act === 'hgo') { // 홈 실매출 그래프 칸 클릭 → 매출 메뉴, 그 날(주, 달) 기간, 전체 채널 (2026-12-24 예영)
      var gu = el.getAttribute('data-field'), gf = key, gt = key;
      if (gu === 'week') gt = C.addDays(key, 6);
      else if (gu === 'month') { gf = key + '-01'; var gy = +key.slice(0, 4), gm = +key.slice(5, 7); gt = C.addDays((gm === 12 ? (gy + 1) + '-01' : gy + '-' + ('0' + (gm + 1)).slice(-2)) + '-01', -1); }
      S.from = gf < DATA.first ? DATA.first : gf; S.to = gt > DATA.last ? DATA.last : gt; S.preset = ''; S.view = 'sales'; S.ch = 'all'; S.open = '';
      clampDates(); save(); render(); var tp0 = document.getElementById('tip'); if (tp0) tp0.hidden = true; try { window.scrollTo(0, 0); } catch (e) {} return;
    }
    else return;
    save(); render();
  }
  function onChange(ev) {
    var el = ev.target; if (!el.matches) return;
    if (el.matches('input[type="file"][data-act="iaimg"]')) { iaImage(el.getAttribute('data-key'), el.files && el.files[0]); return; }
    if (el.matches('input[type="file"][data-act="osxls"]')) { osUpload(el.files && el.files[0]); el.value = ''; return; }
    if (el.matches('[data-os]')) { if (OS.form) OS.form[el.getAttribute('data-os')] = el.value; return; }
    if (el.matches('input[type="file"][data-act="spimg"]')) { spImage(el.getAttribute('data-key'), el.files && el.files[0]); el.value = ''; return; }
    if (el.matches('input[type="file"][data-act="spxls"]')) { spUpload(el.files && el.files[0]); el.value = ''; return; }
    if (el.matches('[data-sp]')) { if (SP.form) SP.form[el.getAttribute('data-sp')] = el.value; return; }
    if (el.matches('input[type="file"][data-act="fbfile"]')) { var tf = document.getElementById('fbtext'); if (tf) FB.text = tf.value; fbAttach(el.files && el.files[0]); el.value = ''; return; }
    if (el.matches('select[data-fbst]')) { fbSetStatus(el.getAttribute('data-fbst'), el.value); return; }
    if (el.matches('input[type="file"][data-act="rsfile"]')) { rsLoad(el.files && el.files[0]); el.value = ''; return; }
    if (el.matches('[data-rs]')) { var rk = el.getAttribute('data-rs'); RS[rk] = el.value; if (rk !== 'confirm') render(); return; }
    if (el.matches('input[type="file"][data-act="mpxls"]')) { mapUpload(el.files && el.files[0]); el.value = ''; return; }
    if (el.matches('input[type="file"][data-act="iaxls"]')) { iaUpload(el.files && el.files[0]); el.value = ''; return; }
    if (el.matches('[data-ia]')) { if (IA.form) IA.form[el.getAttribute('data-ia')] = el.value; return; }
    if (el.matches('[data-pl]')) { // 계획 세우기: 날짜와 선택 칸은 다시 그리고, 글자 칸은 결과만 바꾼다
      var pk = el.getAttribute('data-pl'); PL[pk] = el.value;
      if (pk === 'rfrom' || pk === 'rto') PL.refAuto = false;
      if ((pk === 'from' || pk === 'to') && PL.refAuto) planRefAuto();
      if (pk === 'basis') PL.val = el.value === 'growth' ? String(C.opt().planGrowth) : '';
      if (el.tagName === 'SELECT' || el.type === 'date') render();
      return;
    }
    if (el.matches('[data-pf]')) { if (PR.form) { PR.form[el.getAttribute('data-pf')] = el.value; if (el.tagName === 'SELECT') render(); } return; } // 글자 칸은 다시 그리지 않는다 (누르던 버튼이 사라지지 않게)
    if (!el.matches('input[data-act], select[data-act]')) return;
    var act = el.getAttribute('data-act'), v = el.value;
    if (act === 'aiq' || act === 'pq' || act === 'plq' || act === 'iaq' || act === 'spq' || act === 'qyq') return;
    if (act === 'hcrsize') { S.hcrSize = +v; S.hcrpage = 0; render(); return; }
    if (act === 'psize') { S.psize = PSIZES.indexOf(+v) >= 0 ? +v : 10; PFIELDS.forEach(function (f) { S[f] = 0; }); save(); render(); return; } // 검색칸에서 포커스가 빠질 때 목록을 다시 그리면 누르던 결과가 사라져 클릭이 무시된다
    if (act === 'mpsq' || act === 'mpq') return; // 매핑 검색칸도 input 이벤트로만 받는다 (포커스가 빠질 때 다시 그리면 누르던 후보가 사라진다)
    if (act === 'q') return; // 검색어는 input 이벤트로만 받는다 (다시 그릴 때 옛 검색칸의 change가 지운 검색어를 되살리지 않게)
    if (act === 'upfiles') { onUpload(el.files); el.value = ''; return; }
    if (act === 'edcol') {
      var tk = el.getAttribute('data-key'), L0 = viewLayout(S.view), arr = L0.cols[tk] = L0.cols[tk] || [], cn = el.value, ci = arr.indexOf(cn);
      if (el.checked && ci >= 0) arr.splice(ci, 1); else if (!el.checked && ci < 0) arr.push(cn);
      if (!arr.length) delete L0.cols[tk];
      layoutSaveSoon(); render(); return;
    }
    if (act === 'ssel') {
      var sk = el.getAttribute('data-key'), si = S.ssel.indexOf(sk);
      if (si >= 0) S.ssel.splice(si, 1); else { S.ssel.push(sk); if (S.ssel.length > SEL_MAX) S.ssel.shift(); }
      render(); return;
    }
    if (act === 'msel') {
      var mk = el.getAttribute('data-key'), mi = S.msel.indexOf(mk);
      if (mi >= 0) S.msel.splice(mi, 1); else if (S.msel.length >= SEL_MAX) S.msel.shift(), S.msel.push(mk); else S.msel.push(mk);
      render(); return;
    }
    if (act === 'sel') {
      var id = el.getAttribute('data-key'), at = S.sel.indexOf(id); S.selMsg = '';
      if (at >= 0) S.sel.splice(at, 1);
      else if (S.sel.length >= SEL_MAX) { S.selMsg = '함께 보기는 최대 ' + SEL_MAX + '개까지입니다. 하나를 빼고 다시 골라 주세요.'; el.checked = false; }
      else S.sel.push(id);
      S.mpage = 0; render();
      return;
    }
    if (!v) return;
    if (act === 'costfile') { readCostFile(el.files && el.files[0]); return; }
    if (act === 'rxfrom' || act === 'rxto') { if (!v) return; var rr = rxRange(); RX.from = act === 'rxfrom' ? v : rr.from; RX.to = act === 'rxto' ? v : rr.to; if (RX.from > RX.to) { if (act === 'rxfrom') RX.to = v; else RX.from = v; } RX.key = ''; RX.msg = ''; render(); return; }
    if (act === 'from') { S.from = v; if (S.from > S.to) S.to = S.from; S.preset = ''; }
    else if (act === 'to') { S.to = v; if (S.to < S.from) S.from = S.to; S.preset = ''; }
    else if (act === 'cmpFrom') { S.cmpFrom = v; if (S.cmpTo && S.cmpFrom > S.cmpTo) S.cmpTo = S.cmpFrom; }
    else if (act === 'cmpTo') { S.cmpTo = v; if (S.cmpFrom && S.cmpTo < S.cmpFrom) S.cmpFrom = S.cmpTo; }
    S.page = 0; S.tpage = 0; S.apage = 0; clampDates(); save(); render();
  }

  // 검색어 입력: 입력칸은 그대로 두고 표만 다시 그린다 (한글 입력 중에 글자가 끊기지 않게)
  function onSearch(ev) {
    var el = ev.target; if (!el.matches) return;
    if (el.matches('textarea[data-act="sltext"]')) { SL.text = el.value; SL.edited = true; return; }
    if (el.matches('[data-pf]')) { if (PR.form) { PR.form[el.getAttribute('data-pf')] = el.value; PR.msg = ''; var pm = document.getElementById('pmsg'); if (pm) pm.hidden = true; } return; }
    if (el.matches('[data-rs="confirm"]')) { RS.confirm = el.value; return; }
    if (el.matches('[data-fb="text"]')) { FB.text = el.value; return; }
    if (el.matches('[data-os]')) { if (OS.form) { OS.form[el.getAttribute('data-os')] = el.value; var om = document.getElementById('osmsg'); if (om) om.hidden = true; OS.err = ''; } return; }
    if (el.matches('[data-kk]')) { KK.form[el.getAttribute('data-kk')] = el.value; return; }
    if (el.matches('[data-st]')) { if (!ST.form) ST.form = {}; ST.form[el.getAttribute('data-st')] = el.value; var sr = el.closest('.strow'); if (sr) sr.classList.toggle('chg', String(el.value) !== String(C.opt()[el.getAttribute('data-st')])); return; }
    if (el.matches('[data-sp]')) { if (SP.form) { SP.form[el.getAttribute('data-sp')] = el.value; var sm = document.getElementById('spmsg'); if (sm) sm.hidden = true; SP.err = ''; } return; }
    if (el.matches('input[data-act="spq"]')) { SP.q = el.value; S.spage = 0; SP.edit = ''; SP.form = SP.form && !SP.form.id ? SP.form : null; SP.hist = ''; var st = document.getElementById('sptbl'); if (st) st.innerHTML = spTableHtml(); return; }
    if (el.matches('[data-ia]')) { if (IA.form) { IA.form[el.getAttribute('data-ia')] = el.value; var im = document.getElementById('iamsg'); if (im) im.hidden = true; IA.err = ''; } return; }
    if (el.matches('input[data-act="mpsq"]')) { if (MP.ed) { MP.ed.sq = el.value; var mg = document.getElementById('mpsug'); if (mg) { mg.innerHTML = mpSug(); mg.hidden = !el.value.trim(); } } return; }
    if (el.matches('[data-mpq]')) { if (MP.ed) { var pi = MP.ed.parts[+el.getAttribute('data-mpq')]; if (pi) pi.q = +el.value; } return; }
    if (el.matches('input[data-act="mpq"]')) { MP.q = el.value; S.mpage = 0; MP.ed = null; MP.delAsk = ''; var mt = document.getElementById('mptbl'); if (mt) mt.innerHTML = mpTableHtml(); return; }
    if (el.matches('input[data-act="qyq"]')) { S.qyq = el.value; S.qpage = 0; var qb = document.getElementById('qybody'); if (qb) qb.innerHTML = queryBodyHtml(); return; }
    if (el.matches('input[data-act="iaq"]')) { IA.q = el.value; S.ipage = 0; IA.edit = ''; IA.form = null; IA.hist = ''; var it = document.getElementById('iatbl'); if (it) it.innerHTML = iaTableHtml(); return; }
    if (el.matches('[data-pl]')) { if (el.tagName === 'INPUT' && el.type === 'text') { PL[el.getAttribute('data-pl')] = el.value; var po = document.getElementById('plout'); if (po) po.innerHTML = planOutHtml(); } return; }
    if (el.matches('input[data-act="plq"]')) { PL.q = el.value; var pls = document.getElementById('plsug'); if (pls) { pls.innerHTML = planSuggest(); pls.hidden = !PL.q.trim(); } return; }
    if (el.matches('input[data-act="pq"]')) { PR.q = el.value; var ps = document.getElementById('psug'); if (ps) { ps.innerHTML = promoSuggest(); ps.hidden = !PR.q.trim(); } return; }
    if (el.matches('input[data-act="aiq"]')) { S.aiq = el.value; var sg = document.getElementById('aisug'); if (sg) { sg.innerHTML = aiSuggest(AILIST); sg.hidden = !S.aiq.trim(); } return; }
    if (!el.matches('input[data-act="q"]')) return;
    if (S.q === el.value) return;
    S.q = el.value; S.page = 0; S.open = ''; refreshProdBody();
    var sg0 = document.getElementById('psug0'); if (sg0) { sg0.innerHTML = psugHtml(); sg0.hidden = !S.q.trim() || (S.pch === 'naver' && S.pmode === 'page'); }
  }

  // 차트 툴팁: 화면에 하나만 두고 마우스를 따라다닌다
  function onTip(ev) {
    var tip = document.getElementById('tip'); if (!tip) return;
    var el = ev.target && ev.target.closest ? ev.target.closest('.hit') : null;
    if (!el) { tip.hidden = true; return; }
    var parts = el.getAttribute('data-tip').split('|');
    tip.innerHTML = '<b>' + esc(parts[0]) + '</b>' + parts.slice(1).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    tip.hidden = false;
    var w = tip.offsetWidth, hgt = tip.offsetHeight, px = ev.clientX + 14, py = ev.clientY + 14;
    if (px + w > window.innerWidth - 8) px = ev.clientX - w - 14;
    if (py + hgt > window.innerHeight - 8) py = ev.clientY - hgt - 14;
    tip.style.left = Math.max(8, px) + 'px'; tip.style.top = Math.max(8, py) + 'px';
  }

  function start(raw) {
    RAW = raw; uicLoad(); DATA = C.normalize(raw);
    META = { otherOk: raw._otherOk };
    if (!DATA.last) { errScreen('불러온 데이터가 없습니다. 이 계정에 데이터를 볼 권한이 없거나, 아직 저장된 데이터가 없어요.'); return; }
    restore();
    if (S.preset) applyPreset(S.preset); else clampDates();
    if (!S.from || !S.to) applyPreset('1');
    document.addEventListener('click', function () { NAV.y = window.scrollY; }, true);
    document.addEventListener('click', onClick);
    try { history.scrollRestoration = 'manual'; } catch (e) { /* 무시 */ }
    window.addEventListener('popstate', onPop);
    if (MQ.addEventListener) MQ.addEventListener('change', function () { S.mmore = false; render(); }); // 폰을 돌리거나 창 폭이 바뀌면 그래프를 다시 그린다
    layoutWatch();
    document.addEventListener('change', onChange);
    document.addEventListener('input', onSearch);
    document.addEventListener('keydown', function (ev) {
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('.kpi.go, tr.go')) { ev.preventDefault(); ev.target.click(); return; }
      var el = ev.target; if (el.matches && el.matches('input[data-act="q"]') && !ev.isComposing && !(S.pch === 'naver' && S.pmode === 'page')) {
        if (ev.key === 'Enter') { var fb = document.querySelector('#psug0 [data-act="pfocus"]') || document.querySelector('#pbody [data-act="pfocus"]'); if (fb) { ev.preventDefault(); fb.click(); } }
        else if (ev.key === 'Escape') { S.q = ''; el.value = ''; var s0 = document.getElementById('psug0'); if (s0) s0.hidden = true; refreshProdBody(); }
        else if (ev.key === 'ArrowDown') { var f0 = document.querySelector('#psug0 .aisug-i'); if (f0) { ev.preventDefault(); f0.focus(); } }
        return;
      }
      if (!el.matches || !el.matches('input[data-act="aiq"], input[data-act="pq"], input[data-act="plq"], input[data-act="mpsq"]')) return;
      if (ev.isComposing) return; // 한글 조합 중의 Enter는 글자 확정용
      var ba = el.getAttribute('data-act'), box = ba === 'pq' ? '#psug' : ba === 'plq' ? '#plsug' : ba === 'mpsq' ? '#mpsug' : '#aisug';
      if (ev.key === 'Enter') { ev.preventDefault(); var f = document.querySelector(box + ' .aisug-i'); if (f) f.click(); }
      else if (ev.key === 'Escape') { if (box === '#psug') PR.q = ''; else if (box === '#plsug') PL.q = ''; else if (box === '#mpsug') { if (MP.ed) MP.ed.sq = ''; } else S.aiq = ''; el.value = ''; var sg = document.querySelector(box); if (sg) sg.hidden = true; }
      else if (ev.key === 'ArrowDown') { var b = document.querySelector(box + ' .aisug-i'); if (b) { ev.preventDefault(); b.focus(); } }
    });
    // 파일 끌어다 놓기: 데이터 관리(여러 파일), 기타몰 매출, 소모품/비품, 상품 관리(엑셀 1개). 화면 아무 데나 놓아도 그 화면의 올리기로 간다
    // 브라우저가 파일을 새 탭으로 열어버리지 않게 늘 막는다 (2026-11-27 예영: 기타몰 파일을 끌어다 놓았는데 안 됨)
    var DROP_VIEW = { data: 'up', othersale: 'os', supply: 'sp', itemadmin: 'ia' };
    function dropKind(ev) { var z = ev.target.closest && ev.target.closest('[data-drop]'); return z ? (z.getAttribute('data-drop') === '1' ? 'up' : z.getAttribute('data-drop')) : DROP_VIEW[S.view] || ''; }
    function isFileDrag(ev) { var t = ev.dataTransfer && ev.dataTransfer.types; return !!t && Array.prototype.indexOf.call(t, 'Files') >= 0; }
    document.addEventListener('dragover', function (ev) {
      if (!isFileDrag(ev)) return; ev.preventDefault();
      var k = dropKind(ev); ev.dataTransfer.dropEffect = k ? 'copy' : 'none';
      document.body.classList.toggle('dropping', !!k);
    });
    document.addEventListener('dragleave', function (ev) { if (!ev.relatedTarget) document.body.classList.remove('dropping'); });
    document.addEventListener('drop', function (ev) {
      if (!isFileDrag(ev)) return; ev.preventDefault(); document.body.classList.remove('dropping');
      var k = dropKind(ev), fs = ev.dataTransfer.files; if (!k || !fs || !fs.length) return;
      if (isViewer()) return;
      if (k === 'up') onUpload(fs); else if (k === 'os') osUpload(fs[0]); else if (k === 'sp') spUpload(fs[0]); else if (k === 'ia') iaUpload(fs[0]);
    });
    document.addEventListener('paste', function (ev) { // 제보 창이 열려 있으면 Cmd+V로 캡처를 붙인다
      if (!FB.open || !ev.clipboardData) return;
      var it = [].filter.call(ev.clipboardData.items || [], function (x) { return x.kind === 'file' && /^image\//.test(x.type); })[0];
      if (!it) return; ev.preventDefault(); var t = document.getElementById('fbtext'); if (t) FB.text = t.value; fbAttach(it.getAsFile());
    });
    document.addEventListener('mousemove', onTip);
    document.addEventListener('mouseover', onBig); document.addEventListener('focusin', onBig); document.addEventListener('click', onBig);
    document.addEventListener('click', onTip); // 터치 화면에서는 눌러서 본다
    render();
  }
  function boot() {
    S.view = 'home'; // 로그인하거나 새로 접속하면 늘 홈에서
    document.body.classList.toggle('viewer', isViewer());
    var app = document.getElementById('app');
    app.innerHTML = '<div class="loading">데이터를 불러오는 중입니다…</div>';
    root.TTData.load().then(start).catch(function (e) {
      errScreen('데이터를 불러오지 못했습니다. 네트워크를 확인한 뒤 새로고침해 주세요. (' + (e && e.message) + ')');
    });
  }
  root.TTApp = { boot: boot, start: start };
})(window);
