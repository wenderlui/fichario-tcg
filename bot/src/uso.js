// Quanto o bot gastou no Claude (estimativa). Conta os tokens de cada resposta do Claude
// e guarda por dia e por mês em uso-claude.json (fica só no PC, não vai para o GitHub).
// O valor exato está em console.anthropic.com > Usage; aqui é a conta do próprio bot, para acompanhar.
const fs = require('fs');
const path = require('path');

const ARQUIVO = process.env.USO_CLAUDE_ARQUIVO || path.join(__dirname, '..', 'uso-claude.json');

// Preço em US$ por 1 milhão de tokens: [entrada, saída]. Cache: gravar 1,25x e ler 0,1x a entrada.
const PRECOS = {
  'claude-haiku-5-5': [0.10, 0.50],
  'claude-sonnet-5-5': [2, 10],
  'claude-sonnet-5': [2, 10],
  'claude-opus-5-5': [4, 20],
  'claude-opus-5': [5, 25],
  'claude-opus-4-8': [5, 25],
  'claude-haiku-4-5': [1, 5],
};
function precoDe(modelo) {
  const m = String(modelo || '');
  const chave = Object.keys(PRECOS).sort((a, b) => b.length - a.length).find((k) => m.startsWith(k));
  if (chave) return PRECOS[chave];
  if (/haiku/.test(m)) return PRECOS['claude-haiku-5-5'];
  if (/sonnet/.test(m)) return PRECOS['claude-sonnet-5-5'];
  return PRECOS['claude-opus-5-5'];
}

/** Custo em US$ de uma resposta, pelo `usage` que o Claude devolve. */
function custo(modelo, u = {}) {
  const [ent, sai] = precoDe(modelo);
  const n = (x) => Number(x) || 0;
  return (n(u.input_tokens) * ent + n(u.cache_creation_input_tokens) * ent * 1.25 + n(u.cache_read_input_tokens) * ent * 0.1 + n(u.output_tokens) * sai) / 1e6;
}

const dia = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mes = (d = new Date()) => dia(d).slice(0, 7);

function ler(arquivo = ARQUIVO) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return { dias: {}, meses: {} }; }
}

let pendente = null;
/** Soma uma resposta no total do dia e do mês. */
function registrar(modelo, usage, { agora = new Date(), arquivo = ARQUIVO, salvarJa = false } = {}) {
  if (!usage) return;
  const valor = custo(modelo, usage);
  const u = ler(arquivo);
  u.dias ||= {}; u.meses ||= {};
  for (const [grupo, k] of [['dias', dia(agora)], ['meses', mes(agora)]]) {
    const x = (u[grupo][k] ||= { custo: 0, pedidos: 0, entrada: 0, saida: 0 });
    x.custo += valor;
    x.pedidos += 1;
    x.entrada += (Number(usage.input_tokens) || 0) + (Number(usage.cache_read_input_tokens) || 0) + (Number(usage.cache_creation_input_tokens) || 0);
    x.saida += Number(usage.output_tokens) || 0;
  }
  // Guarda só os últimos 60 dias
  for (const k of Object.keys(u.dias).sort().slice(0, -60)) delete u.dias[k];
  const salvar = () => { try { fs.writeFileSync(arquivo, JSON.stringify(u)); } catch {} };
  if (salvarJa) return salvar();
  pendente = u;
  clearTimeout(registrar.t);
  registrar.t = setTimeout(() => { if (pendente) { try { fs.writeFileSync(arquivo, JSON.stringify(pendente)); } catch {} pendente = null; } }, 200);
}

/** Totais de hoje e do mês. */
function resumo({ agora = new Date(), arquivo = ARQUIVO } = {}) {
  const u = pendente || ler(arquivo);
  const vazio = { custo: 0, pedidos: 0, entrada: 0, saida: 0 };
  return { hoje: u.dias?.[dia(agora)] || vazio, mes: u.meses?.[mes(agora)] || vazio };
}

/** Lê o `usage` de uma resposta do Claude: JSON normal ou streaming (eventos message_start/message_delta). */
function usoDaResposta(texto, tipo) {
  if (/event-stream/.test(tipo || '')) {
    let modelo = null; const usage = {};
    for (const linha of String(texto).split('\n')) {
      if (!linha.startsWith('data:')) continue;
      let ev; try { ev = JSON.parse(linha.slice(5)); } catch { continue; }
      if (ev.type === 'message_start') { modelo = ev.message?.model; Object.assign(usage, ev.message?.usage || {}); }
      if (ev.type === 'message_delta' && ev.usage) Object.assign(usage, ev.usage);
    }
    return modelo ? { modelo, usage } : null;
  }
  try {
    const j = JSON.parse(texto);
    return j?.usage && j?.model ? { modelo: j.model, usage: j.usage } : null;
  } catch { return null; }
}

/** fetch que conta os tokens das respostas do Claude sem atrapalhar a resposta (usado no cliente do Claude). */
function fetchQueConta(url, opcoes) {
  return fetch(url, opcoes).then((res) => {
    try {
      if (/\/v1\/messages(\?|$)/.test(String(url?.url || url)) && res.ok) {
        res.clone().text().then((t) => {
          const r = usoDaResposta(t, res.headers.get('content-type'));
          if (r) registrar(r.modelo, r.usage);
        }).catch(() => {});
      }
    } catch {}
    return res;
  });
}

module.exports = { custo, precoDe, registrar, resumo, usoDaResposta, fetchQueConta, ARQUIVO };
