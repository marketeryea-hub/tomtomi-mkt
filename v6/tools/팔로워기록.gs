/**
 * 팔로워기록.gs: 인스타, 쓰레드 팔로워 수를 매일 아침 7시대(8시 전)에 온라인 대시보드 시트(시트1)에 적는다
 * (틱톡은 구글 서버가 막혀서 여기서 안 함. Claude 예약 작업 '틱톡 조회수 채우기'가 평일 아침 같은 줄 D열에 적음)
 *
 * 붙이는 곳: 톰토미 SNS 대시보드 시트의 Apps Script (Code.gs, 메타광고.gs 옆에 새 파일)
 * 쓰는 토큰: SNS 대시보드가 이미 저장해 둔 인스타, 쓰레드 토큰(스크립트 보관함)을 그대로 읽는다. 새로 등록할 것 없음
 * 적는 곳: 온라인 대시보드 시트 '시트1' (date, NAVER, INSTA, TIKTOK, THREADS)
 *   - 오늘 날짜 줄이 있으면 그 줄의 INSTA, TIKTOK, THREADS 칸만 고치고, 없으면 맨 아래에 새 줄
 *   - NAVER(스마트스토어 알림받기) 칸은 건드리지 않음 (API가 없어 지금처럼 직접 입력)
 *   - 못 가져온 채널은 빈칸으로 둠 (대시보드는 빈칸을 건너뜀)
 * 기록: 수집로그 탭에 '팔로워' 줄
 *
 * 처음 한 번: 편집기 위쪽 함수 선택 칸에서 flInstall 을 고르고 ▶ 실행
 *   → 매일 7시대 자동 실행을 켜고, 바로 한 번 기록해 본다
 * 끄기: flRemove 실행
 * 함수 이름은 모두 fl 로 시작 (Code.gs, 메타광고.gs와 안 겹치게)
 */

var FL_SHEET_ID = '1vuyz2V0I6KgJ0vrpH2cwJ_5XzOcqj12opLRGM4irtu0';
var FL_TAB = '시트1';
var FL_TZ = 'Asia/Seoul';
var FL_IG_USER = 'tomtomi_official';
var FL_TIKTOK_USER = 'tomtomibear';

function flInstall() {
  flRemove();
  ScriptApp.newTrigger('flDaily').timeBased().everyDays(1).atHour(7).inTimezone(FL_TZ).create();
  flDaily();
}
function flRemove() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'flDaily') ScriptApp.deleteTrigger(t); });
}

function flDaily() {
  var got = {}, memo = [];
  // 틱톡(flTiktok_)은 뺐음: 구글 서버에서는 늘 막혀서 매일 '일부 실패'만 남김 (2026-12-15)
  [['INSTA', flInsta_], ['THREADS', flThreads_]].forEach(function (x) {
    try { var v = x[1](); if (v > 0) got[x[0]] = v; else memo.push(x[0] + ': 숫자를 못 찾음'); }
    catch (e) { memo.push(x[0] + ': ' + String(e && e.message || e).slice(0, 120)); }
  });
  var n = Object.keys(got).length;
  if (!n) { flLog_('실패', 0, memo.join(' / ')); return; }
  try { flWrite_(got); }
  catch (e) { flLog_('실패', 0, '시트에 못 적음: ' + String(e && e.message || e).slice(0, 150) + ' (권한 문제면 appsscript.json에 spreadsheets 권한 필요)'); return; }
  try { CacheService.getScriptCache().remove('FL_WEB'); } catch (e) { /* 괜찮음 */ }
  var txt = Object.keys(got).map(function (k) { return k + ' ' + got[k]; }).join(', ');
  flLog_(memo.length ? '일부 실패' : '성공', n, txt + (memo.length ? ' / ' + memo.join(' / ') : ''));
}

/* ---------------- 시트에 적기 ---------------- */

function flWrite_(got) {
  var sh = SpreadsheetApp.openById(FL_SHEET_ID).getSheetByName(FL_TAB);
  if (!sh) throw new Error(FL_TAB + ' 탭이 없어요');
  var last = sh.getLastRow(), lastCol = Math.max(sh.getLastColumn(), 5);
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim().toUpperCase(); });
  var today = Utilities.formatDate(new Date(), FL_TZ, 'yyyy-MM-dd'), row = 0;
  // 오늘 줄이 있는지 아래에서부터 찾는다 (최근 30줄만)
  if (last >= 2) {
    var from = Math.max(2, last - 29), ds = sh.getRange(from, 1, last - from + 1, 1).getValues();
    for (var i = ds.length - 1; i >= 0; i--) {
      var v = ds[i][0], d = v instanceof Date ? Utilities.formatDate(v, FL_TZ, 'yyyy-MM-dd') : String(v).trim();
      if (d === today) { row = from + i; break; }
    }
  }
  if (!row) { row = last + 1; sh.getRange(row, 1).setValue(today); }
  Object.keys(got).forEach(function (k) {
    var c = head.indexOf(k);
    if (c >= 0) sh.getRange(row, c + 1).setValue(got[k]);
  });
}

/* ---------------- 채널별 팔로워 ---------------- */

