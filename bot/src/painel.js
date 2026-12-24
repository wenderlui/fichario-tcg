// Ponte com o painel Sexta-feira (o iPad da casa), que roda no mesmo PC.
//
// 1) Recados: os donos mandam "!painel texto" (ou uma foto com a legenda "!painel", ou
//    "manda pro painel: ...") e aparece na hora no iPad.
// 2) Dados: o painel lê daqui o carro (Bluelink), as câmeras Blink e o valor das coleções
//    (Pokémon e Lorcana). Tudo só em 127.0.0.1 e com senha (PAINEL_TOKEN): nada sai do PC.
//
// .env:  PAINEL_TOKEN=...            senha que o painel usa para ler (mesma em Ajustes > CONEXÕES > Bot)
//        PAINEL_PORTA=8787
//        SEXTA_URL=http://127.0.0.1:8000   e   SEXTA_TOKEN=...   (token dos recados, em Ajustes > RECADOS)
//        PAINEL_USUARIO=wender       usuário do app cujo fichário aparece no painel
//        LORCANA_SUPABASE_URL / LORCANA_SUPABASE_SERVICE_ROLE_KEY   (opcional: banco do Fichário Lorcana)
const http = require('http');
const crypto = require('crypto');
const { CasaErro } = require('./casa/util');

const env = (k, padrao = '') => String(process.env[k] ?? padrao).trim();

// ---------------------------------------------------------------- recados para o painel
/** "!painel compra leite https://x.com" → { texto, link }. */
function separarLink(texto) {
  const m = String(texto || '').match(/https?:\/\/\S+/);
  const link = m ? m[0].replace(/[),.;!?]+$/, '') : '';
  const resto = link ? String(texto).replace(m[0], ' ').replace(/\s+/g, ' ').trim() : String(texto || '').trim();
  return { texto: resto, link };
}

/** Frase normal → recado: "manda pro painel: comprar leite", "mostra no painel ...". */
function pedidoDePainel(frase) {
  const m = String(frase || '').match(/^\s*(?:sexta(?:-feira)?[, ]+)?(?:manda|mande|mostra|mostre|coloca|coloque|poe|põe|bota|anota|anote|joga)\s+(?:isso\s+|isto\s+)?(?:no|pro|pra|para o|na tela do)\s+painel\b[:,\-\s]*(.*)$/is);
  return m ? m[1].trim() : null;
}

let enviar = (url, opcoes) => fetch(url, opcoes);

