// npm start: offers the built script to Violentmonkey, on this computer only.
import http from 'node:http';
import { readFile } from 'node:fs/promises';

const name = '/tsu-portal.user.js';
http
  .createServer(async (req, res) => {
    if (req.url.split('?')[0] !== name) return res.writeHead(302, { Location: name }).end();
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(await readFile(new URL('./dist' + name, import.meta.url)));
  })
  .listen(8791, '127.0.0.1', () => console.log(`Install: http://127.0.0.1:8791${name}`));
