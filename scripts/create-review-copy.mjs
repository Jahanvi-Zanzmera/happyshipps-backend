/**
 * Creates the copy of this project that the client reviews, in a sibling folder with its own git history.
 *
 *   npm run review-copy              create the copy
 *   npm run review-copy -- --force   replace a copy that this script made earlier
 *
 * Only the files listed below are copied. Every function in `src/domain` is replaced with a typed stub, and
 * `src/domain/<area>/internal` is left out. The copy is then checked for leaks, built, linted and tested.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(import.meta.dirname, '..');
const TARGET = `${ROOT}-client-review`;
const MARKER = 'REVIEW_NOTES.md';
const DOMAIN = 'src/domain';
const MAX_TYPE_LENGTH = 75;

/** Anything that is not listed stays private. */
const INCLUDED = [
  '.env.example',
  '.github/workflows/ci.yml',
  '.gitignore',
  'AGENTS.md',
  'CLAUDE.md',
  'Procfile',
  'README.md',
  'api',
  'buildspec.yml',
  'docs/ARCHITECTURE.md',
  'eslint.config.mjs',
  'package-lock.json',
  'package.json',
  'public',
  'serverless.yml',
  'src',
  'tests/helpers',
  'tests/integration',
  'tests/unit',
  'tsconfig.build.json',
  'tsconfig.json',
  'vercel.json',
  'vitest.config.mts',
];

/** Text that must not appear in the copy: values and names that only the withheld code contains. */
const FORBIDDEN = [
  /private:(start|end)/,
  /docs\/private|AUDIT_REPORT|review-copy/,
  /domain\/\w+\/internal\/\w/,
  /\b(DIMENSIONAL_FACTOR|LABEL_PARCEL|DEFAULT_ORDER_PRICE|COUNTRY_RATES|DECLARED_VALUE|DUE_DAY)\b/,
  /\b(WAREHOUSE_ADDRESS|RETURN_ADDRESS|SHIPPO_CARRIER_ACCOUNT|SHIPPO_SERVICE_LEVEL|usps_first)\b/,
  /\b(dimensionalWeight\w*|billableWeightGrams|addUpCharges|billStatus|findSelectedRate|findCatalogueRates)\b/,
  /218 W 37th|1016 Lenox|551-758-8178|274cad69c2284c528784c008b33fc1ab/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[0-9A-Z]{16}|mongodb\+srv:\/\/[^\s<]*@/,
];

const REVIEW_NOTES = `# About this review copy

This is a copy of the project for code review. The code that implements product-specific rules is withheld:

- Every function in \`src/domain\` keeps its real signature and types. Its body is replaced with the comment
  \`Implementation withheld: proprietary business logic.\` and an error.
- An endpoint that needs such a function answers with status 501 and "… is not included in the review copy".
- Tests of the withheld code are left out. All other tests are included and pass.

Everything else is the project's real code: routing, access control, validation, error handling, standard features,
integrations, models, configuration and tests.

Run \`npm ci\` and \`npm run check\` to lint, type check, test and build it. The README explains the requirements.
`;

const WITHHELD_MODULE = `import { AppError } from '../utils/appError';

/** Thrown by every function whose implementation is not part of this copy. */
export const notIncluded = (name: string): AppError =>
  new AppError(501, \`\${name} is not included in the review copy\`);
`;

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const run = (command, args, cwd = TARGET) => execFileSync(command, args, { cwd, stdio: 'inherit' });

const listFiles = (folder) =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) return ['.git', 'node_modules', 'dist'].includes(entry.name) ? [] : listFiles(file);
    return [file];
  });

const typeText = (node, source, name) => {
  if (!node) fail(`${source.fileName}: ${name} needs an explicit type, so that its stub can keep it.`);
  return node.getText(source);
};

/** `(input: PaymentInput) => Promise<PaymentResult>`; a destructured parameter becomes `input`. */
const functionType = (fn, source, name) => {
  const parameters = fn.parameters.map((parameter) => {
    const label = ts.isIdentifier(parameter.name) ? parameter.name.text : 'input';
    const optional = parameter.questionToken || parameter.initializer ? '?' : '';
    return `${label}${optional}: ${typeText(parameter.type, source, name)}`;
  });
  const result = typeText(fn.type, source, name);
  const oneLine = `(${parameters.join(', ')}) => ${result}`;
  return oneLine.length <= MAX_TYPE_LENGTH ? oneLine : `(\n  ${parameters.join(',\n  ')},\n) => ${result}`;
};

