// Supabase falso para os testes do app (e2e/trocas.js): auth por senha e REST (PostgREST) em memória,
// com as mesmas regras do RLS do schema para pedidos (só quem participa vê) e para o WhatsApp
// (nunca sai nos perfis; só pelas funções meu_whatsapp, salvar_whatsapp e contatos_das_trocas).
const http = require('http');

const ME = '11111111-1111-1111-1111-111111111111';
const ANA = '22222222-2222-2222-2222-222222222222';
const BIA = '33333333-3333-3333-3333-333333333333';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (sub) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, aud: 'authenticated' })}.sig`;
const user = { id: ME, aud: 'authenticated', role: 'authenticated', email: 'eu@teste.com', app_metadata: { provider: 'email' }, user_metadata: { username: 'eu' }, created_at: '2026-01-01T00:00:00Z' };

const db = {
  profiles: [
    { id: ME, username: 'eu', display_name: 'Eu Mesmo', whatsapp: null },
    { id: ANA, username: 'ana', display_name: 'Ana', whatsapp: '5511999990000' },
    { id: BIA, username: 'bia', display_name: 'Bia', whatsapp: null },
  ],
  fichario_state: [],
  trade_cards: [
    { id: 1, owner_id: ANA, card_id: 'sv03.5-199', name: 'Charizard ex', number: '199', set_name: '151', rarity: 'SIR', image: null, price_usd: 240.5, condition: 'NM', quantity: 1 },
    { id: 2, owner_id: ANA, card_id: 'sv03.5-25', name: 'Pikachu', number: '025', set_name: '151', rarity: 'C', image: null, price_usd: 0.4, condition: 'LP', quantity: 3 },
    { id: 3, owner_id: BIA, card_id: 'base1-4', name: 'Charizard', number: '4', set_name: 'Base Set', rarity: 'HR', image: null, price_usd: 400, condition: 'MP', quantity: 1 },
    { id: 4, owner_id: ME, card_id: 'sv03.5-6', name: 'Charmander', number: '006', set_name: '151', rarity: 'C', image: null, price_usd: 0.3, condition: 'NM', quantity: 2 },
  ],
  trade_requests: [
    { id: 1, from_user: BIA, to_user: ME, wanted_card_id: 4, offered_card_id: 3, message: 'Topa?', status: 'pendente', created_at: '2026-11-20T10:00:00Z' },
  ],
};
let nextId = { trade_cards: 10, trade_requests: 10 };
const falhas = { fichario_state_get: 0 }; // quantas leituras da coleção devem falhar (simula nuvem fora do ar)
const log = [];

// db.profiles[].whatsapp faz o papel da tabela profile_contacts: fica guardado, mas o perfil sai sem ele.
const semNumero = (p) => (p ? { ...p, whatsapp: null } : null);
const prof = (id) => semNumero(db.profiles.find((p) => p.id === id) ?? null);
const card = (id) => db.trade_cards.find((c) => c.id === id) ?? null;
function embed(table, row, select) {
  const r = { ...row };
  if (table === 'trade_cards' && /owner:profiles/.test(select)) r.owner = prof(row.owner_id);
  if (table === 'trade_requests') Object.assign(r, { from: prof(row.from_user), to: prof(row.to_user), wanted: card(row.wanted_card_id), offered: card(row.offered_card_id) });
  return r;
}
function filter(rows, params) {
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
    const [op, ...rest] = v.split('.'); const val = rest.join('.');
    if (op === 'eq') rows = rows.filter((r) => String(r[k]) === val);
    if (op === 'ilike') { const re = new RegExp(val.replace(/[%*]/g, '.*'), 'i'); rows = rows.filter((r) => re.test(r[k])); }
    if (op === 'in') { const set = new Set(val.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, ''))); rows = rows.filter((r) => set.has(String(r[k]))); }
  }
  return rows;
}

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Methods', '*');
    res.setHeader('Access-Control-Expose-Headers', '*');
    if (req.method === 'OPTIONS') return res.end();
    const u = new URL(req.url, 'http://x');
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(obj === undefined ? '' : JSON.stringify(obj)); };
    log.push(`${req.method} ${u.pathname}${u.search}`);

    if (u.pathname === '/auth/v1/token') {
      return send(200, { access_token: token(ME), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user });
    }
    if (u.pathname === '/auth/v1/user') return send(200, user);
    if (u.pathname === '/auth/v1/logout') return send(204);
    const rpc = u.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
    if (rpc) {
      const eu = db.profiles.find((p) => p.id === ME);
      if (rpc[1] === 'meu_whatsapp') return send(200, eu.whatsapp ?? null);
      if (rpc[1] === 'salvar_whatsapp') { const n = String(JSON.parse(body || '{}').numero || '').replace(/\D/g, ''); eu.whatsapp = n || null; return send(204); }
      if (rpc[1] === 'contatos_das_trocas') {
        const outros = new Set(db.trade_requests.filter((r) => r.status === 'aceita' && (r.from_user === ME || r.to_user === ME))
          .map((r) => (r.from_user === ME ? r.to_user : r.from_user)));
        return send(200, db.profiles.filter((p) => outros.has(p.id) && p.whatsapp).map((p) => ({ user_id: p.id, whatsapp: p.whatsapp })));
      }
      return send(404, { message: 'função não existe' });
    }
    const m = u.pathname.match(/^\/rest\/v1\/(\w+)$/);
    if (!m || !db[m[1]]) return send(404, { message: 'not found' });
    const table = m[1];
    const params = [...u.searchParams.entries()];
    const select = u.searchParams.get('select') || '*';
    let rows = db[table];
    if (table === 'trade_requests') rows = rows.filter((r) => r.from_user === ME || r.to_user === ME);

    if (req.method === 'GET' && table === 'fichario_state' && falhas.fichario_state_get > 0) {
      falhas.fichario_state_get--;
      return send(503, { message: 'fora do ar' });
    }
    if (req.method === 'HEAD') { // contagem (select com count: 'exact', head: true)
      const n = filter(rows, params).length;
      res.writeHead(200, { 'Content-Range': `*/${n}` });
      return res.end();
    }
    if (req.method === 'GET') {
      let out = filter(rows, params);
      if (/price_usd\.desc/.test(u.searchParams.get('order') || '')) out = [...out].sort((a, b) => (b.price_usd ?? -1) - (a.price_usd ?? -1));
      if (table === 'profiles') out = out.map(semNumero);
      return send(200, out.map((r) => embed(table, r, select)));
    }
    const input = body ? JSON.parse(body) : {};
    if (req.method === 'POST') {
      const list = Array.isArray(input) ? input : [input];
      for (const it of list) {
        if (table === 'fichario_state') { db.fichario_state = db.fichario_state.filter((r) => r.user_id !== it.user_id); db.fichario_state.push(it); continue; }
        if (table === 'trade_requests' && (it.from_user !== ME || (it.status && it.status !== 'pendente'))) return send(403, { message: 'rls' });
        db[table].push({ id: nextId[table]++, status: 'pendente', created_at: new Date().toISOString(), ...it });
      }
      return send(201);
    }
    if (req.method === 'PATCH') { filter(rows, params).forEach((r) => Object.assign(r, input)); return send(204); }
    if (req.method === 'DELETE') {
      const gone = new Set(filter(rows, params));
      db[table] = db[table].filter((r) => !gone.has(r));
      if (table === 'trade_cards') db.trade_requests = db.trade_requests.filter((r) => !gone.has(card(r.wanted_card_id)) && db.trade_cards.some((c) => c.id === r.wanted_card_id));
      return send(204);
    }
    send(405, {});
  });
});

module.exports = { server, db, log, falhas, ME, ANA, BIA };
if (require.main === module) server.listen(8090, () => console.log('fake supabase on 8090'));
