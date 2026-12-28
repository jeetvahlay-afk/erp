const test = require('node:test');
const assert = require('node:assert/strict');
const validators = require('../src/validation/validators');

test('work report requires bounded hours and progress', () => {
  assert.throws(() => validators.number(25, 'hoursWorked', { min: 0, max: 24 }));
  assert.throws(() => validators.number(101, 'completion', { min: 0, max: 100 }));
  assert.equal(validators.number(8, 'hoursWorked', { min: 0, max: 24 }), 8);
  assert.equal(validators.number(100, 'completion', { min: 0, max: 100 }), 100);
});
