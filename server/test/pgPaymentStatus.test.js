const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/teamhub_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-with-at-least-thirty-two-characters';

const PgResident = require('../src/models/PgResident');
const PgPayment = require('../src/models/PgPayment');
const AuditLog = require('../src/models/AuditLog');
const { getPgResidents, createPgResident, createPgPayment } = require('../src/controllers/expenseController');

test('getPgResidents calculates paymentDone and paymentPending separately from Done and Pending payments', async (t) => {
  const r1Id = new mongoose.Types.ObjectId();
  const r2Id = new mongoose.Types.ObjectId();
  const now = new Date();

  t.mock.method(PgResident, 'find', () => ({
    sort: () => ({
      lean: async () => [
        { _id: r1Id, fullName: 'Demo', monthlyRent: 23000, isFreeStay: false, securityDeposit: 50000, status: 'active' },
        { _id: r2Id, fullName: 'Staff', monthlyRent: 0, isFreeStay: true, securityDeposit: 0, status: 'active' },
      ],
    }),
  }));

  t.mock.method(PgPayment, 'find', () => ({
    sort: () => ({
      lean: async () => [
        { _id: new mongoose.Types.ObjectId(), resident: r1Id, paymentType: 'Monthly Rent', amount: 10000, paymentStatus: 'Done', paymentDate: now },
        { _id: new mongoose.Types.ObjectId(), resident: r1Id, paymentType: 'Security Deposit', amount: 50000, paymentStatus: 'Done', paymentDate: now },
        { _id: new mongoose.Types.ObjectId(), resident: r1Id, paymentType: 'Monthly Rent', amount: 13000, paymentStatus: 'Pending', paymentDate: now },
      ],
    }),
  }));

  const payload = await new Promise((resolve, reject) => {
    getPgResidents(
      { user: { role: 'admin', permissions: [] }, query: {} },
      { json: resolve },
      (err) => { if (err) reject(err); }
    );
  });

  const demo = payload.items.find((r) => String(r._id) === String(r1Id));
  const staff = payload.items.find((r) => String(r._id) === String(r2Id));

  assert.equal(demo.paymentDone, 10000);
  assert.equal(demo.paymentPending, 13000);
  assert.equal(demo.totalPaid, 60000);
  assert.equal(staff.paymentDone, 0);
  assert.equal(staff.paymentPending, 0);
  assert.equal(payload.summary.paymentDone, 10000);
  assert.equal(payload.summary.paymentPending, 13000);
  assert.equal(payload.summary.totalCollections, 60000);
});

test('createPgResident and createPgPayment accept optional Done and Pending amounts', async (t) => {
  const createdDocs = [];
  t.mock.method(PgResident.prototype, 'save', async function mockSave() { return this; });
  t.mock.method(PgPayment, 'create', async (doc) => {
    createdDocs.push(doc);
    return doc;
  });
  t.mock.method(PgPayment.prototype, 'save', async function mockPaymentSave() {
    createdDocs.push({ amount: this.amount, paymentStatus: this.paymentStatus });
    return this;
  });
  t.mock.method(PgResident, 'findById', async (id) => ({ _id: id, fullName: 'Demo' }));
  t.mock.method(AuditLog, 'create', async () => ({}));

  const resident = await new Promise((resolve, reject) => {
    createPgResident(
      {
        user: { _id: new mongoose.Types.ObjectId(), role: 'admin', permissions: [] },
        body: { fullName: 'New Guest', monthlyRent: '15000', initialPaymentDone: '10000', initialPaymentPending: '5000' },
      },
      { status: () => ({ json: resolve }) },
      (err) => { if (err) reject(err); }
    );
  });

  assert.equal(resident.fullName, 'New Guest');
  assert.equal(createdDocs.filter((d) => d.paymentStatus === 'Done' && d.amount === 10000).length, 1);
  assert.equal(createdDocs.filter((d) => d.paymentStatus === 'Pending' && d.amount === 5000).length, 1);

  createdDocs.length = 0;
  const splitRes = await new Promise((resolve, reject) => {
    createPgPayment(
      {
        user: { _id: new mongoose.Types.ObjectId(), role: 'admin', permissions: [] },
        body: {
          residentId: String(new mongoose.Types.ObjectId()),
          paymentType: 'Monthly Rent',
          paymentDate: '2026-12-04',
          paymentMethod: 'UPI',
          paymentDoneAmount: '12000',
          paymentPendingAmount: '3000',
        },
      },
      { status: () => ({ json: resolve }) },
      (err) => { if (err) reject(err); }
    );
  });

  assert.equal(splitRes.items.length, 2);
  assert.equal(createdDocs[0].paymentStatus, 'Done');
  assert.equal(createdDocs[0].amount, 12000);
  assert.equal(createdDocs[1].paymentStatus, 'Pending');
  assert.equal(createdDocs[1].amount, 3000);
});
