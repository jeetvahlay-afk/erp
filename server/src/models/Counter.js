const { createPgModel } = require('../db/pgModel');
const { counters } = require('../db/schema');

module.exports = createPgModel('Counter', counters, {
  defaults: { sequence: 0 },
});
