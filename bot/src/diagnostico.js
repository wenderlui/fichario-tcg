// !diagnostico: testa cada serviço do bot e diz o que funciona e o que não.
// Só para os números de DIAGNOSTICO_NUMEROS no .env (nunca no código), e só no privado.
// Nada aqui gasta crédito do Claude: o teste do Claude só consulta o modelo (não gera texto).
// Também não acorda o carro nem mexe em luz, TV ou câmera: só lê o estado.
//
// `!diagnostico` testa tudo; `!diagnostico dolar` (ou carro, casa, cartas, voz…) testa só o que tiver essa palavra.

const os = require('os');
const fs = require('fs');
const path = require('path');
const { lerLista, idsDe } = require('./casa/acesso');
const { semAcento } = require('./casa/util');

const env = (k, padrao = '') => (process.env[k] === undefined ? padrao : process.env[k]);

/** Resultado "não configurado" (⚪): não é erro, só não está ligado. */
class NaoConfigurado extends Error {}
const off = (texto) => { throw new NaoConfigurado(texto); };

/** Erro já explicado (a lista de fontes do dólar, das notícias…): mostra como está. */
class Falha extends Error {}

/** Motivo curto de um erro, sem o emoji do começo das mensagens da casa ("📷 A Blink…"). */
function motivo(err) {
  if (err instanceof Falha) return err.message;
  if (/^demorou$/.test(err?.message || '')) return 'não respondeu a tempo';
  return require('./alertas').motivo(err).replace(/^[^\p{L}\d(]+/u, '').replace(/\*/g, '').slice(0, 120);
}

/** GET com tempo-limite. Devolve { status, json|texto }; lança erro se não for 2xx. */
async function pegar(url, { headers = {}, ms = 12000, texto = false } = {}) {
  const r = await fetch(url, { headers: { 'user-agent': 'FicharioBot/1.0', ...headers }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) {
    const corpo = await r.text().catch(() => '');
    const e = new Error(`HTTP ${r.status}${corpo ? ` (${corpo.replace(/\s+/g, ' ').slice(0, 60)})` : ''}`);
    e.status = r.status;
    throw e;
  }
  return texto ? r.text() : r.json();
}

const hora = (ms) => new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const duracao = (ms) => {
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h ${m % 60} min` : `${Math.floor(h / 24)} dias`;
};

// ---------- As verificações ----------
// Cada uma devolve o texto do ✅, lança NaoConfigurado (⚪) ou lança erro (❌).
// `ms` = tempo máximo daquela verificação.

const VERIFICACOES = [
  // ----- Bot -----
  {
    grupo: '🤖 Bot', nome: 'WhatsApp',
    fn: async (ctx) => {
      if (!ctx.sock?.user) throw new Error('não está conectado');
      const v = ctx.versao ? ` · versão ${ctx.versao.join('.')}` : '';
      const desde = ctx.conectadoDesde ? ` · conectado há ${duracao(Date.now() - ctx.conectadoDesde)}` : '';
      return `ok${v}${desde}${ctx.quedas ? ` · ${ctx.quedas} queda(s) desde que ligou` : ''}`;
    },
  },
  {
    grupo: '🤖 Bot', nome: 'Números dos donos',
    fn: async (ctx) => {
      // Não manda mensagem: só pergunta ao WhatsApp se cada número existe (pega número trocado ou bloqueado).
      const numeros = ctx.numeros || [];
      if (!ctx.sock?.onWhatsApp || !numeros.length) off('sem conexão ou sem CASA_NUMEROS');
      const ruins = [];
      for (const n of numeros) {
        const [r] = (await ctx.sock.onWhatsApp(n)) || [];
        if (!r?.exists) ruins.push(`final ${n.slice(-4)}`);
      }
      if (ruins.length) throw new Falha(`sem WhatsApp: ${ruins.join(', ')} (o número mudou? troque no .env)`);
      return `ok · ${numeros.length} número(s) com WhatsApp`;
    },
  },
  {
    grupo: '🤖 Bot', nome: 'Computador',
    fn: async () => {
      const mem = Math.round(process.memoryUsage().rss / 1048576);
      const livre = Math.round(os.freemem() / 1073741824 * 10) / 10;
      const fuso = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const pac = (() => { try { return require('../package.json').version; } catch { return '?'; } })();
      return `bot ${pac} ligado há ${duracao(process.uptime() * 1000)} · usa ${mem} MB · PC com ${livre} GB de memória livre · Node ${process.versions.node} · relógio ${hora(Date.now())} (${fuso})`;
    },
  },
  {
    grupo: '🤖 Bot', nome: 'Disco e fotos',
    fn: async () => {
      const pasta = require('./alertas').pastaCameras();
      const f = contarArquivos(pasta);
      const fotos = `pasta das câmeras: ${f.fotos} fotos e ${f.videos} vídeos (${(f.bytes / 1048576).toFixed(1).replace('.', ',')} MB)`;
      if (typeof fs.promises.statfs !== 'function') return `${fotos} · espaço do disco: atualize o Node para ver`;
      const st = await fs.promises.statfs(fs.existsSync(pasta) ? pasta : path.join(__dirname, '..'));
      const livre = (st.bavail * st.bsize) / 1073741824;
      const total = (st.blocks * st.bsize) / 1073741824;
      const t = `disco com ${livre.toFixed(1).replace('.', ',')} GB livres de ${Math.round(total)} GB · ${fotos}`;
      if (livre < Number(env('DISCO_MINIMO_GB', '5'))) throw new Falha(`${t} · ⚠️ pouco espaço`);
      return t;
    },
  },

  // ----- IA e voz -----
  {
    grupo: '🧠 IA e voz', nome: 'Claude',
    fn: async () => {
      const { client, hasClaude, MODEL, VISION_MODEL } = require('./claude');
      if (!hasClaude) off('sem ANTHROPIC_API_KEY (bot no modo grátis)');
      const usados = [...new Set([MODEL, VISION_MODEL])];
      // Consultar o modelo não gasta crédito: só confirma que a chave e o nome do modelo valem.
      for (const m of usados) await client.models.retrieve(m);
      return `chave ok · ${usados.join(', ')}`;
    },
  },
  {
    grupo: '🧠 IA e voz', nome: 'Ouvir áudio (Groq)',
    fn: async () => {
      const k = env('GROQ_API_KEY').trim();
      if (!k.startsWith('gsk_')) off('falta a GROQ_API_KEY no .env (grátis em console.groq.com)');
      try {
        await pegar('https://api.groq.com/openai/v1/models', { headers: { authorization: `Bearer ${k}` } });
      } catch (e) {
        if (e.status === 401) throw new Error('a Groq recusou a chave (crie outra em console.groq.com)');
        throw e;
      }
      return 'chave ok';
    },
  },
  {
    grupo: '🧠 IA e voz', nome: 'Voz completa (falar e ouvir)', ms: 45000,
    fn: async () => {
      const voz = require('./voz');
      if (!voz.podeFalar) off('desligado (VOZ_RESPONDER=0)');
      // 1. o bot fala uma frase (voz do Edge), 2. o ffmpeg vira mensagem de voz, 3. a Groq ouve e escreve
      const FRASE = 'Teste de voz do bot, um dois três.';
      const mp3 = await voz.sintetizarMp3(FRASE);
      let audio = mp3, tipo = 'audio/mpeg', passos = [`falou (${env('VOZ_NOME', 'pt-BR-AntonioNeural')})`];
      try {
        audio = await voz.mp3ParaOgg(mp3);
        tipo = 'audio/ogg';
        passos.push('ffmpeg ok');
      } catch (e) {
        throw new Falha(`a voz saiu, mas o ffmpeg falhou (${motivo(e)}): as respostas vão como MP3`);
      }
      if (!voz.podeOuvir) return `${passos.join(' · ')} · ⚪ ouvir sem GROQ_API_KEY`;
      const ouviu = await voz.transcrever(audio, tipo);
      const ok = /teste/.test(semAcento(ouviu)) && /voz/.test(semAcento(ouviu));
      if (!ok) throw new Falha(`${passos.join(' · ')} · ouviu errado: "${ouviu.slice(0, 60)}"`);
      return `${passos.join(' · ')} · ouviu "${ouviu.slice(0, 60)}"`;
    },
  },
  {
    grupo: '🧠 IA e voz', nome: 'Gastos do Claude',
    fn: async () => {
      const { hasClaude } = require('./claude');
      if (!hasClaude) off('sem Claude, nada gasto');
      const { hoje, mes } = require('./uso').resumo();
      const usd = (v) => `US$ ${v.toFixed(v < 1 ? 4 : 2).replace('.', ',')}`;
      const aviso = Number(env('CLAUDE_AVISO_MES', '0'));
      const passou = aviso > 0 && mes.custo >= aviso;
      const t = `hoje ${usd(hoje.custo)} (${hoje.pedidos} pedidos) · mês ${usd(mes.custo)} (${mes.pedidos} pedidos) · estimativa do bot`;
      if (passou) throw new Falha(`${t} · passou do limite de ${usd(aviso)} (CLAUDE_AVISO_MES)`);
      return t;
    },
  },

  // ----- Cartas -----
  {
    grupo: '🃏 Cartas', nome: 'TCGdex (Pokémon)',
    fn: async () => {
      const j = await pegar('https://api.tcgdex.net/v2/en/cards?name=pikachu');
      if (!Array.isArray(j) || !j.length) throw new Error('respondeu sem cartas');
      return `ok · ${j.length} Pikachus`;
    },
  },
  {
    grupo: '🃏 Cartas', nome: 'Reserva Pokémon (pokemontcg.io)',
    fn: async () => {
      const k = env('POKEMONTCG_API_KEY');
      const j = await pegar('https://api.pokemontcg.io/v2/cards?q=name:pikachu&pageSize=1&select=id', { headers: k ? { 'X-Api-Key': k } : {}, ms: 20000 });
      return `ok · ${j?.totalCount ?? '?'} Pikachus`;
    },
    ms: 22000,
  },
  {
    grupo: '🃏 Cartas', nome: 'Lorcast (Lorcana)',
    fn: async () => {
      const j = await pegar('https://api.lorcast.com/v0/cards/search?q=elsa');
      return `ok · ${(j?.results || []).length} cartas da Elsa`;
    },
  },
  {
    grupo: '🃏 Cartas', nome: 'Banco (Supabase)',
    fn: async () => {
      const { supabase } = require('./db');
      if (!supabase) off('sem SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY');
      const { count, error } = await supabase.from('profiles').select('id', { head: true, count: 'exact' });
      if (error) throw new Error(error.message || 'o banco recusou');
      return `ok · ${count ?? '?'} pessoas cadastradas`;
    },
  },

  // ----- Casa -----
  {
    grupo: '🏠 Casa', nome: 'Luzes Hue',
    fn: async () => {
      const hue = require('./casa/hue');
      if (!hue.configurado()) off('não configurado (npm run casa -- hue)');
      const { grupos, luzes } = await hue.lugares();
      const semSinal = luzes.filter((l) => l.alcancavel === false).map((l) => l.name);
      const acesas = luzes.filter((l) => l.ligada).length;
      return `ok · ${grupos.length} cômodos, ${luzes.length} lâmpadas (${acesas} acesas)${semSinal.length ? ` · ⚠️ sem sinal: ${semSinal.join(', ')}` : ''}`;
    },
  },
  {
    grupo: '🏠 Casa', nome: 'Luzes Govee',
    fn: async () => {
      const govee = require('./casa/govee');
      const config = require('./casa/config');
      if (!govee.configurado()) off('não configurado (npm run casa -- govee)');
      const n = govee.luzes().length;
      const k = config.ler().govee?.chave || env('GOVEE_API_KEY');
      if (!k) return `${n} luz(es) na rede de casa (sem chave da nuvem para testar)`;
      const nuvem = await govee.listarNaNuvem(k);
      return `ok · ${n} na rede de casa, ${nuvem.length} na conta Govee`;
    },
  },
  {
    grupo: '🏠 Casa', nome: 'TV Samsung',
    fn: async () => {
      const t = require('./casa/config').ler().tv;
      if (!t?.ip) off('não configurada (npm run casa -- tv)');
      const ligada = await require('./casa/tv').ligada(t.ip);
      return ligada ? 'ok · ligada e respondendo' : `desligada ou fora da rede (${t.ip}) · ${t.mac ? 'dá para ligar pela rede' : '⚠️ sem MAC: não liga pela rede'}`;
    },
  },
  {
    grupo: '🏠 Casa', nome: 'PC (Windows)',
    fn: async () => {
      if (!require('./casa/pc').WINDOWS) off('o bot não está num Windows');
      return 'ok · comandos do Windows prontos';
    },
  },
  {
    grupo: '🏠 Casa', nome: 'Câmeras Blink', ms: 25000,
    fn: async () => {
      const blink = require('./casa/blink');
      if (!blink.configurado()) off('não configurada (npm run casa -- blink)');
      const nomes = await blink.nomesCameras();
      const vigia = Number(env('CAMERA_VIGIA_MIN', '0'));
      return `ok · ${nomes.length} câmeras (${nomes.join(', ')}) · vigia ${vigia > 0 ? `a cada ${vigia} min` : 'desligada'}`;
    },
  },
  {
    grupo: '🏠 Casa', nome: 'Carro (Bluelink)', ms: 30000,
    fn: async () => {
      const carro = require('./casa/carro');
      if (!carro.configurado()) off('falta BLUELINK_USUARIO/SENHA/PIN no .env');
      const v = await carro.estadoGuardado(); // último estado guardado na Hyundai: não acorda o carro
      if (!v || !Object.keys(v).length) throw new Error('a Hyundai respondeu sem o estado do carro');
      const partes = ['ok'];
      if (v.dateTime) {
        const idade = Date.now() - new Date(v.dateTime).getTime();
        partes.push(`último estado ${hora(v.dateTime)}${idade > 2 * 86400000 ? ' ⚠️ antigo' : ''}`);
      }
      if (v.fuelLevel != null) partes.push(`combustível ${v.fuelLevel}%`);
      if (v.battery?.batSoc != null) partes.push(`bateria 12 V ${v.battery.batSoc}%${v.battery.batSoc < 60 ? ' ⚠️' : ''}`);
      partes.push(carro.sim(v.doorLock) ? 'travado' : '⚠️ destravado');
      return partes.join(' · ');
    },
  },

  // ----- Alertas -----
  {
    grupo: '⏰ Alertas', nome: 'Tempo (Open-Meteo)',
    fn: async () => {
      const a = require('./alertas');
      const l = await a.lugar();
      if (!l) throw new Error('não sei a cidade: ponha ALERTA_CIDADE no .env');
      const d = await pegar(`https://api.open-meteo.com/v1/forecast?latitude=${l.lat}&longitude=${l.lon}&daily=temperature_2m_max&timezone=auto&forecast_days=1`);
      const max = d?.daily?.temperature_2m_max?.[0];
      if (max == null) throw new Error('respondeu sem a previsão');
      return `ok · ${l.nome || 'posição do carro'}: máx. ${Math.round(max)} °C`;
    },
  },
  {
    grupo: '⏰ Alertas', nome: 'Dólar',
    fn: async () => {
      const a = require('./alertas');
      const linhas = await Promise.all(a.FONTES_DOLAR.map(async (f) => {
        try {
          const c = await a.cotacaoDe(f);
          return { ok: true, t: `${f.nome} R$ ${c.valor.toFixed(2).replace('.', ',')}` };
        } catch (e) {
          return { ok: false, t: `${f.nome} ❌ ${a.motivo(e)}` };
        }
      }));
      const t = linhas.map((x) => x.t).join(' · ');
      if (!linhas.some((x) => x.ok)) throw new Falha(t);
      return linhas[0].ok ? t : `ok pela reserva · ${t}`;
    },
  },
  {
    grupo: '⏰ Alertas', nome: 'Notícias',
    fn: async () => {
      const a = require('./alertas');
      const r = await Promise.all(a.feeds().map(async ([nome, url]) => {
        try {
          const n = a.titulosRss(await pegar(url, { texto: true, headers: { 'user-agent': 'Mozilla/5.0' } }), 50).length;
          return { ok: n > 0, t: `${nome} ${n > 0 ? n : '❌ vazio'}` };
        } catch (e) {
          return { ok: false, t: `${nome} ❌ ${motivo(e)}` };
        }
      }));
      const t = r.map((x) => x.t).join(' · ');
      if (r.every((x) => !x.ok)) throw new Falha(t);
      return t;
    },
  },
  {
    grupo: '⏰ Alertas', nome: 'Agenda',
    fn: async (ctx) => {
      if (env('ALERTAS', '1') === '0') off('alertas desligados (ALERTAS=0)');
      const a = require('./alertas');
      if (!ctx.numerosAlerta) throw new Error('ninguém recebe: falta CASA_NUMEROS no .env');
      const h = a.historico;
      if (!h.ligado) throw new Error('os alertas não começaram (o bot ainda não conectou?)');
      const quando = (k) => (h[k] ? `${hora(h[k].quando)}${h[k].ok ? '' : ' ⚠️'}` : 'ainda não');
      const horas = (k, p) => a.lerHoras(env(k, p)).join(', ') || 'desligado';
      return [
        `${ctx.numerosAlerta} número(s) recebem`,
        `bom dia ${horas('ALERTA_BOM_DIA', '06:00')} (último: ${quando('bomDia')})`,
        `fotos ${horas('ALERTA_FOTOS_HORAS', '8,11,14,17,20')} (último: ${quando('fotos')})`,
        `noite ${horas('ALERTA_NOITE', '22:00')} (último: ${quando('noite')})`,
        `carro a cada ${env('ALERTA_CARRO_MIN', '15')} min (último: ${quando('carro')})`,
        `aviso de bot fora do ar por e-mail: ${env('ALERTA_PING_URL') ? 'ligado' : 'desligado (ALERTA_PING_URL)'}`,
      ].join(' · ');
    },
  },

  // ----- Chaves -----
  {
    grupo: '🔑 Chaves e logins', nome: 'Validade',
    fn: async () => {
      const linhas = [];
      let problema = false;
      const quando = (ms) => new Date(ms).toLocaleDateString('pt-BR');
      // Supabase: a chave é um JWT com data de validade dentro
      const jwt = venceJwt(env('SUPABASE_SERVICE_ROLE_KEY'));
      if (!env('SUPABASE_SERVICE_ROLE_KEY').trim()) linhas.push('banco: sem chave');
      else if (jwt === null) linhas.push('banco: não vence'); // chave nova (sb_secret_…), sem data dentro
      else if (jwt === 0) linhas.push('banco: não vence');
      else {
        const dias = Math.floor((jwt - Date.now()) / 86400000);
        if (dias < 30) problema = true;
        linhas.push(`banco: vence ${quando(jwt)}${dias < 30 ? ` ⚠️ (${dias} dias)` : ''}`);
      }
      // Blink: o acesso dura poucas horas e renova sozinho; o problema é se a Blink pedir login de novo
      const b = require('./casa/config').ler().blink;
      if (b?.refresh) linhas.push(`Blink: renova sozinha${b.vence ? ` (acesso atual até ${hora(b.vence)})` : ''}`);
      // Bluelink: renova sozinho com usuário e senha
      const s = await require('./casa/carro').sessao();
      if (s?.tokenExpiresAt) linhas.push(`Bluelink: renova sozinho (acesso atual até ${hora(s.tokenExpiresAt * 1000)})`);
      else if (require('./casa/carro').configurado()) linhas.push('Bluelink: renova sozinho com usuário e senha');
      linhas.push('Claude, Groq, Govee, Hue e TV: não vencem (só se você apagar a chave)');
      linhas.push('WhatsApp: desconecta se o celular ficar 14 dias sem internet');
      if (problema) throw new Falha(linhas.join(' · '));
      return linhas.join(' · ');
    },
  },
];

