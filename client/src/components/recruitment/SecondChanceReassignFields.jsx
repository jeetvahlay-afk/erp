import { useEffect, useId, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import api, { asArray } from '../../lib/api';

const FALLBACK_DEPARTMENTS = [
  'Technology',
  'Engineering',
  'Operations',
  'Human Resources',
  'Sales',
  'Marketing',
  'Finance',
];

const DEFAULT_ROLE_SUGGESTIONS = [
  'Software Trainee',
  'Fullstack Developer',
  'Frontend Developer',
  'Backend Developer',
  'Sales Executive',
  'Business Development Executive',
  'Operations Executive',
  'HR Executive',
  'Customer Support Executive',
  'Digital Marketing Executive',
];

const SecondChanceReassignFields = ({
  department,
  onDepartmentChange,
  roleValue,
  onRoleChange,
  originalDepartment = '',
  originalRole = '',
}) => {
  const [departments, setDepartments] = useState([]);
  const [roleSuggestions, setRoleSuggestions] = useState(DEFAULT_ROLE_SUGGESTIONS);
  const roleListId = useId();

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      api.get('/api/departments'),
      api.get('/api/roles'),
    ]).then(([deptRes, roleRes]) => {
      if (!active) return;

      const deptNames = deptRes.status === 'fulfilled'
        ? asArray(deptRes.value?.data).map((d) => String(d?.name || '').trim()).filter(Boolean)
        : [];
      setDepartments(deptNames.length > 0 ? deptNames : FALLBACK_DEPARTMENTS);

      const loadedRoles = roleRes.status === 'fulfilled'
        ? asArray(roleRes.value?.data)
            .map((r) => String(r?.label || r?.name || '').trim())
            .filter(Boolean)
        : [];
      const mergedRoles = [...new Set([...DEFAULT_ROLE_SUGGESTIONS, ...loadedRoles])];
      setRoleSuggestions(mergedRoles);
    });
    return () => {
      active = false;
    };
  }, []);

  const deptOptions = [...new Set([
    ...departments,
    ...(originalDepartment ? [originalDepartment] : []),
    ...(department ? [department] : []),
  ].filter(Boolean))];

  const deptChanged = Boolean(department && department !== (originalDepartment || ''));
  const roleChanged = Boolean(roleValue?.trim() && roleValue.trim() !== (originalRole || '').trim());

  return (
    <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Reassign Department &amp; Role (Optional)
        </span>
        {(deptChanged || roleChanged) && (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
            Will Update
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Department
          </label>
          <select
            value={department}
            onChange={(e) => onDepartmentChange?.(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
          >
            {deptOptions.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Candidate Role / Position
          </label>
          <input
            type="text"
            list={roleListId}
            value={roleValue}
            onChange={(e) => onRoleChange?.(e.target.value)}
            placeholder="e.g. Sales Executive, Operations..."
            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
          />
          <datalist id={roleListId}>
            {roleSuggestions.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>
      </div>

      {(deptChanged || roleChanged) && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300 font-medium pt-0.5">
          {deptChanged && (
            <span className="inline-flex items-center gap-1">
              <span>{originalDepartment || 'Unassigned'}</span>
              <ArrowRight size={11} />
              <strong>{department}</strong>
            </span>
          )}
          {deptChanged && roleChanged && <span>·</span>}
          {roleChanged && (
            <span className="inline-flex items-center gap-1">
              <span>{originalRole || 'Unassigned'}</span>
              <ArrowRight size={11} />
              <strong>{roleValue.trim()}</strong>
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default SecondChanceReassignFields;
