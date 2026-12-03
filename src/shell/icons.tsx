// Small toolbar icons (16×16) in the style of classic desktop toolbars.

export type IconName = "new" | "open" | "save" | "undo" | "redo" | "download" | "run" | "stop" | "status" | "sim" | "help" | "compile" | "online" | "offline" | "delete" | "xref";

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className={`tb-icon tb-icon-${name}`} width={16} height={16} viewBox="0 0 16 16" aria-hidden>
      {ICONS[name]}
    </svg>
  );
}

const ICONS: Record<IconName, React.ReactNode> = {
  compile: (
    <>
      <path d="M2 2.5h8v11H2z" fill="#fff" stroke="#334" />
      <path d="M4 5h4M4 7.5h4M4 10h2.5" stroke="#556" />
      <path d="M9.5 9.5l2 2 3.5-4" fill="none" stroke="#1f9d3a" strokeWidth={1.8} />
    </>
  ),
  online: (
    <>
      <path d="M1.5 9.5h5v4h-5zM9.5 2.5h5v4h-5z" fill="#cfe9ef" stroke="#2a5d6b" />
      <path d="M4 9.5V7h8V6.5" fill="none" stroke="#e07b00" strokeWidth={1.6} />
    </>
  ),
  offline: (
    <>
      <path d="M1.5 9.5h5v4h-5zM9.5 2.5h5v4h-5z" fill="#e4e7ea" stroke="#5c6670" />
      <path d="M4 9.5V7h3M9 7h3V6.5" fill="none" stroke="#8a939b" strokeWidth={1.6} />
    </>
  ),
  delete: <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="#c42b1c" strokeWidth={2} />,
  xref: (
    <>
      <path d="M1.5 2.5h6v5h-6zM8.5 8.5h6v5h-6z" fill="#fff" stroke="#334" />
      <path d="M7.5 5h3v3.5" fill="none" stroke="#1d6fb8" strokeWidth={1.4} />
      <path d="M9 7l1.5 1.8L12 7" fill="none" stroke="#1d6fb8" strokeWidth={1.4} />
    </>
  ),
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

export type TreeIconKind =
  | "project" | "add" | "network" | "cpu" | "config" | "online" | "folder" | "ob" | "sbr" | "tags" | "watch" | "db" | "access";

/** Icons of the project tree (16×16). */
export function TreeIcon({ kind }: { kind: TreeIconKind }) {
  return (
    <svg className={`tree-svg tree-svg-${kind}`} width={16} height={16} viewBox="0 0 16 16" aria-hidden>
      {TREE[kind]}
    </svg>
  );
}

const badge = (text: string, fill: string) => (
  <>
    <rect x={1} y={2.5} width={14} height={11} rx={1} fill={fill} />
    <text x={8} y={11} textAnchor="middle" fontSize={6.5} fontWeight={700} fill="#fff" fontFamily="Arial, sans-serif">
      {text}
    </text>
  </>
);

const TREE: Record<TreeIconKind, React.ReactNode> = {
  project: (
    <>
      <path d="M2 3.5h12v10H2z" fill="#fff" stroke="#3a5a78" />
      <path d="M2 3.5h12v2.5H2z" fill="#3a8fb7" />
      <path d="M4 8.5h8M4 11h5" stroke="#3a5a78" />
    </>
  ),
  add: <path d="M8 3v10M3 8h10" stroke="#2f8f2f" strokeWidth={2} />,
  network: (
    <>
      <path d="M1.5 2.5h5v4h-5zM9.5 2.5h5v4h-5zM5.5 10h5v4h-5z" fill="#d9edf3" stroke="#2a5d6b" />
      <path d="M4 6.5V8.5h8V6.5M8 8.5V10" fill="none" stroke="#2a5d6b" />
    </>
  ),
  cpu: (
    <>
      <path d="M2.5 1.5h11v13h-11z" fill="#596370" stroke="#2e353d" />
      <path d="M4 3h8v3H4z" fill="#9fb3c3" />
      <circle cx={5} cy={9} r={1} fill="#3ee06d" />
      <circle cx={5} cy={12} r={1} fill="#ffb020" />
      <path d="M8 8.5h4M8 10.5h4M8 12.5h4" stroke="#cdd5dc" />
    </>
  ),
  config: (
    <>
      <path d="M2.5 2.5h11v11h-11z" fill="#fff" stroke="#3a5a78" />
      <path d="M4.5 4.5h2.5v7H4.5zM8 4.5h2v7H8zM11 4.5h1v7h-1z" fill="#6c7a89" />
    </>
  ),
  online: (
    <>
      <circle cx={8} cy={8} r={6} fill="#fff" stroke="#2a5d6b" />
      <path d="M8 4.5v4l2.5 2" fill="none" stroke="#e07b00" strokeWidth={1.6} />
    </>
  ),
  folder: (
    <>
      <path d="M1.5 3.5h5l1 1.5h7v8.5h-13z" fill="#e8c35a" stroke="#8a6a12" />
      <path d="M1.5 6.5h13v7h-13z" fill="#f4d77d" stroke="#8a6a12" />
    </>
  ),
  ob: badge("OB", "#7b4fa8"),
  sbr: badge("SBR", "#2f7d6b"),
  tags: (
    <>
      <path d="M1.5 2.5h13v11h-13z" fill="#fff" stroke="#3a5a78" />
      <path d="M1.5 2.5h13v2.5h-13z" fill="#3a8fb7" />
      <path d="M1.5 7.5h13M1.5 10.5h13M6 5v8.5" stroke="#9fb0bf" />
    </>
  ),
  watch: (
    <>
      <path d="M1.5 2.5h13v11h-13z" fill="#fff" stroke="#3a5a78" />
      <circle cx={6} cy={8.5} r={2} fill="none" stroke="#1d6fb8" strokeWidth={1.4} />
      <circle cx={10.5} cy={8.5} r={2} fill="none" stroke="#1d6fb8" strokeWidth={1.4} />
    </>
  ),
  db: badge("DB", "#1d6fb8"),
  access: (
    <>
      <path d="M2 4.5h12v7H2z" fill="#d9edf3" stroke="#2a5d6b" />
      <path d="M4 7h2M7 7h2M10 7h2M4 9h8" stroke="#2a5d6b" />
    </>
  ),
};
