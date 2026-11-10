// Static call-site inventory, not a runtime query counter or an SQL plan audit.
import ts from 'typescript';
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const files = execFileSync(
  'rg',
  [
    '--files',
    'apps',
    'packages',
    '-g',
    '*.ts',
    '-g',
    '*.tsx',
    '-g',
    '!*.test.ts',
    '-g',
    '!*.test.tsx',
    '-g',
    '!*.d.ts',
    '-g',
    '!dist/**',
  ],
  { encoding: 'utf8' },
)
  .trim()
  .split(/\r?\n/)
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.includes('/src/') && !file.includes('/__tests__/'));
const inventory = [];
for (const file of files.sort()) {
  const text = await readFile(file, 'utf8');
  const tree = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const sites = [];
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ['query', 'connect'].includes(node.expression.name.text)
    ) {
      const parents = [];
      for (let parent = node.parent; parent; parent = parent.parent) parents.push(parent);
      const owner = parents.find(
        (parent) =>
          (ts.isFunctionDeclaration(parent) ||
            ts.isMethodDeclaration(parent) ||
            ts.isClassDeclaration(parent)) &&
          parent.name,
      );
      const first = node.arguments[0];
      const sql =
        first &&
        (ts.isStringLiteral(first) ||
          ts.isNoSubstitutionTemplateLiteral(first) ||
          ts.isTemplateExpression(first))
          ? first.getText(tree).slice(1)
          : '';
      sites.push({
        line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1,
        operation: node.expression.name.text,
        owner: owner?.name?.getText(tree) || 'closure/module',
        lexicalLoop: parents.some(
          (parent) =>
            ts.isForStatement(parent) ||
            ts.isForOfStatement(parent) ||
            ts.isForInStatement(parent) ||
            ts.isWhileStatement(parent),
        ),
        sqlVerb:
          sql
            .match(/^\s*(SELECT|INSERT|UPDATE|DELETE|WITH|BEGIN|COMMIT|ROLLBACK|SET|SHOW)\b/i)?.[1]
            ?.toUpperCase() || 'DYNAMIC_OR_NON_SQL',
      });
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  if (sites.length)
    inventory.push({
      file,
      sourceHash: createHash('sha256').update(text).digest('hex'),
      scope:
        /(?:benchmark|testing|demo|seed|migrate|cli|where|live-read-only|diagnostic|scheduler)\./.test(
          file,
        )
          ? 'review-tooling-or-runtime'
          : 'runtime-candidate',
      sites,
    });
}
const report = {
  at: new Date().toISOString(),
  note: 'Syntactic .query/.connect calls; includes wrappers/tooling. Lexical loops are review hints, not proven N+1. Dynamic/delegated queries require manual review.',
  filesScanned: files.length,
  filesWithCalls: inventory.length,
  querySites: inventory.reduce(
    (n, f) => n + f.sites.filter((s) => s.operation === 'query').length,
    0,
  ),
  connectSites: inventory.reduce(
    (n, f) => n + f.sites.filter((s) => s.operation === 'connect').length,
    0,
  ),
  inventory,
};
await mkdir('docs/performance/evidence', { recursive: true });
await writeFile(
  'docs/performance/evidence/sql-call-sites.json',
  JSON.stringify(report, null, 2) + '\n',
);
console.log(
  JSON.stringify({
    filesScanned: report.filesScanned,
    filesWithCalls: report.filesWithCalls,
    querySites: report.querySites,
    connectSites: report.connectSites,
  }),
);
