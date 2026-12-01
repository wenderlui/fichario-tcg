// Testa o bot sem WhatsApp:
//   npm run teste -- "!carta pikachu 25"            (comando)
//   npm run teste -- "quanto vale um charizard ex?" (conversa: com o Claude se houver chave no .env; senão, modo grátis)
require('dotenv').config();
const { handleCommand } = require('./commands');
const { conversar } = require('./conversa');

const text = process.argv.slice(2).join(' ') || '!carta charizard ex 199';
const run = text.startsWith('!')
  ? handleCommand(text, async (content) => {
      if (content.image) console.log(`[imagem] ${content.image.url}`);
      console.log(content.caption || content.text);
    })
  : conversar({ chat: 'teste', pessoa: 'teste', nome: 'Teste', texto: text }).then((r) => {
      if (!r.comando) return console.log(r.texto);
      console.log(`[modo grátis: entendi como ${r.comando}]`);
      return handleCommand(r.comando, async (c) => console.log(c.caption || c.text));
    });
run.catch((err) => {
  console.error(err);
  process.exit(1);
});
