const test = require('node:test');
const assert = require('node:assert/strict');
const { generateId } = require('../src/db/helpers');

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/teamhub_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-with-at-least-thirty-two-characters';

const Interview = require('../src/models/Interview');
const AuditLog = require('../src/models/AuditLog');
const { bulkImportInterviews } = require('../src/controllers/interviewController');

test('bulkImportInterviews imports valid candidates, skips duplicates, and defaults agreements to Selected', async (t) => {
  const actorId = generateId();
  let insertedDocs = [];

  t.mock.method(Interview, 'find', () => ({
    select: () => ({
      lean: async () => [{ phoneNumber: '+91 9876543210', email: 'existing@example.com' }],
    }),
  }));
  t.mock.method(Interview, 'insertMany', async (docs) => {
    insertedDocs = docs;
    return docs.map((d) => ({ ...d, _id: generateId() }));
  });
  t.mock.method(AuditLog, 'create', async () => ({}));

  const resPayload = await new Promise((resolve, reject) => {
    const req = {
      user: { _id: actorId, name: 'HR Admin', role: 'hr' },
      body: {
        section: 'agreements',
        rows: [
          { rowNumber: 2, candidateName: 'New Candidate', phoneNumber: '9123456789', email: 'new@example.com' },
          { rowNumber: 3, candidateName: 'Duplicate Phone', phoneNumber: '9876543210', email: 'dup@example.com' },
          { rowNumber: 4, candidateName: 'X', phoneNumber: '123' },
        ],
      },
    };
    const res = { status: () => ({ json: resolve }) };
    bulkImportInterviews(req, res, (err) => { if (err) reject(err); });
  });

  assert.equal(resPayload.importedCount, 1);
  assert.equal(resPayload.skippedCount, 1);
  assert.equal(resPayload.failedCount, 1);
  assert.equal(insertedDocs[0].candidateName, 'New Candidate');
  assert.equal(insertedDocs[0].status, 'Selected');
  assert.equal(insertedDocs[0].stage, 'Interview Candidate Updates');
});
