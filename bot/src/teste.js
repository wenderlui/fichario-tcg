// Testa o bot sem WhatsApp:
//   npm run teste -- "!carta pikachu 25"            (comando)
//   npm run teste -- "quanto vale um charizard ex?" (conversa: com o Claude se houver chave no .env; senão, modo grátis)
//   npm run teste -- --voz "!lorcana elsa 207"      (também grava a resposta falada em teste-voz.ogg)
//   npm run teste -- --ouvir audio.ogg              (transcreve um áudio, para testar a GROQ_API_KEY)
require('dotenv').config();
const fs = require('fs');
const voz = require('./voz');
const { handleCommand } = require('./commands');
const { conversar } = require('./conversa');

const args = process.argv.slice(2);
const comVoz = args[0] === '--voz';
if (comVoz) args.shift();
const escrito = [];
const mostrar = async (content) => {
  if (content.image) console.log(`[imagem] ${content.image.url}`);
  escrito.push(content.caption || content.text);
  console.log(content.caption || content.text);
};
async function principal() {
  if (args[0] === '--ouvir') {
    console.log('Ouvi:', await voz.transcrever(fs.readFileSync(args[1]), 'audio/ogg'));
    return;
  }
  const text = args.join(' ') || '!carta charizard ex 199';
  if (text.startsWith('!')) await handleCommand(text, mostrar);
  else {
    const r = await conversar({ chat: 'teste', pessoa: 'teste', nome: 'Teste', texto: text });
    if (!r.comando) await mostrar({ text: r.texto });
    else {
      console.log(`[modo grátis: entendi como ${r.comando}]`);
      await handleCommand(r.comando, mostrar);
    }
  }
  if (comVoz) {
    console.log('\n[voz vai ler]:', voz.paraFala(escrito.join('\n')));
    const audio = await voz.respostaEmAudio(escrito.join('\n'));
    if (!audio) return console.log('[voz falhou: veja o erro acima]');
    const arquivo = audio.ptt ? 'teste-voz.ogg' : 'teste-voz.mp3';
    fs.writeFileSync(arquivo, audio.audio);
    console.log(`[voz salva em ${arquivo}: dê dois cliques para ouvir]`);
  }
}
const run = principal();
run.catch((err) => {
  console.error(err);
  process.exit(1);
});
