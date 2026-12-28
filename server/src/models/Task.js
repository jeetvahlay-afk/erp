const { createPgModel } = require('../db/pgModel');
const { tasks } = require('../db/schema');

module.exports = createPgModel('Task', tasks, {
  populateMap: {
    assignee: 'User',
    assignedBy: 'User',
  },
  defaults: {
    description: '',
    isManagementTask: false,
    status: 'pending',
    priority: 'medium',
    dueDate: null,
    completedAt: null,
  },
});
