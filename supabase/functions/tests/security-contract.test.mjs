import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

async function importTypeScript(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const encoded = Buffer.from(outputText, 'utf8').toString('base64');
  return import(`data:text/javascript;base64,${encoded}`);
}

const validation = await importTypeScript('../_shared/validation.ts');
const csv = await importTypeScript('../_shared/csv.ts');

test('accepts canonical 256-bit invitation tokens without case normalization', () => {
  assert.equal(validation.normalizeInvitationToken('A'.repeat(43)), 'A'.repeat(43));
  assert.throws(() => validation.normalizeInvitationToken('a'.repeat(43)));
  assert.throws(() => validation.normalizeInvitationToken('A'.repeat(42)));
  assert.throws(() => validation.normalizeInvitationToken('A'.repeat(43) + '='));
});

test('rejects unknown request properties that could spoof server identity', () => {
  assert.throws(() => validation.assertExactKeys(
    { token: 'A'.repeat(43), p_actor_id: '00000000-0000-4000-8000-000000000000' },
    ['token'],
    ['token'],
  ));
});

test('converts hashes to PostgreSQL bytea hex without changing bytes', () => {
  assert.equal(validation.toPostgresBytea(new Uint8Array([0, 15, 255])), '\\x000fff');
});

test('rejects personal data and credentials in audit reasons', () => {
  assert.equal(validation.validateAuditReason('Corrección RSVP revisada'), 'Corrección RSVP revisada');
  for (const reason of [
    'contacto ejemplo@correo.test',
    'llamar al +1 (555) 123-4567',
    `token ${'A'.repeat(43)}`,
    'authorization: Bearer abc.def',
  ]) {
    assert.throws(() => validation.validateAuditReason(reason));
  }
});

test('neutralizes CSV formula prefixes and quotes every cell', () => {
  assert.equal(csv.safeCsvCell('=1+1'), "\"'=1+1\"");
  assert.equal(csv.safeCsvCell('  @SUM(A1:A2)'), "\"'  @SUM(A1:A2)\"");
  assert.equal(csv.safeCsvCell('line 1,line 2'), '"line 1,line 2"');
  assert.equal(csv.safeCsvCell('say "hello"'), '"say ""hello"""');
});