/** Data (ms) em que um JWT vence; 0 = não vence; null = não é JWT. */
function venceJwt(token) {
  const partes = String(token || '').split('.');
  if (partes.length !== 3) return null;
  try {
    const j = JSON.parse(Buffer.from(partes[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return j.exp ? j.exp * 1000 : 0;
  } catch { return null; }
}

/** Conta fotos e vídeos numa pasta (com subpastas). */
function contarArquivos(pasta) {
  const r = { fotos: 0, videos: 0, bytes: 0 };
  const andar = (p, nivel) => {
    let itens = [];
    try { itens = fs.readdirSync(p, { withFileTypes: true }); } catch { return; }
    for (const i of itens) {
      const c = path.join(p, i.name);
      if (i.isDirectory()) { if (nivel < 4) andar(c, nivel + 1); continue; }
      if (/\.(jpe?g|png)$/i.test(i.name)) r.fotos++;
      else if (/\.(mp4|mov)$/i.test(i.name)) r.videos++;
      else continue;
      try { r.bytes += fs.statSync(c).size; } catch {}
    }
  };
  andar(pasta, 0);
  return r;
}

const ICONE = { ok: '✅', falha: '❌', off: '⚪' };

/** Roda uma verificação com tempo-limite. Nunca lança erro. */
async function rodarUma(v, ctx) {
  const inicio = Date.now();
  const ms = v.ms || 15000;
  let timer;
  try {
    const texto = await Promise.race([
      v.fn(ctx),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('demorou')), ms); }),
    ]);
    return { ...v, estado: 'ok', texto, ms: Date.now() - inicio };
  } catch (err) {
    const naoConf = err instanceof NaoConfigurado;
    return { ...v, estado: naoConf ? 'off' : 'falha', texto: naoConf ? err.message : motivo(err), ms: Date.now() - inicio };
  } finally {
    clearTimeout(timer);
  }
}

