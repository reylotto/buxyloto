const fs = require('fs');
const path = require('path');
const JavaScriptObfuscator = require('javascript-obfuscator');

const distDir = path.join(__dirname, 'public');

if (fs.existsSync(distDir)) {
  fs.rmSync(distDir, { recursive: true, force: true });
}
fs.mkdirSync(distDir);

const itemsToCopy = ['index.html', 'landing.html', 'css', 'js', 'app_js', 'download', 'img'];

const obfuscatorOptions = {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  debugProtection: false,
  disableConsoleOutput: false,
  identifierNamesGenerator: 'hexadecimal',
  renameGlobals: false,
  selfDefending: false,
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 0.75
};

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
    const obfuscated = JavaScriptObfuscator.obfuscate(code, obfuscatorOptions).getObfuscatedCode();
    fs.writeFileSync(dest, obfuscated, 'utf8');
    console.log(`JS Protegido: ${path.relative(__dirname, dest)}`);
  } else {
    fs.copyFileSync(src, dest);
  }
}

for (const item of itemsToCopy) {
  copyAndObfuscate(path.join(__dirname, item), path.join(distDir, item));
}

console.log('¡Compilación y ofuscación completadas!');