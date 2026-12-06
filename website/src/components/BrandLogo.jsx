export default function BrandLogo({ className = 'w-8 h-8' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      aria-hidden="true"
      className={className}
    >
      <rect width="512" height="512" rx="116" fill="#0F1115" />
      <path d="M155 200 L184 268 H170 L155 232 L140 268 H126 Z" fill="#FFFFFF" />
      <path d="M161 214 L170 232 H156 Z" fill="#F4F5F7" />
      <rect x="131" y="250" width="48" height="9" fill="#D97706" />
      <text
        x="192"
        y="268"
        fontFamily="Manrope, sans-serif"
        fontSize="90"
        fontWeight="800"
        fill="#FFFFFF"
      >
        KTU
      </text>
      <text
        x="262"
        y="340"
        textAnchor="middle"
        fontFamily="Manrope, sans-serif"
        fontSize="50"
        fontWeight="800"
        letterSpacing="13"
        fill="#D97706"
      >
        NOTES
      </text>
    </svg>
  );
}
