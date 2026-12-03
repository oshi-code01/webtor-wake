// 唤醒页服务：用户打开 /wake/<token> 置位信号并等待；Muse 侧 hook 轮询 /status 发现后唤醒 Simular 箱子、拉起学习站与隧道，再 POST /ack 回填当次隧道地址；等待页轮询 /poll 拿到地址即跳转。本服务不持有任何云端凭证。
const http = require('http');
const TOKEN = process.env.WAKE_TOKEN || '';
const FALLBACK = process.env.FALLBACK_URL || 'https://webtor-box.tail7afd4d.ts.net';
let knocked = false;
let knockedAt = 0;
let target = '';
let ackAt = 0;
const page = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>正在唤醒学习站</title></head>
<body style="font-family:sans-serif;background:#0b0e14;color:#e6e6e6;text-align:center;padding-top:16vh">
<h2>正在唤醒学习站…</h2>
<p id="msg">箱子启动中，通常 2–3 分钟，请稍候。</p>
<p><a href="${FALLBACK}" style="color:#7cc7ff">备用入口（Tailscale，慢）</a></p>
<script>
async function poll(){
  try{
    const r = await fetch('/poll/${TOKEN}');
    const d = await r.json();
    if(d.state==='ready' && d.target){ location.href = d.target; return; }
  }catch(e){}
  setTimeout(poll, 4000);
}
poll();
setInterval(()=>{ fetch('/wake/${TOKEN}').catch(()=>{}); }, 45000);
setTimeout(()=>{document.getElementById('msg').textContent='还在启动中，再等一会儿…如果超过 5 分钟没反应，把这个页面关掉重新打开一次。';}, 200000);
</script>
</body></html>`;
function json(res, obj) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); }
const server = http.createServer((req, res) => {
  const parts = new URL(req.url, 'http://x').pathname.split('/').filter(Boolean);
  if (parts[0] === 'status') { json(res, { knocked, knockedAt }); return; }
  const authed = TOKEN && parts[1] === TOKEN;
  if (!authed) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); return; }
  if (parts[0] === 'wake') {
    if (!knocked) { knocked = true; knockedAt = Date.now(); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(page);
  } else if (parts[0] === 'poll') {
    json(res, (ackAt > knockedAt && target) ? { state: 'ready', target } : { state: 'waiting' });
  } else if (parts[0] === 'status') {
    json(res, { knocked, knockedAt });
  } else if (parts[0] === 'ack' && req.method === 'POST') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try { const d = JSON.parse(body || '{}'); if (d.target) { target = d.target; ackAt = Date.now(); } } catch (e) {}
      knocked = false;
      json(res, { ok: true });
    });
  } else { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); }
});
server.listen(process.env.PORT || 3000, () => console.log('wake service up'));