/** Escolhe as verificações pela palavra (`!diagnostico casa`, `!diagnostico dolar`). Vazio = todas. */
function escolher(filtro, lista = VERIFICACOES) {
  const f = semAcento(String(filtro || '')).trim();
  if (!f || /^(tudo|todos?|geral)$/.test(f)) return lista;
  const ALIAS = { luz: 'luzes', luzes: 'luzes', camera: 'cameras', cameras: 'cameras', voz: 'voz', audio: 'audio', ia: 'ia', bot: 'bot', zap: 'whatsapp' };
  const p = ALIAS[f] || f;
  return lista.filter((v) => semAcento(`${v.grupo} ${v.nome}`).includes(p));
}

/** Roda tudo em paralelo e monta a mensagem. `soFalhas`: devolve só os ❌ (ou null se tudo certo). */
async function diagnosticar(ctx = {}, filtro = '', lista = VERIFICACOES, { soFalhas = false } = {}) {
  const escolhidas = escolher(filtro, lista);
  if (!escolhidas.length) return `Não achei nada com "${filtro}". Use *!diagnostico* sozinho, ou com: bot, ia, voz, cartas, casa, luzes, tv, cameras, carro, alertas, dolar, tempo, noticias.`;
  const inicio = Date.now();
  const res = await Promise.all(escolhidas.map((v) => rodarUma(v, ctx)));
  if (soFalhas) {
    const ruins = res.filter((r) => r.estado === 'falha');
    if (!ruins.length) return null;
    return [`🩺 *Diagnóstico da manhã:* ${ruins.length} serviço(s) com problema`, '', ...ruins.map((r) => `❌ *${r.nome}:* ${r.texto}`), '', '_O resto está funcionando. Mande *!diagnostico* para ver tudo._'].join('\n');
  }
  const partes = [`🩺 *Diagnóstico do ${env('BOT_NOME', 'Visão')}* · ${hora(Date.now())} · levou ${Math.round((Date.now() - inicio) / 1000)} s`];
  let grupo = null;
  for (const r of res) {
    if (r.grupo !== grupo) { grupo = r.grupo; partes.push(`\n*${grupo}*`); }
    partes.push(`${ICONE[r.estado]} *${r.nome}:* ${r.texto}`);
  }
  const conta = (e) => res.filter((r) => r.estado === e).length;
  partes.push(`\n*Resumo:* ${conta('ok')} ✅ · ${conta('falha')} ❌ · ${conta('off')} ⚪ não configurado`);
  if (conta('falha')) partes.push('_Mande print disto ao Claude para ver o que fazer com os ❌._');
  return partes.join('\n');
}

