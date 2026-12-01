const test = require('node:test');
const assert = require('node:assert');
const { entender } = require('../src/conversaLivre');

test('modo grátis entende as perguntas mais comuns', () => {
  const casos = {
    'quanto vale um charizard ex 199?': '!carta charizard ex 199',
    'Quanto custa o Pikachu 25/102': '!carta pikachu 25/102',
    'qual o preço do umbreon vmax?': '!carta umbreon vmax',
    'valor da mew ex': '!carta mew ex',
    'alguém tem pikachu pra trocar?': '!quemtem pikachu',
    'Alguem aí tem um Charizard?': '!quemtem charizard',
    'quem tem mewtwo': '!quemtem mewtwo',
    'quais as cartas da ana?': '!troca ana',
    'trocas do @wender': '!troca wender',
    'o que o joao tem?': '!troca joao',
    'quem está cadastrado?': '!galera',
    'manda o link do site': '!site',
    'oi': '!ajuda',
    'bom dia, como funciona?': '!ajuda',
    'deixa o app azul': '!personalizar',
    'como eu personalizo o fichário?': '!personalizar',
    'muda a cor do app pra vermelho': '!personalizar',
    'quero o fichário 4x4': '!personalizar',
    'coloca modo escuro': '!personalizar',
  };
  for (const [pergunta, comando] of Object.entries(casos)) assert.strictEqual(entender(pergunta), comando, pergunta);
});

test('modo grátis não inventa quando não entende', () => {
  assert.strictEqual(entender('vamos jogar sábado?'), null);
  assert.strictEqual(entender(''), null);
  assert.strictEqual(entender('quanto vale?'), null);
});