async function enviarRecado({ texto = '', de = '', imagem = null, tipo = 'nota' } = {}) {
  const base = env('SEXTA_URL', 'http://127.0.0.1:8000').replace(/\/+$/, '');
  const token = env('SEXTA_TOKEN');
  if (!token) throw new CasaErro('📺 O painel ainda não está ligado ao bot. Ponha SEXTA_TOKEN no .env (o token fica no painel, em Ajustes > RECADOS) e reabra o bot.');
  const { texto: t, link } = separarLink(texto);
  if (!t && !link && !imagem) throw new CasaErro('📺 Mande o que é para aparecer no painel. Ex.: *!painel comprar leite* ou uma foto com a legenda *!painel*.');
  const corpo = { texto: t, de, link, tipo: imagem ? 'foto' : tipo };
  if (imagem) corpo.imagem = Buffer.from(imagem).toString('base64');
  let r;
  try {
    r = await enviar(`${base}/api/inbox`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sexta-Token': token },
      body: JSON.stringify(corpo), signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new CasaErro('📺 O painel não respondeu. Ele está ligado no PC?');
  }
  if (r.status === 401) throw new CasaErro('📺 O painel recusou o token. Confira SEXTA_TOKEN no .env (Ajustes > RECADOS no painel).');
  if (!r.ok) throw new CasaErro(`📺 O painel recusou o recado (${r.status}).`);
  return imagem ? '📺 ✅ Foto no painel.' : '📺 ✅ Coloquei no painel.';
}

// ---------------------------------------------------------------- carro
const fParaC = (f) => Math.round(((Number(f) - 32) * 5) / 9);
const sim = (v) => v === true || v === 1 || v === '1';
const NOMES_PORTA = { frontLeft: 'motorista', frontRight: 'passageiro', backLeft: 'traseira esquerda', backRight: 'traseira direita' };

/** vehicleStatus cru do Bluelink → dados simples para o painel. */
function carroParaPainel(v = {}, { odometroMi = null, nome = '' } = {}) {
  const tempAr = v.airTemp?.value;
  const pneus = v.tirePressure
    ? ['FrontLeft', 'FrontRight', 'RearLeft', 'RearRight'].map((k) => v.tirePressure[`tirePressure${k}`]).filter((x) => x != null).map(Number)
    : [];
  const dte = v.dte?.value != null ? Number(v.dte.value) : null;
  const c = v.vehicleLocation?.coord;
  const lat = Number(c?.lat), lon = Number(c?.lon);
  return {
    nome: nome || env('CARRO_NOME', 'Carro'),
    atualizado: v.dateTime || null,
    motor: sim(v.engine),
    travado: sim(v.doorLock),
    ar: { ligado: sim(v.airCtrlOn), temp_c: /^\d+$/.test(String(tempAr)) ? fParaC(tempAr) : null, desembacador: sim(v.defrost) },
    portas_abertas: Object.entries(v.doorOpen || {}).filter(([, x]) => sim(x)).map(([k]) => NOMES_PORTA[k] || k),
    janelas_abertas: Object.keys(NOMES_PORTA).filter((k) => sim(v.windowOpen?.[k])).map((k) => NOMES_PORTA[k]),
    porta_malas: sim(v.trunkOpen),
    capo: sim(v.hoodOpen),
    combustivel: v.fuelLevel != null ? Number(v.fuelLevel) : null,
    reserva: sim(v.lowFuelLight),
    autonomia_km: dte == null ? null : v.dte.unit === 1 ? Math.round(dte) : Math.round(dte * 1.609),
    hodometro_km: odometroMi != null ? Math.round(Number(odometroMi) * 1.609) : null,
    bateria_12v: v.battery?.batSoc != null ? Number(v.battery.batSoc) : null,
    pneus_psi: pneus,
    alerta_pneu: sim(v.tirePressureLamp?.tirePressureWarningLampAll),
    local: Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon) ? { lat, lon } : null,
  };
}

// ---------------------------------------------------------------- coleções (Pokémon e Lorcana)
const COND = { NM: 1, LP: 0.85, MP: 0.7, HP: 0.5, DMG: 0.3 };
const GRAU = { none: 1, psa9: 1.8, psa10: 3.6, cgc95: 2.2 };
const JOGOS = {
  pokemon: { ordem: ['holo', 'normal', 'reverse', 'first'], reserva: { normal: 1, holo: 1, reverse: 1.3, first: 3.5 }, imagem: (c) => (c.image ? `${c.image}/low.webp` : null) },
  lorcana: { ordem: ['normal', 'foil'], reserva: { normal: 1, foil: 2.5 }, imagem: (c) => c.image || null },
};

/** Mesmo cálculo do app (pricing.ts): preço da variante × estado × graduação. */
function valorDe(card, o, jogo) {
  const u = card?.prices?.usd;
  if (!u) return null;
  const J = JOGOS[jogo];
  let base = u[o.variant] ?? null;
  if (base == null) {
    const h = J.ordem.map((v) => u[v]).find((x) => x);
    if (!h) return null;
    base = h * (J.reserva[o.variant] ?? 1);
  }
  return base * (COND[o.condition] ?? 1) * (GRAU[o.grade] ?? 1);
}

function cartaDe(d, id) {
  if (d.knownCards?.[id]) return d.knownCards[id];
  for (const s of d.customSets || []) { const c = (s.cards || []).find((x) => x.id === id); if (c) return c; }
  return null;
}

