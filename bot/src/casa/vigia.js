// "Plano Blink caseiro": sem pagar o plano da Blink, o Sync Module 2 grava os vídeos de movimento
// num pen drive. A cada CAMERA_VIGIA_MIN minutos o bot:
//   1. vê se tem vídeo novo no pen drive;
//   2. copia para uma pasta no PC (CAMERA_PASTA, padrão bot/cameras/AAAA-MM-DD/);
//   3. tira uma foto do meio do vídeo (ffmpeg, grátis) e manda no privado dos números de CASA_NUMEROS;
//   4. se CAMERA_IA=1 e houver chave do Claude, o Haiku olha a foto e diz se tem pessoa
//      (~US$ 0,0006 por vídeo). Com CAMERA_SO_PESSOAS=1, só avisa quando tem gente.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const blink = require('./blink');
const config = require('./config');

const MIN = Number(process.env.CAMERA_VIGIA_MIN ?? 5);
const PASTA = process.env.CAMERA_PASTA || path.join(__dirname, '..', '..', 'cameras');
const IA = process.env.CAMERA_IA === '1';
const SO_PESSOAS = process.env.CAMERA_SO_PESSOAS === '1';
const MAX_POR_RODADA = 5;

const ffmpeg = () => { try { return require('ffmpeg-static') || 'ffmpeg'; } catch { return 'ffmpeg'; } };

/** Tira uma foto (jpg) do vídeo, no segundo `seg`. */
function fotoDoVideo(arquivo, seg = 2) {
  return new Promise((resolve) => {
    const saida = path.join(os.tmpdir(), `blink-${Date.now()}.jpg`);
    const p = spawn(ffmpeg(), ['-y', '-loglevel', 'error', '-ss', String(seg), '-i', arquivo, '-frames:v', '1', '-vf', 'scale=960:-2', saida], { windowsHide: true });
    const t = setTimeout(() => p.kill(), 20000);
    p.on('error', () => { clearTimeout(t); resolve(null); });
    p.on('close', () => {
      clearTimeout(t);
      try { const b = fs.readFileSync(saida); fs.unlink(saida, () => {}); resolve(b.length ? b : null); } catch { resolve(null); }
    });
  });
}

/** Haiku: tem pessoa na foto? Devolve { pessoa, descricao } ou null (sem Claude ou falhou). */
async function olharComIA(jpg) {
  if (!IA || !jpg) return null;
  const { client, VISION_MODEL, textOf } = require('../claude');
  if (!client) return null;
  try {
    const res = await client.beta.messages.create({
      model: VISION_MODEL,
      max_tokens: 1000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: {
        type: 'object', properties: { pessoa: { type: 'boolean' }, descricao: { type: 'string' } }, required: ['pessoa', 'descricao'], additionalProperties: false } } },
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpg.toString('base64') } },
        { type: 'text', text: 'Foto de uma câmera de segurança de casa. Tem alguma pessoa? Responda pessoa (true/false) e uma descrição curtíssima em português (ex.: "homem de boné no portão", "gato no quintal", "carro passando", "nada").' },
      ] }],
    }, { timeout: 30000, maxRetries: 0 });
    return JSON.parse(textOf(res));
  } catch (err) {
    console.error('IA da câmera falhou:', err.message);
    return null;
  }
}

const hora = (iso) => new Date(iso).toLocaleString('pt-BR', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
const nomeArquivo = (v) => {
  const d = new Date(v.quando);
  const dia = d.toISOString().slice(0, 10);
  const h = d.toTimeString().slice(0, 8).replace(/:/g, '-');
  return path.join(PASTA, dia, `${String(v.camera).replace(/[^\w-]+/g, '_')}_${h}.mp4`);
};

/** Uma rodada: baixa os vídeos novos e avisa. `avisar(conteudo)` manda para os donos. */
async function rodada(avisar) {
  const { algumAtivo, videos } = await blink.videosDoPenDrive();
  if (!algumAtivo) return { novos: 0, algumAtivo };
  const c = config.ler().blink || {};
  const visto = c.vistoAte;
  // Primeira vez: não manda os vídeos antigos, só marca a partir de agora.
  if (!visto) {
    config.salvar({ blink: { ...c, vistoAte: videos.length ? videos[videos.length - 1].quando : new Date().toISOString() } });
    return { novos: 0, algumAtivo };
  }
  const novos = videos.filter((v) => String(v.quando) > String(visto)).slice(-MAX_POR_RODADA);
  for (const v of novos) {
    let arquivo = null;
    try {
      const mp4 = await blink.baixarVideo(v);
      arquivo = nomeArquivo(v);
      fs.mkdirSync(path.dirname(arquivo), { recursive: true });
      fs.writeFileSync(arquivo, mp4);
    } catch (err) {
      console.error('Não consegui baixar o vídeo da Blink:', err.message);
    }
    const jpg = arquivo ? await fotoDoVideo(arquivo) : null;
    const ia = await olharComIA(jpg);
    config.salvar({ blink: { ...config.ler().blink, vistoAte: v.quando } });
    if (SO_PESSOAS && ia && !ia.pessoa) continue; // a IA viu que não tem gente: guarda o vídeo e não avisa
    const titulo = `📷 *Movimento: ${v.camera}* · ${hora(v.quando)}`;
    const extra = ia ? `\n${ia.pessoa ? '🧍' : '🐾'} ${ia.descricao}` : '';
    const onde = arquivo ? `\n💾 Vídeo salvo no PC: ${path.relative(path.join(__dirname, '..', '..'), arquivo)}` : '\n⚠️ Não consegui copiar o vídeo.';
    await avisar(jpg ? { image: jpg, caption: titulo + extra + onde } : { text: titulo + extra + onde });
  }
  return { novos: novos.length, algumAtivo };
}

/** Liga a vigia. Não faz nada se a Blink não estiver configurada ou CAMERA_VIGIA_MIN=0. */
function iniciar(avisar) {
  if (!MIN || !blink.configurado()) return null;
  let rodando = false;
  let avisouSemPenDrive = false;
  const vez = async () => {
    if (rodando) return;
    rodando = true;
    try {
      const r = await rodada(avisar);
      if (!r.algumAtivo && !avisouSemPenDrive) {
        avisouSemPenDrive = true;
        console.log('📷 Vigia da Blink: sem Sync Module 2 com pen drive, então não há vídeos para guardar (o !cam foto funciona normal). Vou conferir só 1 vez por hora. Para desligar de vez: CAMERA_VIGIA_MIN=0 no .env.');
      }
    } catch (err) {
      console.error('Vigia da Blink:', err.message);
    } finally {
      rodando = false;
    }
  };
  // Sem Sync Module 2 com pen drive, não adianta perguntar à Blink a cada poucos minutos:
  // depois do primeiro aviso, confere só 1 vez por hora (para notar quando ele for instalado).
  let ultima = 0;
  const tique = () => {
    const intervalo = avisouSemPenDrive ? Math.max(MIN, 60) : MIN;
    if (Date.now() - ultima < intervalo * 60000 - 1000) return;
    ultima = Date.now();
    vez();
  };
  setTimeout(tique, 20000);
  return setInterval(tique, MIN * 60000);
}

module.exports = { iniciar, rodada, fotoDoVideo, nomeArquivo };
