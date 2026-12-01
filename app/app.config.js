// Estende o app.json. EXPO_BASE_URL serve para publicar a versão web numa subpasta
// (ex.: GitHub Pages em /fichario-tcg/app). Sem ela, o app fica na raiz do site.
module.exports = ({ config }) => ({
  ...config,
  experiments: { ...config.experiments, ...(process.env.EXPO_BASE_URL ? { baseUrl: process.env.EXPO_BASE_URL } : {}) },
});
