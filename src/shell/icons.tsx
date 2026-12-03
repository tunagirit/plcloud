// Small toolbar icons (16×16) in the style of classic desktop toolbars.

export type IconName = "new" | "open" | "save" | "undo" | "redo" | "download" | "run" | "stop" | "status" | "sim" | "help";

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className={`tb-icon tb-icon-${name}`} width={16} height={16} viewBox="0 0 16 16" aria-hidden>
      {ICONS[name]}
    </svg>
  );
}

const ICONS: Record<IconName, React.ReactNode> = {
  new: (
    <>
      <path d="M3 1.5h6.5L13 5v9.5H3z" fill="#fff" stroke="#000" />
      <path d="M9.5 1.5V5H13" fill="none" stroke="#000" />
    </>
  ),
  open: (
    <>
      <path d="M1.5 4.5h4l1 1.5h6v7.5h-11z" fill="#e8c35a" stroke="#6b5310" />
      <path d="M3 8h12l-2 5.5H1.5z" fill="#f6dc86" stroke="#6b5310" />
    </>
  ),
  save: (
    <>
      <path d="M1.5 1.5h11l2 2v11h-13z" fill="#3b5db0" stroke="#10265e" />
      <path d="M4 1.5h7v4.5H4z" fill="#fff" stroke="#10265e" />
      <path d="M3.5 9h9v5.5h-9z" fill="#d8dde8" stroke="#10265e" />
    </>
  ),
  undo: <path d="M5 3 1.5 6.5 5 10M2 6.5h7.5a4 4 0 0 1 0 8H6" fill="none" stroke="#1d3f91" strokeWidth={1.6} />,
  redo: <path d="M11 3l3.5 3.5L11 10M14 6.5H6.5a4 4 0 0 0 0 8H10" fill="none" stroke="#1d3f91" strokeWidth={1.6} />,
  download: (
    <>
      <path d="M2 10.5h12v4H2z" fill="#c8c8c8" stroke="#000" />
      <path d="M8 1v8M4.5 5.5 8 9l3.5-3.5" fill="none" stroke="#0a7a2a" strokeWidth={2} />
    </>
  ),
  run: <path d="M4 2.5v11L13.5 8z" fill="#1f9d3a" stroke="#0b4f1a" />,
  stop: <path d="M3 3h10v10H3z" fill="#d23c2c" stroke="#6b130a" />,
  status: (
    <>
      <circle cx={4.5} cy={9.5} r={3} fill="#bfe6ff" stroke="#000" />
      <circle cx={11.5} cy={9.5} r={3} fill="#bfe6ff" stroke="#000" />
      <path d="M7.5 9.5h1M1.5 9.5 3 4.5M14.5 9.5 13 4.5" fill="none" stroke="#000" />
    </>
  ),
  sim: (
    <>
      <path d="M1.5 2.5h13v9h-13z" fill="#2a313a" stroke="#000" />
      <circle cx={4} cy={5} r={1.2} fill="#3fd16b" />
      <circle cx={7} cy={5} r={1.2} fill="#3fd16b" />
      <circle cx={10} cy={5} r={1.2} fill="#556170" />
      <path d="M5 14.5h6M8 11.5v3" stroke="#000" />
    </>
  ),
  help: (
    <>
      <path d="M5 5a3 3 0 1 1 4.5 2.6C8.5 8.2 8 8.8 8 10" fill="none" stroke="#1d3f91" strokeWidth={1.8} />
      <circle cx={8} cy={13} r={1.1} fill="#1d3f91" />
    </>
  ),
};
