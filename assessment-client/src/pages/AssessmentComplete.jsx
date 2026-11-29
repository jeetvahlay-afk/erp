import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import axios from '../api/client';
import { CheckCircle2, ArrowRight, AlertCircle } from 'lucide-react';
import { AssessmentPortalHeader, AssessmentWatermark } from './AssessmentPortalHeader';

const AssessmentComplete = () => {
  const { candidateCode: paramCode } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const stateData = location.state || {};

  const candidateCode = paramCode || stateData.candidateCode || '';
  const [candidate, setCandidate] = useState(null);
  const [loading, setLoading] = useState(Boolean(candidateCode && !stateData.fullName));

  useEffect(() => {
    const fetchCandidate = async () => {
      if (!candidateCode) return;
      try {
        setLoading(true);
        const res = await axios.get(`/api/assessment/${candidateCode}/result`);
        setCandidate(res.data?.data);
      } catch (err) {
        console.warn('Could not fetch candidate details:', err);
      } finally {
        setLoading(false);
      }
    };

    if (candidateCode) {
      fetchCandidate();
    }
  }, [candidateCode]);

  const fullName = stateData.fullName || candidate?.fullName || '';
  const email = stateData.email || candidate?.email || '';
  const driveLocation = stateData.driveLocation || candidate?.driveLocation || 'Ahmedabad';
  const positionAppliedFor = stateData.positionAppliedFor || candidate?.positionAppliedFor || '';
  const isCompleted = candidate?.status === 'Completed';

  return (
    <div className="relative min-h-screen bg-[#fafafa] flex flex-col font-sans text-gray-800">
      <AssessmentWatermark />
      <AssessmentPortalHeader location={`${driveLocation} candidate portal`} />

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-12">
        <div
          style={{ borderTopColor: 'var(--erp-primary, #2563eb)' }}
          className="w-full max-w-xl bg-white rounded-2xl shadow-sm border border-gray-100 border-t-4 p-8 sm:p-12 text-center"
        >
          <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4 border border-emerald-100">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight mb-2">
            {isCompleted ? 'Assessment Completed' : 'Registration Complete'}
          </h1>

          {stateData.autoSubmittedReason === 'tab_switch_prohibited' || stateData.autoSubmittedReason === 'tab_switch_exceeded' ? (
            <div className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs text-left flex items-start space-x-3">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <strong className="block font-bold mb-0.5">Assessment Automatically Submitted</strong>
                <span>Tab switching or navigating away from the examination window is strictly prohibited. Your assessment was locked and submitted with your current recorded answers.</span>
              </div>
            </div>
          ) : stateData.autoSubmittedReason === 'time_expired' ? (
            <div className="mb-6 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-xs">
              Assessment submitted automatically as the time limit expired.
            </div>
          ) : (
            <p className="text-xs sm:text-sm text-gray-600 mb-6 leading-relaxed max-w-md mx-auto">
              {isCompleted
                ? 'Your assessment has been submitted and recorded.'
                : 'Your details have been verified. Please proceed to the Assessment Desk to sign in and begin.'}
            </p>
          )}

          {/* Candidate Details Card */}
          <div className="bg-gray-50 border border-gray-200/80 rounded-xl p-5 mb-8 text-left space-y-3">
            {fullName && (
              <div className="flex justify-between items-center text-xs">
                <span className="text-gray-500 font-medium">Candidate Name:</span>
                <span className="font-semibold text-gray-900">{fullName}</span>
              </div>
            )}
            {email && (
              <div className="flex justify-between items-center text-xs">
                <span className="text-gray-500 font-medium">Email Address:</span>
                <span className="font-medium text-gray-800">{email}</span>
              </div>
            )}
            {positionAppliedFor && (
              <div className="flex justify-between items-center text-xs">
                <span className="text-gray-500 font-medium">Applied Position:</span>
                <span className="font-medium text-gray-800">{positionAppliedFor}</span>
              </div>
            )}
            <div className="flex justify-between items-center text-xs">
              <span className="text-gray-500 font-medium">Drive Location:</span>
              <span className="font-medium text-gray-800">{driveLocation}</span>
            </div>
          </div>

          {/* Action button */}
          <div className="flex items-center justify-center">
            {isCompleted ? (
              <p className="text-xs text-gray-500 font-medium">
                Your submission has been recorded. You may close this window.
              </p>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/assessment/signin', { state: { email, candidateCode } })}
                style={{ backgroundColor: 'var(--erp-primary, #2563eb)' }}
                className="w-full sm:w-auto px-7 py-3 rounded-xl text-white font-semibold text-xs shadow-sm transition hover:opacity-90 flex items-center justify-center space-x-2 cursor-pointer"
              >
                <span>Go to Assessment Desk</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </main>

      <footer className="relative z-10 py-6 text-center text-xs text-gray-400">
        For technical assistance, contact your recruiter.
      </footer>
    </div>
  );
};

export default AssessmentComplete;
