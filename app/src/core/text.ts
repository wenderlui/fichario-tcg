// Utilitários de texto e dinheiro, sem dependência de aparelho (testados com vitest).

/** Minúsculas e sem acentos, para comparar o que o usuário digita ("Água" == "agua"). */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Compara números de carta como gente: "2" < "10" < "TG01". */
export function numberLess(a: string, b: string): number {
  const na = /^\d+/.exec(a), nb = /^\d+/.exec(b);
  if (na && nb && Number(na[0]) !== Number(nb[0])) return Number(na[0]) - Number(nb[0]);
  if (na && !nb) return -1;
  if (!na && nb) return 1;
  return a.localeCompare(b, 'en', { numeric: true });
}

/** Mantém só letras, números e hífen (para códigos e números de carta). */
export function sanitizeCode(s: string, maxLength: number): string {
  return s.replace(/[^A-Za-z0-9-]/g, '').slice(0, maxLength);
}

/** 1234.5 -> "1.234,50" (independe do idioma do aparelho). */
function grouped(value: number): string {
  const cents = Math.round(Math.abs(value) * 100);
  const whole = Math.floor(cents / 100), frac = cents % 100;
  const digits = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (value < 0 && cents > 0 ? '-' : '') + digits + ',' + String(frac).padStart(2, '0');
}

export const money = {
  usd: (v: number) => 'US$ ' + grouped(v),
  brl: (v: number) => 'R$ ' + grouped(v),
  eur: (v: number) => '€ ' + grouped(v),
};
