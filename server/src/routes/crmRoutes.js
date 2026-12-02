const express = require('express');
const {
  listLeads,
  getStats,
  getTeam,
  createLead,
  updateLead,
  addInteraction,
} = require('../controllers/crmController');
const { protect, authorizeAccess } = require('../middleware/authMiddleware');

const administratorRoles = ['admin', 'super admin'];
const router = express.Router();
router.use(protect);
router.get('/team', authorizeAccess({ roles: administratorRoles, permissions: ['crm.manage'] }), getTeam);
router.get(
  '/stats',
  authorizeAccess({ roles: administratorRoles, permissions: ['crm.read', 'crm.create', 'crm.write', 'crm.manage'] }),
  getStats,
);
router.get(
  '/',
  authorizeAccess({ roles: administratorRoles, permissions: ['crm.read', 'crm.create', 'crm.write', 'crm.manage'] }),
  listLeads,
);
router.post(
  '/',
  authorizeAccess({ roles: administratorRoles, permissions: ['crm.create', 'crm.write', 'crm.manage'] }),
  createLead,
);
router.patch(
  '/:id',
  authorizeAccess({ roles: administratorRoles, permissions: ['crm.write', 'crm.manage'] }),
  updateLead,
);
router.post(
  '/:id/interactions',
  authorizeAccess({ roles: administratorRoles, permissions: ['crm.write', 'crm.manage'] }),
  addInteraction,
);

module.exports = router;
