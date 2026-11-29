import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  GraduationCap,
  ImagePlus,
  Plus,
  Save,
  Trash2,
  Upload,
  User,
  Users,
  Briefcase,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { asArray, getApiError } from '../lib/api';
import { feedback } from '../lib/feedback';
import {
  ErrorState,
  LoadingState,
  PageHeader,
  ToolbarButton,
} from '../components/ui/EnterpriseUI';

const blank = {
  firstName: '',
  lastName: '',
  email: '',
  username: '',
  phone: '',
  emergencyName: '',
  emergencyPhone: '',
  currentAddress: '',
  permanentAddress: '',
  dob: '',
  gender: '',
  bloodGroup: '',
  role: 'user',
  department: '',
  designation: '',
  joiningDate: '',
  employmentType: 'Full Time',
  company: '',
  shift: '',
  isActive: true,
  separationType: '',
  exitDate: '',
  exitReason: '',
  bio: '',
  bankInformation: {
    bankName: '',
    accountName: '',
    accountNumber: '',
    ifscCode: '',
    branchName: '',
  },
  familyInformation: [],
  education: [],
  experience: [],
};

const dateInput = (value) => (value ? new Date(value).toISOString().slice(0, 10) : '');

const tabs = [
  { id: 'basic', label: 'Basic Information', icon: User },
  { id: 'bank', label: 'Bank Information', icon: Banknote },
  { id: 'family', label: 'Family Information', icon: Users },
  { id: 'education', label: 'Education Details', icon: GraduationCap },
  { id: 'experience', label: 'Experience', icon: Briefcase },
];

