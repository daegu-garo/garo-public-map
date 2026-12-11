// 공개 지도 설정 — 배포 전에 KAKAO_APP_KEY 를 채우세요.
// 카카오 개발자 콘솔(JavaScript 키) 발급 후, '플랫폼 > Web > 사이트 도메인'에
// 공개 주소(예: https://daegu-garo.github.io)를 등록해야 지도가 표시됩니다.
window.GARO_MAP_CONFIG = {
  KAKAO_APP_KEY: "aabcd2bcd154c698071b4bb4e6e5fd55",              // ← 카카오 JavaScript 키

  DEFAULT_LAT: 35.87155,          // 대구 중심
  DEFAULT_LON: 128.60122,
  DEFAULT_LEVEL: 5,               // 처음 지도 배율(숫자 클수록 넓게 보임)

  // 마커 표시 배율(카카오 레벨: 숫자가 작을수록 더 확대). 더 좁게 보고 싶으면 값을 줄이세요.
  MARKER_MAX_LEVEL: 5,            // 이 레벨보다 넓게(크게) 보면 마커 숨김 → "확대하세요"
  CONTROLLER_ONLY_LEVEL: 4,       // 이 레벨~MARKER_MAX_LEVEL 사이에서는 제어기만 표시
  LABEL_LEVEL: 3,                 // 이 레벨 이하(더 확대)에서만 번호 라벨 표시
  RENDER_CAP: 2000,               // 한 화면에 그릴 최대 마커 수(성능 보호)

  DATA_URL: "points.json.gz",
  DETAILS_URL: "details.json.gz",
  STATS_URL: "stats.json.gz"
};
