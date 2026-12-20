const test = require('node:test');
const assert = require('node:assert');
const r = require('../src/recados');
const seg = require('../src/seguranca');

const env = { CONTATOS: 'mãe=5511999998888; pai=+55 11 97777-6666; curto=123' };
const de = (id, extra = {}) => ({ key: { remoteJid: id, ...extra } });

test('contatos: lê a lista e ignora número curto; vazio desliga', () => {
  assert.deepStrictEqual(r.contatos(env), [{ nome: 'mãe', numero: '5511999998888' }, { nome: 'pai', numero: '5511977776666' }]);
  assert.deepStrictEqual(r.contatos({}), []);
  assert.strictEqual(r.entender('manda pra mãe: oi', {}), null);
});

test('frases de recado', () => {
  const t = (f) => { const x = r.entender(f, env); return x && [x.contato.nome, x.texto]; };
  assert.deepStrictEqual(t('manda mensagem pra minha mãe: Já cheguei, tá?'), ['mãe', 'Já cheguei, tá?']);
  assert.deepStrictEqual(t('Avisa a mae que vou atrasar'), ['mãe', 'vou atrasar']);
  assert.deepStrictEqual(t('fala pra mãe que a São João é 😀 hoje'), ['mãe', 'a São João é 😀 hoje']);
  assert.deepStrictEqual(t('!recado pai Feliz aniversário!'), ['pai', 'Feliz aniversário!']);
  assert.deepStrictEqual(t('manda pra mãe'), ['mãe', '']);
  for (const f of ['manda foto da sala', 'fala o status do carro', 'minha mãe manda oi', 'manda pra maestro: oi', 'sim']) assert.strictEqual(t(f), null, f);
});

test('só manda com o "sim" da mesma pessoa, uma vez e em até 2 minutos', () => {
  const pedido = r.entender('manda pra mãe: oi', env);
  assert.match(r.preparar('a', pedido, 1000), /final 8888[\s\S]*“oi”[\s\S]*\*sim\*/);
  assert.strictEqual(r.responder('b', 'sim', 2000), null);
  assert.strictEqual(r.responder('a', 'liga a tv', 2000), null);
  assert.strictEqual(r.responder('a', 'Sim!', 2000).mandar.texto, 'oi');
  assert.strictEqual(r.responder('a', 'sim', 2000), null);
  r.preparar('a', pedido, 1000);
  assert.strictEqual(r.responder('a', 'sim', 1000 + 121000), null, 'venceu');
  r.preparar('a', pedido, 1000);
  assert.deepStrictEqual(r.responder('a', 'não', 2000), { cancelado: true });
});

test('reconhece o contato só no privado', () => {
  assert.strictEqual(r.contatoDe(de('5511999998888@s.whatsapp.net'), env).nome, 'mãe');
  assert.strictEqual(r.contatoDe(de('551199998888@s.whatsapp.net'), env).nome, 'mãe', 'sem o 9');
  assert.strictEqual(r.contatoDe(de('999@lid', { senderPn: '5511999998888@s.whatsapp.net' }), env).nome, 'mãe');
  assert.strictEqual(r.contatoDe(de('1@g.us', { participant: '5511999998888@s.whatsapp.net' }), env), null);
  assert.strictEqual(r.contatoDe(de('5511900000000@s.whatsapp.net'), env), null);
});

test('texto de fora perde links e formatação', () => {
  assert.strictEqual(seg.textoDeFora('*Oi* veja https://golpe.com/x e bit.ly/abc ou www.a.b'), 'Oi veja [link] e [link] ou [link]');
  assert.strictEqual(seg.textoDeFora('Troca por 2.50? Mr. Mime'), 'Troca por 2.50? Mr. Mime');
  assert.strictEqual(seg.textoDeFora('a'.repeat(300)).length, 201);
  assert.strictEqual(new seg.ServicoFora('banco', { message: '<html><b>Erro 526</b>' + 'x'.repeat(5000) }).message.length < 260, true);
});
