// 공개 지도 설정 — 배포 전에 KAKAO_APP_KEY 를 채우세요.
// 카카오 개발자 콘솔(JavaScript 키)에서 발급받고,
// '플랫폼 > Web > 사이트 도메인'에 공개 주소(예: https://<계정>.github.io)를 등록해야 지도가 뜹니다.
window.GARO_MAP_CONFIG = {
  KAKAO_APP_KEY: "aabcd2bcd154c698071b4bb4e6e5fd55",              // ← 카카오 JavaScript 키
  DEFAULT_LAT: 35.87155,          // 대구 중심
  DEFAULT_LON: 128.60122,
  DEFAULT_LEVEL: 7,               // 처음 보여줄 지도 레벨(숫자 클수록 넓게)
  CLUSTER_MIN_LEVEL: 6,           // 이 레벨 이상(넓게)에서 묶음표시
  DATA_URL: "points.json"         // 스냅샷 파일(같은 폴더)
};
