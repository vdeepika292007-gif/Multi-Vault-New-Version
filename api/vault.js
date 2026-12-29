const { app } = require('../backend/src/server');
const { connectDB } = require('../backend/src/config/db');

module.exports = async function handleVault(request, response) {
  const url = new URL(request.url, 'http://localhost');
  if (url.pathname === '/api/vault') {
    const path = url.searchParams.get('__vaultPath');
    if (!path) {
      response.statusCode = 404;
      return response.end();
    }
    url.searchParams.delete('__vaultPath');
    request.url = `/api/${path}${url.search}`;
  }
  try {
    await connectDB();
  } catch {
    response.statusCode = 503;
    response.setHeader('Content-Type', 'application/json');
    response.setHeader('Cache-Control', 'no-store');
    return response.end(JSON.stringify({ error: 'The vault database is unavailable.', code: 'DATABASE_UNAVAILABLE' }));
  }
  return app(request, response);
};
