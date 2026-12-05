// Onde ficam as chaves das coisas da casa (ponte Hue, TV, Blink). É um arquivo só seu, no PC:
// bot/casa.json (fora do GitHub, como a pasta auth). Os números de quem pode usar ficam no .env.
const fs = require('fs');
const path = require('path');

const ARQUIVO = process.env.CASA_ARQUIVO || path.join(__dirname, '..', '..', 'casa.json');

function ler() {
  try {
    return JSON.parse(fs.readFileSync(ARQUIVO, 'utf8'));
  } catch {
    return {};
  }
}

/** Junta `parte` em casa.json (ex.: salvar({ hue: {...} })). */
function salvar(parte) {
  const atual = ler();
  const novo = { ...atual, ...parte };
  fs.writeFileSync(ARQUIVO, JSON.stringify(novo, null, 2));
  return novo;
}

module.exports = { ARQUIVO, ler, salvar };
