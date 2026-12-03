import { useMemo, useState } from "react";
import type { TagInfo, TagValue } from "../sim/types";
import { formatValue, parseValue } from "../sim/values";
import type { Strings } from "../i18n/strings";

export interface WatchTableProps {
  s: Strings;
  tags: TagInfo[];
  values: Record<string, TagValue>;
  enabled: boolean;
  onWrite(name: string, value: TagValue): void;
  onForce(name: string, value: TagValue): void;
  onUnforce(names?: string[]): void;
}

export function WatchTable({ s, tags, values, enabled, onWrite, onForce, onUnforce }: WatchTableProps) {
  const [filter, setFilter] = useState("");
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? tags.filter((t) => t.name.toLowerCase().includes(f)) : tags;
  }, [tags, filter]);
  const anyForced = tags.some((t) => t.forced);

  function submit(tag: TagInfo, force: boolean) {
    const text = inputs[tag.name] ?? "";
    const parsed = parseValue(tag.type, text);
    if (typeof parsed === "string") {
      setErrors({ ...errors, [tag.name]: parsed });
      return;
    }
    setErrors({ ...errors, [tag.name]: "" });
    (force ? onForce : onWrite)(tag.name, parsed);
  }

  function toggle(tag: TagInfo) {
    const current = values[tag.name];
    if (current) onWrite(tag.name, { type: "BOOL", value: !current.value });
  }

  return (
    <section className="panel watch">
      <header className="panel-header">
        <h2>{s.watch}</h2>
        <input
          className="filter"
          type="search"
          placeholder={s.filter}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {anyForced && (
          <button className="small" disabled={!enabled} onClick={() => onUnforce()}>
            {s.unforceAll}
          </button>
        )}
      </header>
      {tags.length === 0 ? (
        <p className="empty">{s.noTags}</p>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{s.name}</th>
                <th>{s.type}</th>
                <th>{s.value}</th>
                <th>{s.modify}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((tag) => {
                const value = values[tag.name];
                const isBool = tag.type === "BOOL";
                return (
                  <tr key={tag.name} className={tag.forced ? "forced" : undefined}>
                    <td className="name" title={tag.name}>
                      {tag.name}
                    </td>
                    <td className="type">{tag.type}</td>
                    <td className="value">
                      {isBool && value ? (
                        <button
                          className={`bool ${value.value ? "on" : "off"}`}
                          disabled={!enabled}
                          title={s.write}
                          onClick={() => toggle(tag)}
                        >
                          {formatValue(value)}
                        </button>
                      ) : value ? (
                        formatValue(value)
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="modify">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          submit(tag, false);
                        }}
                      >
                        <input
                          aria-label={`${s.modify} ${tag.name}`}
                          value={inputs[tag.name] ?? ""}
                          placeholder={isBool ? "TRUE" : ""}
                          title={errors[tag.name] || undefined}
                          className={errors[tag.name] ? "invalid" : undefined}
                          onChange={(e) => setInputs({ ...inputs, [tag.name]: e.target.value })}
                          disabled={!enabled}
                        />
                        <button type="submit" className="small" disabled={!enabled} title={s.write}>
                          ✎
                        </button>
                        {tag.forced ? (
                          <button
                            type="button"
                            className="small force active"
                            disabled={!enabled}
                            title={s.unforce}
                            onClick={() => onUnforce([tag.name])}
                          >
                            F
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="small force"
                            disabled={!enabled}
                            title={s.force}
                            onClick={() => submit(tag, true)}
                          >
                            F
                          </button>
                        )}
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
