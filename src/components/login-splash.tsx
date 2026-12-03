import { useId } from "react";

/** Branded, non-blocking-to-render loading artwork for the authentication boundary. */
export default function LoginSplash({ message }: { message: string }) {
  const gradientId = useId();

  return (
    <div className="login-splash" role="status" aria-live="polite" aria-label={message}>
      <div className="login-splash-content">
        <div className="login-splash-emblem" aria-hidden="true">
          <svg viewBox="0 0 128 128" className="login-splash-symbol" fill="none">
            <defs>
              <linearGradient
                id={gradientId}
                x1="24"
                y1="18"
                x2="104"
                y2="112"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="var(--splash-highlight)" />
                <stop offset="1" stopColor="var(--splash-accent)" />
              </linearGradient>
            </defs>
            <circle cx="64" cy="64" r="55" stroke="var(--splash-track)" strokeWidth="1.5" />
            <g className="login-splash-orbit">
              <circle
                cx="64"
                cy="64"
                r="55"
                stroke={`url(#${gradientId})`}
                strokeWidth="2.5"
                pathLength="100"
                strokeDasharray="66 34"
                strokeLinecap="round"
              />
              <circle cx="119" cy="64" r="3.4" fill="var(--splash-accent)" />
            </g>
            <path
              className="login-splash-star"
              d="M64 26C69 50 78 59 102 64C78 69 69 78 64 102C59 78 50 69 26 64C50 59 59 50 64 26Z"
              fill={`url(#${gradientId})`}
            />
            <path
              className="login-splash-reflection"
              d="M64 31C66.5 47 73.5 56 91 63C75 59 65 52 64 31Z"
              fill="white"
              opacity=".6"
            />
          </svg>
        </div>
        <p className="login-splash-wordmark heading" aria-hidden="true">
          LeadLoop<span>.</span>
        </p>
        <p className="login-splash-message">{message}</p>
      </div>
    </div>
  );
}
