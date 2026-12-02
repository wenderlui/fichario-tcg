// Depois do build para o GitHub Pages (npm run build:pages):
// 1. O GitHub Pages não publica pastas chamadas "node_modules", e o Expo põe a fonte dos ícones em
//    assets/node_modules/... Sem isso, os ícones do app somem (a fonte dá 404). Renomeia para assets/nm.
// 2. Apaga os arquivos de assets que o código não usa (fontes de ícones de outras famílias).
const fs = require('fs');
const path = require('path');

const out = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'docs', 'app'));
const de = path.join(out, 'assets', 'node_modules');
const para = path.join(out, 'assets', 'nm');

const arquivos = (dir) => fs.existsSync(dir)
  ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? arquivos(path.join(dir, e.name)) : [path.join(dir, e.name)]))
  : [];

if (fs.existsSync(de)) {
  fs.rmSync(para, { recursive: true, force: true });
  fs.renameSync(de, para);
}
const codigo = arquivos(out).filter((f) => /\.(js|html|json|css)$/.test(f));
let trocas = 0;
for (const f of codigo) {
  const s = fs.readFileSync(f, 'utf8');
  if (!s.includes('assets/node_modules/')) continue;
  fs.writeFileSync(f, s.split('assets/node_modules/').join('assets/nm/'));
  trocas++;
}
const tudo = codigo.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
let apagados = 0;
for (const f of arquivos(path.join(out, 'assets'))) {
  const rel = path.relative(out, f).split(path.sep).join('/');
  if (!tudo.includes(rel)) { fs.rmSync(f); apagados++; }
}
console.log(`ajustar-pages: ${trocas} arquivo(s) com caminho corrigido, ${apagados} asset(s) sem uso apagados`);
if (tudo.includes('assets/node_modules/')) { console.error('ainda há referência a assets/node_modules'); process.exit(1); }
