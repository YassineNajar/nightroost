// Serves the game (and only the game) to devices on your Wi-Fi:  node serve.js
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const PORT = 8321;
const FILES = { '/': 'index.html' };
for (const f of ['index.html', 'look.css', 'audio-data.js', 'sound.js', 'lang.js', 'board.js', 'engine.js', 'wolf-levels.js', 'wolf-180.png', 'fonts/russo-one.woff2']) FILES['/' + f] = f;
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', png: 'image/png', woff2: 'font/woff2' };
http.createServer((req, res) => {
  const f = FILES[req.url.split('?')[0]];
  if (!f) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[f.split('.').pop()], 'Cache-Control': 'no-cache' });
  fs.createReadStream(path.join(__dirname, f)).pipe(res);
}).on('error', e => { console.log(e.code === 'EADDRINUSE' ? 'Port 8321 is already in use. Is the game already running?' : e.message); process.exitCode = 1; })
  .listen(PORT, '0.0.0.0', () => {
    console.log('Howlgrid is running. On your iPhone (same Wi-Fi), open in Safari:\n');
    for (const [name, list] of Object.entries(os.networkInterfaces()))
      for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`  http://${a.address}:${PORT}   (${name})`);
    console.log('\nKeep this window open while you play. Close it to stop.');
  });
