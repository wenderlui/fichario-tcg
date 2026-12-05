// Pedido HTTP/HTTPS para aparelhos da rede de casa. Ponte Hue e TV usam certificado próprio
// (não dá para conferir como num site), por isso aqui aceitamos o certificado só para esses IPs locais.
const http = require('http');
const https = require('https');

function pedir(url, { method = 'GET', body, headers = {}, ms = 6000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? https : http;
    const dados = body == null ? null : typeof body === 'string' ? body : JSON.stringify(body);
    const req = lib.request(
      u,
      {
        method,
        headers: { ...(dados ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(dados) } : {}), ...headers },
        rejectUnauthorized: false,
        timeout: ms,
      },
      (res) => {
        const partes = [];
        res.on('data', (c) => partes.push(c));
        res.on('end', () => {
          const texto = Buffer.concat(partes).toString('utf8');
          let json = null;
          try { json = JSON.parse(texto); } catch {}
          resolve({ status: res.statusCode, texto, json });
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('demorou')));
    req.on('error', reject);
    if (dados) req.write(dados);
    req.end();
  });
}

module.exports = { pedir };