/** Fichário salvo pelo app (tabela fichario_state) → resumo para o painel. */
function resumirColecao(d, jogo) {
  if (!d || typeof d !== 'object') return null;
  let total = 0, copias = 0, unicas = 0;
  const linhas = [];
  for (const [id, o] of Object.entries(d.owned || {})) {
    const q = Number(o.quantity) || 1;
    copias += q; unicas += 1;
    const c = cartaDe(d, id);
    const v = c ? valorDe(c, o, jogo) : null;
    if (v) total += v * q;
    if (c) linhas.push({ id, nome: c.name, numero: c.number, colecao: d.knownSets?.[c.setId]?.name || c.setId, usd: v != null ? Math.round(v * 100) / 100 : null, qtd: q, imagem: JOGOS[jogo].imagem(c), adicionada: o.addedAt || null });
  }
  const top = linhas.filter((l) => l.usd != null).sort((a, b) => b.usd - a.usd).slice(0, 6);
  const recentes = linhas.filter((l) => l.adicionada).sort((a, b) => String(b.adicionada).localeCompare(String(a.adicionada))).slice(0, 4);
  return { jogo, total_usd: Math.round(total * 100) / 100, copias, unicas, top, recentes, desejos: (d.wishlist || []).length };
}

let clientes = null;
function bancos() {
  if (clientes) return clientes;
  const { createClient } = require('@supabase/supabase-js');
  const opt = { auth: { persistSession: false } };
  clientes = {
    pokemon: require('./db').supabase,
    lorcana: env('LORCANA_SUPABASE_URL') && env('LORCANA_SUPABASE_SERVICE_ROLE_KEY')
      ? createClient(env('LORCANA_SUPABASE_URL'), env('LORCANA_SUPABASE_SERVICE_ROLE_KEY'), opt) : null,
  };
  return clientes;
}

async function lerFichario(sb, usuario) {
  const { data: p, error: e1 } = await sb.from('profiles').select('id').eq('username', usuario.toLowerCase().replace(/^@/, '')).maybeSingle();
  if (e1) throw e1;
  if (!p) return null;
  const { data, error } = await sb.from('fichario_state').select('state, updated_at').eq('user_id', p.id).maybeSingle();
  if (error) throw error;
  return data ? { ...data.state, _atualizado: data.updated_at } : null;
}

async function colecoes() {
  const usuario = env('PAINEL_USUARIO');
  if (!usuario) return { configurado: false, motivo: 'Ponha PAINEL_USUARIO (seu usuário no app) no .env do bot.' };
  const out = { configurado: true, jogos: {} };
  for (const [jogo, sb] of Object.entries(bancos())) {
    if (!sb) { out.jogos[jogo] = null; continue; }
    try {
      const d = await lerFichario(sb, jogo === 'lorcana' ? env('LORCANA_USUARIO', usuario) : usuario);
      out.jogos[jogo] = d ? { ...resumirColecao(d, jogo), atualizado: d._atualizado } : { vazio: true };
    } catch (err) {
      out.jogos[jogo] = { erro: String(err?.message || err).slice(0, 120) };
    }
  }
  return out;
}

// ---------------------------------------------------------------- servidor local
const memoria = new Map();
async function guardado(chave, ms, fn) {
  const c = memoria.get(chave);
  if (c && Date.now() - c.em < ms) return c.valor;
  const valor = await fn();
  memoria.set(chave, { em: Date.now(), valor });
  return valor;
}

