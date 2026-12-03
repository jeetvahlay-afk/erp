const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const PersonalReminder = require('../src/models/PersonalReminder');
const reminderController = require('../src/controllers/reminderController');

const invokeController = (handler, req) =>
  new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      body: null,
      sent: false,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve(this);
        return this;
      },
      send() {
        this.sent = true;
        resolve(this);
        return this;
      },
    };
    handler(req, res, (err) => {
      if (err) reject(err);
      else resolve(res);
    });
  });

test('createReminder saves reminder with required reason, date/time, and optional blank description', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  let createdPayload = null;
  t.mock.method(PersonalReminder, 'create', async (doc) => {
    createdPayload = doc;
    return { _id: new mongoose.Types.ObjectId(), ...doc };
  });

  const res = await invokeController(reminderController.createReminder, {
    user: { _id: userId },
    body: {
      date: '2026-12-04',
      time: '14:30',
      tzOffsetMinutes: -330,
      reason: 'Call shortlisted candidate',
      description: '',
    },
  });

  assert.equal(res.statusCode, 201);
  assert.equal(String(createdPayload.user), String(userId));
  assert.equal(createdPayload.reason, 'Call shortlisted candidate');
  assert.equal(createdPayload.description, '');
  assert.equal(createdPayload.status, 'pending');
  assert.equal(createdPayload.remindAt.toISOString(), '2026-12-04T09:00:00.000Z');
});

test('createReminder rejects missing or blank reason', async () => {
  await assert.rejects(
    invokeController(reminderController.createReminder, {
      user: { _id: new mongoose.Types.ObjectId() },
      body: { remindAt: '2026-12-04T09:00:00.000Z', reason: '   ' },
    }),
    { statusCode: 400 }
  );
});

test('createReminder rejects invalid remindAt values', async () => {
  await assert.rejects(
    invokeController(reminderController.createReminder, {
      user: { _id: new mongoose.Types.ObjectId() },
      body: { remindAt: 'not-a-real-date', reason: 'Follow up' },
    }),
    { statusCode: 400 }
  );
});

test('getDueReminders filters strictly by req.user._id and pending status', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  let capturedQuery = null;

  t.mock.method(PersonalReminder, 'find', (query) => {
    capturedQuery = query;
    return {
      sort: () => ({
        limit: () => ({
          lean: async () => [{ _id: new mongoose.Types.ObjectId(), user: userId, description: 'Call client', status: 'pending' }],
        }),
      }),
    };
  });
  t.mock.method(PersonalReminder, 'countDocuments', async () => 2);

  const res = await invokeController(reminderController.getDueReminders, {
    user: { _id: userId },
  });

  assert.equal(String(capturedQuery.user), String(userId));
  assert.equal(capturedQuery.status, 'pending');
  assert.ok(capturedQuery.remindAt.$lte instanceof Date);
  assert.equal(res.body.items.length, 1);
  assert.equal(res.body.pendingCount, 2);
});

test('dismissReminder returns 404 if reminder does not belong to current user', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  const reminderId = new mongoose.Types.ObjectId();
  let capturedFilter = null;

  t.mock.method(PersonalReminder, 'findOneAndUpdate', (filter) => {
    capturedFilter = filter;
    return { lean: async () => null };
  });

  await assert.rejects(
    invokeController(reminderController.dismissReminder, {
      user: { _id: userId },
      params: { id: String(reminderId) },
    }),
    { statusCode: 404 }
  );

  assert.equal(String(capturedFilter.user), String(userId));
  assert.equal(capturedFilter._id, String(reminderId));
});

test('snoozeReminder and deleteReminder enforce ownership', async (t) => {
  const userId = new mongoose.Types.ObjectId();
  const reminderId = new mongoose.Types.ObjectId();

  t.mock.method(PersonalReminder, 'findOneAndUpdate', (_filter, update) => ({
    lean: async () => ({ _id: reminderId, user: userId, ...update.$set }),
  }));
  t.mock.method(PersonalReminder, 'findOneAndDelete', async () => ({ _id: reminderId, user: userId }));

  const snoozeRes = await invokeController(reminderController.snoozeReminder, {
    user: { _id: userId },
    params: { id: String(reminderId) },
    body: { minutes: 15 },
  });
  assert.equal(snoozeRes.body.status, 'pending');
  assert.ok(snoozeRes.body.remindAt instanceof Date);

  const deleteRes = await invokeController(reminderController.deleteReminder, {
    user: { _id: userId },
    params: { id: String(reminderId) },
  });
  assert.equal(deleteRes.statusCode, 204);
  assert.equal(deleteRes.sent, true);
});