/** Quem pode rodar o !diagnostico: só os números de DIAGNOSTICO_NUMEROS, e só no privado. */
function podeDiagnostico(msg, e = process.env) {
  const lista = lerLista(e.DIAGNOSTICO_NUMEROS);
  if (!lista.size) return false;
  if (String(msg?.key?.remoteJid || '').endsWith('@g.us')) return false;
  return idsDe(msg).some((id) => lista.has(id));
}

// ---------- Rotinas automáticas (só para DIAGNOSTICO_NUMEROS) ----------
const LOGIN = /login|entrar no bluelink|usuario, senha|usuário, senha|recusou a chave|\b401\b|unauthori/i;

/**
 * Confere se a Blink ou o Bluelink pediram login de novo. Avisa só quando muda
 * (pediu login → avisa uma vez; voltou → avisa que voltou). `estado` guarda o último resultado.
 */
async function conferirLogins(avisar, estado = {}, lista = VERIFICACOES, ctx = {}) {
  const alvos = lista.filter((v) => /Blink|Bluelink/.test(v.nome));
  for (const v of alvos) {
    const r = await rodarUma(v, ctx);
    if (r.estado === 'off') continue;
    const pediuLogin = r.estado === 'falha' && LOGIN.test(r.texto);
    if (pediuLogin && !estado[v.nome]) {
      estado[v.nome] = true;
      const como = /Blink/.test(v.nome) ? 'No PC, rode *npm run casa -- blink* e digite o código que a Blink mandar.' : 'Confira BLUELINK_USUARIO, BLUELINK_SENHA e BLUELINK_PIN no .env do PC (a senha mudou?).';
      await avisar(`🔑 *${v.nome}* pediu login de novo.\n${r.texto}\n\n${como}`);
    } else if (!pediuLogin && r.estado === 'ok' && estado[v.nome]) {
      estado[v.nome] = false;
      await avisar(`✅ *${v.nome}* voltou a funcionar.`);
    }
  }
  return estado;
}