const createStub = (statement, source) => {
  const declarations = statement.declarationList.declarations;
  const [{ name, initializer }] = declarations;
  if (declarations.length !== 1 || !initializer || !ts.isArrowFunction(initializer)) {
    fail(`${source.fileName}: only functions may be exported here. Move ${name.getText(source)} to internal/ or types.`);
  }
  const functionName = name.getText(source);
  return [
    `export const ${functionName}: ${functionType(initializer, source, functionName)} = () => {`,
    '  // Implementation withheld: proprietary business logic.',
    `  throw notIncluded('${functionName}');`,
    '};',
  ].join('\n');
};

const isExported = (statement) => statement.modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword) ?? false;

/** Keeps the imports whose names still occur in the stubs, as type imports. */
const keepUsedImports = (imports, source, code) =>
  imports.flatMap((statement) => {
    const names = statement.importClause?.namedBindings?.elements?.map((element) => element.getText(source)) ?? [];
    const used = names
      .map((name) => name.replace(/^type /, ''))
      .filter((name) => new RegExp(`\\b${name.split(' as ').pop()}\\b`).test(code));
    return used.length > 0 ? [`import type { ${used.join(', ')} } from ${statement.moduleSpecifier.getText(source)};`] : [];
  });

const stubModule = (file) => {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const imports = source.statements.filter(ts.isImportDeclaration);
  const stubs = source.statements.filter(isExported).map((statement) => {
    if (!ts.isVariableStatement(statement)) fail(`${file}: move exported types to the *.types.ts file.`);
    return createStub(statement, source);
  });
  const code = stubs.join('\n\n');
  const header = [...keepUsedImports(imports, source, code), "import { notIncluded } from '../withheld';"];
  return `${header.join('\n')}\n\n${code}\n`;
};

const withholdDomain = () => {
  const domain = path.join(TARGET, DOMAIN);
  for (const area of readdirSync(domain)) rmSync(path.join(domain, area, 'internal'), { recursive: true, force: true });
  for (const file of listFiles(domain)) if (!file.endsWith('.types.ts')) writeFileSync(file, stubModule(file));
  writeFileSync(path.join(domain, 'withheld.ts'), WITHHELD_MODULE);
};

const stripPrivateSections = () => {
  for (const file of listFiles(TARGET).filter((name) => name.endsWith('.md'))) {
    const text = readFileSync(file, 'utf8').replace(/\n?<!-- private:start -->[\s\S]*?<!-- private:end -->\n?/g, '');
    writeFileSync(file, text);
  }
  const packageFile = path.join(TARGET, 'package.json');
  const manifest = JSON.parse(readFileSync(packageFile, 'utf8'));
  delete manifest.scripts['review-copy'];
  writeFileSync(packageFile, `${JSON.stringify(manifest, null, 2)}\n`);
};

const checkForLeaks = () => {
  const leaks = listFiles(TARGET).flatMap((file) => {
    const name = path.relative(TARGET, file);
    if (/(^|\/)\.env(\.(?!example)|$)|\.(xlsx?|csv|map|pem|key)$/.test(name)) return [`${name}: file type is private`];
    const text = readFileSync(file, 'latin1');
    return FORBIDDEN.filter((pattern) => pattern.test(text)).map((pattern) => `${name}: ${pattern}`);
  });
  if (leaks.length > 0) fail(`Not safe to hand over:\n${leaks.join('\n')}`);
};

const createCopy = () => {
  if (existsSync(TARGET)) {
    if (!process.argv.includes('--force')) fail(`${TARGET} exists. Pass --force to replace it.`);
    if (!existsSync(path.join(TARGET, MARKER))) fail(`${TARGET} was not made by this script and is left alone.`);
    rmSync(TARGET, { recursive: true });
  }
  mkdirSync(TARGET);
  for (const name of INCLUDED) {
    const source = path.join(ROOT, name);
    cpSync(source, path.join(TARGET, name), { recursive: statSync(source).isDirectory() });
  }
  withholdDomain();
  stripPrivateSections();
  writeFileSync(path.join(TARGET, MARKER), REVIEW_NOTES);
};

createCopy();
checkForLeaks();
run('npm', ['ci', '--no-audit', '--no-fund']);
run('npm', ['run', 'check']);
rmSync(path.join(TARGET, 'node_modules'), { recursive: true });
rmSync(path.join(TARGET, 'dist'), { recursive: true });
run('git', ['init', '--quiet', '--initial-branch=main']);
run('git', ['add', '--all']);
run('git', ['commit', '--quiet', '--message', 'HappyShipps backend: code review copy']);
console.log(`Review copy ready: ${TARGET}`);
