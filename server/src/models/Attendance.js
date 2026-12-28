const { createPgModel } = require('../db/pgModel');
const { attendances } = require('../db/schema');

module.exports = createPgModel('Attendance', attendances, {
  populateMap: {
    user: 'User',
    updatedBy: 'User',
  },
  defaults: {
    status: 'Present',
    totalHours: 0,
    grossHours: 0,
    isLateCheckIn: false,
    lateMinutes: 0,
    isLatePenalty: false,
    penaltyDeductionHours: 0,
    isEarlyCheckout: false,
    lateCountInMonth: 0,
    overtimeExtensions: 0,
    autoPunchedOut: false,
    isManualOverride: false,
  },
  preValidate: function calculateHours() {
    if (this.loginTime && this.logoutTime) {
      const login = new Date(this.loginTime);
      const logout = new Date(this.logoutTime);
      if (this.grossHours === undefined || this.grossHours === 0) {
        this.grossHours = Math.max(0, (logout.getTime() - login.getTime()) / 3600000);
      }
      const penalty = this.isLatePenalty ? (this.penaltyDeductionHours || 4.5) : 0;
      this.totalHours = Math.max(0, this.grossHours - penalty);
      this.isEarlyCheckout = !this.isManualOverride && this.grossHours < 7.5;

      if (this.isManualOverride) return;

      if (this.isLatePenalty) {
        this.status = 'Half Day';
      } else if (this.isLateCheckIn) {
        this.status = 'Late';
      } else {
        this.status = 'Present';
      }
    }
  },
});
