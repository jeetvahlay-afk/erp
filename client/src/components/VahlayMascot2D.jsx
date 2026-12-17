import { useEffect, useState } from 'react';

const POSES = {
  welcoming: { src: '/media/mascot/welcoming.png', label: 'Welcoming', anim: 'v2d-welcome' },
  working: { src: '/media/mascot/working.png', label: 'Working', anim: 'v2d-work' },
  thinking: { src: '/media/mascot/thinking.png', label: 'Thinking', anim: 'v2d-think' },
  thumbsup: { src: '/media/mascot/thumbsup.png', label: 'Thumbs Up', anim: 'v2d-pop' },
  celebrating: { src: '/media/mascot/celebrating.png', label: 'Celebrating', anim: 'v2d-jump' },
  surprised: { src: '/media/mascot/surprised.png', label: 'Surprised', anim: 'v2d-shake' },
};

const VahlayMascot2D = ({
  focusField = null,
  showPassword = false,
  hasError = false,
  errorTrigger = 0,
  isSubmitting = false,
}) => {
  const [tilt, setTilt] = useState({ x: 0, y: 0, rot: 0 });
  const [showErrorPose, setShowErrorPose] = useState(false);
  const [clickedThumbsUp, setClickedThumbsUp] = useState(false);

  useEffect(() => {
    if (!hasError || !errorTrigger) {
      setShowErrorPose(false);
      return undefined;
    }
    setShowErrorPose(true);
    const timer = setTimeout(() => setShowErrorPose(false), 2400);
    return () => clearTimeout(timer);
  }, [hasError, errorTrigger]);

  useEffect(() => {
    const onMove = (e) => {
      const nx = e.clientX / Math.max(window.innerWidth, 1) - 0.5;
      const ny = e.clientY / Math.max(window.innerHeight, 1) - 0.5;
      setTilt({ x: nx * 16, y: ny * 10, rot: nx * 4 });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  let poseKey = 'welcoming';
  if (isSubmitting) {
    poseKey = 'celebrating';
  } else if (showErrorPose) {
    poseKey = 'surprised';
  } else if (focusField === 'password') {
    poseKey = showPassword ? 'thumbsup' : 'thinking';
  } else if (focusField === 'identifier') {
    poseKey = 'working';
  } else if (clickedThumbsUp) {
    poseKey = 'thumbsup';
  }

  const activePose = POSES[poseKey];

  return (
    <div className="relative flex flex-col items-center justify-center w-full py-2 select-none">
      <style>{`
        @keyframes v2dWelcome {
          0%, 100% { transform: translateY(0px) rotate(-1.5deg) scale(1); }
          50% { transform: translateY(-10px) rotate(1.5deg) scale(1.025); }
        }
        @keyframes v2dWork {
          0%, 100% { transform: translateY(0px) rotate(-1deg) scale(1); }
          50% { transform: translateY(-5px) rotate(1deg) scale(1.018); }
        }
        @keyframes v2dThink {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50% { transform: translateY(-7px) rotate(-2deg); }
        }
        @keyframes v2dJump {
          0%, 100% { transform: translateY(0px) scale(1); }
          45% { transform: translateY(-24px) scale(1.06); }
        }
        @keyframes v2dShake {
          0%, 100% { transform: translateX(0) rotate(0deg); }
          20% { transform: translateX(-10px) rotate(-4deg); }
          40% { transform: translateX(10px) rotate(4deg); }
          60% { transform: translateX(-6px) rotate(-2deg); }
          80% { transform: translateX(6px) rotate(2deg); }
        }
        @keyframes v2dPop {
          0% { transform: scale(0.9) rotate(-4deg); }
          60% { transform: scale(1.06) rotate(2deg); }
          100% { transform: scale(1) rotate(0deg); }
        }
        @keyframes v2dOrbit {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        .v2d-welcome { animation: v2dWelcome 3.4s ease-in-out infinite; }
        .v2d-work { animation: v2dWork 1.6s ease-in-out infinite; }
        .v2d-think { animation: v2dThink 3.8s ease-in-out infinite; }
        .v2d-jump { animation: v2dJump 0.65s ease-in-out infinite; }
        .v2d-shake { animation: v2dShake 0.55s ease-in-out; }
        .v2d-pop { animation: v2dPop 0.4s ease-out; }
        .v2d-orbit { animation: v2dOrbit 18s linear infinite; }
      `}</style>

      {/* Preload all 6 poses */}
      <div className="hidden" aria-hidden="true">
        {Object.values(POSES).map((p) => (
          <img key={p.src} src={p.src} alt="" />
        ))}
      </div>

      {/* Animated orbiting brand ring behind character */}
      <div
        aria-hidden="true"
        className="v2d-orbit absolute w-64 h-64 rounded-full border-2 border-dashed border-[#ea580c]/25 pointer-events-none"
      />

      {/* Soft ground shadow */}
      <div
        aria-hidden="true"
        className="w-40 h-5 rounded-full bg-[#553736]/20 blur-md absolute bottom-9"
      />

      <button
        type="button"
        onClick={() => {
          setClickedThumbsUp(true);
          setTimeout(() => setClickedThumbsUp(false), 1600);
        }}
        title="Click mascot!"
        className="relative cursor-pointer focus:outline-none bg-transparent border-0 p-0"
        style={{
          transform: `translate3d(${tilt.x}px, ${tilt.y}px, 0) rotate(${tilt.rot}deg)`,
          transition: 'transform 0.2s ease-out',
        }}
      >
        <img
          key={poseKey}
          src={activePose.src}
          alt={`Vahlay Mascot - ${activePose.label}`}
          className={`${activePose.anim} h-[270px] sm:h-[315px] w-auto object-contain drop-shadow-[0_18px_28px_rgba(85,55,54,0.22)]`}
        />
      </button>

      <span className="mt-2 px-3.5 py-1 rounded-full bg-[#b86c5e] text-white text-[10px] font-bold tracking-wider uppercase shadow-xs">
        {activePose.label}
      </span>
    </div>
  );
};

export default VahlayMascot2D;
