import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('./adminPresentation.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const presentation = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`
);

test('extracts records from direct and nested collection responses', () => {
  const records = [{ status: 'confirmed' }, { status: 'pending' }];
  assert.deepEqual(presentation.adminRows(records), records);
  assert.deepEqual(presentation.adminRows({ data: { rows: records } }), records);
  assert.deepEqual(presentation.adminRows({ invitations: records }), records);
  assert.deepEqual(presentation.adminRows({ data: [] }), []);
});

test('rejects unknown or malformed administrative response shapes instead of showing zeros', () => {
  assert.throws(() => presentation.adminRows({ success: true }), /contrato esperado/);
  assert.throws(() => presentation.adminRows([null]), /registros inválidos/);
  assert.throws(
    () => presentation.summarizeInvitations([{ max_seats: 2 }], 0),
    /estado inesperado/,
  );
});

test('summarizes only the invitation and consent rows supplied by the service', () => {
  const result = presentation.summarizeInvitations([
    { status: 'confirmed', max_seats: 4, attending_seats: 3 },
    { status: 'pending', max_seats: 2, attending_seats: null },
    { status: 'declined', max_seats: 1, attending_seats: 0 },
  ], 1);
  assert.deepEqual(result, {
    invitations: 3,
    assignedSeats: 7,
    confirmedSeats: 3,
    confirmed: 1,
    pending: 1,
    declined: 1,
    consentedContacts: 1,
  });
});

test('does not invent seat totals when the backend response omits required fields', () => {
  const result = presentation.summarizeInvitations([
    { status: 'confirmed', max_seats: 4 },
  ], null);
  assert.equal(result.assignedSeats, 4);
  assert.equal(result.confirmedSeats, null);
  assert.equal(result.consentedContacts, null);
});
