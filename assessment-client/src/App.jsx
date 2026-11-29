import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';

const AssessmentRegister = lazy(() => import('./pages/AssessmentRegister'));
const AssessmentVerify = lazy(() => import('./pages/AssessmentVerify'));
const AssessmentSignIn = lazy(() => import('./pages/AssessmentSignIn'));
const AssessmentIntro = lazy(() => import('./pages/AssessmentIntro'));
const AssessmentExam = lazy(() => import('./pages/AssessmentExam'));
const AssessmentComplete = lazy(() => import('./pages/AssessmentComplete'));
const AssessmentResult = lazy(() => import('./pages/AssessmentResult'));
const CandidatePreJoiningForm = lazy(() => import('./pages/CandidatePreJoiningForm'));
const PreJoiningThankYou = lazy(() => import('./pages/PreJoiningThankYou'));

const PortalSkeleton = () => (
  <div className="min-h-screen bg-[#f6f7fb] flex items-center justify-center p-4">
    <div className="w-full max-w-md bg-white border border-[#e4e7ec] rounded-[10px] p-6 sm:p-8 space-y-5 shadow-xs">
      <div className="flex items-center gap-3 pb-4 border-b border-[#e4e7ec]">
        <div className="w-11 h-11 rounded-[10px] bg-slate-200/80 animate-pulse shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-36 bg-slate-200/80 rounded animate-pulse" />
          <div className="h-3 w-24 bg-slate-200/80 rounded animate-pulse" />
        </div>
      </div>
      <div className="space-y-3">
        <div className="h-3 w-28 bg-slate-200/80 rounded animate-pulse" />
        <div className="h-10 w-full bg-slate-200/80 rounded-[10px] animate-pulse" />
        <div className="h-3 w-24 bg-slate-200/80 rounded animate-pulse" />
        <div className="h-10 w-full bg-slate-200/80 rounded-[10px] animate-pulse" />
      </div>
      <div className="h-10 w-full bg-slate-200/80 rounded-[10px] animate-pulse" />
    </div>
  </div>
);

export default function App() {
  return (
    <Suspense fallback={<PortalSkeleton />}>
      <Routes>
        {/* Pre-Joining / Onboarding Multistep Form */}
        <Route path="/pre-joining/thank-you" element={<PreJoiningThankYou />} />
        <Route path="/pre-joining" element={<CandidatePreJoiningForm />} />
        <Route path="/pre-joining/:id" element={<CandidatePreJoiningForm />} />
        <Route path="/multistepform" element={<CandidatePreJoiningForm />} />
        <Route path="/multistepform/:id" element={<CandidatePreJoiningForm />} />
        <Route path="/assessment/pre-joining" element={<CandidatePreJoiningForm />} />
        <Route path="/assessment/pre-joining/:id" element={<CandidatePreJoiningForm />} />
        <Route path="/assessment/multistepform" element={<CandidatePreJoiningForm />} />
        <Route path="/assessment/multistepform/:id" element={<CandidatePreJoiningForm />} />

        {/* 1st: Candidate Registration (landing page) */}
        <Route path="/" element={<AssessmentRegister />} />
        <Route path="/register" element={<AssessmentRegister />} />
        <Route path="/assessment" element={<AssessmentRegister />} />
        <Route path="/assessment/register" element={<AssessmentRegister />} />

        {/* 2nd: Gmail OTP Verification */}
        <Route path="/verify" element={<AssessmentVerify />} />
        <Route path="/assessment/verify" element={<AssessmentVerify />} />

        {/* 3rd: Assessment Desk Sign In */}
        <Route path="/signin" element={<AssessmentSignIn />} />
        <Route path="/assessment/signin" element={<AssessmentSignIn />} />

        {/* 4th: Assessment Intro & Rules */}
        <Route path="/:candidateCode/intro" element={<AssessmentIntro />} />
        <Route path="/assessment/:candidateCode/intro" element={<AssessmentIntro />} />

        {/* 5th: Live Exam */}
        <Route path="/:candidateCode/exam" element={<AssessmentExam />} />
        <Route path="/assessment/:candidateCode/exam" element={<AssessmentExam />} />

        {/* 6th: Completion Thank You Page */}
        <Route path="/:candidateCode/complete" element={<AssessmentComplete />} />
        <Route path="/assessment/:candidateCode/complete" element={<AssessmentComplete />} />

        {/* 7th: Result */}
        <Route path="/:candidateCode/result" element={<AssessmentResult />} />
        <Route path="/assessment/:candidateCode/result" element={<AssessmentResult />} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/register" replace />} />
      </Routes>
    </Suspense>
  );
}
