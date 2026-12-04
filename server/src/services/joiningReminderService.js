const Settings = require('../models/Settings');
const Task = require('../models/Task');
const Notification = require('../models/Notification');
const { getISTComponents, createFromIST } = require('../utils/date');

const HR_MEMBER_REGEX = /\b(hr|human\s*resources?|recruit(?:ment|er|ing|s)?)\b/i;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MILESTONE_TASK_REGEX = /^Review\s+(\d+-Day Training|90-Day Probation):\s*(.+)$/i;

const pad2 = (value) => String(value).padStart(2, '0');

const formatTime12h = (timeStr) => {
  const match = String(timeStr || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return String(timeStr || '').trim();
  const h24 = Number(match[1]);
  if (Number.isNaN(h24) || h24 < 0 || h24 > 23) return String(timeStr || '').trim();
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${pad2(h12)}:${match[2]} ${period}`;
};

const isHrDepartmentOrRoleUser = (user) => Boolean(
  HR_MEMBER_REGEX.test(String(user?.department || ''))
  || HR_MEMBER_REGEX.test(String(user?.role || '')),
);

const getJoiningDayWindow = (now = new Date()) => {
  const ist = getISTComponents(now);
  if (!ist) return null;
  const todayStart = createFromIST(ist.year, ist.month, ist.date, 0, 0, 0, 0);
  const tomorrowStart = createFromIST(ist.year, ist.month, ist.date + 1, 0, 0, 0, 0);
  const today = getISTComponents(todayStart);
  const tomorrow = getISTComponents(tomorrowStart);
  return {
    todayDate: `${today.year}-${pad2(today.month + 1)}-${pad2(today.date)}`,
    todayFormattedDate: `${pad2(today.date)} ${MONTHS_SHORT[today.month]} ${today.year}`,
    tomorrowDate: `${tomorrow.year}-${pad2(tomorrow.month + 1)}-${pad2(tomorrow.date)}`,
    formattedDate: `${pad2(tomorrow.date)} ${MONTHS_SHORT[tomorrow.month]} ${tomorrow.year}`,
  };
};

const getTomorrowJoiningIso = (now = new Date()) => getJoiningDayWindow(now);

const getTomorrowJoiningReminder = async (now = new Date()) => {
  const win = getJoiningDayWindow(now);
  if (!win) {
    return {
      hasReminder: false,
      todayDate: '',
      todayFormattedDate: '',
      todayTimes: [],
      tomorrowDate: '',
      formattedDate: '',
      times: [],
    };
  }

  const doc = await Settings.findOne({ type: 'joining-schedules' }).lean();
  const schedules = Array.isArray(doc?.config) ? doc.config : [];
  const formatSlotTime = (timeVal) => {
    const formatted = formatTime12h(timeVal);
    return formatted || 'Time TBD';
  };
  const todayTimes = schedules
    .filter((item) => item && String(item.date || '').trim() === win.todayDate)
    .map((item) => formatSlotTime(item.time))
    .filter(Boolean)
    .sort();
  const times = schedules
    .filter((item) => item && String(item.date || '').trim() === win.tomorrowDate)
    .map((item) => formatSlotTime(item.time))
    .filter(Boolean)
    .sort();

  return {
    hasReminder: todayTimes.length > 0 || times.length > 0,
    todayDate: win.todayDate,
    todayFormattedDate: win.todayFormattedDate,
    todayTimes,
    tomorrowDate: win.tomorrowDate,
    formattedDate: win.formattedDate,
    times,
  };
};

const extractMilestoneLink = (text, kind) => {
  const match = String(text || '').match(/\/(?:interview|employee)\/[a-f0-9]{24}(?:\?[^\s]+)?/i);
  if (match) return match[0];
  return kind === 'training_8' ? '/manage-interviews' : '/manage-employee';
};

const resolveNotificationLink = (notif, kind) => {
  const rawLink = String(notif?.link || '').trim();
  if (rawLink.startsWith('/')) return rawLink;
  if (kind === 'training_8' && notif?.metadata?.candidateId) {
    return `/interview/${notif.metadata.candidateId}?action=probation-decision`;
  }
  if (kind === 'probation_90' && notif?.metadata?.userId) {
    return `/employee/${notif.metadata.userId}?action=official-conversion`;
  }
  return kind === 'training_8' ? '/manage-interviews' : '/manage-employee';
};

const getHrPendingMilestones = async (userId) => {
  if (!userId) return [];

  const [allTasks, unreadNotifs] = await Promise.all([
    Task.find({
      assignee: userId,
      isManagementTask: true,
      title: MILESTONE_TASK_REGEX,
    })
      .select('title description status createdAt')
      .sort({ createdAt: -1 })
      .lean(),
    Notification.find({
      recipient: userId,
      readAt: null,
      'metadata.category': { $in: ['training_probation_check', 'probation_official_check'] },
    })
      .select('title link metadata createdAt')
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const completedKeys = new Set();
  for (const task of allTasks) {
    if (task.status !== 'completed') continue;
    const match = String(task.title || '').match(MILESTONE_TASK_REGEX);
    if (!match) continue;
    const kind = match[1].toLowerCase().includes('8-day') ? 'training_8' : 'probation_90';
    completedKeys.add(`${kind}:${match[2].trim().toLowerCase()}`);
  }

  const notifLinkByKey = new Map();
  for (const notif of unreadNotifs) {
    const category = notif?.metadata?.category;
    const isTraining = category === 'training_probation_check';
    const name = String(
      notif?.metadata?.candidateName || notif?.metadata?.employeeName || '',
    ).trim();
    if (!name) continue;
    const kind = isTraining ? 'training_8' : 'probation_90';
    const key = `${kind}:${name.toLowerCase()}`;
    if (!notifLinkByKey.has(key)) {
      notifLinkByKey.set(key, resolveNotificationLink(notif, kind));
    }
  }

  const seenKeys = new Set();
  const milestones = [];

  for (const task of allTasks) {
    if (task.status === 'completed') continue;
    const match = String(task.title || '').match(MILESTONE_TASK_REGEX);
    if (!match) continue;
    const isTraining = match[1].toLowerCase().includes('-day training');
    const trainingDaysMatch = match[1].match(/^(\d+)-day/i);
    const trainingDaysLabel = trainingDaysMatch ? Number(trainingDaysMatch[1]) : 8;
    const name = match[2].trim();
    const kind = isTraining ? 'training_8' : 'probation_90';
    const key = `${kind}:${name.toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const descLink = extractMilestoneLink(task.description, kind);
    const fallbackNotifLink = notifLinkByKey.get(key);
    const link = /\/[a-f0-9]{24}/i.test(descLink)
      ? descLink
      : (fallbackNotifLink || descLink);
    milestones.push({
      id: String(task._id),
      kind,
      name,
      link,
      text: isTraining
        ? `${name}'s ${trainingDaysLabel} days training is completed.`
        : `${name}'s 90 days probation cycle is over.`,
    });
  }

  for (const notif of unreadNotifs) {
    const category = notif?.metadata?.category;
    const isTraining = category === 'training_probation_check';
    const trainingDaysLabel = Number(notif?.metadata?.trainingDurationDays) || 8;
    const name = String(
      notif?.metadata?.candidateName || notif?.metadata?.employeeName || '',
    ).trim();
    if (!name) continue;
    const kind = isTraining ? 'training_8' : 'probation_90';
    const key = `${kind}:${name.toLowerCase()}`;
    if (completedKeys.has(key) || seenKeys.has(key)) continue;
    seenKeys.add(key);
    milestones.push({
      id: String(notif._id),
      kind,
      name,
      link: resolveNotificationLink(notif, kind),
      text: isTraining
        ? `${name}'s ${trainingDaysLabel} days training is completed.`
        : `${name}'s 90 days probation cycle is over.`,
    });
  }

  return milestones;
};

module.exports = {
  isHrDepartmentOrRoleUser,
  getJoiningDayWindow,
  getTomorrowJoiningIso,
  getTomorrowJoiningReminder,
  getHrPendingMilestones,
};
