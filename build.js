const fs = require('fs');
const path = require('path');
const JavaScriptObfuscator = require('javascript-obfuscator');

const distDir = path.join(__dirname, 'dist');

if (fs.existsSync(distDir)) {
  fs.rmSync(distDir, { recursive: true, force: true });
}
fs.mkdirSync(distDir);

// Carpetas y archivos públicos a copiar (NO toca 'api' ni 'backup_viejo')
const itemsToCopy = ['index.html', 'landing.html', 'css', 'js', 'download'];

function copyAndObfuscate(src, dest) {
  if (!fs.existsSync(src)) return;
  const stats = fs.statSync(src);

  if (stats.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const file of fs.readdirSync(src)) {
      copyAndObfuscate(path.join(src, file), path.join(dest, file));
    }
  } else if (src.endsWith('.js')) {
    const code = fs.readFileSync(src, 'utf8');
    const obfuscated = JavaScriptObfuscator.obfuscate(code, {
      compact: true,
      controlFlowFlattening: true,
      controlFlowFlatteningThreshold: 0.4,
      disableConsoleOutput: true,
      identifierNamesGenerator: 'hexadecimal',
      stringArray: true,
      stringArrayEncoding: ['base64'],
      stringArrayThreshold: 0.75
    }).getObfuscatedCode();

    fs.writeFileSync(dest, obfuscated, 'utf8');
    console.log(`Protegido: ${path.relative(__dirname, dest)}`);
  } else {
    fs.copyFileSync(src, dest);
  }
}

for (const item of itemsToCopy) {
  copyAndObfuscate(path.join(__dirname, item), path.join(distDir, item));
}

console.log('¡Compilación y ofuscación de BuxyLoto completadas!');