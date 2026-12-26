// The PLCloud logo: a square badge in the Renstek colours, the short name in
// white over the major version ("PLC" / "V0"). The same drawing is
// public/logo.svg (favicon) and the desktop app icons.

const VERSION = `V${__APP_VERSION__.split(".")[0]}`;

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={`PLCloud ${VERSION}`}>
      <rect width={64} height={64} rx={14.3} fill="#F07D19" />
      <g fontFamily="'Segoe UI', 'Helvetica Neue', Arial, sans-serif" fontWeight={700}>
        <text x={7} y={29} fontSize={25} fill="#fff" textLength={50} lengthAdjust="spacingAndGlyphs">
          PLC
        </text>
        <text x={7} y={56} fontSize={27} fill="#2B3240">
          {VERSION}
        </text>
      </g>
    </svg>
  );
}
