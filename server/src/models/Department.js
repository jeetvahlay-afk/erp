const { createPgModel } = require('../db/pgModel');
const { departments } = require('../db/schema');

module.exports = createPgModel('Department', departments, {
  textSearchFields: ['name', 'code'],
  defaults: {
    description: '',
    headName: '',
    location: '',
    isActive: true,
  },
});
