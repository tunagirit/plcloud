// A desktop-style menu bar: click a menu to open it, hover to switch while
// one is open, Escape or a click outside closes it.

import { type ReactNode, useEffect, useRef, useState } from "react";

export type MenuItem =
  | {
      label: string;
      shortcut?: string;
      disabled?: boolean;
      /** Shows a check mark (toggles) or a dot (`"radio"`). */
      checked?: boolean | "radio";
      action(): void;
    }
  | "separator";

export interface Menu {
  label: string;
  items: MenuItem[];
}

export function MenuBar({ menus, start, end }: { menus: Menu[]; start?: ReactNode; end?: ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open === null) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      else if (e.key === "ArrowRight") setOpen((o) => (o === null ? o : (o + 1) % menus.length));
      else if (e.key === "ArrowLeft") setOpen((o) => (o === null ? o : (o + menus.length - 1) % menus.length));
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, menus.length]);

  return (
    <header className="menubar" ref={root}>
      {start}
      <nav className="menus" role="menubar">
        {menus.map((menu, i) => (
          <div key={menu.label} className="menu">
            <button
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={open === i}
              className={`menu-title${open === i ? " open" : ""}`}
              onClick={() => setOpen(open === i ? null : i)}
              onPointerEnter={() => open !== null && setOpen(i)}
            >
              {menu.label}
            </button>
            {open === i && (
              <ul className="menu-popup" role="menu">
                {menu.items.map((item, n) =>
                  item === "separator" ? (
                    <li key={n} className="menu-sep" role="separator" />
                  ) : (
                    <li key={n} role="none">
                      <button
                        role={item.checked !== undefined ? "menuitemcheckbox" : "menuitem"}
                        aria-checked={item.checked === undefined ? undefined : item.checked !== false}
                        disabled={item.disabled}
                        onClick={() => {
                          setOpen(null);
                          item.action();
                        }}
                      >
                        <span className="menu-check">{item.checked === "radio" ? "●" : item.checked ? "✓" : ""}</span>
                        <span className="menu-label">{item.label}</span>
                        {item.shortcut && <span className="menu-shortcut">{item.shortcut}</span>}
                      </button>
                    </li>
                  ),
                )}
              </ul>
            )}
          </div>
        ))}
      </nav>
      {end}
    </header>
  );
}
