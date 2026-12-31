// Public configuration only. No account keys or secrets here.
window.UNREALCHESS_CONFIG = Object.freeze({
  apiBase: ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
    ? 'http://127.0.0.1:8787'
    : 'https://unrealchess-api.kontomkacz.workers.dev'
});
