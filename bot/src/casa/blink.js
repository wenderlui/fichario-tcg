// Câmeras Blink (Amazon). A Blink não tem API oficial: aqui usamos o mesmo caminho do app do celular,
// como faz o blinkpy (usado pelo Home Assistant). Configurar uma vez: `npm run casa -- blink`,
// com e-mail, senha e o código que a Blink manda por SMS ou e-mail. Depois o bot renova o acesso sozinho.
// Se a Blink mudar o login de novo, é aqui que muda.
const crypto = require('crypto');
const config = require('./config');
const { acharPorNome, semAcento, CasaErro } = require('./util');

const OAUTH = 'https://api.oauth.blink.com';
const AUTHORIZE = `${OAUTH}/oauth/v2/authorize`;
const SIGNIN = `${OAUTH}/oauth/v2/signin`;
const VERIFY_2FA = `${OAUTH}/oauth/v2/2fa/verify`;
const TOKEN = `${OAUTH}/oauth/token`;
const TIER = 'https://rest-prod.immedia-semi.com/api/v1/users/tier_info';
const REDIRECT = 'immedia-blink://applinks.blink.com/signin/callback';
const UA_WEB = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const UA_TOKEN = 'Blink/2511191620 CFNetwork/3860.200.71 Darwin/25.1.0';
const UA_API = '27.0ANDROID_28373244';

// ---------- login (só no configurador) ----------
/** Guarda os cookies entre os passos do login, como um navegador. */
function criarSessao() {
  const cookies = new Map();
  async function req(url, opcoes = {}) {
    const headers = { ...(opcoes.headers || {}) };
    if (cookies.size) headers.Cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(url, { ...opcoes, headers, redirect: 'manual', signal: AbortSignal.timeout(15000) });
    for (const c of res.headers.getSetCookie?.() || []) {
      const [par] = c.split(';');
      const i = par.indexOf('=');
      if (i > 0) cookies.set(par.slice(0, i).trim(), par.slice(i + 1).trim());
    }
    return res;
  }
  return req;
}

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const form = (obj) => new URLSearchParams(obj).toString();

