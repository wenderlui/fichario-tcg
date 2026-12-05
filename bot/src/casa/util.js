// Pedaços que todos os aparelhos usam.
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Acha pelo nome, sem ligar para acento e maiúscula: exato, depois começa com, depois contém. */
function acharPorNome(lista, nome, campo = 'name') {
  const n = semAcento(nome);
  if (!n) return null;
  return (
    lista.find((x) => semAcento(x[campo]) === n) ||
    lista.find((x) => semAcento(x[campo]).startsWith(n)) ||
    lista.find((x) => semAcento(x[campo]).includes(n)) ||
    lista.find((x) => n.includes(semAcento(x[campo]))) ||
    null
  );
}

/** fetch com tempo-limite e erro claro. */
async function buscar(url, opcoes = {}, ms = 8000) {
  const res = await fetch(url, { ...opcoes, signal: AbortSignal.timeout(ms) });
  return res;
}

class CasaErro extends Error {}

module.exports = { semAcento, acharPorNome, buscar, CasaErro };
