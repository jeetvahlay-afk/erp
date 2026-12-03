export const getHrItemDismissKey = (userId, kind, token) =>
  `teamhub_hr_popup:${userId || 'anon'}:${kind}:${token || ''}`;

export const buildReminderPopupQueue = ({
  userId,
  hrReminder,
  duePersonalReminders = [],
  isDismissed = () => false,
} = {}) => {
  const queue = [];

  if (hrReminder && hrReminder.eligible !== false) {
    const todayTimes = Array.isArray(hrReminder.todayTimes) ? hrReminder.todayTimes.filter(Boolean) : [];
    const tomorrowTimes = Array.isArray(hrReminder.times) ? hrReminder.times.filter(Boolean) : [];
    const milestones = Array.isArray(hrReminder.milestones) ? hrReminder.milestones.filter(Boolean) : [];

    if (todayTimes.length > 0) {
      const dismissKey = getHrItemDismissKey(
        userId,
        'today',
        `${hrReminder.todayDate || ''}:${todayTimes.join(',')}`
      );
      if (!isDismissed(dismissKey)) {
        queue.push({
          key: dismissKey,
          dismissKey,
          kind: 'hr-today',
          title: 'Today is a Joining Date',
          dateLabel: hrReminder.todayFormattedDate || hrReminder.todayDate || 'Today',
          times: todayTimes,
          link: '/manage-interviews',
          actionLabel: 'Open Interviews',
        });
      }
    }

    if (tomorrowTimes.length > 0) {
      const dismissKey = getHrItemDismissKey(
        userId,
        'tomorrow',
        `${hrReminder.tomorrowDate || ''}:${tomorrowTimes.join(',')}`
      );
      if (!isDismissed(dismissKey)) {
        queue.push({
          key: dismissKey,
          dismissKey,
          kind: 'hr-tomorrow',
          title: 'Tomorrow is a Joining Date',
          dateLabel: hrReminder.formattedDate || hrReminder.tomorrowDate || 'Tomorrow',
          times: tomorrowTimes,
          link: '/manage-interviews',
          actionLabel: 'Open Interviews',
        });
      }
    }

    for (const milestone of milestones) {
      const token = milestone.id || milestone.text || '';
      const dismissKey = getHrItemDismissKey(userId, 'milestone', token);
      if (!isDismissed(dismissKey)) {
        const isTraining = milestone.kind === 'training_8';
        queue.push({
          key: dismissKey,
          dismissKey,
          kind: 'hr-milestone',
          milestoneKind: milestone.kind,
          title: isTraining ? '8-Day Training Completed' : '90-Day Probation Completed',
          text: milestone.text || '',
          link: milestone.link || (isTraining ? '/manage-interviews' : '/manage-employee'),
          actionLabel: isTraining ? 'View Candidate' : 'View Employee',
        });
      }
    }
  }

  for (const reminder of Array.isArray(duePersonalReminders) ? duePersonalReminders : []) {
    if (!reminder?._id) continue;
    queue.push({
      key: `personal:${reminder._id}`,
      kind: 'personal',
      reminder,
    });
  }

  return queue;
};
