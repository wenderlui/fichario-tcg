const test = require('node:test');
const assert = require('node:assert');
const n = require('../src/noticias');

const rss = (itens) => `<rss><channel><title>x</title>${itens.map(([t, s = '']) => `<item><title><![CDATA[${t}]]></title><atom:subtitle>${s}</atom:subtitle></item>`).join('')}</channel></rss>`;
const resp = (corpo, ok = true) => ({ ok, status: ok ? 200 : 500, text: async () => corpo, json: async () => corpo });

function fetcherFalso({ ollama = 'ok', google = 'ok', local = 'tem' } = {}) {
  return async (url, opts = {}) => {
    if (url.includes('/api/chat')) {
      if (ollama === 'off') throw new Error('ECONNREFUSED');
      const pedido = JSON.parse(opts.body).messages[1].content.split('\n');
      return resp({ message: { content: `<think></think>${pedido.map((l, i) => `${i + 1}. PT ${l.replace(/^\d+\.\s*/, '')}`).join('\n')}` } });
    }
    if (url.includes('translate.googleapis.com')) {
      if (google === 'off') throw new Error('offline');
      const q = decodeURIComponent(url.split('q=')[1]);
      return resp([[[`G ${q}`, q]]]);
    }
    if (url.includes('ceid=US:en')) return resp(rss([['Snow storm hits Boston - Boston Globe'], ['Red Sox sign pitcher - NBC Boston'], ['MBTA delays'], ['Quarta']]));
    if (url.includes('ribeirao-preto-franca')) {
      return resp(rss(local === 'tem'
        ? [['Acidente em Ribeirão Preto'], ['Feira em Bebedouro reúne produtores', ''], ['Chuva alaga ruas', 'Temporal atingiu Monte Azul Paulista (SP).']]
        : [['Acidente em Ribeirão Preto'], ['Show em Franca'], ['Vacina em Sertãozinho'], ['Outra']]));
    }
    if (url.includes('Bebedouro')) {
      return resp(rss(local === 'tem'
        ? [['Gasolina em Bebedouro (SP) ficou mais cara ou mais barata nesta semana? - UOL'], ['Previsão do tempo hoje para Bebedouro (SP) - G1'], ['Feira em Bebedouro reúne produtores - G1'], ['Bebedouro inaugura escola - Jornal Local']]
        : [['Previsão do tempo hoje para Bebedouro (SP) - G1']]));
    }
    return resp(rss([['Notícia BR 1'], ['Notícia BR 2']]));
  };
}

test('notícias em inglês: traduz pelo Ollama e marca (traduzido do inglês), sem traduzir o nome do jornal', async () => {
  const t = await n.noticias({ fetcher: fetcherFalso() });
  assert.match(t, /\*🏙️ Boston e região\* _\(traduzido do inglês\)_\n• PT Snow storm hits Boston - Boston Globe/);
  assert.doesNotMatch(t, /PT .*Boston Globe - /);
});

test('sem Ollama, usa o tradutor do Google; sem nenhum, avisa que está em inglês', async () => {
  let t = await n.noticias({ fetcher: fetcherFalso({ ollama: 'off' }) });
  assert.match(t, /_\(traduzido do inglês\)_\n• G Snow storm hits Boston - Boston Globe/);
  t = await n.noticias({ fetcher: fetcherFalso({ ollama: 'off', google: 'off' }) });
  assert.match(t, /_\(em inglês, não consegui traduzir agora\)_\n• Snow storm hits Boston/);
});

test('Bebedouro e região: filtra as cidades, junta as fontes, tira repetidas e notícias automáticas', async () => {
  const t = await n.noticias({ fetcher: fetcherFalso() });
  const bloco = t.split('\n\n').find((b) => b.startsWith('*📍 Bebedouro e região*'));
  assert.ok(bloco, t);
  assert.match(bloco, /Feira em Bebedouro reúne produtores/);
  assert.match(bloco, /Chuva alaga ruas/); // cidade no subtítulo (Monte Azul Paulista)
  assert.match(bloco, /Bebedouro inaugura escola/);
  assert.doesNotMatch(bloco, /Ribeirão Preto|Gasolina|Previsão/);
  assert.strictEqual((bloco.match(/Feira em Bebedouro/g) || []).length, 1);
  assert.strictEqual((t.match(/📍 Bebedouro e região/g) || []).length, 1);
});

test('sem nada de Bebedouro, mostra os destaques da região (EPTV)', async () => {
  const t = await n.noticias({ fetcher: fetcherFalso({ local: 'nada' }) });
  assert.match(t, /Nada de Bebedouro e vizinhas hoje\. Destaques da região \(EPTV\):_\n• Acidente em Ribeirão Preto/);
});

test('cidade é palavra inteira e sem acento', () => {
  assert.ok(n.daRegiao({ titulo: 'Festa em OLIMPIA', texto: '' }));
  assert.ok(n.daRegiao({ titulo: 'x', texto: 'em Taiúva (SP)' }));
  assert.ok(!n.daRegiao({ titulo: 'Colinas do Tocantins', texto: '' }));
});

test('ALERTA_NOTICIAS aceita o tipo (en/local) no 3º campo', () => {
  const antes = process.env.ALERTA_NOTICIAS;
  process.env.ALERTA_NOTICIAS = 'A|http://a;B|http://b|en';
  assert.deepStrictEqual(n.feeds(), [['A', 'http://a'], ['B', 'http://b', 'en']]);
  if (antes === undefined) delete process.env.ALERTA_NOTICIAS; else process.env.ALERTA_NOTICIAS = antes;
});