/**
 * Diagnóstico toda manhã (ALERTA_DIAGNOSTICO, padrão 05:45; vazio desliga): só manda se algo estiver com ❌.
 * Logins da Blink e do Bluelink: conferidos a cada ALERTA_LOGIN_MIN minutos (padrão 60; 0 desliga).
 */
function iniciar(avisar, ctxFn = () => ({})) {
  const a = require('./alertas');
  const HORAS = a.lerHoras(env('ALERTA_DIAGNOSTICO', '05:45'));
  const LOGIN_MIN = Number(env('ALERTA_LOGIN_MIN', '60'));
  const feitos = new Set();
  const estadoLogin = {};
  let ultimoLogin = Date.now(); // a 1ª conferência dos logins é depois de LOGIN_MIN (o bot acabou de ligar)
  let rodando = false;
  const vez = async () => {
    if (rodando) return;
    rodando = true;
    try {
      const d = new Date();
      const h = a.naHora(HORAS, d);
      if (h && !feitos.has(`${h} ${d.toDateString()}`)) {
        feitos.add(`${h} ${d.toDateString()}`);
        const t = await diagnosticar(ctxFn(), '', VERIFICACOES, { soFalhas: true });
        if (t) await avisar(t);
      }
      if (LOGIN_MIN > 0 && Date.now() - ultimoLogin >= LOGIN_MIN * 60000) {
        ultimoLogin = Date.now();
        await conferirLogins(avisar, estadoLogin, VERIFICACOES, ctxFn());
      }
    } catch (err) {
      console.error('Diagnóstico automático:', err.message);
    } finally {
      rodando = false;
    }
    if (feitos.size > 50) feitos.clear();
  };
  return setInterval(vez, 60000);
}

module.exports = { iniciar, conferirLogins, venceJwt, contarArquivos, diagnosticar, podeDiagnostico, escolher, rodarUma, motivo, VERIFICACOES, NaoConfigurado, off };