/** Passo 1: e-mail e senha. Devolve { precisa2fa, continuar(codigo) } ou já os tokens. */
async function entrar(email, senha) {
  const req = criarSessao();
  const verifier = b64url(crypto.randomBytes(32));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const hardwareId = crypto.randomUUID().toUpperCase();
  const htmlHeaders = { 'User-Agent': UA_WEB, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' };

  const params = new URLSearchParams({
    app_brand: 'blink', app_version: '50.1', client_id: 'ios', code_challenge: challenge, code_challenge_method: 'S256',
    device_brand: 'Apple', device_model: 'iPhone16,1', device_os_version: '26.1', hardware_id: hardwareId,
    redirect_uri: REDIRECT, response_type: 'code', scope: 'client',
  });
  let r = await req(`${AUTHORIZE}?${params}`, { headers: htmlHeaders });
  // O authorize pode redirecionar para a página de login; seguimos à mão para guardar os cookies.
  for (let i = 0; i < 5 && r.status >= 300 && r.status < 400; i++) r = await req(new URL(r.headers.get('location'), AUTHORIZE).href, { headers: htmlHeaders });
  if (r.status !== 200) throw new Error(`a Blink recusou o início do login (${r.status})`);

  r = await req(SIGNIN, { headers: htmlHeaders });
  const html = await r.text();
  const m = html.match(/<script[^>]*id=["']oauth-args["'][^>]*>([\s\S]*?)<\/script>/i);
  let csrf = null;
  try { csrf = JSON.parse(m[1])['csrf-token']; } catch {}
  if (!csrf) throw new Error('não achei o código de segurança da página de login da Blink (ela pode ter mudado)');

  const postHeaders = { 'User-Agent': UA_WEB, Accept: '*/*', 'Content-Type': 'application/x-www-form-urlencoded', Origin: OAUTH, Referer: SIGNIN };
  r = await req(SIGNIN, { method: 'POST', headers: postHeaders, body: form({ username: email, password: senha, 'csrf-token': csrf }) });

  async function terminar() {
    const a = await req(AUTHORIZE, { headers: { 'User-Agent': UA_WEB, Accept: '*/*', Referer: SIGNIN } });
    const loc = a.headers.get('location') || '';
    const code = new URL(loc, 'https://x').searchParams.get('code');
    if (!code) throw new Error(`a Blink não devolveu o código de acesso (${a.status})`);
    const t = await fetch(TOKEN, {
      method: 'POST',
      headers: { 'User-Agent': UA_TOKEN, 'Content-Type': 'application/x-www-form-urlencoded', Accept: '*/*' },
      body: form({ app_brand: 'blink', client_id: 'ios', code, code_verifier: verifier, grant_type: 'authorization_code', hardware_id: hardwareId, redirect_uri: REDIRECT, scope: 'client' }),
    });
    if (t.status !== 200) throw new Error(`a Blink não trocou o código pela chave (${t.status})`);
    return guardarTokens(await t.json(), hardwareId);
  }

  if (r.status >= 300 && r.status < 400) return { precisa2fa: false, conta: await terminar() };
  let corpo = {};
  const texto = await r.text();
  try { corpo = JSON.parse(texto); } catch {}
  if (r.status === 412 || (r.status === 202 && (corpo.tsv_state || corpo.tsv_methods || corpo.next_time_in_secs))) {
    return {
      precisa2fa: true,
      continuar: async (codigo) => {
        const v = await req(VERIFY_2FA, { method: 'POST', headers: postHeaders, body: form({ '2fa_code': String(codigo).trim(), 'csrf-token': csrf, remember_me: 'false' }) });
        const j = await v.json().catch(() => ({}));
        if (v.status !== 201 || j.status !== 'auth-completed') throw new Error('código errado ou vencido');
        return terminar();
      },
    };
  }
  throw new Error(r.status === 401 ? 'e-mail ou senha errados' : `a Blink recusou o login (${r.status}) ${texto.slice(0, 200)}`);
}

/** Salva os tokens e descobre a região da conta (ex.: rest-u011). */
async function guardarTokens(t, hardwareId) {
  const atual = config.ler().blink || {};
  const conta = { ...atual, token: t.access_token, refresh: t.refresh_token || atual.refresh, vence: Date.now() + (t.expires_in || 3600) * 1000, hardwareId: hardwareId || atual.hardwareId };
  if (!conta.host || !conta.contaId) {
    const r = await fetch(TIER, { headers: { Authorization: `Bearer ${conta.token}`, 'User-Agent': UA_API } });
    const tier = await r.json();
    conta.host = `https://rest-${tier.tier}.immedia-semi.com`;
    conta.contaId = tier.account_id;
  }
  config.salvar({ blink: conta });
  return conta;
}

// ---------- uso no dia a dia ----------
async function conta() {
  let c = config.ler().blink;
  if (!c?.refresh) throw new CasaErro('📷 As câmeras Blink ainda não estão ligadas ao bot. No PC, rode *npm run casa -- blink*.');
  if (Date.now() > (c.vence || 0) - 60000) {
    const r = await fetch(TOKEN, {
      method: 'POST',
      headers: { 'User-Agent': UA_TOKEN, 'Content-Type': 'application/x-www-form-urlencoded', Accept: '*/*' },
      body: form({ grant_type: 'refresh_token', refresh_token: c.refresh, client_id: 'ios', scope: 'client', hardware_id: c.hardwareId }),
      signal: AbortSignal.timeout(10000),
    }).catch(() => null);
    if (!r || r.status !== 200) throw new CasaErro('📷 A Blink pediu login de novo. No PC, rode *npm run casa -- blink*.');
    c = await guardarTokens(await r.json());
  }
  return c;
}

async function api(caminho, { method = 'GET', body, bruto = false } = {}) {
  const c = await conta();
  const r = await fetch(c.host + caminho.replace('{conta}', c.contaId), {
    method,
    headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json', 'User-Agent': UA_API },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  }).catch(() => { throw new CasaErro('📷 A Blink não respondeu agora. Tenta de novo em 1 minuto.'); });
  if (r.status === 401) throw new CasaErro('📷 A Blink pediu login de novo. No PC, rode *npm run casa -- blink*.');
  if (!r.ok) throw new CasaErro(`📷 A Blink recusou (${r.status}). Tenta de novo em 1 minuto.`);
  return bruto ? Buffer.from(await r.arrayBuffer()) : r.json().catch(() => ({}));
}

const TIPOS = { owls: 'mini', doorbells: 'doorbell' };

/** Sistemas (módulos sync) e câmeras da conta. */
async function inicio() {
  const h = await api('/api/v3/accounts/{conta}/homescreen');
  const cams = [];
  for (const c of h.cameras || []) cams.push({ ...c, tipo: 'default' });
  for (const k of Object.keys(TIPOS)) for (const c of h[k] || []) cams.push({ ...c, tipo: TIPOS[k] });
  return { redes: h.networks || [], cams };
}

/** Espera o comando terminar na Blink (até ~30 s). */
async function esperar(resp) {
  if (!resp?.id || !resp?.network_id) return;
  for (let i = 0; i < 30; i++) {
    const s = await api(`/network/${resp.network_id}/command/${resp.id}`).catch(() => null);
    if (!s || s.complete || (s.status_code && s.status_code !== 908)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

function caminhoFoto(cam, contaId) {
  const t = String(cam.thumbnail || '');
  if (!t) return null;
  if (/^\d+$/.test(t)) return `/api/v3/media/accounts/${contaId}/networks/${cam.network_id}/${cam.type}/${cam.id}/thumbnail/thumbnail.jpg?ts=${t}&ext=`;
  return t.endsWith('&ext=') ? t : `${t}.jpg`;
}

// Apelidos em português para os nomes (em inglês) das câmeras na Blink. Dá para pôr mais no .env:
// CAMERA_APELIDOS=sala=Living Room; bebe=Nursery; portao=Front Gate
const APELIDOS_PADRAO = {
  sala: ['living room', 'living', 'family room', 'lounge'],
  cozinha: ['kitchen'],
  quarto: ['bedroom', 'master bedroom'],
  garagem: ['garage'],
  porta: ['front door', 'door', 'doorbell', 'entrance'],
  entrada: ['front door', 'entrance', 'entry', 'doorbell'],
  quintal: ['backyard', 'back yard', 'yard'],
  varanda: ['porch', 'balcony', 'patio'],
  escritorio: ['office'],
  corredor: ['hallway', 'hall'],
  janela: ['window', 'janela'],
};
function apelidos() {
  const a = Object.fromEntries(Object.entries(APELIDOS_PADRAO).map(([k, v]) => [k, [...v]]));
  for (const par of String(process.env.CAMERA_APELIDOS || '').split(/[;\n]+/)) {
    const [k, v] = par.split('=').map((x) => semAcento(x || '').trim());
    if (k && v) a[k] = [v, ...(a[k] || [])];
  }
  return a;
}

/**
 * Acha as câmeras pelo nome da Blink ou por um apelido ("sala" → "Living Room").
 * Sem nome, ou "todas", são todas. Um apelido que serve para várias ("janelas") traz todas elas.
 */
function acharCameras(cams, nome) {
  const n = semAcento(nome || '').trim();
  if (!n || /\b(todas?|todos?|tudo)\b/.test(n)) return cams;
  // Várias numa frase: "quarto e sala", "sala, garagem"
  const partes = n.split(/\s*(?:,|\be\b|\+)\s*/).filter(Boolean);
  if (partes.length > 1) {
    const juntas = new Set();
    for (const p of partes) for (const c of acharCameras(cams, p)) juntas.add(c);
    return [...juntas];
  }
  const direto = cams.filter((c) => semAcento(c.name) === n);
  if (direto.length) return direto;
  const singular = n.replace(/s\b/g, '');
  const contem = cams.filter((c) => { const x = semAcento(c.name); return x.includes(n) || x.includes(singular); });
  if (contem.length) return contem;
  const achadas = new Set();
  for (const [apelido, nomes] of Object.entries(apelidos())) {
    if (!new RegExp(`\\b${apelido}s?\\b`).test(n)) continue;
    for (const alvo of [apelido, ...nomes]) for (const c of cams) if (semAcento(c.name).includes(alvo)) achadas.add(c);
  }
  if (achadas.size) return [...achadas];
  const uma = acharPorNome(cams, n);
  return uma ? [uma] : [];
}
const acharCamera = (cams, nome) => (semAcento(nome || '').trim() ? acharCameras(cams, nome)[0] || null : null);

async function fotoDe(cam) {
  const base = { mini: `/api/v1/accounts/{conta}/networks/${cam.network_id}/owls/${cam.id}`, doorbell: `/api/v1/accounts/{conta}/networks/${cam.network_id}/doorbells/${cam.id}` }[cam.tipo] || `/network/${cam.network_id}/camera/${cam.id}`;
  await esperar(await api(`${base}/thumbnail`, { method: 'POST' }));
  await new Promise((r) => setTimeout(r, 1500));
  const depois = (await inicio()).cams.find((c) => c.id === cam.id) || cam;
  const c = await conta();
  const caminho = caminhoFoto(depois, c.contaId);
  if (!caminho) return `📷 A câmera ${cam.name} não mandou a foto. Ela está com bateria e sinal?`;
  const img = await api(caminho.startsWith('http') ? caminho.replace(c.host, '') : caminho, { bruto: true });
  return { image: img, caption: `📷 ${cam.name} agora` };
}

/** Última foto que a câmera já tem na Blink (não acorda a câmera). Para o painel. */
async function fotoGuardada(cam) {
  const c = await conta();
  const caminho = caminhoFoto(cam, c.contaId);
  if (!caminho) return null;
  return api(caminho.startsWith('http') ? caminho.replace(c.host, '') : caminho, { bruto: true });
}

/** Foto de uma ou de várias câmeras (sem nome = todas). */
async function foto(nome) {
  const { cams } = await inicio();
  if (!cams.length) return '📷 Não achei câmeras nessa conta Blink.';
  const alvo = acharCameras(cams, nome);
  if (!alvo.length) return `📷 Não achei a câmera "${nome}". Câmeras: ${cams.map((c) => c.name).join(', ')}`;
  const fotos = [];
  for (const cam of alvo.slice(0, 6)) {
    fotos.push(await fotoDe(cam).catch((err) => (err instanceof CasaErro ? err.message : `📷 A câmera ${cam.name} não respondeu agora.`)));
  }
  return fotos.length === 1 ? fotos[0] : fotos;
}

async function armar(ligar, nome) {
  const { redes } = await inicio();
  const alvo = nome ? redes.filter((r) => acharPorNome([r], nome)) : redes;
  if (!alvo.length) return `📷 Não achei o sistema "${nome}". Sistemas: ${redes.map((r) => r.name).join(', ')}`;
  for (const r of alvo) await esperar(await api(`/api/v1/accounts/{conta}/networks/${r.id}/state/${ligar ? 'arm' : 'disarm'}`, { method: 'POST' }));
  return ligar ? `📷 🔴 Câmeras *armadas* (${alvo.map((r) => r.name).join(', ')}): vão gravar quando virem movimento.` : `📷 ⚪ Câmeras *desarmadas* (${alvo.map((r) => r.name).join(', ')}).`;
}

async function listar() {
  const { redes, cams } = await inicio();
  return [
    '📷 *Câmeras Blink*',
    ...redes.map((r) => `• Sistema ${r.name}: ${r.armed ? '🔴 armado' : '⚪ desarmado'}`),
    ...cams.map((c) => `• ${c.name}${c.battery && c.battery !== 'ok' ? ' (🔋 bateria fraca)' : ''}`),
    '\nEx.: *!cam foto sala*, *!cam armar*, *!cam desarmar*. Também dá para escrever "foto da sala".',
  ].join('\n');
}

async function mandar(arg) {
  const t = semAcento(arg);
  const tirar = (re) => t.replace(re, ' ').replace(/\b(a|o|as|os|da|do|das|dos|na|no|de|uma|um|me|manda|mande|tira|tirar|tire|pra|para|por favor|quero|queria|preciso|pode|poderia|envia|enviar|camera|cameras|cam|blink|todas?|todos?)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (/\b(desarma|desarmar|desativa|desliga|desligar)\b/.test(t)) return armar(false, tirar(/\b(desarma|desarmar|desativa|desliga|desligar)\b/));
  if (/\b(arma|armar|ativa|liga|ligar)\b/.test(t)) return armar(true, tirar(/\b(arma|armar|ativa|liga|ligar)\b/));
  const FOTO = /\b(fotos?|ver|veja|olha|olhar|mostra|mostrar|print|imagem|imagens|agora|como esta|como estao)\b/g;
  if (!t.trim() || /^(lista|listar|quais|status|estado)\b/.test(t.trim())) return listar();
  // Qualquer outra coisa é pedido de foto: "!cam sala", "!cam janelas", "!cam" + "câmeras" (todas)
  return foto(tirar(FOTO));
}

// ---------- vídeos guardados no pen drive do Sync Module 2 (sem plano pago) ----------
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const soLetras = (s) => String(s || '').replace(/[^a-z0-9]/gi, '').toLowerCase();

/** Lista os vídeos do pen drive de cada Sync Module com armazenamento local ativo. */
async function videosDoPenDrive() {
  const h = await api('/api/v3/accounts/{conta}/homescreen');
  const nomes = new Map();
  for (const c of [...(h.cameras || []), ...(h.owls || []), ...(h.doorbells || [])]) nomes.set(soLetras(c.name), c.name);
  const videos = [];
  let algumAtivo = false;
  for (const sm of h.sync_modules || []) {
    if (sm.local_storage_status !== 'active') continue;
    algumAtivo = true;
    const base = `/api/v1/accounts/{conta}/networks/${sm.network_id}/sync_modules/${sm.id}/local_storage/manifest`;
    let pedido = null;
    for (let i = 0; i < 4 && !pedido?.id; i++) {
      pedido = await api(`${base}/request`, { method: 'POST' }).catch(() => null);
      if (!pedido?.id) await pausa(3000 * 2 ** i);
    }
    if (!pedido?.id) continue;
    await esperar(pedido);
    let lista = null;
    for (let i = 0; i < 4 && !lista?.clips; i++) {
      lista = await api(`${base}/request/${pedido.id}`).catch(() => null);
      if (!lista?.clips) await pausa(3000 * 2 ** i);
    }
    for (const c of lista?.clips || []) {
      videos.push({ id: c.id, camera: nomes.get(soLetras(c.camera_name)) || c.camera_name, quando: c.created_at, tamanho: c.size,
        caminho: `${base}/${lista.manifest_id}/clip/request/${c.id}` });
    }
  }
  return { algumAtivo, videos: videos.sort((a, b) => String(a.quando).localeCompare(String(b.quando))) };
}

/** Pede ao Sync Module para subir o vídeo e baixa (mp4). */
async function baixarVideo(v) {
  await esperar(await api(v.caminho, { method: 'POST' }));
  await pausa(1000);
  return api(v.caminho, { bruto: true });
}

const configurado = () => Boolean(config.ler().blink?.refresh);

/** Nomes das câmeras (para o menu). */
const nomesCameras = async () => (await inicio()).cams.map((c) => c.name);

module.exports = { entrar, mandar, configurado, inicio, fotoDe, fotoGuardada, armar, nomesCameras, acharCamera, acharCameras, apelidos, caminhoFoto, videosDoPenDrive, baixarVideo };
