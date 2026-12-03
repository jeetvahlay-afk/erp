import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import useDebounce from '../hooks/useDebounce';
import {
  Building2,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Layers,
  RotateCcw,
  Search,
  Table,
  User,
  Users,
  UserX,
} from 'lucide-react';
import api, { asArray, getApiError, resolveApiUrl, resolveAvatarUrl } from '../lib/api';
import { downloadCsv } from '../lib/export';
import { feedback } from '../lib/feedback';
import { LoadingState, ErrorState, Modal, ToolbarButton } from '../components/ui/EnterpriseUI';
import { useAuth } from '../context/AuthContext';

const toLocalInput = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '';
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const formatDateKey = (dateInput) => {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const buildShiftLookup = (shifts = []) => {
  const map = new Map();
  const names = new Set(['Flexible Shift']);
  shifts.forEach((s) => {
    const sName = s.shiftName || s.name;
    if (!sName) return;
    names.add(sName);
    if (s.id) map.set(String(s.id), sName);
    if (s._id) map.set(String(s._id), sName);
    map.set(String(sName).toLowerCase(), sName);
  });
  return { map, options: ['All Shifts', ...Array.from(names)] };
};

const resolveShiftLabel = (raw, shiftMap) => {
  const val = String(raw || '').trim();
  if (!val || val === 'General' || val === 'Unassigned') return 'Flexible Shift';
  if (shiftMap?.has(val)) return shiftMap.get(val);
  if (shiftMap?.has(val.toLowerCase())) return shiftMap.get(val.toLowerCase());
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(val) || /^[0-9a-f]{24}$/i.test(val)) return 'Flexible Shift';
  return val;
};

const isUserRecordTrainee = (u) => Boolean(
  u && (u.employmentType === 'Intern' || String(u.role || '').toLowerCase() === 'trainee')
);

