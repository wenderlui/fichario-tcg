// Cartas graduadas (PSA, CGC, BGS, SGC, TAG, ACE). Separa a graduação do nome da carta
// ("charizard ex 199 pristine 10") e dá um código único a cada nota ("cgc10pristine").
// A mesma lógica está em bot/src/graduacao.js e app/src/core/grades.ts: ao mudar uma, mude as outras.

const EMPRESAS: Record<string, string> = { psa: 'PSA', cgc: 'CGC', bgs: 'BGS', sgc: 'SGC', tag: 'TAG', ace: 'ACE' };

/** Código da nota: "psa10", "cgc95" (9.5), "cgc10pristine", "bgs10black"... ou null. */
export function codigoNota({ empresa, nota, rotulo }: { empresa?: string | null; nota?: string | number | null; rotulo?: string | null }): string | null {
  const r = String(rotulo || '').toLowerCase();
  const selo = /black/.test(r) ? 'black' : /pristine/.test(r) ? 'pristine' : /perfect/.test(r) ? 'perfect' : '';
  let e = String(empresa || '').toLowerCase().trim();
  if (e === 'beckett') e = 'bgs';
  // Sem empresa escrita: "pristine 10" é a nota máxima da CGC, "black label" é da BGS; o resto, PSA.
  if (!e) e = selo === 'black' ? 'bgs' : selo ? 'cgc' : 'psa';
  if (!EMPRESAS[e]) return null;
  const n = Number(String(nota == null || nota === '' ? (selo ? 10 : '') : nota).replace(',', '.').match(/\d+(\.\d+)?/)?.[0]);
  if (!(n >= 1 && n <= 10) || (n * 2) % 1 !== 0) return null;
  const base = e + (n % 1 ? `${Math.floor(n)}5` : n);
  if (n !== 10 || !selo) return base;
  if (e === 'bgs') return selo === 'black' ? 'bgs10black' : base; // na BGS, o 10 comum já é o Pristine
  if (e === 'cgc') return selo === 'black' ? base : base + selo;
  return selo === 'pristine' && (e === 'tag' || e === 'sgc') ? base + selo : base;
}

/** "cgc10pristine" → "CGC Pristine 10"; "cgc95" → "CGC 9.5". */
export function nomeNota(codigo: string | null | undefined): string {
  const m = /^(psa|cgc|bgs|sgc|tag|ace)(10|[1-9]5?)(pristine|perfect|black)?$/.exec(codigo || '');
  if (!m) return '';
  const e = EMPRESAS[m[1]];
  if (m[3] === 'black') return `${e} 10 Black Label`;
  if (m[3]) return `${e} ${m[3] === 'pristine' ? 'Pristine' : 'Perfect'} 10`;
  return `${e} ${m[2].length === 2 && m[2] !== '10' ? `${m[2][0]}.5` : m[2]}`;
}

const SELO = '(?:pristine|perfect|black\\s*label|gem[\\s-]*(?:mint|mt)|mint)';
const NOTA = '(?:10|[1-9](?:[.,]5)?)(?![\\d/]|[.,]\\d)';
const COM_EMPRESA = new RegExp(`(?<![A-Za-zÀ-ÿ\\d])(psa|cgc|bgs|beckett|sgc|tag|ace)[\\s-]*(${SELO})?[\\s-]*(${NOTA})(?:[\\s-]*(${SELO})(?![A-Za-zÀ-ÿ]))?`, 'i');
const SELO_E_NOTA = new RegExp(`(?<![A-Za-zÀ-ÿ])(${SELO})[\\s-]*(${NOTA})`, 'i');
const NOTA_E_SELO = new RegExp(`(?<![A-Za-zÀ-ÿ\\d/.])(10)[\\s-]*(${SELO})(?![A-Za-zÀ-ÿ])`, 'i');
const SELO_SO = /(?<![A-Za-zÀ-ÿ])(pristine|black\s*label|gem[\s-]*(?:mint|mt))(?![A-Za-zÀ-ÿ])/i;
const PALAVRA_NOTA = new RegExp(`(?<![A-Za-zÀ-ÿ])(?:nota|grade|grau)[\\s-]*(${NOTA})`, 'i');
const EMPRESA_SO = /(?<![A-Za-zÀ-ÿ])(psa|cgc|bgs|beckett|sgc)(?![A-Za-zÀ-ÿ])/i;
const ENFEITE = /(?<![A-Za-zÀ-ÿ])(?:graded|graduad[ao]s?|gradua[cç][aã]o|slab)(?![A-Za-zÀ-ÿ])/gi;

/**
 * Tira a graduação do texto da busca: "charizard ex 199 pristine 10" → { texto: "charizard ex 199", nota: "cgc10pristine" }.
 * Sem isso o "10" era lido como número da carta e a busca não achava nada.
 */
export function separarNota(q: string): { texto: string; nota: string | null } {
  let t = String(q || '');
  let empresa: string | null = null, nota: string | null = null, rotulo: string | null = null;
  let m: RegExpExecArray | null;
  const tirar = (x: RegExpExecArray) => { t = t.slice(0, x.index) + ' ' + t.slice(x.index + x[0].length); };
  if ((m = COM_EMPRESA.exec(t))) { empresa = m[1]; nota = m[3]; rotulo = m[2] || m[4]; tirar(m); }
  if (!rotulo) {
    if (!nota && (m = SELO_E_NOTA.exec(t))) { rotulo = m[1]; nota = m[2]; tirar(m); }
    else if (!nota && (m = NOTA_E_SELO.exec(t))) { nota = m[1]; rotulo = m[2]; tirar(m); }
    else if ((m = SELO_SO.exec(t))) { rotulo = m[1]; tirar(m); }
  }
  if (!nota && (m = PALAVRA_NOTA.exec(t))) { nota = m[1]; tirar(m); }
  if ((m = EMPRESA_SO.exec(t))) { empresa = empresa || m[1]; tirar(m); }
  const temNota = nota || rotulo;
  if (temNota || empresa) t = t.replace(ENFEITE, ' ');
  const texto = t.replace(/\s+/g, ' ').trim();
  return { texto, nota: temNota ? codigoNota({ empresa, nota: nota || 10, rotulo }) : null };
}

/** Nomes que as fontes escrevem de outro jeito: "Tyranitar-GX" → "Tyranitar GX"; "Lucario LV.X" → "Lucario". */
export function outrosNomes(nome: string): string[] {
  const a = nome.replace(/-(?=(?:GX|EX|V|VMAX|VSTAR)\b)/gi, ' ').replace(/\s+/g, ' ').trim();
  const b = a.replace(/\s*\(.*?\)|\s+(?:lv\.?\s*x|lv\.?\s*\d+)$/gi, '').trim();
  return [...new Set([nome, a, b])].filter((n) => n.length >= 2);
}