const EditEmployee = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const [tab, setTab] = useState('basic');
  const [form, setForm] = useState(blank);
  const [roles, setRoles] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [preview, setPreview] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [state, setState] = useState({ loading: true, saving: false, error: '' });

  const load = async () => {
    setState({ loading: true, saving: false, error: '' });
    try {
      const [employeeResponse, roleResponse, departmentResponse, shiftResponse] =
        await Promise.all([
          api.get(`/api/users/${id}`),
          api.get('/api/roles'),
          api.get('/api/departments'),
          api.get('/api/settings/shifts'),
        ]);
      const employee = employeeResponse.data;
      setForm({
        ...blank,
        ...employee,
        firstName: employee.firstName || employee.name?.split(' ')[0] || '',
        lastName: employee.lastName || employee.name?.split(' ').slice(1).join(' ') || '',
        dob: dateInput(employee.dob),
        joiningDate: dateInput(employee.joiningDate),
        isActive: employee.isActive !== false,
        separationType: employee.separationType || '',
        exitDate: dateInput(employee.exitDate),
        exitReason: employee.exitReason || '',
        bankInformation: {
          bankName: employee.bankInformation?.bankName || '',
          accountName: employee.bankInformation?.accountName || '',
          accountNumber: employee.bankInformation?.accountNumber || '',
          ifscCode: employee.bankInformation?.ifscCode || '',
          branchName: employee.bankInformation?.branchName || '',
        },
        familyInformation: (employee.familyInformation || []).map((item) => ({
          ...item,
          dob: dateInput(item.dob),
        })),
        education: (employee.education || []).map((item) => ({
          ...item,
          startDate: dateInput(item.startDate),
          endDate: dateInput(item.endDate),
        })),
        experience: (employee.experience || []).map((item) => ({
          ...item,
          startDate: dateInput(item.startDate),
          endDate: dateInput(item.endDate),
        })),
      });
      setRoles(asArray(roleResponse.data));
      setDepartments(asArray(departmentResponse.data));
      setShifts(asArray(shiftResponse.data));
      const avatarUrl = employee.profileImage
        ? (/^(https?:|data:|blob:|\/)/.test(employee.profileImage)
            ? employee.profileImage
            : `/uploads/avatars/${employee.profileImage}`)
        : '';
      setPreview(avatarUrl);
      setState({ loading: false, saving: false, error: '' });
    } catch (error) {
      setState({
        loading: false,
        saving: false,
        error: getApiError(error, 'Unable to load employee'),
      });
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const setField = (name, value) => setForm((current) => ({ ...current, [name]: value }));

  const addFamilyMember = () => {
    setForm((current) => ({
      ...current,
      familyInformation: [
        ...current.familyInformation,
        { name: '', relationship: '', phone: '', dob: '' },
      ],
    }));
  };

  const updateFamilyMember = (index, key, value) => {
    setForm((current) => {
      const updated = [...current.familyInformation];
      updated[index] = { ...updated[index], [key]: value };
      return { ...current, familyInformation: updated };
    });
  };

  const removeFamilyMember = (index) => {
    setForm((current) => ({
      ...current,
      familyInformation: current.familyInformation.filter((_, i) => i !== index),
    }));
  };

  const addEducation = () => {
    setForm((current) => ({
      ...current,
      education: [
        ...current.education,
        {
          institution: '',
          degree: '',
          fieldOfStudy: '',
          startDate: '',
          endDate: '',
          grade: '',
        },
      ],
    }));
  };

  const updateEducation = (index, key, value) => {
    setForm((current) => {
      const updated = [...current.education];
      updated[index] = { ...updated[index], [key]: value };
      return { ...current, education: updated };
    });
  };

  const removeEducation = (index) => {
    setForm((current) => ({
      ...current,
      education: current.education.filter((_, i) => i !== index),
    }));
  };

  const addExperience = () => {
    setForm((current) => ({
      ...current,
      experience: [
        ...current.experience,
        { company: '', designation: '', startDate: '', endDate: '', description: '' },
      ],
    }));
  };

  const updateExperience = (index, key, value) => {
    setForm((current) => {
      const updated = [...current.experience];
      updated[index] = { ...updated[index], [key]: value };
      return { ...current, experience: updated };
    });
  };

  const removeExperience = (index) => {
    setForm((current) => ({
      ...current,
      experience: current.experience.filter((_, i) => i !== index),
    }));
  };

  const chooseImage = async (file) => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      feedback.error('Profile image must be below 4 MB.');
      return;
    }
    const localUrl = URL.createObjectURL(file);
    setPreview(localUrl);

    const payload = new FormData();
    payload.append('profileImage', file);
    setUploadingAvatar(true);
    try {
      const res = await api.post(`/api/users/${id}/avatar`, payload);
      feedback.success('Profile photo updated successfully.');
      if (res.data?.profileImage) {
        setPreview(`/uploads/avatars/${res.data.profileImage}?t=${Date.now()}`);
        setForm((cur) => ({ ...cur, profileImage: res.data.profileImage }));
      }
    } catch (err) {
      feedback.error(getApiError(err, 'Failed to update profile photo'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const removeImage = async () => {
    const accepted = await feedback.confirm('Do you want to remove this profile photo?', {
      title: 'Confirm Action',
      confirmLabel: 'Yes',
      cancelLabel: 'No',
      tone: 'danger',
    });
    if (!accepted) return;
    setUploadingAvatar(true);
    try {
      await api.delete(`/api/users/${id}/avatar`);
      setPreview('');
      setForm((cur) => ({ ...cur, profileImage: '' }));
      feedback.success('Profile photo removed.');
    } catch (err) {
      feedback.error(getApiError(err, 'Failed to remove profile photo'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const submit = async () => {
    if (!form.firstName.trim() || !form.lastName.trim() || !form.email.trim()) {
      feedback.error('First name, last name, and email are required.');
      return;
    }
    setState((current) => ({ ...current, saving: true }));
    try {
      await api.put(`/api/users/${id}`, {
        ...form,
        baseSalary: Number(form.baseSalary || 0),
      });
      feedback.success('Employee updated successfully.');
      navigate(`/employee/${id}`);
    } catch (error) {
      feedback.error(getApiError(error, 'Unable to update employee'));
    } finally {
      setState((current) => ({ ...current, saving: false }));
    }
  };

  if (state.loading) return <LoadingState label="Loading employee record…" />;
  if (state.error) return <ErrorState message={state.error} retry={load} />;

  const inputClass =
    'w-full bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-blue-500 transition-colors';
  const labelClass = 'block text-xs font-semibold text-slate-700 mb-1.5';

  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-4.5 w-full max-w-[1920px] mx-auto text-slate-800 dark:text-slate-100 pb-10">
      {/* 1. Page Header */}
      <PageHeader
        title="Edit Employee"
        breadcrumbs={[
          'HR Management',
          'Employee Directory',
          form.name || `${form.firstName} ${form.lastName}`,
          'Edit',
        ]}
        actions={
          <>
            <ToolbarButton icon={ArrowLeft} onClick={() => navigate(-1)}>
              Back
            </ToolbarButton>
            <ToolbarButton
              primary
              icon={Save}
              disabled={state.saving}
              onClick={submit}
            >
              {state.saving ? 'Saving…' : 'Save Changes'}
            </ToolbarButton>
          </>
        }
      />

      {/* 2. Navigation Tab Bar */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs p-1.5 flex items-center justify-between gap-1 overflow-hidden no-scrollbar">
        {tabs.map((t) => {
          const Icon = t.icon;
          const isActive = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              style={isActive ? { backgroundColor: 'var(--erp-primary, #2563eb)' } : undefined}
              className={`flex-1 flex items-center justify-center gap-1.5 sm:gap-2 py-2 px-2 sm:px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                isActive
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon size={14} />
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3. Form Content Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 sm:p-7">
        {/* TAB 1: BASIC INFORMATION */}
        {tab === 'basic' && (
          <div className="space-y-8">
            {/* Profile Image Section */}
            <div>
              <div className="mb-4 pb-2 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Profile Image</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Photo displayed on employee profile card, directory, and system badges.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 p-4 rounded-2xl bg-slate-50/70 border border-slate-200/80">
                <div className="w-16 h-16 rounded-full border-2 border-dashed border-slate-300 bg-slate-100 flex items-center justify-center overflow-hidden shrink-0 shadow-2xs relative">
                  {preview ? (
                    <img
                      src={preview}
                      alt={form.firstName || 'Preview'}
                      className="w-full h-full object-cover"
                      onError={() => setPreview('')}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-600 via-indigo-600 to-rose-500 text-white font-bold text-base">
                      {((form.firstName?.[0] || '') + (form.lastName?.[0] || '')).toUpperCase() || <ImagePlus size={22} className="text-white/80" />}
                    </div>
                  )}
                </div>
                <div className="space-y-1.5">
                  <strong className="block text-xs font-bold text-slate-800">
                    {preview ? 'Change employee photo' : 'Upload employee photo'}
                  </strong>
                  <span className="block text-[11px] text-slate-400">
                    JPEG, PNG, or WebP up to 4 MB
                  </span>
                  <div className="flex items-center gap-2 pt-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer shadow-2xs">
                      <Upload size={13} />
                      <span>{uploadingAvatar ? 'Uploading…' : preview ? 'Change Photo' : 'Choose File'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        hidden
                        disabled={uploadingAvatar}
                        onChange={(e) => chooseImage(e.target.files?.[0])}
                      />
                    </label>
                    {preview && (
                      <button
                        type="button"
                        disabled={uploadingAvatar}
                        onClick={removeImage}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Trash2 size={13} />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Personal Information Section */}
            <div>
              <div className="mb-4 pb-2 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Personal Information</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Individual identity and direct contact details.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>
                    First Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    className={inputClass}
                    value={form.firstName}
                    onChange={(e) => setField('firstName', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    Last Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    className={inputClass}
                    value={form.lastName}
                    onChange={(e) => setField('lastName', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    Email Address <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    className={inputClass}
                    value={form.email}
                    onChange={(e) => setField('email', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Username</label>
                  <input
                    className={inputClass}
                    value={form.username || ''}
                    onChange={(e) => setField('username', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Phone Number</label>
                  <input
                    className={inputClass}
                    value={form.phone || ''}
                    onChange={(e) => setField('phone', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Date of Birth</label>
                  <input
                    type="date"
                    className={inputClass}
                    value={form.dob}
                    onChange={(e) => setField('dob', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Gender</label>
                  <select
                    className={inputClass}
                    value={form.gender || ''}
                    onChange={(e) => setField('gender', e.target.value)}
                  >
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Blood Group</label>
                  <select
                    className={inputClass}
                    value={form.bloodGroup || ''}
                    onChange={(e) => setField('bloodGroup', e.target.value)}
                  >
                    <option value="">Select Blood Group</option>
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Emergency Contact Name</label>
                  <input
                    className={inputClass}
                    value={form.emergencyName || ''}
                    onChange={(e) => setField('emergencyName', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Emergency Contact Phone</label>
                  <input
                    className={inputClass}
                    value={form.emergencyPhone || ''}
                    onChange={(e) => setField('emergencyPhone', e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Current Address</label>
                  <textarea
                    rows={2}
                    className={inputClass}
                    value={form.currentAddress || ''}
                    onChange={(e) => setField('currentAddress', e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Permanent Address</label>
                  <textarea
                    rows={2}
                    className={inputClass}
                    value={form.permanentAddress || ''}
                    onChange={(e) => setField('permanentAddress', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Employment Details Section */}
            <div>
              <div className="mb-4 pb-2 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Employment Details</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Organizational role, department, and work assignment.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Employee ID</label>
                  <input
                    className={inputClass}
                    value={form.employeeId || ''}
                    onChange={(e) => setField('employeeId', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Joining Date</label>
                  <input
                    type="date"
                    className={inputClass}
                    value={form.joiningDate}
                    onChange={(e) => setField('joiningDate', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Access Role</label>
                  <select
                    className={inputClass}
                    value={form.role}
                    onChange={(e) => setField('role', e.target.value)}
                  >
                    {roles
                      .filter((r) => r.isActive !== false)
                      .map((r) => (
                        <option key={r._id} value={r.name}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Job Designation</label>
                  <input
                    className={inputClass}
                    value={form.designation || ''}
                    onChange={(e) => setField('designation', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Department</label>
                  <select
                    className={inputClass}
                    value={form.department || ''}
                    onChange={(e) => setField('department', e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {departments.map((d) => (
                      <option key={d._id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Employment Type</label>
                  <select
                    className={inputClass}
                    value={form.employmentType}
                    onChange={(e) => setField('employmentType', e.target.value)}
                  >
                    {['Full Time', 'Part Time', 'Contract', 'Probation', 'Intern'].map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Shift Schedule</label>
                  <select
                    className={inputClass}
                    value={form.shift || ''}
                    onChange={(e) => setField('shift', e.target.value)}
                  >
                    <option value="">No shift assigned</option>
                    {shifts.map((s) => (
                      <option key={s.id || s._id} value={s.id || s._id}>
                        {s.shiftName || s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Company Entity</label>
                  <input
                    className={inputClass}
                    value={form.company || ''}
                    onChange={(e) => setField('company', e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Employment Status</label>
                  <select
                    className={inputClass}
                    value={form.isActive ? 'Active' : (form.separationType || 'Inactive')}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'Active') {
                        setForm((prev) => ({
                          ...prev,
                          isActive: true,
                          separationType: '',
                          exitDate: '',
                          exitReason: '',
                        }));
                      } else {
                        setForm((prev) => ({
                          ...prev,
                          isActive: false,
                          separationType: val,
                          exitDate: prev.exitDate || new Date().toISOString().slice(0, 10),
                        }));
                      }
                    }}
                  >
                    <option value="Active">Active</option>
                    <option value="Resigned">Resigned</option>
                    <option value="Terminated">Terminated</option>
                    <option value="Absconded">Absconded</option>
                    <option value="Retired">Retired</option>
                    <option value="Contract Ended">Contract Ended</option>
                    <option value="Inactive">Other Inactive</option>
                  </select>
                </div>
                {!form.isActive && (
                  <div>
                    <label className={labelClass}>Exit Date</label>
                    <input
                      type="date"
                      className={inputClass}
                      value={form.exitDate || ''}
                      onChange={(e) => setField('exitDate', e.target.value)}
                    />
                  </div>
                )}
                {!form.isActive && (
                  <div className="sm:col-span-2">
                    <label className={labelClass}>Separation Reason / Remarks</label>
                    <input
                      className={inputClass}
                      value={form.exitReason || ''}
                      onChange={(e) => setField('exitReason', e.target.value)}
                      placeholder="Enter separation reason or remarks..."
                    />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label className={labelClass}>Biography / About Employee</label>
                  <textarea
                    rows={3}
                    className={inputClass}
                    value={form.bio || ''}
                    onChange={(e) => setField('bio', e.target.value)}
                    placeholder="Enter background or profile description..."
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: BANK INFORMATION */}
        {tab === 'bank' && (
          <div className="space-y-6">
            <div className="pb-2 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Bank Account Details</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Official bank coordinates for payroll disbursements.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Bank Name</label>
                <input
                  className={inputClass}
                  value={form.bankInformation.bankName}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      bankInformation: {
                        ...form.bankInformation,
                        bankName: e.target.value,
                      },
                    })
                  }
                  placeholder="Enter bank name"
                />
              </div>
              <div>
                <label className={labelClass}>Account Holder Name</label>
                <input
                  className={inputClass}
                  value={form.bankInformation.accountName}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      bankInformation: {
                        ...form.bankInformation,
                        accountName: e.target.value,
                      },
                    })
                  }
                  placeholder="Enter account holder name"
                />
              </div>
              <div>
                <label className={labelClass}>Account Number</label>
                <input
                  className={inputClass}
                  value={form.bankInformation.accountNumber}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      bankInformation: {
                        ...form.bankInformation,
                        accountNumber: e.target.value,
                      },
                    })
                  }
                  placeholder="Enter bank account number"
                />
              </div>
              <div>
                <label className={labelClass}>IFSC / Routing Code</label>
                <input
                  className={inputClass}
                  value={form.bankInformation.ifscCode}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      bankInformation: {
                        ...form.bankInformation,
                        ifscCode: e.target.value,
                      },
                    })
                  }
                  placeholder="Enter IFSC code"
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Branch Name</label>
                <input
                  className={inputClass}
                  value={form.bankInformation.branchName}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      bankInformation: {
                        ...form.bankInformation,
                        branchName: e.target.value,
                      },
                    })
                  }
                  placeholder="Enter bank branch name"
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: FAMILY INFORMATION */}
        {tab === 'family' && (
          <div className="space-y-6">
            <div className="pb-2 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Family Members</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Emergency contacts and dependents records.
                </p>
              </div>
              <ToolbarButton primary icon={Plus} onClick={addFamilyMember}>
                Add Member
              </ToolbarButton>
            </div>

            {form.familyInformation.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/50 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                      <th className="py-3 px-3">Name</th>
                      <th className="py-3 px-3">Relationship</th>
                      <th className="py-3 px-3">Phone</th>
                      <th className="py-3 px-3">Date of Birth</th>
                      <th className="py-3 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {form.familyInformation.map((item, index) => (
                      <tr key={index} className="hover:bg-slate-50/50">
                        <td className="py-3 px-3">
                          <input
                            type="text"
                            value={item.name || ''}
                            onChange={(e) => updateFamilyMember(index, 'name', e.target.value)}
                            placeholder="Enter family member name"
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <select
                            value={item.relationship || ''}
                            onChange={(e) => updateFamilyMember(index, 'relationship', e.target.value)}
                            className={inputClass}
                          >
                            <option value="">Select</option>
                            <option value="Spouse">Spouse</option>
                            <option value="Child">Child</option>
                            <option value="Parent">Parent</option>
                            <option value="Sibling">Sibling</option>
                            <option value="Other">Other</option>
                          </select>
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="text"
                            value={item.phone || ''}
                            onChange={(e) => updateFamilyMember(index, 'phone', e.target.value)}
                            placeholder="Enter phone number"
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="date"
                            value={item.dob || ''}
                            onChange={(e) => updateFamilyMember(index, 'dob', e.target.value)}
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeFamilyMember(index)}
                            className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center border border-dashed border-slate-200 rounded-2xl text-xs text-slate-400">
                No family information recorded yet.
              </div>
            )}
          </div>
        )}

        {/* TAB 4: EDUCATION DETAILS */}
        {tab === 'education' && (
          <div className="space-y-6">
            <div className="pb-2 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Education Details</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Academic qualifications and degrees.
                </p>
              </div>
              <ToolbarButton primary icon={Plus} onClick={addEducation}>
                Add Education
              </ToolbarButton>
            </div>

            {form.education.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/50 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                      <th className="py-3 px-3">Institution</th>
                      <th className="py-3 px-3">Degree</th>
                      <th className="py-3 px-3">Field of Study</th>
                      <th className="py-3 px-3">Start Date</th>
                      <th className="py-3 px-3">End Date</th>
                      <th className="py-3 px-3">Grade</th>
                      <th className="py-3 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {form.education.map((item, index) => (
                      <tr key={index} className="hover:bg-slate-50/50">
                        <td className="py-3 px-3">
                          <input
                            type="text"
                            value={item.institution || ''}
                            onChange={(e) => updateEducation(index, 'institution', e.target.value)}
                            placeholder="Enter institution / university name"
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="text"
                            value={item.degree || ''}
                            onChange={(e) => updateEducation(index, 'degree', e.target.value)}
                            placeholder="Enter degree / qualification"
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="text"
                            value={item.fieldOfStudy || ''}
                            onChange={(e) => updateEducation(index, 'fieldOfStudy', e.target.value)}
                            placeholder="Enter field of study / specialization"
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="date"
                            value={item.startDate || ''}
                            onChange={(e) => updateEducation(index, 'startDate', e.target.value)}
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="date"
                            value={item.endDate || ''}
                            onChange={(e) => updateEducation(index, 'endDate', e.target.value)}
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="text"
                            value={item.grade || ''}
                            onChange={(e) => updateEducation(index, 'grade', e.target.value)}
                            placeholder="Enter grade / percentage"
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeEducation(index)}
                            className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center border border-dashed border-slate-200 rounded-2xl text-xs text-slate-400">
                No education history recorded yet.
              </div>
            )}
          </div>
        )}

        {/* TAB 5: WORK EXPERIENCE */}
        {tab === 'experience' && (
          <div className="space-y-6">
            <div className="pb-2 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Work Experience</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Prior employment history and job titles.
                </p>
              </div>
              <ToolbarButton primary icon={Plus} onClick={addExperience}>
                Add Experience
              </ToolbarButton>
            </div>

            {form.experience.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/50 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                      <th className="py-3 px-3">Company</th>
                      <th className="py-3 px-3">Designation</th>
                      <th className="py-3 px-3">Start Date</th>
                      <th className="py-3 px-3">End Date</th>
                      <th className="py-3 px-3">Description</th>
                      <th className="py-3 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {form.experience.map((item, index) => (
                      <tr key={index} className="hover:bg-slate-50/50">
                        <td className="py-3 px-3">
                          <input
                            type="text"
                            value={item.company || ''}
                            onChange={(e) => updateExperience(index, 'company', e.target.value)}
                            placeholder="Enter company / organization name"
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="text"
                            value={item.designation || ''}
                            onChange={(e) => updateExperience(index, 'designation', e.target.value)}
                            placeholder="Enter designation / job role"
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="date"
                            value={item.startDate || ''}
                            onChange={(e) => updateExperience(index, 'startDate', e.target.value)}
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="date"
                            value={item.endDate || ''}
                            onChange={(e) => updateExperience(index, 'endDate', e.target.value)}
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3">
                          <input
                            type="text"
                            value={item.description || ''}
                            onChange={(e) => updateExperience(index, 'description', e.target.value)}
                            placeholder="Enter responsibilities, deliverables, or projects..."
                            className={inputClass}
                          />
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => removeExperience(index)}
                            className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors cursor-pointer"
                            title="Remove"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 text-center border border-dashed border-slate-200 rounded-2xl text-xs text-slate-400">
                No work experience recorded yet.
              </div>
            )}
          </div>
        )}

        {/* Bottom Save / Back buttons */}
        <div className="mt-8 pt-5 border-t border-slate-100 flex items-center justify-between">
          <ToolbarButton icon={ArrowLeft} onClick={() => navigate(-1)}>
            Cancel & Return
          </ToolbarButton>
          <ToolbarButton
            primary
            icon={Save}
            disabled={state.saving}
            onClick={submit}
          >
            {state.saving ? 'Saving…' : 'Save Changes'}
          </ToolbarButton>
        </div>
      </div>
    </div>
  );
};

export default EditEmployee;
