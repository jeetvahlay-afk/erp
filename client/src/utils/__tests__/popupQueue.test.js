import { describe, expect, it } from 'vitest';
import { buildReminderPopupQueue } from '../popupQueue';

describe('buildReminderPopupQueue', () => {
  it('stacks today joining, tomorrow joining, milestones, and personal reminders sequentially', () => {
    const queue = buildReminderPopupQueue({
      userId: 'u1',
      hrReminder: {
        eligible: true,
        todayDate: '2026-12-03',
        todayFormattedDate: '03 Dec 2026',
        todayTimes: ['10:00 AM', '02:00 PM'],
        tomorrowDate: '2026-12-04',
        formattedDate: '04 Dec 2026',
        times: ['11:30 AM'],
        milestones: [
          {
            id: 'm1',
            kind: 'training_8',
            link: '/interview/507f1f77bcf86cd799439011?action=probation-decision',
            text: '8-day training complete for Alice',
          },
          {
            id: 'm2',
            kind: 'probation_90',
            link: '/employee/507f1f77bcf86cd799439012?action=official-conversion',
            text: '90-day probation review for Bob',
          },
        ],
      },
      duePersonalReminders: [
        { _id: 'p1', remindAt: '2026-12-03T10:00:00.000Z', description: 'Call vendor' },
        { _id: 'p2', remindAt: '2026-12-03T11:00:00.000Z', description: '' },
      ],
    });

    expect(queue.map((q) => q.kind)).toEqual([
      'hr-today',
      'hr-tomorrow',
      'hr-milestone',
      'hr-milestone',
      'personal',
      'personal',
    ]);
    expect(queue[0].times).toEqual(['10:00 AM', '02:00 PM']);
    expect(queue[0].link).toBe('/manage-interviews');
    expect(queue[1].times).toEqual(['11:30 AM']);
    expect(queue[2].link).toBe('/interview/507f1f77bcf86cd799439011?action=probation-decision');
    expect(queue[2].actionLabel).toBe('View Candidate');
    expect(queue[3].link).toBe('/employee/507f1f77bcf86cd799439012?action=official-conversion');
    expect(queue[3].actionLabel).toBe('View Employee');
    expect(queue[4].reminder._id).toBe('p1');
    expect(queue[5].reminder._id).toBe('p2');
  });

  it('skips dismissed HR popups while advancing remaining queued items', () => {
    const dismissed = new Set();
    const hrReminder = {
      eligible: true,
      todayDate: '2026-12-03',
      todayFormattedDate: '03 Dec 2026',
      todayTimes: ['10:00 AM'],
      tomorrowDate: '2026-12-04',
      formattedDate: '04 Dec 2026',
      times: ['11:00 AM'],
      milestones: [],
    };
    const personal = [{ _id: 'p1', remindAt: '2026-12-03T10:00:00.000Z', description: 'Note' }];

    const q1 = buildReminderPopupQueue({
      userId: 'u1',
      hrReminder,
      duePersonalReminders: personal,
      isDismissed: (k) => dismissed.has(k),
    });
    expect(q1).toHaveLength(3);
    expect(q1[0].kind).toBe('hr-today');

    dismissed.add(q1[0].dismissKey);
    const q2 = buildReminderPopupQueue({
      userId: 'u1',
      hrReminder,
      duePersonalReminders: personal,
      isDismissed: (k) => dismissed.has(k),
    });
    expect(q2).toHaveLength(2);
    expect(q2[0].kind).toBe('hr-tomorrow');

    dismissed.add(q2[0].dismissKey);
    const q3 = buildReminderPopupQueue({
      userId: 'u1',
      hrReminder,
      duePersonalReminders: personal,
      isDismissed: (k) => dismissed.has(k),
    });
    expect(q3).toHaveLength(1);
    expect(q3[0].kind).toBe('personal');
  });
});
