interface LogoProps {
  size?: number;
}

export default function Logo({ size = 28 }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      role="img"
      aria-label="Bookshop"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="book-cover" x1="5" y1="5" x2="27" y2="42">
          <stop offset="0%" stopColor="#6685FF" />
          <stop offset="100%" stopColor="#3D52C4" />
        </linearGradient>

        <linearGradient id="book-pages" x1="23" y1="10" x2="42" y2="40">
          <stop offset="0%" stopColor="#BFD2FF" />
          <stop offset="100%" stopColor="#7DA5F8" />
        </linearGradient>
      </defs>

      {/* Left book cover */}
      <path
        d="M5 10.5C11.5 7.5 18 8.5 24 12V41C18 37.5 11.5 36.5 5 39.5V10.5Z"
        fill="url(#book-cover)"
      />

      {/* Right book pages */}
      <path
        d="M43 10.5C36.5 7.5 30 8.5 24 12V41C30 37.5 36.5 36.5 43 39.5V10.5Z"
        fill="url(#book-pages)"
      />

      {/* Page fold */}
      <path
        d="M24 12V41"
        stroke="#FFFFFF"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.8"
      />

      {/* Left page details */}
      <path
        d="M10 16C14 15 17.5 15.8 20 17.2M10 21C14 20 17.5 20.8 20 22.2M10 26C14 25 17.5 25.8 20 27.2"
        stroke="#FFFFFF"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.85"
      />

      {/* Right page details */}
      <path
        d="M28 17.2C30.5 15.8 34 15 38 16M28 22.2C30.5 20.8 34 20 38 21M28 27.2C30.5 25.8 34 25 38 26"
        stroke="#FFFFFF"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.85"
      />
    </svg>
  );
}

