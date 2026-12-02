// TCGdex falsa para os testes no navegador, com as respostas salvas em test/fixtures (sem internet).
const fs = require('fs');
const path = require('path');

const FIX = path.resolve(__dirname, '..', 'test', 'fixtures');
const fixture = (nome) => fs.readFileSync(path.join(FIX, nome), 'utf8');

/** TCGdex falsa com respostas salvas (as mesmas dos testes de regras): o teste não depende da internet. */
async function tcgdexFalsa(page) {
  await page.route('https://api.tcgdex.net/**', (route) => {
    const u = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body });
    if (u.pathname.endsWith('/cards') && u.searchParams.get('name')?.toLowerCase().startsWith('charizard')) return json(fixture('search-charizard-ex.json'));
    if (u.pathname.endsWith('/cards/sv03.5-199')) return json(fixture('card-sv03.5-199.json'));
    if (u.pathname.endsWith('/sets/sv03.5')) return json(fixture('set-sv03.5.json'));
    if (u.pathname.endsWith('/sets')) return json(fixture('sets.json'));
    if (u.pathname.endsWith('/cards')) return json('[]');
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('https://assets.tcgdex.net/**', (route) => route.fulfill({ status: 404, body: '' }));
}

module.exports = { tcgdexFalsa };
