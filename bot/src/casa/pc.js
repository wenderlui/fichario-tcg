// O próprio PC onde o bot roda (Windows): travar, desligar, reiniciar, volume, foto da tela.
// Nada para configurar. Os comandos são fixos: nada do que a pessoa escreve vira comando do Windows.
const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { semAcento, CasaErro } = require('./util');

const WINDOWS = process.platform === 'win32';

function rodar(arquivo, args, ms = 20000) {
  return new Promise((resolve, reject) => {
    execFile(arquivo, args, { timeout: ms, windowsHide: true }, (err, stdout) => (err ? reject(err) : resolve(String(stdout || ''))));
  });
}
const powershell = (script, ms) => rodar('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], ms);

/** Teclas de mídia do Windows: 173 mudo, 174 volume −, 175 volume +, 179 tocar/pausar. Cada toque = 2%. */
const teclaMidia = (codigo, n = 1) => powershell(`$w = New-Object -ComObject WScript.Shell; 1..${Number(n)} | % { $w.SendKeys([char]${Number(codigo)}) }`);

async function fotoDaTela() {
  const arquivo = path.join(os.tmpdir(), `fichario-tela-${Date.now()}.jpg`);
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms, System.Drawing',
    '$b = [System.Windows.Forms.SystemInformation]::VirtualScreen',
    '$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height',
    '$g = [System.Drawing.Graphics]::FromImage($bmp)',
    '$g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)',
    `$bmp.Save('${arquivo.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Jpeg)`,
  ].join('; ');
  await powershell(script, 30000);
  const img = fs.readFileSync(arquivo);
  fs.unlink(arquivo, () => {});
  return img;
}

function status() {
  const min = Math.round(os.uptime() / 60);
  const ligado = min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.floor(min / 1440)} dias`;
  const livre = Math.round((os.freemem() / os.totalmem()) * 100);
  return `🖥️ *PC ${os.hostname()}*\n• Ligado há ${ligado}\n• Memória livre: ${livre}%\n\nEx.: *!pc travar*, *!pc desligar*, *!pc reiniciar*, *!pc cancelar*, *!pc volume +10*, *!pc mudo*, *!pc pausa*, *!pc tela*`;
}

async function mandar(arg) {
  const t = semAcento(arg);
  if (!t || /^(status|estado|info)$/.test(t)) return status();
  if (!WINDOWS) throw new CasaErro('🖥️ Os comandos do PC só funcionam com o bot rodando no Windows.');

  if (/\b(trava|travar|bloqueia|bloquear|tranca|trancar)\b/.test(t)) {
    await rodar('rundll32.exe', ['user32.dll,LockWorkStation']);
    return '🖥️ 🔒 Travei o PC.';
  }
  if (/\b(cancela|cancelar|para|parar|nao)\b/.test(t)) {
    await rodar('shutdown.exe', ['/a']).catch(() => {});
    return '🖥️ Cancelei: o PC continua ligado.';
  }
  if (/\b(reinicia|reiniciar|reinicie|restart)\b/.test(t)) {
    await rodar('shutdown.exe', ['/r', '/t', '60', '/c', 'O bot do WhatsApp vai reiniciar o PC em 1 minuto.']);
    return '🖥️ O PC reinicia em *1 minuto*. Para cancelar: *!pc cancelar*\n(O bot volta sozinho se o iniciar-bot.bat abrir com o Windows.)';
  }
  if (/\b(desliga|desligar|desligue|off)\b/.test(t)) {
    await rodar('shutdown.exe', ['/s', '/t', '60', '/c', 'O bot do WhatsApp vai desligar o PC em 1 minuto.']);
    return '🖥️ O PC desliga em *1 minuto*. Para cancelar: *!pc cancelar*\n⚠️ Com o PC desligado, o bot também desliga.';
  }
  if (/\b(dormir|dorme|suspende|suspender|hiberna|hibernar)\b/.test(t)) {
    setTimeout(() => rodar('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0']).catch(() => {}), 3000); // dá tempo de responder
    return '🖥️ 😴 Vou pôr o PC para dormir. ⚠️ Dormindo, o bot não responde até alguém acordar o PC.';
  }
  if (/\b(mudo|muta|silencio)\b/.test(t)) { await teclaMidia(173); return '🖥️ 🔇 Mudo (mande de novo para voltar o som).'; }
  if (/\bvol|\bsom\b/.test(t) || /^[+-]\d*$/.test(t)) {
    const descer = /(-|menos|abaixa|baixa|diminui|desce)/.test(t);
    const pct = Math.min(100, Math.max(2, Number((t.match(/\d+/) || [])[0]) || 10));
    await teclaMidia(descer ? 174 : 175, Math.ceil(pct / 2));
    return `🖥️ Volume ${descer ? '−' : '+'}${pct}%.`;
  }
  if (/\b(pausa|pausar|pause|play|toca|tocar|continua)\b/.test(t)) { await teclaMidia(179); return '🖥️ ⏯️ Tocar/pausar.'; }
  if (/\b(tela|print|foto|screenshot)\b/.test(t)) {
    const img = await fotoDaTela();
    return { image: img, caption: '🖥️ Tela do PC agora' };
  }
  return '🖥️ Não entendi. ' + status().split('\n\n')[1];
}

module.exports = { mandar, WINDOWS };
