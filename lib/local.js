// Solo para probar en tu computadora: DATABASE_URL=... CODIGO_INICIAL=... npm run local
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), app = require('./app.js');
const PUB = path.join(__dirname, '../public'), T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname, a = p === '/' ? 'index.html' : p.slice(1);
  if (p.startsWith('/api/')) return app(req, res);
  if (!fs.readdirSync(PUB).includes(a)) { res.statusCode = 404; return res.end(); }
  res.setHeader('Content-Type', T[path.extname(a)] || 'application/octet-stream'); res.end(fs.readFileSync(path.join(PUB, a)));
}).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
