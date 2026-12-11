/* 가로등 통합지도 — 공개 조회 전용 뷰어
 * 데이터: points.json.gz(마커) / details.json.gz(상세, 지연) / stats.json.gz(통계, 지연)  — 모두 gzip, 브라우저 네이티브 해제
 * 지도: Kakao Maps JS SDK (services, clusterer)
 * 원본 통합지도와 유사: 타입별 마커 + 번호 라벨, 관리번호/주소 검색, 상세 사이드바, 종합통계. 편집/관리 기능은 모두 제외.
 */
(function () {
  "use strict";
  var CFG = window.GARO_MAP_CONFIG || {};
  var $ = function (s) { return document.querySelector(s); };

  var DATA = [], BY_NO = new Map();
  var details = null, stats = null;
  var map = null, geocoder = null, places = null;
  var overlays = new Map();           // no -> CustomOverlay
  var filters = new Set(["controller", "led", "normal", "flood"]);
  var labelsOn = true, selectedNo = null, mapReady = false;

  // ---------- 유틸 ----------
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); }
  function state(msg) { $("#search-state").textContent = msg || ""; }
  function banner(msg) { var b = $("#banner"); if (!msg) { b.style.display = "none"; return; } b.textContent = msg; b.style.display = "block"; }
  function zoomMsg(on) { $("#zoom-msg").style.display = on ? "block" : "none"; }
  function up(s) { return String(s == null ? "" : s).toUpperCase(); }

  // 대표 타입(필터/범례용): 제어기 / 투광 / LED / 일반
  function primaryType(p) {
    if (p.no.slice(-3) === "000") return "controller";
    if (up(p.kindtg).indexOf("투광") >= 0) return "flood";
    if (up(p.kinddg).indexOf("LED") >= 0 || up(p.kindid).indexOf("LED") >= 0) return "led";
    return "normal";
  }
  // 개별 등 종류 → 색상 클래스
  function colorOf(kind) { var k = up(kind); if (k.indexOf("투광") >= 0) return "flood"; if (k.indexOf("LED") >= 0) return "led"; return "normal"; }
  // 원본 마커 구성: 쌍등=원2개, 가로등+인도등=큰원+작은원, 투광=단일 노란원
  function dotsFor(p) {
    if (p.type === "controller") return [{ c: "controller" }];
    var tg = up(p.kindtg), dg = (p.kinddg || "").trim(), id = (p.kindid || "").trim(), dj = (p.kinddj || "").trim();
    var hasGaro = dg !== "" && dg !== "-", hasIndo = id !== "" && id !== "-";
    if (tg.indexOf("투광") >= 0) return [{ c: colorOf(p.kindtg) }];
    if (dj.slice(-2) === "쌍등") return [{ c: colorOf(p.kinddg) }, { c: colorOf(p.kinddg) }];
    if (hasGaro && hasIndo) return [{ c: colorOf(p.kinddg), s: "big" }, { c: colorOf(p.kindid), s: "small" }];
    var k = hasGaro ? p.kinddg : (hasIndo ? p.kindid : p.kinddg);
    return [{ c: colorOf(k) }];
  }

  async function gunzipJson(url) {
    var r = await fetch(url, { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    var buf = new Uint8Array(await r.arrayBuffer());
    if (buf[0] === 0x1f && buf[1] === 0x8b) {           // gzip 매직넘버
      if (typeof DecompressionStream === "undefined")
        throw new Error("브라우저가 오래되어 데이터를 열 수 없습니다. 최신 Chrome/Edge/Safari를 사용해주세요.");
      var ds = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
      return JSON.parse(await new Response(ds).text());
    }
    return JSON.parse(new TextDecoder().decode(buf));    // 서버가 이미 해제한 경우
  }

  // ---------- 데이터 로드 ----------
  gunzipJson(CFG.DATA_URL || "points.json.gz").then(function (j) {
    var f = j.fields || ["no", "lat", "lon", "gu", "road", "kinddg", "kindid", "kindtg", "kinddj"];
    var ix = {}; f.forEach(function (n, i) { ix[n] = i; });
    (j.points || []).forEach(function (row) {
      var p = { no: String(row[ix.no]), lat: +row[ix.lat], lon: +row[ix.lon], gu: row[ix.gu] || "", road: row[ix.road] || "", kinddg: row[ix.kinddg] || "", kindid: row[ix.kindid] || "", kindtg: row[ix.kindtg] || "", kinddj: row[ix.kinddj] || "" };
      p.type = primaryType(p);
      if (isFinite(p.lat) && isFinite(p.lon)) { DATA.push(p); BY_NO.set(p.no, p); }
    });
    $("#meta").textContent = "총 " + DATA.length.toLocaleString() + "개 · " + (j.generated || "");
    initMap();
  }).catch(function (e) { $("#meta").textContent = "데이터 로드 실패"; banner("데이터를 불러오지 못했습니다: " + e.message); });

  // ---------- 지도 ----------
  function initMap() {
    var key = (CFG.KAKAO_APP_KEY || "").trim();
    if (!key) { banner("지도 키 미설정 — 데이터·관리번호 검색만 동작합니다. config.js의 KAKAO_APP_KEY를 채우고 공개 도메인을 카카오에 등록하세요."); return; }
    var s = document.createElement("script");
    s.src = "https://dapi.kakao.com/v2/maps/sdk.js?appkey=" + encodeURIComponent(key) + "&libraries=services,clusterer&autoload=false";
    s.onerror = function () { banner("카카오 지도 SDK 로드 실패 — 키/도메인 등록을 확인하세요."); };
    s.onload = function () { kakao.maps.load(buildMap); };
    document.head.appendChild(s);
  }

  function buildMap() {
    mapReady = true; banner("");
    map = new kakao.maps.Map($("#map"), { center: new kakao.maps.LatLng(CFG.DEFAULT_LAT || 35.87155, CFG.DEFAULT_LON || 128.60122), level: CFG.DEFAULT_LEVEL || 5 });
    map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
    geocoder = new kakao.maps.services.Geocoder();
    places = new kakao.maps.services.Places();
    kakao.maps.event.addListener(map, "idle", render);
    render();
  }

  function clearOverlays() { overlays.forEach(function (ov) { ov.setMap(null); }); overlays.clear(); }

  function pinEl(p, showLabel) {
    var wrap = document.createElement("div");
    wrap.className = "pin-wrap" + (p.no === selectedNo ? " sel" : "");
    var dots = document.createElement("div"); dots.className = "pin-dots";
    dotsFor(p).forEach(function (d) { var el = document.createElement("div"); el.className = "pin " + d.c + (d.s ? " " + d.s : ""); dots.appendChild(el); });
    wrap.appendChild(dots);
    var lab = document.createElement("div"); lab.className = "pin-label"; lab.textContent = p.no;
    lab.style.display = showLabel ? "" : "none"; wrap.appendChild(lab);
    wrap.__label = lab;
    wrap.addEventListener("click", function (e) { e.stopPropagation(); selectAndOpen(p.no); });
    return wrap;
  }

  function render() {
    if (!mapReady) return;
    var lvl = map.getLevel();
    if (lvl > (CFG.MARKER_MAX_LEVEL || 5)) { clearOverlays(); zoomMsg(true); banner(""); return; }
    zoomMsg(false);
    var ctrlOnly = lvl >= (CFG.CONTROLLER_ONLY_LEVEL || 4);
    var showLabels = labelsOn && lvl <= (CFG.LABEL_LEVEL || 3);
    var b = map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast();
    var minLat = sw.getLat(), maxLat = ne.getLat(), minLon = sw.getLng(), maxLon = ne.getLng();
    var cap = CFG.RENDER_CAP || 2000, want = new Set(), capped = false;
    for (var i = 0; i < DATA.length; i++) {
      var p = DATA[i];
      if (p.lat < minLat || p.lat > maxLat || p.lon < minLon || p.lon > maxLon) continue;
      if (!filters.has(p.type)) continue;
      if (ctrlOnly && p.type !== "controller") continue;
      want.add(p.no);
      if (want.size >= cap) { capped = true; break; }
    }
    overlays.forEach(function (ov, no) { if (!want.has(no)) { ov.setMap(null); overlays.delete(no); } });
    want.forEach(function (no) {
      var ov = overlays.get(no);
      if (ov) { if (ov.__wrap.__label) ov.__wrap.__label.style.display = showLabels ? "" : "none"; return; }
      var p = BY_NO.get(no); var el = pinEl(p, showLabels);
      ov = new kakao.maps.CustomOverlay({ map: map, position: new kakao.maps.LatLng(p.lat, p.lon), content: el, yAnchor: 0.5, zIndex: p.type === "controller" ? 100 : 1 });
      ov.__wrap = el; overlays.set(no, ov);
    });
    banner(capped ? "이 축척에서는 일부만 표시됩니다 — 확대하면 더 보입니다." : "");
  }

  function applySelection() { overlays.forEach(function (ov, no) { ov.__wrap.classList.toggle("sel", no === selectedNo); }); }

  function selectAndOpen(no) { selectedNo = no; applySelection(); openDetail(no); }

  // ---------- 검색: 관리번호 ----------
  function searchNo() {
    var q = $("#q-no").value.trim(); if (!q) return;
    var p = BY_NO.get(q) || DATA.find(function (x) { return x.no.indexOf(q) === 0; });
    if (!p) { state("관리번호 '" + q + "' 를 찾지 못했습니다."); return; }
    selectedNo = p.no; state("관리번호 " + p.no);
    if (mapReady) { map.setLevel(Math.min(map.getLevel(), 3)); map.panTo(new kakao.maps.LatLng(p.lat, p.lon)); applySelection(); }
    openDetail(p.no);
  }

  // ---------- 검색: 주소/장소 ----------
  function searchAddr() {
    var q = $("#q-addr").value.trim(); if (!q) return;
    if (!mapReady) { state("지도 키가 없어 주소검색을 쓸 수 없습니다."); return; }
    places.keywordSearch(q, function (data, status) {
      if (status === kakao.maps.services.Status.OK) { renderPlaces(data.map(function (d) { return { name: d.place_name, sub: d.road_address_name || d.address_name, y: d.y, x: d.x }; })); }
      else {
        geocoder.addressSearch(q, function (d, s) {
          if (s === kakao.maps.services.Status.OK) renderPlaces(d.map(function (x) { return { name: x.address_name, sub: (x.road_address && x.road_address.address_name) || "", y: x.y, x: x.x }; }));
          else { renderPlaces([]); state("검색 결과가 없습니다."); }
        });
      }
    });
  }
  function renderPlaces(list) {
    var ul = $("#places"); ul.innerHTML = "";
    if (!list.length) { state("검색 결과가 없습니다."); return; }
    state(list.length + "건");
    list.slice(0, 15).forEach(function (it) {
      var li = document.createElement("li");
      li.innerHTML = "<b>" + esc(it.name) + "</b>" + (it.sub ? "<br>" + esc(it.sub) : "");
      li.addEventListener("click", function () { map.setLevel(3); map.panTo(new kakao.maps.LatLng(+it.y, +it.x)); });
      ul.appendChild(li);
    });
  }

  // ---------- 상세 사이드바 ----------
  async function ensureDetails() { if (!details) details = await gunzipJson(CFG.DETAILS_URL || "details.json.gz"); return details; }

  var CTRL_BASE = [["구", "GU"], ["도로명", "ROAD"], ["구간", "RSECTION"], ["도로분류", "KINDROAD"], ["설치위치", "DIRECTION"], ["노폭", "WIDTHROAD"], ["연장", "EXTENSION"], ["등간격", "SPACE"], ["시행처", "SINAME"], ["시공업체", "SGNAME"], ["공사완료일", "MDATE"], ["관리이관일", "MOVEDATE"]];
  var CTRL_ELEC = [["재질", "QUALITY"], ["제어방식", "CONTROL"], ["설치형태", "FORM"], ["제어기회사", "JCOMPANY"], ["메인차단", "MAIN"], ["메인갯수", "MAINVALUE"], ["분기차단", "JUNCTION"], ["분기갯수", "JUNCTIONVALUE"], ["전자접촉기", "TOUCH"], ["접촉기갯수", "TOUCHVALUE"], ["조도센서", "LUX"], ["격등구간", "GSECTION"], ["다기능접속", "MTCON"], ["인입차단기", "INBRK"], ["서지보호기", "SRGABR"], ["모뎀회사", "MODEM_TELECOM"], ["모뎀설치일", "MODEM_INST_DATE"]];
  var LIGHT_F = [["등분류", "KIND"], ["등주종류", "KINDDJ"], ["등고(m)", "LENGTHDG"], ["앙카", "SIZEAK"], ["한전선로", "HANJUN"], ["인입선", "JILINE"], ["인출선", "GALINE"], ["가로등종류", "KINDDG"], ["가로등용량(W)", "VOLUMEDG"], ["가로등수량", "EADG"], ["등기구회사", "DGCOMPANY"], ["보조등종류", "KINDBJ"], ["보조등용량", "VOLUMEBJ"], ["보조등수량", "EABJ"], ["인도등종류", "KINDID"], ["인도등용량", "VOLUMEID"], ["인도등수량", "EAID"], ["투광등종류", "KINDTG"], ["투광등용량", "VOLUMETG"], ["투광등수량", "EATG"], ["최근변경", "CH_TYPE"], ["변경날짜", "CH_DATE"]];

  function gridHtml(map_, src) {
    var rows = map_.map(function (pair) { var v = src[pair[1]]; return v ? '<div class="k">' + esc(pair[0]) + '</div><div class="v">' + esc(v) + "</div>" : ""; }).join("");
    return rows ? '<div class="grid">' + rows + "</div>" : '<div class="sb-note">등록된 정보가 없습니다.</div>';
  }

  async function openDetail(no) {
    selectedNo = no; if (mapReady) applySelection();
    var p = BY_NO.get(no) || { no: no };
    $("#sb-no").textContent = no;
    $("#sidebar").classList.add("open");
    $("#sb-body").innerHTML = '<div class="sb-note">상세 정보를 불러오는 중…</div>';
    var D;
    try { D = await ensureDetails(); } catch (e) { $("#sb-body").innerHTML = '<div class="sb-note">상세 정보를 불러오지 못했습니다: ' + esc(e.message) + "</div>"; return; }
    var isCtrl = no.slice(-3) === "000";
    var ctrlNo = isCtrl ? no : no.slice(0, -3) + "000";
    var ctrl = (D.controllers && D.controllers[ctrlNo]) || {};
    var light = (D.lights && D.lights[no]) || {};

    var head = [["관리번호", no], ["구", p.gu || ctrl.GU], ["도로", p.road || ctrl.ROAD], ["등종류", p.kinddg], ["좌표", (p.lat != null ? p.lat.toFixed(6) + ", " + p.lon.toFixed(6) : "")]];
    var headRows = head.filter(function (x) { return x[1]; }).map(function (x) { return '<div class="k">' + esc(x[0]) + '</div><div class="v">' + esc(x[1]) + "</div>"; }).join("");
    var html = '<div class="sec-h">📍 기본 정보 및 도로사항</div><div class="grid">' + headRows + "</div>";
    html += gridHtml(CTRL_BASE.filter(function (pair) { return ["GU", "ROAD"].indexOf(pair[1]) === -1; }), ctrl);

    if (isCtrl) {
      html += '<div class="sec-h">⚡ 제어기 및 전기설비</div>' + gridHtml(CTRL_ELEC, ctrl);
    } else {
      html += '<div class="sec-h">💡 등주 및 램프 상세</div>' + gridHtml(LIGHT_F, light);
      html += '<div class="sec-h">⚡ 소속 제어기 (' + esc(ctrlNo) + ")</div>" + gridHtml(CTRL_ELEC.slice(0, 4), ctrl);
    }
    html += '<div class="sb-note">※ 조회 전용 지도입니다. 계량기·수용가·계약용량·모뎀번호 등 일부 항목은 공개되지 않습니다.</div>';
    $("#sb-body").innerHTML = html;
  }

  // ---------- 종합통계 ----------
  async function openStats() {
    $("#stats-modal").classList.add("open");
    if (stats) return;
    $("#stat-body").textContent = "불러오는 중…";
    try { var s = await gunzipJson(CFG.STATS_URL || "stats.json.gz"); stats = s.tables || []; } catch (e) { $("#stat-body").textContent = "통계를 불러오지 못했습니다: " + e.message; return; }
    var tabs = $("#stat-tabs"); tabs.innerHTML = "";
    stats.forEach(function (t, i) {
      var b = document.createElement("button"); b.className = "stat-tab" + (i === 0 ? " on" : ""); b.textContent = t.title;
      b.addEventListener("click", function () { tabs.querySelectorAll(".stat-tab").forEach(function (x) { x.classList.remove("on"); }); b.classList.add("on"); renderStat(i); });
      tabs.appendChild(b);
    });
    renderStat(0);
  }
  function renderStat(i) {
    var t = stats[i]; if (!t) return;
    if (t.error || !t.headers.length) { $("#stat-body").innerHTML = '<div class="sb-note">이 표는 조회할 수 없습니다.</div>'; return; }
    var h = "<tr>" + t.headers.map(function (c) { return "<th>" + esc(c) + "</th>"; }).join("") + "</tr>";
    var body = t.rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>"; }).join("");
    $("#stat-body").innerHTML = '<table class="st"><thead>' + h + "</thead><tbody>" + body + "</tbody></table>";
  }

  // ---------- 이벤트 ----------
  $("#btn-no").addEventListener("click", searchNo);
  $("#q-no").addEventListener("keydown", function (e) { if (e.key === "Enter") searchNo(); });
  $("#btn-addr").addEventListener("click", searchAddr);
  $("#q-addr").addEventListener("keydown", function (e) { if (e.key === "Enter") searchAddr(); });
  $("#sb-close").addEventListener("click", function () { $("#sidebar").classList.remove("open"); selectedNo = null; if (mapReady) applySelection(); });
  $("#btn-labels").addEventListener("click", function () { labelsOn = !labelsOn; this.classList.toggle("on", labelsOn); this.textContent = labelsOn ? "🔢 번호 표시" : "🔢 번호 숨김"; if (mapReady) render(); });
  $("#btn-stats").addEventListener("click", openStats);
  $("#stats-close").addEventListener("click", function () { $("#stats-modal").classList.remove("open"); });
  $("#stats-modal").addEventListener("click", function (e) { if (e.target === this) this.classList.remove("open"); });
  document.querySelectorAll("#filters .chip").forEach(function (chip) {
    chip.addEventListener("click", function () {
      var t = chip.dataset.type;
      if (filters.has(t)) { filters.delete(t); chip.classList.add("off"); } else { filters.add(t); chip.classList.remove("off"); }
      if (mapReady) render();
    });
  });
})();
