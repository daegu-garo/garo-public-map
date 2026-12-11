/* 가로등 통합지도 — 공개용 정적 뷰어
 * 데이터: points.json  (fields: [no, lat, lon, kind, gu, road])
 * 지도: Kakao Maps JS SDK (services, clusterer)
 * 성능: 화면 영역 안의 시설만(상한 RENDER_CAP) 렌더 + 클러스터링 → 75k 전체여도 탭이 멈추지 않음.
 */
(function () {
  "use strict";
  var CFG = window.GARO_MAP_CONFIG || {};
  var RENDER_CAP = 5000; // 한 화면에 그릴 최대 개별 마커 수

  var DATA = [];                 // [{no,lat,lon,kind,gu,road}]
  var BY_NO = new Map();         // no -> point
  var map = null, clusterer = null, highlight = null;
  var markers = [], mapReady = false;

  // ---------- DOM ----------
  var $ = function (id) { return document.getElementById(id); };
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }
  function banner(msg) {
    var b = $("banner");
    if (!msg) { b.classList.remove("show"); return; }
    b.textContent = msg; b.classList.add("show");
  }
  function openInfo(p) {
    $("iNo").textContent = p.no || "-";
    $("iKind").textContent = p.kind || "-";
    $("iGu").textContent = p.gu || "-";
    $("iRoad").textContent = p.road || "-";
    $("iLatLon").textContent = p.lat.toFixed(6) + ", " + p.lon.toFixed(6);
    $("info").classList.add("show");
  }
  $("infoClose").onclick = function () { $("info").classList.remove("show"); };

  // ---------- 데이터 로드 ----------
  fetch(CFG.DATA_URL || "points.json", { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (j) {
      var f = j.fields || ["no", "lat", "lon", "kind", "gu", "road"];
      var ix = {}; f.forEach(function (name, i) { ix[name] = i; });
      (j.points || []).forEach(function (row) {
        var p = {
          no: String(row[ix.no]), lat: +row[ix.lat], lon: +row[ix.lon],
          kind: row[ix.kind] || "", gu: row[ix.gu] || "", road: row[ix.road] || ""
        };
        if (isFinite(p.lat) && isFinite(p.lon)) { DATA.push(p); BY_NO.set(p.no, p); }
      });
      $("meta").textContent = "총 " + DATA.length.toLocaleString() + "개 · " + (j.generated || "");
      initMap();
    })
    .catch(function (e) {
      $("meta").textContent = "데이터 로드 실패";
      banner("데이터를 불러오지 못했습니다: " + e.message);
    });

  // ---------- 검색 ----------
  function doSearch() {
    var q = $("q").value.trim();
    if (!q) return;
    var p = BY_NO.get(q);
    if (!p) { // 접두 검색 폴백
      var hits = [];
      for (var i = 0; i < DATA.length && hits.length < 1; i++) {
        if (DATA[i].no.indexOf(q) === 0) hits.push(DATA[i]);
      }
      p = hits[0];
    }
    if (!p) { toast("관리번호 " + q + " 를 찾지 못했습니다."); return; }
    openInfo(p);
    if (mapReady) {
      var ll = new kakao.maps.LatLng(p.lat, p.lon);
      map.setLevel(3);
      map.panTo(ll);
      if (highlight) highlight.setMap(null);
      highlight = new kakao.maps.Marker({ position: ll, zIndex: 999 });
      highlight.setMap(map);
    } else {
      toast("지도 키 미설정 — 위치 정보만 표시합니다.");
    }
  }
  $("go").onclick = doSearch;
  $("q").addEventListener("keydown", function (e) { if (e.key === "Enter") doSearch(); });

  // ---------- 지도 ----------
  function initMap() {
    var key = (CFG.KAKAO_APP_KEY || "").trim();
    if (!key) {
      banner("지도 키(KAKAO_APP_KEY) 미설정 — 데이터·검색만 동작합니다. config.js 를 채우고 공개 도메인을 카카오에 등록하세요.");
      return;
    }
    var s = document.createElement("script");
    s.src = "https://dapi.kakao.com/v2/maps/sdk.js?appkey=" + encodeURIComponent(key) +
            "&libraries=services,clusterer&autoload=false";
    s.onerror = function () { banner("카카오 지도 SDK 로드 실패 — 키/네트워크/도메인 등록을 확인하세요."); };
    s.onload = function () { kakao.maps.load(buildMap); };
    document.head.appendChild(s);
  }

  function buildMap() {
    mapReady = true; banner("");
    map = new kakao.maps.Map($("map"), {
      center: new kakao.maps.LatLng(CFG.DEFAULT_LAT || 35.87155, CFG.DEFAULT_LON || 128.60122),
      level: CFG.DEFAULT_LEVEL || 7
    });
    map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
    clusterer = new kakao.maps.MarkerClusterer({
      map: map, averageCenter: true,
      minLevel: CFG.CLUSTER_MIN_LEVEL || 6, gridSize: 80, disableClickZoom: false,
      styles: [{
        width: "44px", height: "44px", background: "rgba(37,99,235,.85)", color: "#fff",
        borderRadius: "22px", border: "3px solid rgba(255,255,255,.85)",
        textAlign: "center", lineHeight: "44px", fontWeight: "700"
      }]
    });
    render();
    kakao.maps.event.addListener(map, "idle", render);
  }

  // 화면 영역 안의 시설만(상한) 다시 그린다.
  function render() {
    if (!mapReady) return;
    var b = map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast();
    var minLat = sw.getLat(), maxLat = ne.getLat(), minLon = sw.getLng(), maxLon = ne.getLng();
    var vis = [], capped = false;
    for (var i = 0; i < DATA.length; i++) {
      var p = DATA[i];
      if (p.lat >= minLat && p.lat <= maxLat && p.lon >= minLon && p.lon <= maxLon) {
        vis.push(p);
        if (vis.length >= RENDER_CAP) { capped = true; break; }
      }
    }
    clusterer.clear();
    markers = vis.map(function (p) {
      var m = new kakao.maps.Marker({ position: new kakao.maps.LatLng(p.lat, p.lon) });
      kakao.maps.event.addListener(m, "click", function () { openInfo(p); });
      return m;
    });
    clusterer.addMarkers(markers);
    banner(capped ? "이 축척에서는 일부만 표시됩니다 — 확대하면 더 정확히 보입니다." : "");
  }
})();
