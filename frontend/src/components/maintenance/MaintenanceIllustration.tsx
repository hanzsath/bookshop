export default function MaintenanceIllustration() {
  return (
    <div className="maintenance-illustration" aria-hidden="true">
      <svg viewBox="0 0 260 196" fill="none" focusable="false" xmlns="http://www.w3.org/2000/svg">
        <circle className="maintenance-orbit" cx="130" cy="98" r="78" fill="#EEEAFE" />
        <circle className="maintenance-orbit-inner" cx="130" cy="98" r="62" fill="#F5F2FF" />
        <ellipse cx="130" cy="169" rx="72" ry="9" fill="#5B4BB722" />

        <g className="maintenance-sparkle maintenance-sparkle-one" fill="#8D7BEA">
          <path d="M49 55c1.6 8.4 4.6 11.4 13 13-8.4 1.6-11.4 4.6-13 13-1.6-8.4-4.6-11.4-13-13 8.4-1.6 11.4-4.6 13-13Z" />
        </g>
        <g className="maintenance-sparkle maintenance-sparkle-two" fill="#B4A8F4">
          <path d="M203 67c1.1 5.8 3.2 7.9 9 9-5.8 1.1-7.9 3.2-9 9-1.1-5.8-3.2-7.9-9-9 5.8-1.1 7.9-3.2 9-9Z" />
        </g>
        <circle className="maintenance-sparkle maintenance-sparkle-three" cx="205" cy="128" r="3" fill="#8D7BEA" />

        <g className="maintenance-calculator">
          <rect x="72" y="47" width="92" height="112" rx="19" fill="#5B4BB7" />
          <rect x="82" y="57" width="72" height="35" rx="9" fill="#EAE6FF" />
          <path className="maintenance-calculator-eyes" d="M101 77c3-4 8-4 11 0M126 77c3-4 8-4 11 0" stroke="#514398" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M108 84c4 3 9 3 13 0" stroke="#514398" strokeWidth="2.2" strokeLinecap="round" />
          <g fill="#BFB4F7">
            <rect x="84" y="102" width="12" height="10" rx="4" />
            <rect x="104" y="102" width="12" height="10" rx="4" />
            <rect x="124" y="102" width="12" height="10" rx="4" />
            <rect x="84" y="121" width="12" height="10" rx="4" />
            <rect x="104" y="121" width="12" height="10" rx="4" />
            <rect x="124" y="121" width="12" height="10" rx="4" />
          </g>
          <rect x="84" y="140" width="52" height="9" rx="4.5" fill="#8D7BEA" />
        </g>

        <g className="maintenance-teacup">
          <path d="M165 127h40l-4 25c-.6 4.1-4.1 7-8.2 7h-15.6c-4.1 0-7.6-2.9-8.2-7l-4-25Z" fill="#FFFDFB" stroke="#C6BDF5" strokeWidth="2.5" />
          <path d="M204 133h7c6 0 9 4 8 9-1 6-5 9-13 9" stroke="#C6BDF5" strokeWidth="3" strokeLinecap="round" />
          <path d="M171 134h28" stroke="#D9D2FA" strokeWidth="2" strokeLinecap="round" />
          <path d="M182 119c-5-7 5-8 0-15" stroke="#9D8DEB" strokeWidth="2.6" strokeLinecap="round" className="maintenance-steam maintenance-steam-one" />
          <path d="M194 119c-5-7 5-8 0-15" stroke="#9D8DEB" strokeWidth="2.6" strokeLinecap="round" className="maintenance-steam maintenance-steam-two" />
          <ellipse cx="185" cy="160" rx="26" ry="4" fill="#CFC7F3" />
        </g>
      </svg>
    </div>
  );
}
