import { useEffect, useRef, useState } from 'react';

/**
 * Animated SVG recreation of the 4 geometric login characters.
 * Preserves exact original proportions and flat baseline (no shadow),
 * with jelly squash-and-stretch physics, cursor eye-tracking,
 * password hide/unhide reactions, and wrong-password shake animation.
 */
const AuthCharactersIllustration = ({
  focusField = null,
  showPassword = false,
  hasError = false,
  errorTrigger = 0,
  isSubmitting = false,
}) => {
  const svgRef = useRef(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [shakeActive, setShakeActive] = useState(false);

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = (e.clientX - cx) / (window.innerWidth * 0.4);
      const dy = (e.clientY - cy) / (window.innerHeight * 0.4);
      const clamp = (v, max) => Math.max(-max, Math.min(max, v));
      setLook({ x: clamp(dx, 1), y: clamp(dy, 1) });
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  useEffect(() => {
    if (!hasError && errorTrigger === 0) return;
    setShakeActive(true);
    const timer = setTimeout(() => setShakeActive(false), 680);
    return () => clearTimeout(timer);
  }, [hasError, errorTrigger]);

  // Reaction states
  const isPasswordHidden = focusField === 'password' && !showPassword;
  const isPasswordRevealed = showPassword;
  const isTypingIdentifier = focusField === 'identifier';

  // Eye pupil offsets
  let eyeX = look.x * 3.8;
  let eyeY = look.y * 3.2;
  if (isPasswordHidden) {
    eyeX = -4.2;
    eyeY = -2.4;
  } else if (isPasswordRevealed || isTypingIdentifier) {
    eyeX = 4.6;
    eyeY = 0.6;
  }
  if (hasError) {
    eyeX = -2.5;
    eyeY = 2.2;
  }

  // Subtle lean toward/away from the right-side login form
  const bodyLeanDeg = isPasswordHidden
    ? -4.5
    : isPasswordRevealed
      ? 4.2
      : isTypingIdentifier
        ? 2.2
        : 0;

  return (
    <div className="w-full max-w-[460px] lg:max-w-[520px] flex items-center justify-center select-none">
      <style>{`
        @keyframes jellyIdleTall {
          0%, 100% { transform: scaleX(1) scaleY(1) skewX(0deg); }
          25% { transform: scaleX(1.018) scaleY(0.982) skewX(-1deg); }
          55% { transform: scaleX(0.985) scaleY(1.018) skewX(0.8deg); }
          80% { transform: scaleX(1.008) scaleY(0.992) skewX(-0.4deg); }
        }
        @keyframes jellyIdleMid {
          0%, 100% { transform: scaleX(1) scaleY(1) skewX(0deg); }
          30% { transform: scaleX(0.985) scaleY(1.016) skewX(0.9deg); }
          65% { transform: scaleX(1.02) scaleY(0.98) skewX(-1deg); }
        }
        @keyframes jellyIdleBlob {
          0%, 100% { transform: scaleX(1) scaleY(1); }
          35% { transform: scaleX(1.032) scaleY(0.958); }
          70% { transform: scaleX(0.975) scaleY(1.028); }
        }
        @keyframes jellyIdlePill {
          0%, 100% { transform: scaleX(1) scaleY(1) skewX(0deg); }
          40% { transform: scaleX(1.024) scaleY(0.972) skewX(0.8deg); }
          75% { transform: scaleX(0.982) scaleY(1.02) skewX(-0.7deg); }
        }
        @keyframes authSparksPop {
          0%, 100% { opacity: 0.45; transform: scale(0.9) translate(0px, 0px); }
          50% { opacity: 1; transform: scale(1.12) translate(-2px, -2px); }
        }
        @keyframes authSparksAlert {
          0%, 100% { opacity: 1; transform: scale(1.15); }
          50% { opacity: 0.5; transform: scale(0.88); }
        }
        @keyframes authBlink {
          0%, 91%, 100% { transform: scaleY(1); }
          95% { transform: scaleY(0.08); }
        }
        @keyframes authWrongPassword {
          0%, 100% { transform: translateX(0) skewX(0deg); }
          15% { transform: translateX(-10px) skewX(3.5deg); }
          32% { transform: translateX(9px) skewX(-3.2deg); }
          48% { transform: translateX(-7px) skewX(2.4deg); }
          64% { transform: translateX(6px) skewX(-2deg); }
          80% { transform: translateX(-3px) skewX(1deg); }
        }
        @keyframes authPeekSpring {
          0% { transform: scaleX(1) scaleY(1); }
          40% { transform: scaleX(0.95) scaleY(1.06); }
          75% { transform: scaleX(1.03) scaleY(0.97); }
          100% { transform: scaleX(1) scaleY(1); }
        }
        .jelly-purple {
          transform-box: fill-box;
          transform-origin: center bottom;
          animation: jellyIdleTall 4.4s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite;
        }
        .jelly-dark {
          transform-box: fill-box;
          transform-origin: center bottom;
          animation: jellyIdleMid 4.0s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite 0.5s;
        }
        .jelly-orange {
          transform-box: fill-box;
          transform-origin: center bottom;
          animation: jellyIdleBlob 3.5s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite 0.2s;
        }
        .jelly-yellow {
          transform-box: fill-box;
          transform-origin: center bottom;
          animation: jellyIdlePill 3.9s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite 0.8s;
        }
        .sparks-idle {
          transform-box: fill-box;
          transform-origin: right bottom;
          animation: authSparksPop 2.2s ease-in-out infinite;
        }
        .sparks-alert {
          transform-box: fill-box;
          transform-origin: right bottom;
          animation: authSparksAlert 0.4s ease-in-out infinite;
        }
        .eye-blink-a {
          transform-box: fill-box;
          transform-origin: center;
          animation: authBlink 5.4s ease-in-out infinite;
        }
        .eye-blink-b {
          transform-box: fill-box;
          transform-origin: center;
          animation: authBlink 5.4s ease-in-out infinite 1.7s;
        }
        .wrong-shake {
          transform-box: fill-box;
          transform-origin: center bottom;
          animation: authWrongPassword 0.62s cubic-bezier(0.36, 0.07, 0.19, 0.97);
        }
        .peek-spring {
          transform-box: fill-box;
          transform-origin: center bottom;
          animation: authPeekSpring 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
        }
      `}</style>

      <svg
        ref={svgRef}
        viewBox="12 10 315 278"
        className="w-full h-auto overflow-visible"
        style={{ maxHeight: '470px' }}
        role="img"
        aria-label="Animated team illustration"
      >
        <g className={shakeActive ? 'wrong-shake' : isPasswordRevealed ? 'peek-spring' : ''}>
          {/* 1. Tall Purple Slanted Character (Back Left) */}
          <g
            className="jelly-purple"
            style={{
              transform: isSubmitting ? 'scaleY(1.04) scaleX(0.97)' : undefined,
              transition: 'transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)',
            }}
          >
            {/* 3 Purple pop/motion lines on the left */}
            <g
              className={hasError || isPasswordRevealed ? 'sparks-alert' : 'sparks-idle'}
              stroke="#6F1AFF"
              strokeWidth="5.2"
              strokeLinecap="round"
            >
              <line x1="20" y1="168" x2="36" y2="174" />
              <line x1="25" y1="147" x2="43" y2="159" />
              <line x1="42" y1="133" x2="52" y2="150" />
            </g>

            {/* Lean wrapper anchored at bottom */}
            <g
              style={{
                transform: `rotate(${bodyLeanDeg}deg)`,
                transformOrigin: '122px 274px',
                transition: 'transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1)',
              }}
            >
              {/* Purple slanted body */}
              <path
                d="M 103 24 Q 104 18 110 18 L 194 18 Q 200 18 199 24 L 172 269 Q 171 274 166 274 L 62 274 Q 57 274 58 269 Z"
                fill="#6F1AFF"
              />

              {/* Purple Eyes */}
              {isPasswordHidden ? (
                <g stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" fill="none">
                  <path d="M 148 56 Q 155 50 162 56" />
                  <path d="M 176 56 Q 183 50 190 56" />
                </g>
              ) : (
                <g className="eye-blink-a">
                  <circle cx="155" cy="56" r="7.5" fill="#FFFFFF" />
                  <circle
                    cx={155 + eyeX * 0.65}
                    cy={56 + eyeY * 0.6}
                    r="3.8"
                    fill="#111827"
                    style={{ transition: 'cx 0.1s ease-out, cy 0.1s ease-out' }}
                  />

                  <circle cx="183" cy="56" r="7.5" fill="#FFFFFF" />
                  <circle
                    cx={183 + eyeX * 0.65}
                    cy={56 + eyeY * 0.6}
                    r="3.8"
                    fill="#111827"
                    style={{ transition: 'cx 0.1s ease-out, cy 0.1s ease-out' }}
                  />
                </g>
              )}

              {/* Purple Mouth */}
              {hasError ? (
                <path
                  d="M 161 77 Q 165 71 169 77 Q 173 83 177 77"
                  stroke="#111827"
                  strokeWidth="3.8"
                  strokeLinecap="round"
                  fill="none"
                />
              ) : isPasswordHidden ? (
                <rect
                  x="165"
                  y="68"
                  width="8"
                  height="8"
                  rx="4"
                  fill="#111827"
                  style={{ transition: 'all 0.2s ease' }}
                />
              ) : (
                <rect
                  x={isPasswordRevealed ? '163' : '164.5'}
                  y={isPasswordRevealed ? '59' : '60'}
                  width={isPasswordRevealed ? '12' : '9'}
                  height={isPasswordRevealed ? '23' : '20'}
                  rx="5"
                  fill="#111827"
                  style={{ transition: 'all 0.22s cubic-bezier(0.34, 1.56, 0.64, 1)' }}
                />
              )}
            </g>
          </g>

          {/* 2. Dark Charcoal Slanted Character (Middle Right) */}
          <g className="jelly-dark">
            <g
              style={{
                transform: `rotate(${bodyLeanDeg * 0.85}deg)`,
                transformOrigin: '198px 274px',
                transition: 'transform 0.38s cubic-bezier(0.34, 1.56, 0.64, 1)',
              }}
            >
              <path
                d="M 183 80 Q 184 74 190 74 L 254 74 Q 260 74 259 80 L 234 269 Q 233 274 228 274 L 148 274 Q 143 274 144 269 Z"
                fill="#1D202A"
              />

              {/* Dark Character Eyes */}
              {isPasswordHidden ? (
                <g stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" fill="none">
                  <path d="M 213 108 Q 220 113 227 108" />
                  <path d="M 237 108 Q 244 113 251 108" />
                </g>
              ) : hasError ? (
                <g className="eye-blink-b">
                  <circle cx="220" cy="108" r="8.2" fill="#FFFFFF" />
                  <circle cx={220 + eyeX * 0.7} cy={108 + eyeY * 0.65} r="4.2" fill="#111827" />
                  <circle cx="244" cy="108" r="8.2" fill="#FFFFFF" />
                  <circle cx={244 + eyeX * 0.7} cy={108 + eyeY * 0.65} r="4.2" fill="#111827" />
                  {/* Worried slanted brows */}
                  <line x1="212" y1="98" x2="225" y2="95" stroke="#1D202A" strokeWidth="4" />
                  <line x1="239" y1="95" x2="252" y2="98" stroke="#1D202A" strokeWidth="4" />
                </g>
              ) : (
                <g className="eye-blink-b">
                  <circle cx="220" cy="108" r="8.2" fill="#FFFFFF" />
                  <circle
                    cx={220 + eyeX * 0.7}
                    cy={108 + eyeY * 0.65}
                    r="4.2"
                    fill="#111827"
                    style={{ transition: 'cx 0.1s ease-out, cy 0.1s ease-out' }}
                  />

                  <circle cx="244" cy="108" r="8.2" fill="#FFFFFF" />
                  <circle
                    cx={244 + eyeX * 0.7}
                    cy={108 + eyeY * 0.65}
                    r="4.2"
                    fill="#111827"
                    style={{ transition: 'cx 0.1s ease-out, cy 0.1s ease-out' }}
                  />
                </g>
              )}
            </g>
          </g>

          {/* 3. Orange Dome Blob Character (Front Left) */}
          <g className="jelly-orange">
            <g
              style={{
                transform: `rotate(${bodyLeanDeg * 0.55}deg)`,
                transformOrigin: '105px 274px',
                transition: 'transform 0.32s cubic-bezier(0.34, 1.56, 0.64, 1)',
              }}
            >
              <path
                d="M 24 274 C 24 203 73 170 124 174 C 157 177 177 207 177 274 Z"
                fill="#FF7A1E"
              />

              {/* Orange Face */}
              <g
                style={{
                  transform: `translate(${eyeX * 0.85}px, ${eyeY * 0.55}px)`,
                  transition: 'transform 0.15s ease-out',
                }}
              >
                {isPasswordHidden ? (
                  <g stroke="#111827" strokeWidth="3" strokeLinecap="round" fill="none">
                    <path d="M 132 208 Q 137 203 142 208" />
                    <path d="M 155 208 Q 160 203 165 208" />
                    <line x1="143" y1="218" x2="155" y2="218" strokeWidth="2.8" />
                  </g>
                ) : (
                  <>
                    <circle cx="137" cy="208" r="3.8" fill="#111827" className="eye-blink-a" />
                    <circle cx="160" cy="208" r="3.8" fill="#111827" className="eye-blink-a" />
                    {hasError ? (
                      <path
                        d="M 141 221 Q 148.5 214 156 221"
                        stroke="#111827"
                        strokeWidth="3"
                        strokeLinecap="round"
                        fill="none"
                      />
                    ) : isPasswordRevealed ? (
                      <circle cx="148.5" cy="218" r="5.5" fill="#111827" />
                    ) : (
                      <path d="M 141 213 L 156 213 C 156 222 141 222 141 213 Z" fill="#111827" />
                    )}
                  </>
                )}
              </g>
            </g>
          </g>

          {/* 4. Yellow Rounded Pill Character (Front Right) */}
          <g className="jelly-yellow">
            <g
              style={{
                transform: `rotate(${bodyLeanDeg * 0.9}deg)`,
                transformOrigin: '264px 274px',
                transition: 'transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1)',
              }}
            >
              <path
                d="M 216 274 L 216 164 C 216 125 245 105 269 105 C 293 105 307 125 307 162 L 307 274 Z"
                fill="#FAD01A"
              />

              {/* Yellow Face */}
              <g
                style={{
                  transform: `translate(${eyeX * 0.7}px, ${eyeY * 0.55}px)`,
                  transition: 'transform 0.15s ease-out',
                }}
              >
                {isPasswordHidden ? (
                  <g stroke="#111827" strokeWidth="3.2" strokeLinecap="round" fill="none">
                    <line x1="272" y1="136" x2="282" y2="136" />
                    <line x1="261" y1="150" x2="288" y2="150" />
                  </g>
                ) : (
                  <>
                    <circle
                      cx="277"
                      cy="136"
                      r={isPasswordRevealed ? '4.8' : '3.8'}
                      fill="#111827"
                      className="eye-blink-b"
                    />
                    {hasError ? (
                      <path
                        d="M 260 152 Q 267 147 274 152 Q 281 157 288 151"
                        stroke="#111827"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                        fill="none"
                      />
                    ) : isPasswordRevealed ? (
                      <ellipse cx="275" cy="151" rx="7" ry="4" fill="#111827" />
                    ) : (
                      <line
                        x1="261"
                        y1="150"
                        x2="288"
                        y2="150"
                        stroke="#111827"
                        strokeWidth="3.4"
                        strokeLinecap="round"
                      />
                    )}
                  </>
                )}
              </g>
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
};

export default AuthCharactersIllustration;
