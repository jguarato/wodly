interface LogoProps {
  size?: number;
  className?: string;
  showWordmark?: boolean;
}

export function Logo({ size = 40, className = '', showWordmark = true }: LogoProps) {
  return (
    <span className={`logo-lockup ${className}`} aria-label="WODly">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="logo-mark"
      >
        <defs>
          <linearGradient id="wodly-mark-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7EE3FA" />
            <stop offset="100%" stopColor="#2BB8DC" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#wodly-mark-g)" />
        <path d="M14 20h6.5l4 17 4.8-17h5.4l4.8 17 4-17H50L42.5 46h-6.2L32 33.2 27.7 46h-6.2L14 20Z" fill="#06242C" />
      </svg>
      {showWordmark && (
        <span className="logo-wordmark" aria-hidden="true">
          WOD<span className="logo-wordmark-accent">ly</span>
        </span>
      )}
    </span>
  );
}

export function LogoMark({ size = 40, className = '' }: Omit<LogoProps, 'showWordmark'>) {
  return <Logo size={size} className={className} showWordmark={false} />;
}
