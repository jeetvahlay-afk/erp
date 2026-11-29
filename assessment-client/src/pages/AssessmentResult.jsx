import React, { useEffect } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';

const AssessmentResult = () => {
  const { candidateCode } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (candidateCode) {
      navigate(`/assessment/${candidateCode}/complete`, { replace: true, state: location.state });
    }
  }, [candidateCode, navigate, location.state]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#fafafa]">
      <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
    </div>
  );
};

export default AssessmentResult;
