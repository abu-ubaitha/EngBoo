// EngBoo front-end configuration.
// After deploying the Python backend (see backend/README.md), put its public HTTPS URL below.
window.ENGBOO_CONFIG = {
  recommendationApiUrl:
    (location.hostname === "localhost" || location.hostname === "127.0.0.1")
      ? "http://localhost:8000"
      : "https://YOUR-ENGBOO-API.onrender.com"
};
