import { useEffect, useState } from 'react';
import {
  Coffee,
  Paintbrush,
  Route,
  Shield,
  WalletCards,
  Wrench,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api, { asArray, getApiError } from '../lib/api';
import {
  ErrorState,
  LoadingState,
  PageHeader,
} from '../components/ui/EnterpriseUI';

const options = [
  {
    type: 'appearance',
    name: 'Appearance & Theme',
    description: 'Profile-backed colors, typography, layout density, and system surfaces.',
    icon: Paintbrush,
    path: '/settings/appearance',
    personal: true,
  },
  {
    type: 'accounts',
    name: 'Accounts & Integrations',
    description: 'Payment, messaging, and external third-party service connections.',
    icon: Shield,
    path: '/accounts-config',
  },
  {
    type: 'breaks',
    name: 'Break Automation',
    description: 'Reusable break types, durations, and workforce break policy settings.',
    icon: Coffee,
    path: '/break-config',
  },
  {
    type: 'daily-breaks',
    name: 'Daily Break Schedule',
    description: 'Monitor daily employee breaks, durations, and live break records.',
    icon: Coffee,
    path: '/manage-breaks',
  },
  {
    type: 'shifts',
    name: 'Shift Management',
    description: 'Shift schedules, grace periods, rosters, and employee assignments.',
    icon: Wrench,
    path: '/manage-shift',
  },
  {
    type: 'routes',
    name: 'Route Configuration',
    description: 'Configure and assign sidebar navigation menu access for each employee.',
    icon: Route,
    path: '/manage-routes',
    personal: true,
  },
  {
    type: 'salary',
    name: 'Salary Configuration',
    description: 'Employee salary structure, base compensation, allowances, and deductions.',
    icon: WalletCards,
    path: '/salary-config',
    personal: true,
  },
];

const ConfigurationList = () => {
  const navigate = useNavigate();
  const [_records, setRecords] = useState([]);
  const [state, setState] = useState({ loading: true, error: '' });

  const load = async () => {
    setState({ loading: true, error: '' });
    try {
      const { data } = await api.get('/api/settings');
      setRecords(asArray(data));
      setState({ loading: false, error: '' });
    } catch (error) {
      setState({
        loading: false,
        error: getApiError(error, 'Unable to load system configurations'),
      });
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (state.loading) return <LoadingState label="Loading system configuration…" />;
  if (state.error) return <ErrorState message={state.error} retry={load} />;

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      {/* 1. Page Header */}
      <PageHeader
        title="Configuration List"
        breadcrumbs={['System & Config', 'Configuration List']}
      />

      {/* 2. Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5 lg:gap-6">
        {options.map((option) => {
          const Icon = option.icon;

          return (
            <button
              key={option.type}
              type="button"
              onClick={() => navigate(option.path)}
              style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
              className="aspect-square rounded-2xl p-5 sm:p-6 lg:p-8 flex flex-col items-center justify-center text-center gap-3.5 sm:gap-4 lg:gap-5 shadow-sm hover:opacity-95 hover:shadow-md transition-all cursor-pointer border border-white/15"
            >
              <div className="w-12 h-12 sm:w-14 sm:h-14 md:w-16 md:h-16 lg:w-20 lg:h-20 rounded-2xl bg-white/15 text-white flex items-center justify-center shrink-0">
                <Icon className="w-6 h-6 sm:w-7 sm:h-7 md:w-8 md:h-8 lg:w-9 lg:h-9" />
              </div>
              <h3 className="text-xs sm:text-sm md:text-base lg:text-lg font-bold text-white leading-snug">{option.name}</h3>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default ConfigurationList;
