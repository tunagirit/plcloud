// Icons of the project tree.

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
