import { useLocation } from 'react-router-dom';
import { CheckCircle2, FileCheck2, Mail, MapPin, Briefcase, ShieldCheck, Clock } from 'lucide-react';
import { AssessmentWatermark } from './AssessmentPortalHeader';
import vahlayLogo from '../assets/vahlay-logo.jpg';

export default function PreJoiningThankYou() {
  const { state } = useLocation();
  const summary = state?.summary || {};
  const candidateName = summary.candidateName || 'Candidate';
  const email = summary.email || '';
  const branch = summary.branch || 'Ahmedabad';
  const position = summary.positionApplyingFor || 'Associate';
  const acceptedPoliciesCount = summary.acceptedPoliciesCount ?? 12;
  const submittedAt = summary.preJoiningCompletedAt
    ? new Date(summary.preJoiningCompletedAt).toLocaleString()
    : new Date().toLocaleString();

  return (
    <div className="min-h-screen bg-slate-50 relative overflow-hidden text-slate-800 font-sans pb-16">
      <AssessmentWatermark />
      <main className="relative z-10 max-w-2xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-[var(--erp-radius,10px)] shadow-xs border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={vahlayLogo || '/vahlay-logo.jpg'}
              alt="Vahlay Consulting"
              className="w-11 h-11 object-contain rounded-lg shadow-xs ring-2 ring-slate-200 bg-white shrink-0"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900">Vahlay Consulting</h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                  PRE-JOINING
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Pre-Joining Form
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 size={14} />
            Completed
          </span>
        </div>

        {/* Thank You Card */}
        <div className="bg-white border border-emerald-200 rounded-[var(--erp-radius,10px)] p-8 sm:p-10 text-center shadow-lg space-y-6">
          <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto border-2 border-emerald-500 shadow-sm">
            <CheckCircle2 size={36} />
          </div>

          <div className="space-y-2 max-w-md mx-auto">
            <h2 className="text-xl sm:text-2xl font-black text-slate-900">
              Thank You! Application Submitted
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Thank you, <strong className="text-slate-900">{candidateName}</strong>.
              Your pre-joining form and documents have been saved.
            </p>
          </div>

          {/* Submitted Details Summary */}
          <div className="bg-slate-50 border border-slate-200 rounded-[var(--erp-radius,10px)] p-4 sm:p-5 max-w-md mx-auto text-left text-xs space-y-2.5">
            {email && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <Mail size={13} className="text-blue-500" /> Email:
                </span>
                <span className="font-bold text-slate-800 truncate">{email}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5">
                <MapPin size={13} className="text-blue-500" /> Selected Branch:
              </span>
              <span className="font-bold text-slate-800">{branch} Office</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5">
                <Briefcase size={13} className="text-blue-500" /> Position Applied:
              </span>
              <span className="font-bold text-slate-800">{position}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5">
                <FileCheck2 size={13} className="text-emerald-500" /> Documents Status:
              </span>
              <span className="font-bold text-emerald-600">Saved for HR Review</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5">
                <ShieldCheck size={13} className="text-emerald-500" /> Terms &amp; Policies:
              </span>
              <span className="font-bold text-emerald-600">
                Accepted (17 Terms + {acceptedPoliciesCount}/12 Policies)
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200">
              <span className="text-slate-500 flex items-center gap-1.5">
                <Clock size={13} className="text-slate-400" /> Submitted On:
              </span>
              <span className="font-semibold text-slate-700">{submittedAt}</span>
            </div>
          </div>

          {/* Next Steps Banner */}
          <div className="p-4 rounded-[var(--erp-radius,10px)] bg-blue-50/70 border border-blue-200 max-w-md mx-auto text-left space-y-1.5">
            <p className="text-xs font-bold text-blue-900">
              What Happens Next?
            </p>
            <p className="text-xs text-blue-800 leading-relaxed">
              Your profile has automatically moved to <strong>Agreement Studio &amp; Editor</strong>. Our HR team will verify your submitted documents and send your official digital agreements to your email shortly.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
