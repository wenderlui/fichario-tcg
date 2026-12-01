// Testa o bot sem WhatsApp:
//   npm run teste -- "!carta pikachu 25"            (comando)
//   npm run teste -- "quanto vale um charizard ex?" (conversa, precisa de ANTHROPIC_API_KEY no .env)
require('dotenv').config();
const { handleCommand } = require('./commands');
const { conversar } = require('./conversa');

const text = process.argv.slice(2).join(' ') || '!carta charizard ex 199';
const run = text.startsWith('!')
  ? handleCommand(text, async (content) => {
      if (content.image) console.log(`[imagem] ${content.image.url}`);
      console.log(content.caption || content.text);
    })
  : conversar({ chat: 'teste', pessoa: 'teste', nome: 'Teste', texto: text }).then(console.log);
run.catch((err) => {
  console.error(err);
  process.exit(1);
});
