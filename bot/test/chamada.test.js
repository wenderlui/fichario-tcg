const test = require('node:test');
const assert = require('node:assert');
const { calledBot, cleanQuestion, bare } = require('../src/chamada');

const sock = { user: { id: '19785550100:12@s.whatsapp.net', lid: '123456789012345:3@lid' } };
const texto = (text, contextInfo) => ({ extendedTextMessage: { text, contextInfo } });

test('reconhece o bot pelo número e pelo id novo (lid)', () => {
  assert.strictEqual(bare('19785550100:12@s.whatsapp.net'), '19785550100');
  assert.ok(calledBot(sock, texto('@19785550100 quanto vale?', { mentionedJid: ['19785550100@s.whatsapp.net'] }), '@19785550100 quanto vale?'));
  assert.ok(calledBot(sock, texto('@123456789012345 oi', { mentionedJid: ['123456789012345@lid'] }), '@123456789012345 oi'));
});

test('responder uma mensagem do bot também chama o bot', () => {
  assert.ok(calledBot(sock, texto('e o reverse?', { quotedMessage: { conversation: 'x' }, participant: '19785550100@s.whatsapp.net' }), 'e o reverse?'));
  assert.ok(!calledBot(sock, texto('e o reverse?', { quotedMessage: { conversation: 'x' }, participant: '5511999990000@s.whatsapp.net' }), 'e o reverse?'));
});

test('palavra "bot" ou "fichário" no começo chama; conversa da galera não', () => {
  assert.ok(calledBot(sock, texto('Bot, alguém tem pikachu?'), 'Bot, alguém tem pikachu?'));
  assert.ok(calledBot(sock, texto('fichário quanto vale o charizard'), 'fichário quanto vale o charizard'));
  assert.ok(!calledBot(sock, texto('vou botar a carta na pasta'), 'vou botar a carta na pasta'));
  assert.ok(!calledBot(sock, texto('alguém vai no torneio?'), 'alguém vai no torneio?'));
  assert.ok(!calledBot(sock, texto('marquei a Ana', { mentionedJid: ['5511999990000@s.whatsapp.net'] }), 'marquei a Ana'));
});

test('limpa a pergunta', () => {
  assert.strictEqual(cleanQuestion(sock, '@19785550100 quanto vale um charizard?'), 'quanto vale um charizard?');
  assert.strictEqual(cleanQuestion(sock, 'Bot, alguém tem pikachu?'), 'alguém tem pikachu?');
  assert.strictEqual(cleanQuestion(sock, '@19785550100'), '');
});