function tokenOk(req) {
  const esperado = env('PAINEL_TOKEN');
  if (!esperado) return false;
  const auth = String(req.headers.authorization || '');
  const veio = String(req.headers['x-painel-token'] || (auth.toLowerCase().startsWith('bearer ') ? auth.slice(7) : '')).trim();
  const a = Buffer.from(veio), b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const json = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const jpeg = (res, buf) => { res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' }); res.end(buf); };

/** Peças trocáveis nos testes. `avisar` e `perguntar` são ligadas pelo index.js quando o WhatsApp conecta. */
const deps = {
  carro: () => require('./casa/carro'),
  blink: () => require('./casa/blink'),
  colecoes,
  avisar: null,     // async (texto, para) → quantos receberam
  perguntar: null,  // async ({ id, texto, para, validadeMin }) → quantos receberam
};

/** Corpo JSON do pedido (até 64 KB). */
function lerCorpo(req) {
  return new Promise((resolve) => {
    let dados = '';
    req.on('data', (c) => { dados += c; if (dados.length > 65536) { req.destroy(); resolve(null); } });
    req.on('end', () => { try { resolve(JSON.parse(dados || '{}')); } catch { resolve(null); } });
    req.on('error', () => resolve(null));
  });
}

async function rotas(req, res) {
  const url = new URL(req.url, 'http://local');
  const p = url.pathname.replace(/\/+$/, '') || '/';
  if (!tokenOk(req)) return json(res, 401, { erro: 'token' });
  try {
    if (req.method === 'GET' && p === '/saude') {
      return json(res, 200, { ok: true, carro: deps.carro().configurado(), blink: deps.blink().configurado(), colecoes: Boolean(env('PAINEL_USUARIO')), whatsapp: Boolean(deps.avisar) });
    }
    if (req.method === 'GET' && p === '/carro') {
      const carro = deps.carro();
      if (!carro.configurado()) return json(res, 200, { configurado: false });
      // Último estado que o carro mandou (não acorda o carro nem gasta a cota da Hyundai)
      const dados = await guardado('carro', 5 * 60000, async () => {
        const v = await carro.estadoGuardado();
        const mi = await carro.odometroMilhas().catch(() => null);
        return carroParaPainel(v, { odometroMi: mi });
      });
      return json(res, 200, { configurado: true, ...dados });
    }
    const cmd = p.match(/^\/carro\/(travar|destravar|ligar|desligar)$/);
    if (cmd && req.method === 'POST') {
      // Comandos do painel. A confirmação de destravar e ligar é feita no próprio iPad
      // (segundo toque), então aqui já confirmamos em nome do "painel".
      const carro = deps.carro();
      if (!carro.configurado()) return json(res, 400, { erro: 'carro não configurado no bot' });
      const graus = Math.min(32, Math.max(16, Number(url.searchParams.get('c')) || 22));
      const texto = { travar: 'travar', destravar: 'destravar', desligar: 'desligar', ligar: `ligar ${graus} graus` }[cmd[1]];
      let r = await carro.mandar(texto, { pessoa: 'painel' });
      if (cmd[1] === 'destravar' || cmd[1] === 'ligar') r = await carro.mandar('sim', { pessoa: 'painel' });
      memoria.delete('carro');
      const msg = (Array.isArray(r) ? r.map((x) => x.text).filter(Boolean).join(' ') : String(r)).replace(/\*/g, '');
      return json(res, 200, { ok: true, acao: cmd[1], mensagem: msg });
    }
    if (req.method === 'GET' && p === '/cameras') {
      const blink = deps.blink();
      if (!blink.configurado()) return json(res, 200, { configurado: false, cameras: [], sistemas: [] });
      const dados = await guardado('cameras', 60000, async () => {
        const { redes, cams } = await blink.inicio();
        return {
          sistemas: redes.map((r) => ({ id: r.id, nome: r.name, armado: Boolean(r.armed) })),
          cameras: cams.map((c) => ({
            id: String(c.id), nome: c.name, tipo: c.tipo, ativa: c.enabled !== false,
            bateria: c.battery || null, temperatura_f: c.signals?.temp ?? null, wifi: c.signals?.wifi ?? null,
            foto_em: /^\d+$/.test(String(c.thumbnail || '')) ? new Date(Number(c.thumbnail) * 1000).toISOString() : (c.updated_at || null),
            sistema: c.network_id,
          })),
        };
      });
      return json(res, 200, { configurado: true, ...dados });
    }
    const foto = p.match(/^\/cameras\/(\d+)\/(foto|foto-nova)$/);
    if (foto) {
      const blink = deps.blink();
      const { cams } = await guardado('blink-inicio', 30000, () => blink.inicio());
      const cam = cams.find((c) => String(c.id) === foto[1]);
      if (!cam) return json(res, 404, { erro: 'câmera não encontrada' });
      if (foto[2] === 'foto' && req.method === 'GET') {
        const buf = await guardado(`foto:${cam.id}:${cam.thumbnail}`, 10 * 60000, () => blink.fotoGuardada(cam));
        return buf ? jpeg(res, buf) : json(res, 404, { erro: 'sem foto' });
      }
      if (foto[2] === 'foto-nova' && req.method === 'POST') {
        // Foto nova agora (gasta um pouco de bateria da câmera)
        const r = await blink.fotoDe(cam);
        memoria.delete('blink-inicio'); memoria.delete('cameras');
        return r?.image ? jpeg(res, r.image) : json(res, 502, { erro: typeof r === 'string' ? r : 'sem foto' });
      }
    }
    if (req.method === 'POST' && (p === '/cameras/armar' || p === '/cameras/desarmar')) {
      const txt = await deps.blink().armar(p.endsWith('/armar'));
      memoria.delete('cameras');
      return json(res, 200, { ok: true, texto: txt });
    }
    if (req.method === 'POST' && (p === '/avisar' || p === '/perguntar')) {
      // A Sexta-feira manda um aviso (ou uma pergunta sim/não) para o WhatsApp dos donos
      const corpo = await lerCorpo(req);
      const texto = String(corpo?.texto || '').trim().slice(0, 3000);
      if (!texto) return json(res, 400, { erro: 'texto vazio' });
      const para = String(corpo.para || 'donos').slice(0, 40);
      if (p === '/avisar') {
        if (!deps.avisar) return json(res, 503, { erro: 'WhatsApp ainda não conectou' });
        return json(res, 200, { ok: true, enviados: await deps.avisar(texto, para) });
      }
      const id = String(corpo.id || '').slice(0, 80);
      if (!id) return json(res, 400, { erro: 'falta o id da pergunta' });
      if (!deps.perguntar) return json(res, 503, { erro: 'WhatsApp ainda não conectou' });
      return json(res, 200, { ok: true, enviados: await deps.perguntar({ id, texto, para, validadeMin: Number(corpo.validade_min) || 60 }) });
    }
    if (req.method === 'GET' && p === '/colecoes') {
      return json(res, 200, await guardado('colecoes', 10 * 60000, deps.colecoes));
    }
    return json(res, 404, { erro: 'rota' });
  } catch (err) {
    const msg = err instanceof CasaErro ? err.message : 'falhou';
    if (!(err instanceof CasaErro)) console.error('Painel:', err?.message || err);
    return json(res, 502, { erro: msg });
  }
}

let servidor = null;
/** Liga a ponte se PAINEL_TOKEN estiver no .env. Só escuta no próprio PC (127.0.0.1). */
function iniciar() {
  if (servidor || !env('PAINEL_TOKEN')) return null;
  const porta = Number(env('PAINEL_PORTA', '8787')) || 8787;
  servidor = http.createServer((req, res) => { rotas(req, res); });
  servidor.on('error', (err) => { console.error(`Painel: não consegui abrir a porta ${porta}:`, err.message); servidor = null; });
  servidor.listen(porta, '127.0.0.1', () => console.log(`📺 Ponte do painel em http://127.0.0.1:${porta}`));
  return servidor;
}

module.exports = {
  iniciar, rotas, enviarRecado, separarLink, pedidoDePainel, carroParaPainel, resumirColecao, valorDe, deps,
  _trocarEnvio: (fn) => { enviar = fn; }, _limpar: () => memoria.clear(),
};
