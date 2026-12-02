const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/teamhub_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-with-at-least-32-chars';

const request = require('supertest');
const app = require('../src/app');
const CRMLead = require('../src/models/CRMLead');
const User = require('../src/models/User');
const { canManageCRM, getLeadScope } = require('../src/controllers/crmController');

test('CRM lead, team, and statistics APIs reject unauthenticated requests', async () => {
  await request(app).get('/api/crm').expect(401);
  await request(app).get('/api/crm/stats').expect(401);
  await request(app).get('/api/crm/team').expect(401);
  await request(app).post('/api/crm').send({}).expect(401);
});

test('CRM permissions restrict team management to assigned managers and administrators', () => {
  assert.equal(canManageCRM({ role: 'user', permissions: ['crm.read'] }), false);
  assert.equal(canManageCRM({ role: 'user', permissions: ['crm.write'] }), false);
  assert.equal(canManageCRM({ role: 'manager', permissions: ['crm.manage'] }), true);
  assert.equal(canManageCRM({ role: 'user', permissions: ['*'] }), true);
  assert.equal(canManageCRM({ role: 'admin', permissions: [] }), true);
});

test('CRM leads remain limited to the assigned user unless they manage the CRM', async () => {
  const memberId = new mongoose.Types.ObjectId();
  const managerId = new mongoose.Types.ObjectId();

  assert.deepEqual(await getLeadScope({ _id: memberId, role: 'user', permissions: ['crm.read'], dataScope: 'all' }), {
    assignedTo: memberId,
  });
  assert.deepEqual(await getLeadScope({ _id: managerId, role: 'manager', permissions: ['crm.manage'], dataScope: 'all' }), {});
  assert.deepEqual(await getLeadScope({ _id: managerId, role: 'manager', permissions: ['crm.manage'], dataScope: 'self' }), {
    assignedTo: managerId,
  });
});

test('department-scoped CRM managers can only view leads assigned to active department staff', async (t) => {
  const managerId = new mongoose.Types.ObjectId();
  const staffId = new mongoose.Types.ObjectId();
  let userQuery;
  t.mock.method(User, 'find', (query) => {
    userQuery = query;
    return { distinct: async () => [staffId] };
  });

  const scope = await getLeadScope({
    _id: managerId,
    role: 'manager',
    permissions: ['crm.manage'],
    dataScope: 'department',
    department: 'Engineering',
  });

  assert.deepEqual(scope, { assignedTo: { $in: [staffId] } });
  assert.equal(userQuery.deletedAt, null);
  assert.ok(userQuery.department instanceof RegExp);
  assert.equal(userQuery.department.test('engineering'), true);
  assert.deepEqual(userQuery.role, { $nin: ['admin', 'super admin'] });
});

test('CRM lead and interaction fields enforce sector, pipeline, and activity constraints', async () => {
  for (const industry of [
    'Construction & Architecture',
    'Recruitment, Staffing & HR',
    'Manufacturing & Industrial',
    'Sales Calling',
  ]) {
    await new CRMLead({
      company: 'Example Company',
      contactName: 'Alex Example',
      industry,
      assignedTo: new mongoose.Types.ObjectId(),
      createdBy: new mongoose.Types.ObjectId(),
      interactionHistory: [{
        type: 'call',
        body: 'Discussed the next step.',
        outcome: 'connected',
        createdBy: new mongoose.Types.ObjectId(),
      }],
    }).validate();
  }

  const invalidLead = new CRMLead({
    company: 'Example Company',
    contactName: 'Alex Example',
    industry: 'Other',
    assignedTo: new mongoose.Types.ObjectId(),
    createdBy: new mongoose.Types.ObjectId(),
  });
  await assert.rejects(invalidLead.validate(), { name: 'ValidationError' });
});