const ManageAttendance = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialView = searchParams.get('view') || 'regular';
  const [viewMode, setViewMode] = useState(initialView); // 'regular' | 'sheet' | 'calendar'
  const [records, setRecords] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [traineesList, setTraineesList] = useState([]);

  const initialStaffType =
    searchParams.get('staffType') ||
    (searchParams.get('type') === 'trainee' || searchParams.get('type') === 'trainees'
      ? 'Trainees'
      : 'All Staff');
  const [staffTypeFilter, setStaffTypeFilter] = useState(initialStaffType);
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [calendarSelectedDate, setCalendarSelectedDate] = useState(() => new Date());

  const { user } = useAuth();
  const isDepartmentScoped = user?.dataScope === 'department' && Boolean(user?.department);
  const userDept = isDepartmentScoped ? user.department : null;

  // Filters
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const [department, setDepartment] = useState(isDepartmentScoped && userDept ? userDept : 'All Departments');
  const [employeeFilter, setEmployeeFilter] = useState('All Employees');
  const [shiftFilter, setShiftFilter] = useState('All Shifts');
  const [statusFilter, setStatusFilter] = useState('All Status');

  // Table Selection & Pagination
  const [selectedIds, setSelectedIds] = useState([]);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Edit Modal
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [shiftsList, setShiftsList] = useState([]);
  const [editForm, setEditForm] = useState({ status: 'Present', loginTime: '', logoutTime: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [recordRes, usersRes, interviewsRes, shiftsRes] = await Promise.allSettled([
        api.get('/api/attendance'),
        api.get('/api/users?limit=300'),
        api.get('/api/interviews'),
        api.get('/api/settings/shifts'),
      ]);

      const loadedShifts = shiftsRes.status === 'fulfilled' ? asArray(shiftsRes.value.data) : [];
      setShiftsList(loadedShifts);
      const { map: localShiftMap } = buildShiftLookup(loadedShifts);

      let apiRecords = [];
      if (recordRes.status === 'fulfilled') {
        apiRecords = asArray(recordRes.value.data);
      }

      let uList = [];
      if (usersRes.status === 'fulfilled') {
        const uData = usersRes.value.data;
        uList = Array.isArray(uData) ? uData : asArray(uData?.users || uData?.items);
      }
      const activeUsers = uList.filter((u) => {
        if (u.deletedAt || u.isActive === false) return false;
        if (isDepartmentScoped) {
          const roleName = String(u.role || '').trim().toLowerCase();
          if (['admin', 'super admin'].includes(roleName)) return false;
          if (!userDept || String(u.department || '').trim().toLowerCase() !== String(userDept).trim().toLowerCase()) {
            return false;
          }
        }
        return true;
      });
      setUsersList(activeUsers);
      const userByIdMap = new Map(uList.map((u) => [String(u._id || u.id), u]));

      const activeUserIds = new Set(activeUsers.map((u) => String(u._id || u.id)));
      const activeUserEmails = new Set(
        activeUsers.map((u) => String(u.email || '').trim().toLowerCase()).filter(Boolean)
      );
      const activeUserPhones = new Set(
        activeUsers.map((u) => String(u.phone || '').replace(/\D/g, '').slice(-10)).filter((p) => p.length >= 7)
      );

      let rawTrainees = [];
      if (interviewsRes.status === 'fulfilled') {
        const iData = asArray(interviewsRes.value.data);
        rawTrainees = iData.filter((cand) => {
          if (isDepartmentScoped) {
            if (!userDept || !cand.department || String(cand.department).trim().toLowerCase() !== String(userDept).trim().toLowerCase()) {
              return false;
            }
          }
          const stage = String(cand.stage || '').toLowerCase();
          const status = String(cand.status || '').toLowerCase().trim();
          const tStatus = String(cand.trainingStatus || '').toLowerCase().trim();

          // Exclude trainees who already moved to Probation/Joined or dropped out
          if ([
            'moved to probation', 'probation', 'completed', 'joined',
            'ineligible', 'left', 'discontinued', 'rejected',
          ].includes(status) || ['completed', 'ineligible', 'left', 'discontinued'].includes(tStatus)) {
            return false;
          }

          // Deduplicate against active User accounts
          const candEmail = String(cand.email || '').trim().toLowerCase();
          const candPhone = String(cand.phoneNumber || '').replace(/\D/g, '').slice(-10);
          if (
            (cand.convertedUserId && activeUserIds.has(String(cand.convertedUserId))) ||
            (candEmail && activeUserEmails.has(candEmail)) ||
            (candPhone && activeUserPhones.has(candPhone))
          ) {
            return false;
          }

          return (
            stage.includes('training') ||
            [
              'ongoing',
              'in training',
              'training candidates',
              'all trainees',
              'training',
            ].includes(status) ||
            tStatus === 'ongoing'
          );
        });
      }
      setTraineesList(rawTrainees);

      const mappedRecords = apiRecords.map((r, i) => {
        const checkInDate = r.loginTime ? new Date(r.loginTime) : null;
        const checkOutDate = r.logoutTime ? new Date(r.logoutTime) : null;
        const rawDate = r.date || r.loginTime || r.createdAt;
        const parsedDate = rawDate ? new Date(rawDate) : (checkInDate || new Date());
        const dKey = formatDateKey(parsedDate);

        let workHoursStr = '—';
        if (checkInDate && checkOutDate) {
          const diffMs = Math.max(0, checkOutDate - checkInDate);
          const hrs = Math.floor(diffMs / 3600000);
          const mins = Math.floor((diffMs % 3600000) / 60000);
          workHoursStr = `${hrs}h ${String(mins).padStart(2, '0')}m`;
        } else if (r.totalHours) {
          const hrs = Math.floor(r.totalHours);
          const mins = Math.round((r.totalHours - hrs) * 60);
          workHoursStr = `${hrs}h ${String(mins).padStart(2, '0')}m`;
        }

        const userId = r.user?._id || r.user?.id || (typeof r.user === 'string' ? r.user : null);
        const fullUser = userByIdMap.get(String(userId || '')) || r.user || {};
        const isRecordTrainee = Boolean(
          r.isTrainee ||
          isUserRecordTrainee(fullUser) ||
          rawTrainees.some((t) => String(t._id) === String(userId))
        );

        return {
          _id: r._id,
          userId,
          employeeId: fullUser?.employeeId || `EMP${String(i + 1).padStart(3, '0')}`,
          name: fullUser?.name || 'Staff Member',
          email: fullUser?.email || '—',
          avatar: fullUser?.avatar ? resolveApiUrl(fullUser.avatar) : (fullUser?.profileImage ? resolveAvatarUrl(fullUser.profileImage, userId, 'api') : ''),
          department: fullUser?.department || 'General',
          role: fullUser?.role || '',
          shift: resolveShiftLabel(fullUser?.shift || r.shift, localShiftMap),
          date: parsedDate,
          dateKey: dKey,
          checkIn: checkInDate ? checkInDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '—',
          checkOut: checkOutDate ? checkOutDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '—',
          workHours: workHoursStr,
          totalHours: r.totalHours || 0,
          grossHours: r.grossHours || r.totalHours || 0,
          isLateCheckIn: Boolean(r.isLateCheckIn),
          lateMinutes: r.lateMinutes || 0,
          lateReason: r.lateReason || '',
          isLatePenalty: Boolean(r.isLatePenalty),
          penaltyDeductionHours: r.penaltyDeductionHours || 0,
          isEarlyCheckout: Boolean(
            r.logoutTime &&
              !r.isManualOverride &&
              (r.isEarlyCheckout || Number(r.grossHours ?? r.totalHours ?? 0) < 7.5)
          ),
          earlyCheckoutReason: r.earlyCheckoutReason || '',
          status: r.status || 'Present',
          isTrainee: isRecordTrainee,
          rawRecord: r,
        };
      });

      setRecords(mappedRecords);
    } catch (requestError) {
      setRecords([]);
      setError(getApiError(requestError, 'Unable to load attendance records'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const resetFilters = () => {
    setSearch('');
    setDepartment('All Departments');
    setEmployeeFilter('All Employees');
    setShiftFilter('All Shifts');
    setStatusFilter('All Status');
    setStaffTypeFilter('All Staff');
    setPage(1);
  };

  // Distinct departments and employees across all records and users
  const uniqueDepartments = useMemo(() => {
    if (isDepartmentScoped && userDept) return [userDept];
    const depts = new Set();
    records.forEach((r) => r.department && depts.add(r.department));
    usersList.forEach((u) => u.department && depts.add(u.department));
    traineesList.forEach((t) => {
      if (t.department) depts.add(t.department);
      else if (t.candidatePost) depts.add(t.candidatePost);
      else if (t.branch) depts.add(t.branch);
    });
    return [...depts].sort();
  }, [records, usersList, traineesList, isDepartmentScoped, userDept]);

  const uniqueEmployeeNames = useMemo(() => {
    const names = new Set();
    records.forEach((r) => r.name && names.add(r.name));
    usersList.forEach((u) => u.name && names.add(u.name));
    traineesList.forEach((t) => t.candidateName && names.add(t.candidateName));
    return [...names].sort();
  }, [records, usersList, traineesList]);

  const { map: shiftMap, options: shiftOptions } = useMemo(
    () => buildShiftLookup(shiftsList),
    [shiftsList]
  );

  // Combined master employee list (for Sheet View and complete roster)
  const allEmployees = useMemo(() => {
    const map = new Map();
    // Add all registered users
    usersList.forEach((u) => {
      if (isDepartmentScoped && userDept && u.department && u.department !== userDept) return;
      const id = String(u._id || u.id || u.employeeId || '');
      const isUserTrainee = isUserRecordTrainee(u);

      const rawJoinDate = u.joiningDate || u.probationStartDate || u.createdAt;
      const joinDateKey = rawJoinDate ? formatDateKey(new Date(rawJoinDate)) : null;

      if (id) {
        map.set(id, {
          id: u._id || u.id,
          _id: u._id || u.id,
          userId: u._id || u.id,
          employeeId: u.employeeId || 'EMP',
          name: u.name || 'Staff Member',
          email: u.email || '',
          avatar: u.avatar ? resolveApiUrl(u.avatar) : (u.profileImage ? resolveAvatarUrl(u.profileImage, u._id, 'api') : ''),
          department: u.department || 'General',
          role: u.role || '',
          shift: resolveShiftLabel(u.shift, shiftMap),
          isTrainee: isUserTrainee,
          traineeStatus: isUserTrainee ? 'In Training' : null,
          branch: u.branch || 'Ahmedabad',
          joinDateKey,
          joiningDate: rawJoinDate ? new Date(rawJoinDate) : null,
        });
      }
    });

    // Add trainee candidates from recruitment
    traineesList.forEach((cand, idx) => {
      if (isDepartmentScoped && userDept && cand.department && cand.department !== userDept) return;
      const id = String(cand._id || `trn_${idx}`);
      const rawJoinDate = cand.probationStartDate || cand.joiningDate || cand.entryDate || cand.interviewDate || cand.createdAt;
      const joinDateKey = rawJoinDate ? formatDateKey(new Date(rawJoinDate)) : null;

      if (!map.has(id)) {
        map.set(id, {
          id: cand._id || id,
          _id: cand._id || id,
          userId: cand._id || id,
          employeeId: cand.phoneNumber ? `TRN-${cand.phoneNumber.slice(-4)}` : `TRN-${String(idx + 1).padStart(3, '0')}`,
          name: cand.candidateName,
          email: cand.email || cand.phoneNumber || '—',
          avatar: '',
          department: cand.department || cand.candidatePost || cand.branch || 'Training',
          role: 'Trainee',
          shift: resolveShiftLabel(cand.shift || cand.preJoiningData?.preferredShift, shiftMap),
          isTrainee: true,
          traineeStatus: cand.status || cand.trainingStatus || 'Ongoing',
          branch: cand.branch || 'Ahmedabad',
          rawCandidate: cand,
          joinDateKey,
          joiningDate: rawJoinDate ? new Date(rawJoinDate) : null,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [usersList, traineesList, isDepartmentScoped, userDept, shiftMap]);

  // Filtered employees for Sheet View
  const filteredEmployees = useMemo(() => {
    return allEmployees.filter((emp) => {
      const matchesSearch =
        !debouncedSearch ||
        emp.name.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        emp.employeeId.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        emp.email.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        (emp.isTrainee && 'trainee'.includes(debouncedSearch.toLowerCase()));

      const matchesDept = isDepartmentScoped && userDept
        ? emp.department === userDept
        : (department === 'All Departments' || emp.department === department);

      const matchesEmp =
        employeeFilter === 'All Employees' || emp.name === employeeFilter;

      const matchesStaffType =
        staffTypeFilter === 'All Staff' ||
        (staffTypeFilter === 'Employees' && !emp.isTrainee) ||
        (staffTypeFilter === 'Trainees' && emp.isTrainee);

      return matchesSearch && matchesDept && matchesEmp && matchesStaffType;
    });
  }, [allEmployees, debouncedSearch, department, employeeFilter, staffTypeFilter, isDepartmentScoped, userDept]);

  // Filtered attendance records for Regular View
  const filteredRecords = useMemo(() => {
    return records.filter((rec) => {
      const matchesSearch =
        !debouncedSearch ||
        rec.name.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        rec.employeeId.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        rec.email.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        (rec.isTrainee && 'trainee'.includes(debouncedSearch.toLowerCase()));

      const matchesDept = isDepartmentScoped && userDept
        ? rec.department === userDept
        : (department === 'All Departments' || rec.department === department);

      const matchesEmp =
        employeeFilter === 'All Employees' || rec.name === employeeFilter;

      const matchesShift =
        shiftFilter === 'All Shifts' || rec.shift === shiftFilter;

      const matchesStatus =
        statusFilter === 'All Status' || rec.status === statusFilter;

      const matchesStaffType =
        staffTypeFilter === 'All Staff' ||
        (staffTypeFilter === 'Employees' && !rec.isTrainee) ||
        (staffTypeFilter === 'Trainees' && rec.isTrainee);

      return matchesSearch && matchesDept && matchesEmp && matchesShift && matchesStatus && matchesStaffType;
    });
  }, [records, debouncedSearch, department, employeeFilter, shiftFilter, statusFilter, staffTypeFilter, isDepartmentScoped, userDept]);

  // Attendance lookup by `${userId || employeeId}_${dateKey}`
  const attendanceLookup = useMemo(() => {
    const map = new Map();
    records.forEach((rec) => {
      if (rec.dateKey) {
        if (rec.userId) map.set(`${rec.userId}_${rec.dateKey}`, rec);
        if (rec.employeeId) map.set(`${rec.employeeId}_${rec.dateKey}`, rec);
      }
    });
    return map;
  }, [records]);

  // Daily List records: merge active roster with saved punches for selectedDateKey
  const selectedDateKey = useMemo(() => formatDateKey(selectedDate), [selectedDate]);
  const todayKey = useMemo(() => formatDateKey(new Date()), []);
  const dailyRecords = useMemo(() => {
    const isFuture = selectedDateKey > todayKey;
    const seenIds = new Set();

    const rosterRows = filteredEmployees.map((emp) => {
      if (emp.userId) seenIds.add(String(emp.userId));
      if (emp.employeeId) seenIds.add(String(emp.employeeId));

      const existing =
        attendanceLookup.get(`${emp.userId}_${selectedDateKey}`) ||
        attendanceLookup.get(`${emp.employeeId}_${selectedDateKey}`);

      if (existing) {
        return existing;
      }

      const isBeforeJoining = emp.joinDateKey && selectedDateKey < emp.joinDateKey;
      let status = 'Absent';
      if (isBeforeJoining) {
        status = 'Not Joined';
      } else if (isFuture) {
        status = 'Scheduled';
      }

      return {
        _id: `daily_${emp.userId || emp.employeeId}_${selectedDateKey}`,
        userId: emp.userId,
        employeeId: emp.employeeId,
        name: emp.name,
        email: emp.email,
        avatar: emp.avatar,
        department: emp.department,
        role: emp.role || '',
        shift: resolveShiftLabel(emp.shift, shiftMap),
        date: selectedDate,
        dateKey: selectedDateKey,
        checkIn: '—',
        checkOut: '—',
        workHours: '—',
        totalHours: 0,
        status,
        isTrainee: emp.isTrainee,
        isVirtual: true,
        rawRecord: null,
      };
    });

    const extraSavedRows = filteredRecords.filter(
      (rec) =>
        rec.dateKey === selectedDateKey &&
        !seenIds.has(String(rec.userId || '')) &&
        !seenIds.has(String(rec.employeeId || ''))
    );

    return [...rosterRows, ...extraSavedRows].filter((rec) => {
      if (statusFilter !== 'All Status' && rec.status !== statusFilter) return false;
      if (shiftFilter !== 'All Shifts' && rec.shift !== shiftFilter) return false;
      return true;
    });
  }, [
    filteredEmployees,
    filteredRecords,
    attendanceLookup,
    selectedDate,
    selectedDateKey,
    todayKey,
    shiftMap,
    statusFilter,
    shiftFilter,
  ]);

  // Paginated records for Regular View
  const totalPages = Math.max(1, Math.ceil(dailyRecords.length / pageSize));
  const paginatedRecords = useMemo(() => {
    const start = (page - 1) * pageSize;
    return dailyRecords.slice(start, start + pageSize);
  }, [dailyRecords, page, pageSize]);

  // Sheet View Month & Days Calculations
  const sheetYear = selectedDate.getFullYear();
  const sheetMonth = selectedDate.getMonth();
  const daysInSheetMonth = useMemo(() => new Date(sheetYear, sheetMonth + 1, 0).getDate(), [sheetYear, sheetMonth]);
  const sheetDays = useMemo(() => {
    const list = [];
    for (let day = 1; day <= daysInSheetMonth; day++) {
      const d = new Date(sheetYear, sheetMonth, day);
      const dayOfWeek = d.getDay();
      list.push({
        dayNumber: day,
        date: d,
        dateKey: formatDateKey(d),
        dayName: WEEKDAY_NAMES[dayOfWeek],
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
      });
    }
    return list;
  }, [sheetYear, sheetMonth, daysInSheetMonth]);

  // Calendar View Grid Calculations
  const calYear = selectedDate.getFullYear();
  const calMonth = selectedDate.getMonth();
  const calendarGrid = useMemo(() => {
    const firstDayOfWeek = new Date(calYear, calMonth, 1).getDay();
    const daysInCurr = new Date(calYear, calMonth + 1, 0).getDate();
    const daysInPrev = new Date(calYear, calMonth, 0).getDate();

    const cells = [];

    // Leading days from previous month
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const dayNum = daysInPrev - i;
      const d = new Date(calYear, calMonth - 1, dayNum);
      cells.push({
        date: d,
        dateKey: formatDateKey(d),
        dayNumber: dayNum,
        isCurrentMonth: false,
        isWeekend: d.getDay() === 0 || d.getDay() === 6,
      });
    }

    // Days in current month
    for (let dayNum = 1; dayNum <= daysInCurr; dayNum++) {
      const d = new Date(calYear, calMonth, dayNum);
      cells.push({
        date: d,
        dateKey: formatDateKey(d),
        dayNumber: dayNum,
        isCurrentMonth: true,
        isWeekend: d.getDay() === 0 || d.getDay() === 6,
      });
    }

    // Trailing days to finish full week row
    const remainder = (7 - (cells.length % 7)) % 7;
    for (let dayNum = 1; dayNum <= remainder; dayNum++) {
      const d = new Date(calYear, calMonth + 1, dayNum);
      cells.push({
        date: d,
        dateKey: formatDateKey(d),
        dayNumber: dayNum,
        isCurrentMonth: false,
        isWeekend: d.getDay() === 0 || d.getDay() === 6,
      });
    }

    return cells;
  }, [calYear, calMonth]);

  // Aggregation per date for Calendar cells (both Present and Absent)
  const calendarDateStats = useMemo(() => {
    const stats = new Map();

    // 1. Tally existing recorded attendance
    filteredRecords.forEach((r) => {
      if (!r.dateKey) return;
      if (!stats.has(r.dateKey)) {
        stats.set(r.dateKey, { present: 0, late: 0, absent: 0, total: 0 });
      }
      const entry = stats.get(r.dateKey);
      entry.total += 1;
      if (r.status === 'Present') entry.present += 1;
      else if (r.status === 'Late' || r.status === 'Half Day') entry.late += 1;
      else if (r.status === 'Absent') entry.absent += 1;
    });

    // 2. Count absent employees for past and current work days across filtered employees
    const staffCount = filteredEmployees.length;
    if (staffCount > 0) {
      calendarGrid.forEach((cell) => {
        const dKey = cell.dateKey;
        if (!dKey) return;

        // Count for workdays on or before today
        if (dKey <= todayKey && !cell.isWeekend) {
          if (!stats.has(dKey)) {
            stats.set(dKey, { present: 0, late: 0, absent: 0, total: 0 });
          }
          const entry = stats.get(dKey);
          const activeStaffOnDate = filteredEmployees.filter(
            (emp) => !emp.joinDateKey || emp.joinDateKey <= dKey
          ).length;
          const attendedOrExplicit = entry.present + entry.late + entry.absent;
          const unrecordedAbsent = Math.max(0, activeStaffOnDate - attendedOrExplicit);
          entry.absent += unrecordedAbsent;
          entry.total = entry.present + entry.late + entry.absent;
        }
      });
    }

    return stats;
  }, [filteredRecords, calendarGrid, filteredEmployees.length, todayKey]);

  // Selected date records for Calendar bottom roster (including both Present and Absent staff)
  const calSelectedDateKey = useMemo(() => formatDateKey(calendarSelectedDate), [calendarSelectedDate]);
  const isSelectedDateWeekend = useMemo(() => {
    const day = calendarSelectedDate.getDay();
    return day === 0 || day === 6;
  }, [calendarSelectedDate]);

  const calSelectedDateRecords = useMemo(() => {
    const isPastOrToday = calSelectedDateKey <= todayKey;

    return filteredEmployees.map((emp) => {
      // Find actual recorded attendance
      const existing =
        attendanceLookup.get(`${emp.userId}_${calSelectedDateKey}`) ||
        attendanceLookup.get(`${emp.employeeId}_${calSelectedDateKey}`);

      if (existing) {
        return existing;
      }

      // Check if employee had not joined yet
      const isBeforeJoining = emp.joinDateKey && calSelectedDateKey < emp.joinDateKey;

      // If no punch record exists: determine virtual status
      let status = 'Absent';
      if (isBeforeJoining) {
        status = 'Not Joined';
      } else if (!isPastOrToday) {
        status = 'Scheduled';
      } else if (isSelectedDateWeekend) {
        status = 'Off';
      }

      return {
        _id: `virtual_${emp.userId || emp.employeeId}_${calSelectedDateKey}`,
        userId: emp.userId,
        employeeId: emp.employeeId,
        name: emp.name,
        email: emp.email,
        avatar: emp.avatar,
        department: emp.department,
        role: emp.role || '',
        shift: resolveShiftLabel(emp.shift, shiftMap),
        checkIn: '—',
        checkOut: '—',
        workHours: '—',
        status,
        dateKey: calSelectedDateKey,
        isVirtual: true,
      };
    }).filter((rec) => {
      if (statusFilter !== 'All Status' && rec.status !== statusFilter) {
        return false;
      }
      if (shiftFilter !== 'All Shifts' && rec.shift !== shiftFilter) {
        return false;
      }
      return true;
    });
  }, [
    filteredEmployees,
    calSelectedDateKey,
    todayKey,
    attendanceLookup,
    isSelectedDateWeekend,
    statusFilter,
    shiftFilter,
  ]);

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const years = new Set();
    for (let y = currentYear - 4; y <= currentYear + 1; y++) years.add(y);
    records.forEach((r) => {
      if (r.date instanceof Date && !isNaN(r.date.getTime())) years.add(r.date.getFullYear());
    });
    years.add(selectedDate.getFullYear());
    return Array.from(years).sort((a, b) => a - b);
  }, [records, selectedDate]);

  // Navigation handlers
  const handleMonthYearChange = (month, year) => {
    const next = new Date(year, month, 1);
    setSelectedDate(next);
    setCalendarSelectedDate(next);
    setPage(1);
  };

  const handlePrevMonth = () => {
    setSelectedDate((prev) => {
      const next = new Date(prev.getFullYear(), prev.getMonth() - 1, 1);
      setCalendarSelectedDate(next);
      return next;
    });
  };

  const handleNextMonth = () => {
    setSelectedDate((prev) => {
      const next = new Date(prev.getFullYear(), prev.getMonth() + 1, 1);
      setCalendarSelectedDate(next);
      return next;
    });
  };

  const handlePrevDay = () => {
    setSelectedDate((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() - 1));
  };

  const handleNextDay = () => {
    setSelectedDate((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 1));
  };

  const handleToday = () => {
    const now = new Date();
    setSelectedDate(now);
    setCalendarSelectedDate(now);
  };

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(dailyRecords.map((r) => r._id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleToggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // CSV Export handling
  const handleExport = () => {
    if (viewMode === 'sheet') {
      // Export Monthly Attendance Sheet Register
      const exportData = filteredEmployees.map((emp) => {
        const row = {
          'Employee ID': emp.employeeId,
          Name: emp.name,
          Department: emp.department,
        };

        let pCount = 0;
        let lCount = 0;
        let hdCount = 0;
        let aCount = 0;
        let totalHrs = 0;

        sheetDays.forEach((dayObj) => {
          const rec = attendanceLookup.get(`${emp.userId}_${dayObj.dateKey}`) || attendanceLookup.get(`${emp.employeeId}_${dayObj.dateKey}`);
          let statusText = '—';
          if (rec) {
            statusText = rec.status;
            if (rec.status === 'Present') pCount++;
            else if (rec.status === 'Late') lCount++;
            else if (rec.status === 'Half Day') hdCount++;
            else if (rec.status === 'Absent') aCount++;
            totalHrs += rec.totalHours || 0;
          } else if (emp.joinDateKey && dayObj.dateKey < emp.joinDateKey) {
            statusText = '—';
          } else if (dayObj.isWeekend) {
            statusText = 'WO';
          } else if (dayObj.dateKey <= todayKey) {
            statusText = 'Absent';
            aCount++;
          }
          row[`Day ${dayObj.dayNumber} (${dayObj.dayName})`] = statusText;
        });

        row['Total Present'] = pCount;
        row['Total Late'] = lCount;
        row['Total Half Day'] = hdCount;
        row['Total Absent'] = aCount;
        row['Total Hours'] = `${totalHrs.toFixed(1)} hrs`;
        return row;
      });

      downloadCsv(`attendance_sheet_${MONTH_NAMES[sheetMonth]}_${sheetYear}.csv`, exportData);
      feedback.success('Monthly attendance register exported');
      return;
    }

    if (viewMode === 'calendar') {
      const calExportData = calSelectedDateRecords.map((rec) => ({
        Date: rec.dateKey,
        'Employee ID': rec.employeeId,
        Name: rec.name,
        Department: rec.department,
        Shift: rec.shift,
        'Check In': rec.checkIn,
        'Check Out': rec.checkOut,
        'Work Hours': rec.workHours,
        Status: rec.status,
      }));
      downloadCsv(`attendance_calendar_${calSelectedDateKey}.csv`, calExportData);
      feedback.success(`Exported attendance for ${calSelectedDateKey}`);
      return;
    }

    // Default Regular View Export
    const exportData = dailyRecords.map((rec) => ({
      'Employee ID': rec.employeeId,
      Name: rec.name,
      Email: rec.email,
      Department: rec.department,
      Shift: rec.shift,
      Date: rec.dateKey,
      'Check In': rec.checkIn,
      'Check Out': rec.checkOut,
      'Work Hours': rec.workHours,
      Status: rec.status,
      'Late Reason': rec.lateReason || rec.rawRecord?.lateReason || '',
      'Early Checkout Reason': rec.earlyCheckoutReason || rec.rawRecord?.earlyCheckoutReason || '',
    }));
    downloadCsv('attendance_records.csv', exportData);
    feedback.success('Attendance records exported');
  };

  const openEditModal = (rec) => {
    setSelectedRecord(rec);
    const raw = rec.rawRecord;
    const initialStatus = ['Present', 'Late', 'Absent'].includes(rec.status)
      ? rec.status
      : 'Present';
    setEditForm({
      status: initialStatus,
      loginTime: toLocalInput(raw?.loginTime),
      logoutTime: toLocalInput(raw?.logoutTime),
      reason: raw?.manualOverrideReason || '',
    });
  };

  const saveEdit = async () => {
    if (!selectedRecord) return;
    const accepted = await feedback.confirm('Do you want to save this attendance update?', {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: 'warning',
    });
    if (!accepted) return;
    setSubmitting(true);
    try {
      const validStatus = ['Present', 'Late', 'Absent'].includes(editForm.status)
        ? editForm.status
        : 'Present';

      if (selectedRecord.rawRecord?._id) {
        await api.patch(`/api/attendance/${selectedRecord.rawRecord._id}`, {
          status: validStatus,
          loginTime: editForm.loginTime || null,
          logoutTime: editForm.logoutTime || null,
          reason: editForm.reason || 'Manual attendance update by admin',
        });
      } else {
        const targetUserId =
          selectedRecord.userId ||
          selectedRecord.id ||
          selectedRecord.user?._id ||
          (typeof selectedRecord.user === 'string' ? selectedRecord.user : null) ||
          selectedRecord.employeeId;

        if (!targetUserId) {
          feedback.error('Unable to identify employee for attendance update');
          return;
        }

        const dateVal = selectedRecord.dateKey ||
          (selectedRecord.date ? new Date(selectedRecord.date).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));

        await api.post('/api/attendance/manual-update', {
          userId: targetUserId,
          employeeId: selectedRecord.employeeId,
          date: dateVal,
          status: validStatus,
          loginTime: editForm.loginTime || null,
          logoutTime: editForm.logoutTime || null,
          reason: editForm.reason || 'Manual attendance update by admin',
        });
      }
      feedback.success(`Attendance updated for ${selectedRecord.name || 'employee'} (Audit log saved)`);
      setSelectedRecord(null);
      load();
    } catch (err) {
      feedback.error(getApiError(err, 'Failed to update attendance'));
    } finally {
      setSubmitting(false);
    }
  };

  // Scope determination: respect Trainee view or filters
  const isTraineeScope = staffTypeFilter === 'Trainees';
  const isEmployeeScope = staffTypeFilter === 'Employees';

  const kpiScopeLabel = isTraineeScope ? 'Total Trainees' : isEmployeeScope ? 'Total Employees' : 'Total Staff';
  const kpiScopeHelper = isTraineeScope ? 'Active trainee roster' : isEmployeeScope ? 'Active employee roster' : 'Active company roster';

  // Determine scoped roster
  const currentScopeEmployees = useMemo(() => {
    return allEmployees.filter((emp) => {
      if (isTraineeScope && !emp.isTrainee) return false;
      if (isEmployeeScope && emp.isTrainee) return false;
      if (department !== 'All Departments' && emp.department !== department) return false;
      return true;
    });
  }, [allEmployees, isTraineeScope, isEmployeeScope, department]);

  // Eligible employees on today's date (joined on or before today)
  const eligibleStaffToday = useMemo(() => {
    return currentScopeEmployees.filter((emp) => !emp.joinDateKey || emp.joinDateKey <= todayKey);
  }, [currentScopeEmployees, todayKey]);

  const totalEmployeesCount = eligibleStaffToday.length;

  // Actual records for today within this scope
  const todayRecordsForScope = useMemo(() => {
    const scopeEmpIds = new Set(
      currentScopeEmployees.flatMap((e) => [
        String(e.id || ''),
        String(e._id || ''),
        String(e.userId || ''),
        String(e.employeeId || ''),
      ].filter(Boolean))
    );
    const scopeNames = new Set(currentScopeEmployees.map((e) => e.name).filter(Boolean));

    return records.filter((r) => {
      if (r.dateKey !== todayKey) return false;
      const uid = String(r.userId || r.rawRecord?.user?._id || r.rawRecord?.user || '');
      const eid = String(r.employeeId || '');
      return scopeEmpIds.has(uid) || scopeEmpIds.has(eid) || (r.name && scopeNames.has(r.name));
    });
  }, [records, todayKey, currentScopeEmployees]);

  const presentToday = todayRecordsForScope.filter(
    (r) => r.status === 'Present' || r.status === 'Late' || r.status === 'Half Day'
  ).length;

  const lateToday = todayRecordsForScope.filter(
    (r) => r.status === 'Late' || r.isLateCheckIn
  ).length;

  const absentToday = Math.max(0, totalEmployeesCount - presentToday);

  if (loading && !records.length) return <LoadingState label="Loading attendance register…" />;
  if (error && !records.length) return <ErrorState message={error} retry={load} />;

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-12">
      {/* 1. Page Header & View Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Attendance Management
          </h1>
        </div>

        {/* View Switcher Controls & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Segmented View Switcher */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200/90 dark:border-slate-700 shadow-2xs">
            <button
              type="button"
              onClick={() => {
                setViewMode('regular');
                setPage(1);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${viewMode === 'regular'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              title="Daily List View"
            >
              <Table size={14} />
              <span>Daily List</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode('sheet');
                setPage(1);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${viewMode === 'sheet'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              title="Monthly Attendance Sheet"
            >
              <FileSpreadsheet size={14} />
              <span>Monthly Sheet</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${viewMode === 'calendar'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              title="Monthly Calendar View"
            >
              <CalendarDays size={14} />
              <span>Calendar</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleExport}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs px-3.5 py-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Download size={14} />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* 2. Top Metric KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
        {/* Total Employees */}
        <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#eff6ff] dark:bg-blue-950/50 text-[#2563eb] dark:text-blue-400 flex items-center justify-center shrink-0">
            <Users size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">{kpiScopeLabel}</span>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight leading-none my-1">
              {totalEmployeesCount}
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
              {kpiScopeHelper}
            </span>
          </div>
        </div>

        {/* Present Today */}
        <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#ecfdf5] dark:bg-emerald-950/50 text-[#10b981] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Present</span>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight leading-none my-1">
              {presentToday}
            </div>
            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 block">
              Recorded present
            </span>
          </div>
        </div>

        {/* Late Today */}
        <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#fffbeb] dark:bg-amber-950/50 text-[#d97706] dark:text-amber-400 flex items-center justify-center shrink-0">
            <Clock size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Late Today</span>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight leading-none my-1">
              {lateToday}
            </div>
            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 block">
              Delayed check-in
            </span>
          </div>
        </div>

        {/* Absent Today */}
        <div className="bg-white dark:bg-slate-900 rounded-xl p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#fef2f2] dark:bg-rose-950/50 text-[#ef4444] dark:text-rose-400 flex items-center justify-center shrink-0">
            <UserX size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">Absent Today</span>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight leading-none my-1">
              {absentToday}
            </div>
            <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400 block">
              Not checked in
            </span>
          </div>
        </div>
      </div>

      {/* 3. Staff Scope & Date Navigator Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'All Staff', label: 'All Staff', count: allEmployees.length },
            { id: 'Employees', label: 'Employees', count: allEmployees.filter((e) => !e.isTrainee).length },
            { id: 'Trainees', label: 'Trainees', count: allEmployees.filter((e) => e.isTrainee).length },
          ].map((scope) => {
            const isActive = staffTypeFilter === scope.id;
            return (
              <button
                key={scope.id}
                type="button"
                onClick={() => {
                  setStaffTypeFilter(scope.id);
                  setPage(1);
                }}
                style={isActive ? { backgroundColor: 'var(--erp-primary, #2563eb)' } : undefined}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${isActive
                  ? 'bg-[#2563eb] text-white shadow-2xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200/70 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
              >
                <span>{scope.label}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${isActive ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                  {scope.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Date / Month & Year Navigator */}
        <div className="flex items-center gap-1.5 self-start sm:self-auto flex-wrap">
          {viewMode === 'regular' ? (
            <>
              <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs flex items-center gap-2">
                <Calendar size={14} className="text-slate-500 dark:text-slate-400 shrink-0" />
                <input
                  type="date"
                  value={formatDateKey(selectedDate)}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const [y, m, d] = e.target.value.split('-').map(Number);
                    setSelectedDate(new Date(y, m - 1, d));
                    setPage(1);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                  aria-label="Filter attendance by date"
                />
              </div>
              <button
                type="button"
                onClick={handlePrevDay}
                title="Previous Day"
                className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-2xs cursor-pointer"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                onClick={handleNextDay}
                title="Next Day"
                className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-2xs cursor-pointer"
              >
                <ChevronRight size={14} />
              </button>
              <button
                type="button"
                onClick={handleToday}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Today
              </button>
            </>
          ) : (
            <>
              <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs flex items-center gap-1.5">
                <Calendar size={14} className="text-slate-500 dark:text-slate-400 shrink-0 ml-1" />
                <select
                  value={selectedDate.getMonth()}
                  onChange={(e) => handleMonthYearChange(Number(e.target.value), selectedDate.getFullYear())}
                  className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer pr-1"
                  aria-label="Filter by month"
                >
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx} className="bg-white dark:bg-slate-900">
                      {name}
                    </option>
                  ))}
                </select>
                <span className="text-slate-300 dark:text-slate-700">/</span>
                <select
                  value={selectedDate.getFullYear()}
                  onChange={(e) => handleMonthYearChange(selectedDate.getMonth(), Number(e.target.value))}
                  className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer pr-1"
                  aria-label="Filter by year"
                >
                  {yearOptions.map((yr) => (
                    <option key={yr} value={yr} className="bg-white dark:bg-slate-900">
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handlePrevMonth}
                title="Previous Month"
                className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-2xs cursor-pointer"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                title="Next Month"
                className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-2xs cursor-pointer"
              >
                <ChevronRight size={14} />
              </button>
              <button
                type="button"
                onClick={handleToday}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Current Month
              </button>
            </>
          )}
        </div>
      </div>

      {/* 4. Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-wrap items-center gap-2.5">
        {/* Department Filter */}
        <div className="relative">
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
            <Building2 size={13} />
          </div>
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            disabled={Boolean(isDepartmentScoped && userDept)}
            className="appearance-none bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl pl-8 pr-8 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors focus:outline-none cursor-pointer disabled:opacity-85 disabled:cursor-not-allowed"
          >
            {isDepartmentScoped && userDept ? (
              <option value={userDept}>{userDept} (Assigned Dept)</option>
            ) : (
              <>
                <option>All Departments</option>
                {uniqueDepartments.map((dept) => (
                  <option key={dept}>{dept}</option>
                ))}
              </>
            )}
          </select>
          <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        </div>

        {/* Employee Filter */}
        <div className="relative">
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
            <User size={13} />
          </div>
          <select
            value={employeeFilter}
            onChange={(e) => setEmployeeFilter(e.target.value)}
            className="appearance-none bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl pl-8 pr-8 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors focus:outline-none cursor-pointer"
          >
            <option>All Employees</option>
            {uniqueEmployeeNames.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        </div>

        {/* Shift Filter (only relevant for Regular table) */}
        {viewMode === 'regular' && (
          <div className="relative">
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
              <Clock size={13} />
            </div>
            <select
              value={shiftFilter}
              onChange={(e) => setShiftFilter(e.target.value)}
              className="appearance-none bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl pl-8 pr-8 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors focus:outline-none cursor-pointer"
            >
              {shiftOptions.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
            <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>
        )}

        {/* Status Filter */}
        <div className="relative">
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
            <Layers size={13} />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="appearance-none bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl pl-8 pr-8 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors focus:outline-none cursor-pointer"
          >
            <option>All Status</option>
            <option>Present</option>
            <option>Late</option>
            <option>Half Day</option>
            <option>Absent</option>
          </select>
          <ChevronDown size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        </div>

        {/* Search Input */}
        <div className="relative flex-1 min-w-0 w-full sm:w-auto sm:min-w-[200px]">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee by name, ID, or email..."
            className="w-full bg-slate-50/70 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500 transition-colors"
          />
        </div>

        {/* Reset Button */}
        <button
          type="button"
          onClick={resetFilters}
          className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl px-3.5 py-2 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <RotateCcw size={13} className="text-slate-500 dark:text-slate-400" />
          <span>Reset</span>
        </button>
      </div>

      {/* 5. VIEW CONTENTS */}

      {/* A. REGULAR VIEW (TABLE) */}
      {viewMode === 'regular' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 pl-4 sm:pl-5 pr-2.5 w-10">
                    <input
                      type="checkbox"
                      checked={
                        selectedIds.length > 0 &&
                        selectedIds.length === dailyRecords.length
                      }
                      onChange={handleSelectAll}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-0 cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-2.5">EMP ID</th>
                  <th className="py-2.5 px-2.5">EMPLOYEE</th>
                  <th className="py-2.5 px-2.5">DEPARTMENT</th>
                  <th className="py-2.5 px-2.5">SHIFT</th>
                  <th className="py-2.5 px-2.5">DATE</th>
                  <th className="py-2.5 px-2.5">CHECK IN</th>
                  <th className="py-2.5 px-2.5">CHECK OUT</th>
                  <th className="py-2.5 px-2.5">WORK HOURS</th>
                  <th className="py-2.5 px-2.5">STATUS</th>
                  <th className="py-2.5 px-2.5">CHECK-IN / OUT REASON</th>
                  <th className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {paginatedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="py-10 text-center text-slate-400 dark:text-slate-500">
                      No attendance records found matching the active filters.
                    </td>
                  </tr>
                ) : (
                  paginatedRecords.map((rec) => {
                    const isSelected = selectedIds.includes(rec._id);
                    return (
                      <tr
                        key={rec._id}
                        className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors ${isSelected ? 'bg-blue-50/30 dark:bg-blue-950/20' : ''
                          }`}
                      >
                        {/* Checkbox */}
                        <td className="py-2.5 pl-4 sm:pl-5 pr-2.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(rec._id)}
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-0 cursor-pointer"
                          />
                        </td>

                        {/* Emp ID */}
                        <td className="py-2.5 px-2.5 font-semibold text-slate-800 dark:text-slate-200">
                          {rec.employeeId}
                        </td>

                        {/* Employee Name + Email */}
                        <td className="py-2.5 px-2.5">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => rec.userId && navigate(`/admin/attendance/${rec.userId}?date=${rec.dateKey || selectedDateKey}`)}
                                className="font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors text-left block leading-tight cursor-pointer"
                              >
                                {rec.name}
                              </button>
                                {rec.isTrainee ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 shadow-2xs shrink-0">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                    Trainee
                                  </span>
                                ) : rec.role ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold capitalize bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 shrink-0">
                                    {rec.role}
                                  </span>
                                ) : null}
                              </div>
                              <span className="text-[11px] text-slate-400 dark:text-slate-500 font-normal block leading-tight mt-0.5 truncate max-w-[180px]">
                                {rec.email}
                              </span>
                            </div>
                        </td>

                        {/* Department */}
                        <td className="py-2.5 px-2.5 font-medium text-slate-700 dark:text-slate-300">
                          {rec.department}
                        </td>

                        {/* Shift Pill */}
                        <td className="py-2.5 px-2.5">
                          {rec.shift === 'Evening' ? (
                            <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#f5f3ff] dark:bg-purple-950/50 text-[#7c3aed] dark:text-purple-400">
                              Evening
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#eff6ff] dark:bg-blue-950/50 text-[#2563eb] dark:text-blue-400">
                              General
                            </span>
                          )}
                        </td>

                        {/* Date */}
                        <td className="py-2.5 px-2.5 font-normal text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {rec.dateKey || '—'}
                        </td>

                        {/* Check In */}
                        <td className="py-2.5 px-2.5 font-normal text-slate-700 dark:text-slate-300">
                          {rec.checkIn}
                        </td>

                        {/* Check Out */}
                        <td className="py-2.5 px-2.5 font-normal text-slate-700 dark:text-slate-300">
                          {rec.checkOut}
                        </td>

                        {/* Work Hours */}
                        <td className="py-2.5 px-2.5 font-normal text-slate-700 dark:text-slate-300">
                          <span className="font-bold text-slate-900 dark:text-slate-100">{rec.workHours}</span>
                        </td>

                        {/* Status Pill */}
                        <td className="py-2.5 px-2.5">
                          {rec.status === 'Present' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#ecfdf5] dark:bg-emerald-950/60 text-[#059669] dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]" />
                              Present
                            </span>
                          )}
                          {rec.status === 'Late' && (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#fffbeb] dark:bg-amber-950/60 text-[#d97706] dark:text-amber-400 border border-amber-200 dark:border-amber-800"
                              title={rec.lateMinutes ? `${rec.lateMinutes} mins late after grace period` : 'Late check-in'}
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-[#f59e0b]" />
                              Late{rec.lateMinutes ? ` (${rec.lateMinutes}m)` : ''}
                            </span>
                          )}
                          {rec.status === 'Half Day' && (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800"
                              title="3 consecutive late check-ins against assigned shift time"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                              Half Day (3rd Late)
                            </span>
                          )}
                          {rec.status === 'Absent' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#fef2f2] dark:bg-rose-950/60 text-[#dc2626] dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#ef4444]" />
                              Absent
                            </span>
                          )}
                          {rec.status === 'Not Joined' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                              Not Joined
                            </span>
                          )}
                          {rec.isEarlyCheckout && (
                            <span
                              className="ml-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                              title="Checked out before completing 7.5 hours"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              Early Check Out
                            </span>
                          )}
                          {rec.status === 'Scheduled' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                              Scheduled
                            </span>
                          )}
                        </td>

                        {/* Late / Early Checkout Reason */}
                        <td className="py-2.5 px-2.5 max-w-[220px]">
                          {(rec.lateReason || rec.rawRecord?.lateReason || rec.earlyCheckoutReason || rec.rawRecord?.earlyCheckoutReason) ? (
                            <div className="space-y-1">
                              {(rec.lateReason || rec.rawRecord?.lateReason) && (
                                <span
                                  className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-snug cursor-help block"
                                  title={`Late Reason: ${rec.lateReason || rec.rawRecord?.lateReason}`}
                                >
                                  {(rec.earlyCheckoutReason || rec.rawRecord?.earlyCheckoutReason) ? 'Late: ' : ''}
                                  {rec.lateReason || rec.rawRecord?.lateReason}
                                </span>
                              )}
                              {(rec.earlyCheckoutReason || rec.rawRecord?.earlyCheckoutReason) && (
                                <span
                                  className="text-[11px] text-amber-700 dark:text-amber-300 line-clamp-2 leading-snug cursor-help block"
                                  title={`Early Check-Out Reason: ${rec.earlyCheckoutReason || rec.rawRecord?.earlyCheckoutReason}`}
                                >
                                  Early Out: {rec.earlyCheckoutReason || rec.rawRecord?.earlyCheckoutReason}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">—</span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => rec.userId && navigate(`/admin/attendance/${rec.userId}?date=${rec.dateKey || selectedDateKey}`)}
                              className="w-8 h-8 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                              title="View Attendance Details"
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(rec)}
                              className="w-8 h-8 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                              title="Edit Record"
                            >
                              <Edit3 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Table Pagination */}
          <div className="p-4 sm:px-6 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Showing {dailyRecords.length === 0 ? 0 : (page - 1) * pageSize + 1} -{' '}
              {Math.min(page * pageSize, dailyRecords.length)} of {dailyRecords.length} records
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ChevronLeft size={14} />
              </button>

              {Array.from({ length: Math.min(5, totalPages) }, (_, idx) => {
                const pageNum = idx + 1;
                const isCurr = page === pageNum;
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setPage(pageNum)}
                    className={`w-8 h-8 rounded-lg font-semibold flex items-center justify-center transition-colors cursor-pointer ${isCurr
                      ? 'bg-[#2563eb] text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                  >
                    {pageNum}
                  </button>
                );
              })}

              {totalPages > 5 && (
                <>
                  <span className="px-1 text-slate-400">...</span>
                  <button
                    type="button"
                    onClick={() => setPage(totalPages)}
                    className={`w-8 h-8 rounded-lg font-semibold flex items-center justify-center transition-colors cursor-pointer ${page === totalPages
                      ? 'bg-[#2563eb] text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                  >
                    {totalPages}
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* B. SHEET VIEW (MONTHLY SPREADSHEET REGISTER) */}
      {viewMode === 'sheet' && (
        <div className="space-y-3">
          {/* Sheet Toolbar & Legend */}
          <div className="bg-white dark:bg-slate-900 rounded-xl p-3 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
            {/* Status Legend */}
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-semibold text-slate-600 dark:text-slate-400">Legend:</span>
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded flex items-center justify-center font-bold text-[10px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">P</span>
                <span className="text-slate-600 dark:text-slate-400">Present</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded flex items-center justify-center font-bold text-[10px] bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-300 dark:border-amber-700">L</span>
                <span className="text-slate-600 dark:text-slate-400">Late</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded flex items-center justify-center font-bold text-[10px] bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300 border border-rose-300 dark:border-rose-700">A</span>
                <span className="text-slate-600 dark:text-slate-400">Absent</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded flex items-center justify-center font-medium text-[10px] bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700">WO</span>
                <span className="text-slate-600 dark:text-slate-400">Weekend Off</span>
              </div>
            </div>

            {/* Total Active Staff in Sheet */}
            <div className="text-slate-500 dark:text-slate-400 font-medium">
              Showing <span className="font-bold text-slate-800 dark:text-slate-200">{filteredEmployees.length}</span> staff members for {MONTH_NAMES[sheetMonth]} {sheetYear}
            </div>
          </div>

          {/* Matrix Table with Sticky Column */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto max-h-[75vh]">
              <table className="w-full text-center border-collapse text-xs select-none">
                <thead className="sticky top-0 z-20 bg-slate-50 dark:bg-slate-800 shadow-2xs">
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {/* Sticky Employee Header */}
                    <th className="sticky left-0 z-30 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-left min-w-[220px] max-w-[260px] border-r border-slate-200 dark:border-slate-700">
                      EMPLOYEE
                    </th>

                    {/* Day Headers (1 to Days In Month) */}
                    {sheetDays.map((dayObj) => (
                      <th
                        key={dayObj.dayNumber}
                        className={`px-1 py-1.5 min-w-[34px] max-w-[38px] border-r border-slate-200/80 dark:border-slate-700 ${dayObj.isWeekend
                          ? 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500'
                          : 'text-slate-700 dark:text-slate-300'
                          }`}
                      >
                        <div className="text-[12px] font-bold">{dayObj.dayNumber}</div>
                        <div className="text-[9px] uppercase font-semibold text-slate-400 dark:text-slate-500">{dayObj.dayName}</div>
                      </th>
                    ))}

                    {/* Summary Columns */}
                    <th className="px-2 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-bold border-r border-slate-200 dark:border-slate-700 min-w-[36px]" title="Total Present">P</th>
                    <th className="px-2 py-2.5 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-bold border-r border-slate-200 dark:border-slate-700 min-w-[36px]" title="Total Late">L</th>
                    <th className="px-2 py-2.5 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 font-bold border-r border-slate-200 dark:border-slate-700 min-w-[36px]" title="Total Absent">A</th>
                    <th className="px-2 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold min-w-[55px]" title="Total Hours Worked">Hours</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={sheetDays.length + 6} className="py-12 text-center text-slate-400 dark:text-slate-500">
                        No employees found matching the current search criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredEmployees.map((emp) => {
                      let pTotal = 0;
                      let lTotal = 0;
                      let aTotal = 0;
                      let hrsTotal = 0;

                      return (
                        <tr key={emp.userId || emp.employeeId} className="hover:bg-blue-50/20 dark:hover:bg-slate-800/40 transition-colors">
                          {/* Sticky Employee Column */}
                          <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-3 py-2 text-left border-r border-slate-200/80 dark:border-slate-800 shadow-xs">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-slate-900 dark:text-white block leading-tight text-xs truncate max-w-[130px]">
                                  {emp.name}
                                </span>
                                {emp.isTrainee ? (
                                  <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200/80 dark:border-amber-800 shrink-0">
                                    Trainee
                                  </span>
                                ) : emp.role ? (
                                  <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-semibold capitalize bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 shrink-0">
                                    {emp.role}
                                  </span>
                                ) : null}
                              </div>
                              <span className="text-[10px] text-slate-400 dark:text-slate-500 block leading-tight mt-0.5">
                                {emp.employeeId} • {emp.department}
                              </span>
                            </div>
                          </td>

                          {/* Days Cells */}
                          {sheetDays.map((dayObj) => {
                            const rec =
                              attendanceLookup.get(`${emp.userId}_${dayObj.dateKey}`) ||
                              attendanceLookup.get(`${emp.employeeId}_${dayObj.dateKey}`);

                            if (rec) {
                              if (rec.status === 'Present') pTotal++;
                              else if (rec.status === 'Late' || rec.status === 'Half Day') lTotal++;
                              else if (rec.status === 'Absent') aTotal++;
                              hrsTotal += rec.totalHours || 0;

                              const isLate = rec.status === 'Late' || rec.status === 'Half Day';
                              const isAbsent = rec.status === 'Absent';

                              let badgeClasses = 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700';
                              let symbol = 'P';

                              if (isLate) {
                                badgeClasses = 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700';
                                symbol = 'L';
                              } else if (isAbsent) {
                                badgeClasses = 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-700';
                                symbol = 'A';
                              }

                              const cellLateReason = rec.lateReason || rec.rawRecord?.lateReason || '';
                              return (
                                <td
                                  key={dayObj.dayNumber}
                                  onClick={() => openEditModal(rec)}
                                  className={`p-1 border-r border-slate-100 dark:border-slate-800 cursor-pointer ${dayObj.isWeekend ? 'bg-slate-50/60 dark:bg-slate-800/40' : ''
                                    }`}
                                  title={`${rec.name} — ${dayObj.dateKey}: ${rec.status} (${rec.checkIn} - ${rec.checkOut})${cellLateReason ? ` | Late Reason: "${cellLateReason}"` : ''} [Click to edit]`}
                                >
                                  <span
                                    className={`relative inline-flex items-center justify-center w-6 h-6 rounded text-[10px] font-bold border transition-transform hover:scale-110 ${badgeClasses}`}
                                  >
                                    {symbol}
                                    {cellLateReason && (
                                      <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-500 ring-1 ring-white dark:ring-slate-900" />
                                    )}
                                  </span>
                                </td>
                              );
                            }

                            // Check if date is before employee / trainee joined
                            const isBeforeJoining = emp.joinDateKey && dayObj.dateKey < emp.joinDateKey;
                            if (isBeforeJoining) {
                              return (
                                <td
                                  key={dayObj.dayNumber}
                                  className="p-1 border-r border-slate-100 dark:border-slate-800 text-slate-300 dark:text-slate-600 font-normal select-none"
                                  title={`${emp.name} — Not joined yet (${dayObj.dateKey} is before joining date ${emp.joinDateKey})`}
                                >
                                  —
                                </td>
                              );
                            }

                            // No attendance record found for this day - generate clickable fallback
                            const isPastOrToday = dayObj.dateKey <= todayKey;
                            const fallbackRec = {
                              id: emp.userId || emp.id || emp._id,
                              _id: emp.userId || emp.id || emp._id,
                              userId: emp.userId || emp.id || emp._id,
                              employeeId: emp.employeeId,
                              name: emp.name,
                              department: emp.department,
                              date: dayObj.dateKey,
                              dateKey: dayObj.dateKey,
                              status: isPastOrToday ? 'Absent' : 'Present',
                              rawRecord: null,
                              isTrainee: emp.isTrainee,
                              rawCandidate: emp.rawCandidate,
                            };

                            if (dayObj.isWeekend) {
                              return (
                                <td
                                  key={dayObj.dayNumber}
                                  onClick={() => openEditModal({ ...fallbackRec, status: 'Present' })}
                                  className="p-1 border-r border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-slate-300 dark:text-slate-600 font-medium text-[10px] cursor-pointer hover:bg-blue-50/50"
                                  title={`Weekend (${dayObj.dateKey}) — Click to mark attendance for ${emp.name}`}
                                >
                                  WO
                                </td>
                              );
                            }

                            // Weekday with no record on or after joining
                            if (isPastOrToday) {
                              aTotal++;
                              return (
                                <td
                                  key={dayObj.dayNumber}
                                  onClick={() => openEditModal(fallbackRec)}
                                  className="p-1 border-r border-slate-100 dark:border-slate-800 cursor-pointer"
                                  title={`${emp.name} — ${dayObj.dateKey}: Absent (No punch record) [Click to update]`}
                                >
                                  <span className="inline-flex items-center justify-center w-6 h-6 rounded text-[10px] font-bold border transition-transform hover:scale-110 bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-700">
                                    A
                                  </span>
                                </td>
                              );
                            }

                            return (
                              <td
                                key={dayObj.dayNumber}
                                onClick={() => openEditModal(fallbackRec)}
                                className="p-1 border-r border-slate-100 dark:border-slate-800 text-slate-300 dark:text-slate-600 font-normal cursor-pointer hover:bg-blue-50/50"
                                title={`${emp.name} — ${dayObj.dateKey}: Click to schedule or mark attendance`}
                              >
                                —
                              </td>
                            );
                          })}

                          {/* Summary Cells */}
                          <td className="px-1.5 py-2 font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/20 border-r border-slate-200/80 dark:border-slate-800">
                            {pTotal}
                          </td>
                          <td className="px-1.5 py-2 font-bold text-amber-700 dark:text-amber-400 bg-amber-50/40 dark:bg-amber-950/20 border-r border-slate-200/80 dark:border-slate-800">
                            {lTotal}
                          </td>
                          <td className="px-1.5 py-2 font-bold text-rose-700 dark:text-rose-400 bg-rose-50/40 dark:bg-rose-950/20 border-r border-slate-200/80 dark:border-slate-800">
                            {aTotal}
                          </td>
                          <td className="px-1.5 py-2 font-semibold text-slate-700 dark:text-slate-300 bg-slate-50/50 dark:bg-slate-800/30">
                            {hrsTotal > 0 ? `${hrsTotal.toFixed(0)}h` : '0h'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* C. CALENDAR VIEW (LEFT CALENDAR + RIGHT DAY ROSTER) */}
      {viewMode === 'calendar' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left: Calendar Month Grid */}
          <div className="xl:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-x-auto p-3 sm:p-4">
            <div className="min-w-[360px]">
              {/* Calendar Weekday Headers */}
            <div className="grid grid-cols-7 gap-1 mb-2 text-center text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {WEEKDAY_NAMES.map((name) => (
                <div key={name} className="py-1">
                  {name}
                </div>
              ))}
            </div>

            {/* Calendar Day Tiles */}
            <div className="grid grid-cols-7 gap-1">
              {calendarGrid.map((cell, idx) => {
                const isSelected = cell.dateKey === calSelectedDateKey;
                const isToday = cell.dateKey === formatDateKey(new Date());
                const dayStats = calendarDateStats.get(cell.dateKey) || { present: 0, late: 0, absent: 0, total: 0 };

                return (
                  <div
                    key={`${cell.dateKey}_${idx}`}
                    onClick={() => setCalendarSelectedDate(cell.date)}
                    className={`min-h-[60px] sm:min-h-[72px] p-1.5 sm:p-2 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/40 ring-2 ring-blue-500/30 shadow-xs'
                        : isToday
                        ? 'border-blue-300 dark:border-blue-700 bg-blue-50/20 dark:bg-blue-950/20 hover:border-blue-400'
                        : cell.isCurrentMonth
                        ? 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/50'
                        : 'border-slate-100 dark:border-slate-800/50 bg-slate-50/50 dark:bg-slate-950/30 opacity-60'
                    }`}
                  >
                    {/* Top Row: Date Number */}
                    <div className="flex items-center justify-between w-full leading-none">
                      <span
                        className={`font-bold flex items-center justify-center shrink-0 ${
                          isToday
                            ? 'w-6 h-6 rounded-full bg-blue-600 text-white text-xs shadow-2xs'
                            : cell.isCurrentMonth
                            ? 'text-xs sm:text-sm text-slate-800 dark:text-slate-100'
                            : 'text-xs sm:text-sm text-slate-400 dark:text-slate-600'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                    </div>

                    {/* Bottom Indicators for the day */}
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      {dayStats.total > 0 ? (
                        <>
                          {dayStats.present > 0 && (
                            <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-1 py-0.5 rounded" title={`${dayStats.present} Present`}>
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                              <span>{dayStats.present}</span>
                              <span className="hidden sm:inline">P</span>
                            </span>
                          )}
                          {dayStats.late > 0 && (
                            <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-1 py-0.5 rounded" title={`${dayStats.late} Late`}>
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                              <span>{dayStats.late}</span>
                              <span className="hidden sm:inline">L</span>
                            </span>
                          )}
                          {dayStats.absent > 0 && (
                            <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 px-1 py-0.5 rounded" title={`${dayStats.absent} Absent`}>
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                              <span>{dayStats.absent}</span>
                              <span className="hidden sm:inline">A</span>
                            </span>
                          )}
                        </>
                      ) : cell.isWeekend ? (
                        <span className="text-[9px] font-medium text-slate-400 dark:text-slate-600">
                          Off
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          </div>

          {/* Right: Day Attendance Roster Breakdown for Selected Date */}
          <div className="xl:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <CalendarDays size={16} className="text-blue-600 dark:text-blue-400" />
                  <span>
                    Attendance Roster —{' '}
                    {calendarSelectedDate.toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Showing {calSelectedDateRecords.length} staff attendance records on this date.
                </p>
              </div>

              {/* Roster Day Stats Pills */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                  {calSelectedDateRecords.filter((r) => r.status === 'Present').length} Present
                </span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
                  {calSelectedDateRecords.filter((r) => r.status === 'Late').length} Late
                </span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                  {calSelectedDateRecords.filter((r) => r.status === 'Absent').length} Absent
                </span>
              </div>
            </div>

            {/* Roster Table with Smooth Scroll */}
            <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 pl-4 sm:pl-5 pr-2.5">EMP ID</th>
                    <th className="py-2.5 px-2.5">EMPLOYEE</th>
                    <th className="py-2.5 px-2.5">DEPARTMENT</th>
                    <th className="py-2.5 px-2.5">SHIFT</th>
                    <th className="py-2.5 px-2.5">CHECK IN</th>
                    <th className="py-2.5 px-2.5">CHECK OUT</th>
                    <th className="py-2.5 px-2.5">WORK HOURS</th>
                    <th className="py-2.5 px-2.5">STATUS</th>
                    <th className="py-2.5 px-2.5">CHECK-IN / OUT REASON</th>
                    <th className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {calSelectedDateRecords.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-400 dark:text-slate-500">
                        No attendance records found for this specific date.
                      </td>
                    </tr>
                  ) : (
                    calSelectedDateRecords.map((rec) => (
                      <tr key={rec._id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-2.5 pl-4 sm:pl-5 pr-2.5 font-semibold text-slate-800 dark:text-slate-200">
                          {rec.employeeId}
                        </td>
                        <td className="py-2.5 px-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full overflow-hidden shrink-0 ring-1 ring-slate-200 dark:ring-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                              {rec.avatar ? (
                                <img
                                  src={rec.avatar}
                                  alt={rec.name}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                    if (e.currentTarget.nextElementSibling) {
                                      e.currentTarget.nextElementSibling.style.display = 'flex';
                                    }
                                  }}
                                />
                              ) : null}
                              <span className={`w-full h-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold text-[10px] ${rec.avatar ? 'hidden' : 'flex'}`}>
                                {rec.name?.slice(0, 2).toUpperCase()}
                              </span>
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-bold text-slate-900 dark:text-white block leading-tight">
                                  {rec.name}
                                </span>
                                {rec.isTrainee ? (
                                  <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200/80 dark:border-amber-800 shrink-0">
                                    Trainee
                                  </span>
                                ) : rec.role ? (
                                  <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-semibold capitalize bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 shrink-0">
                                    {rec.role}
                                  </span>
                                ) : null}
                              </div>
                              <span className="text-[11px] text-slate-400 dark:text-slate-500 block leading-tight mt-0.5">
                                {rec.email}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 font-medium text-slate-700 dark:text-slate-300">
                          {rec.department}
                        </td>
                        <td className="py-2.5 px-2.5">
                          <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#eff6ff] dark:bg-blue-950/50 text-[#2563eb] dark:text-blue-400">
                            {rec.shift}
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 text-slate-700 dark:text-slate-300">
                          {rec.checkIn}
                        </td>
                        <td className="py-2.5 px-2.5 text-slate-700 dark:text-slate-300">
                          {rec.checkOut}
                        </td>
                        <td className="py-2.5 px-2.5 text-slate-700 dark:text-slate-300 font-medium">
                          {rec.workHours}
                        </td>
                        <td className="py-2.5 px-2.5">
                          {rec.status === 'Present' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#ecfdf5] dark:bg-emerald-950/60 text-[#059669] dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]" />
                              Present
                            </span>
                          )}
                          {rec.status === 'Late' && (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#fffbeb] dark:bg-amber-950/60 text-[#d97706] dark:text-amber-400 border border-amber-200 dark:border-amber-800"
                              title={rec.lateMinutes ? `${rec.lateMinutes} mins late after grace period` : 'Late check-in'}
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-[#f59e0b]" />
                              Late{rec.lateMinutes ? ` (${rec.lateMinutes}m)` : ''}
                            </span>
                          )}
                          {rec.status === 'Half Day' && (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800"
                              title="3 consecutive late check-ins against assigned shift time"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                              Half Day (3rd Late)
                            </span>
                          )}
                          {rec.status === 'Absent' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#fef2f2] dark:bg-rose-950/60 text-[#dc2626] dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#ef4444]" />
                              Absent
                            </span>
                          )}
                          {rec.status === 'Not Joined' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                              Not Joined
                            </span>
                          )}
                          {rec.isEarlyCheckout && (
                            <span
                              className="ml-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                              title="Checked out before completing 7.5 hours"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              Early Check Out
                            </span>
                          )}
                          {rec.status === 'Scheduled' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                              Scheduled
                            </span>
                          )}
                          {rec.status === 'Off' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                              Weekend Off
                            </span>
                          )}
                          {rec.status === 'Scheduled' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700">
                              Scheduled
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 max-w-[200px]">
                          {(rec.lateReason || rec.rawRecord?.lateReason || rec.earlyCheckoutReason || rec.rawRecord?.earlyCheckoutReason) ? (
                            <div className="space-y-1">
                              {(rec.lateReason || rec.rawRecord?.lateReason) && (
                                <span
                                  className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-snug cursor-help block"
                                  title={`Late Reason: ${rec.lateReason || rec.rawRecord?.lateReason}`}
                                >
                                  {(rec.earlyCheckoutReason || rec.rawRecord?.earlyCheckoutReason) ? 'Late: ' : ''}
                                  {rec.lateReason || rec.rawRecord?.lateReason}
                                </span>
                              )}
                              {(rec.earlyCheckoutReason || rec.rawRecord?.earlyCheckoutReason) && (
                                <span
                                  className="text-[11px] text-amber-700 dark:text-amber-300 line-clamp-2 leading-snug cursor-help block"
                                  title={`Early Check-Out Reason: ${rec.earlyCheckoutReason || rec.rawRecord?.earlyCheckoutReason}`}
                                >
                                  Early Out: {rec.earlyCheckoutReason || rec.rawRecord?.earlyCheckoutReason}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">—</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-4 sm:pr-5 pl-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => openEditModal(rec)}
                            className="w-8 h-8 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer"
                            title={`Update Attendance for ${rec.name}`}
                          >
                            <Edit3 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Edit Attendance Modal */}
      <Modal
        open={Boolean(selectedRecord)}
        title="Update Attendance Status"
        subtitle={
          selectedRecord ? (
            <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 flex-wrap">
              <span className="font-semibold text-slate-800 dark:text-slate-200">{selectedRecord.name}</span>
              <span>•</span>
              <span className="text-slate-600 dark:text-slate-300 font-medium">
                {selectedRecord.dateKey || (selectedRecord.date ? new Date(selectedRecord.date).toISOString().slice(0, 10) : 'Today')}
              </span>
              <span>•</span>
              <span className="text-blue-600 dark:text-blue-400 font-medium">{selectedRecord.department || 'Staff'}</span>
            </div>
          ) : null
        }
        onClose={() => setSelectedRecord(null)}
        footer={
          <>
            <ToolbarButton onClick={() => setSelectedRecord(null)}>Cancel</ToolbarButton>
            <ToolbarButton primary disabled={submitting} onClick={saveEdit}>
              {submitting ? 'Saving & Logging…' : 'Save & Log Update'}
            </ToolbarButton>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          {(selectedRecord?.lateReason || selectedRecord?.rawRecord?.lateReason) && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  Late Check-in Reason
                </span>
                {selectedRecord?.lateMinutes > 0 && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300">
                    {selectedRecord.lateMinutes}m late
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                {selectedRecord.lateReason || selectedRecord.rawRecord?.lateReason}
              </p>
            </div>
          )}

          {(selectedRecord?.earlyCheckoutReason || selectedRecord?.rawRecord?.earlyCheckoutReason) && (
            <div className="p-3 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800/70">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-400">
                  Early Check-Out Reason
                </span>
              </div>
              <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
                {selectedRecord.earlyCheckoutReason || selectedRecord.rawRecord?.earlyCheckoutReason}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Attendance Status <span className="text-rose-500">*</span>
              </label>
              <select
                className="w-full bg-slate-50 dark:bg-slate-900/80 border border-slate-200/90 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 transition cursor-pointer"
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
              >
                <option value="Present">Present (Full Day)</option>
                <option value="Late">Late Check-in</option>
                <option value="Absent">Absent</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Check In Time
              </label>
              <input
                type="datetime-local"
                className="w-full bg-slate-50 dark:bg-slate-900/80 border border-slate-200/90 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 transition"
                value={editForm.loginTime}
                onChange={(e) => setEditForm({ ...editForm, loginTime: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Check Out Time
              </label>
              <input
                type="datetime-local"
                className="w-full bg-slate-50 dark:bg-slate-900/80 border border-slate-200/90 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 transition"
                value={editForm.logoutTime}
                onChange={(e) => setEditForm({ ...editForm, logoutTime: e.target.value })}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Reason / Note for Manual Update
              </label>
              <input
                type="text"
                placeholder="Enter reason for attendance update..."
                className="w-full bg-slate-50 dark:bg-slate-900/80 border border-slate-200/90 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-blue-500 transition"
                value={editForm.reason || ''}
                onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })}
              />
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default ManageAttendance;
