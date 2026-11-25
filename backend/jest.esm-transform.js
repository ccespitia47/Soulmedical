// Convierte a CommonJS los paquetes de node_modules que solo publican ESM
// (hoy @scure/base y @noble/hashes, dependencias de otplib). Node 26 los carga sin problema en
// la app; Jest no, así que solo hace falta para las pruebas.
const ts = require('typescript');

module.exports = {
  process(sourceText, sourcePath) {
    const { outputText } = ts.transpileModule(sourceText, {
      fileName: sourcePath,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        allowJs: true,
        esModuleInterop: true,
      },
    });
    return { code: outputText };
  },
};
