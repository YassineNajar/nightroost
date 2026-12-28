// Serves the game (and only the game) to devices on your Wi-Fi:  node serve.js
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const PORT = 8321;
const FILES = { '/': 'index.html', '/index.html': 'index.html', '/engine.js': 'engine.js', '/levels.js': 'levels.js', '/icon-180.png': 'icon-180.png' };
http.createServer((req, res) => {
  const f = FILES[req.url.split('?')[0]];
  if (!f) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.png') ? 'image/png' : (f.endsWith('.js') ? 'text/javascript' : 'text/html') + '; charset=utf-8', 'Cache-Control': 'no-cache' });
  fs.createReadStream(path.join(__dirname, f)).pipe(res);
}).on('error', e => { console.log(e.code === 'EADDRINUSE' ? 'Port 8321 is already in use. Is the game already running?' : e.message); process.exitCode = 1; })
  .listen(PORT, '0.0.0.0', () => {
    console.log('Nightroost is running. On your iPhone (same Wi-Fi), open in Safari:\n');
    for (const [name, list] of Object.entries(os.networkInterfaces()))
      for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`  http://${a.address}:${PORT}   (${name})`);
    console.log('\nKeep this window open while you play. Close it to stop.');
  });
