// Testa os comandos sem WhatsApp: npm run teste -- "!carta pikachu 25"
require('dotenv').config();
const { handleCommand } = require('./commands');

const text = process.argv.slice(2).join(' ') || '!carta charizard ex 199';
handleCommand(text, async (content) => {
  if (content.image) console.log(`[imagem] ${content.image.url}`);
  console.log(content.caption || content.text);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
