// The PLCloud logo: a white outlined cloud with a contact on orange, in the
// Renstek colours. The same drawing is public/logo.svg (favicon).

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="PLCloud">
      <rect width={64} height={64} rx={14} fill="#F07D19" />
      <path
        d="M19 45h27a9 9 0 0 0 1.2-17.9A12.5 12.5 0 0 0 23.4 24 10.5 10.5 0 0 0 19 45z"
        fill="none"
        stroke="#fff"
        strokeWidth={3.6}
        strokeLinejoin="round"
      />
      <path d="M22 35.5h7.5M34.5 35.5H42M29.5 30.5v10M34.5 30.5v10" fill="none" stroke="#fff" strokeWidth={2.8} strokeLinecap="round" />
    </svg>
  );
}