function flProps_() { return PropertiesService.getScriptProperties().getProperties(); }
// 저장된 토큰 찾기: 키 이름에 IG / INSTA 또는 TH / THREAD 가 들어가고 TOKEN 으로 끝나는 것
function flToken_(words) {
  var p = flProps_(), keys = Object.keys(p).filter(function (k) {
    var u = k.toUpperCase(); return /TOKEN$/.test(u) && words.some(function (w) { return u.indexOf(w) >= 0; }) && u.indexOf('MA_') !== 0;
  });
  return keys.length ? p[keys[0]] : '';
}
function flGet_(url) {
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true }), code = r.getResponseCode(), t = r.getContentText();
  var j = null; try { j = JSON.parse(t); } catch (e) { /* JSON 아님 */ }
  if (code >= 300 || (j && j.error)) throw new Error('HTTP ' + code + (j && j.error ? ' ' + (j.error.message || '') : ''));
  return j;
}

// 인스타: 토큰 종류가 달라도 되게 세 가지 방법을 차례로
function flInsta_() {
  var tk = flToken_(['IG', 'INSTA']); if (!tk) throw new Error('인스타 토큰이 없어요');
  var e = encodeURIComponent(tk), tries = [
    function () { var j = flGet_('https://graph.instagram.com/me?fields=username,followers_count&access_token=' + e); return j.followers_count; },
    function () { var j = flGet_('https://graph.facebook.com/v23.0/me?fields=instagram_business_account%7Busername,followers_count%7D&access_token=' + e); return j.instagram_business_account && j.instagram_business_account.followers_count; },
    function () {
      var j = flGet_('https://graph.facebook.com/v23.0/me/accounts?fields=instagram_business_account%7Busername,followers_count%7D&access_token=' + e), hit = null;
      (j.data || []).forEach(function (a) { var ig = a.instagram_business_account; if (ig && (!hit || ig.username === FL_IG_USER)) hit = ig; });
      return hit && hit.followers_count;
    }
  ], why = [];
  for (var i = 0; i < tries.length; i++) { try { var v = tries[i](); if (v > 0) return v; } catch (x) { why.push(x.message); } }
  throw new Error(why.join(' | ') || '팔로워 숫자가 없어요');
}

// 쓰레드: threads_manage_insights 권한의 followers_count
function flThreads_() {
  var tk = flToken_(['TH', 'THREAD']); if (!tk) throw new Error('쓰레드 토큰이 없어요');
  var j = flGet_('https://graph.threads.net/v1.0/me/threads_insights?metric=followers_count&access_token=' + encodeURIComponent(tk));
  var d = (j.data || [])[0];
  return d && d.total_value ? d.total_value.value : 0;
}

// 틱톡: 공식 API가 없어서 프로필 페이지 안의 숫자를 읽는다 (틱톡이 구글 서버를 막으면 실패할 수 있음)
function flTiktok_() {
  var r = UrlFetchApp.fetch('https://www.tiktok.com/@' + FL_TIKTOK_USER, {
    muteHttpExceptions: true, followRedirects: true,
    headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'ko-KR,ko;q=0.9' }
  });
  if (r.getResponseCode() >= 300) throw new Error('HTTP ' + r.getResponseCode() + ' (틱톡이 막음)');
  var m = r.getContentText().match(/"followerCount"\s*:\s*(\d+)/);
  if (!m) throw new Error('페이지에서 팔로워 숫자를 못 찾음 (틱톡이 내용을 숨김)');
  return +m[1];
}

function flLog_(status, count, memo) {
  var sh = SpreadsheetApp.getActive().getSheetByName('수집로그'); if (!sh) return;
  sh.appendRow([new Date(), '팔로워', status, count, memo]);
  var r = sh.getLastRow();
  sh.getRange(r, 1, 1, 5).setBackground(status === '실패' ? '#F8D7DA' : status === '일부 실패' ? '#FFF3CD' : null);
}

/* ---------------- SNS 대시보드(웹 화면)에 팔로워 카드 ----------------
 * Dashboard.html 의 팔로워 카드 코드가 google.script.run.flWebData() 로 부른다.
 * 온라인 대시보드 시트 '시트1'의 최근 90줄에서 INSTA, TIKTOK, THREADS 숫자만 돌려준다 (빈칸은 건너뜀)
 */
function flWebData() {
  // 다른 시트를 여는 게 느려서(2~5초) 결과를 1시간 보관해 둔다. 매일 기록(flDaily)이 끝나면 보관본을 지운다
  var cache = CacheService.getScriptCache(), hit = cache.get('FL_WEB');
  if (hit) { try { return JSON.parse(hit); } catch (e) { /* 다시 읽음 */ } }
  var out = flWebRead_();
  try { cache.put('FL_WEB', JSON.stringify(out), 3600); } catch (e) { /* 너무 크면 보관 안 함 */ }
  return out;
}
function flWebRead_() {
  var sh = SpreadsheetApp.openById(FL_SHEET_ID).getSheetByName(FL_TAB);
  var last = sh.getLastRow(); if (last < 2) return {};
  var lastCol = Math.max(sh.getLastColumn(), 5), head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim().toUpperCase(); });
  var from = Math.max(2, last - 89), vals = sh.getRange(from, 1, last - from + 1, lastCol).getDisplayValues(), out = {};
  ['INSTA', 'TIKTOK', 'THREADS'].forEach(function (k) {
    var c = head.indexOf(k); if (c < 0) return;
    out[k] = vals.map(function (r) { var v = parseInt(String(r[c]).replace(/,/g, ''), 10), d = String(r[0]).trim(); return v > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d) ? { d: d, v: v } : null; }).filter(Boolean);
  });
  return out;
}
