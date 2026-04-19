import { IconSearch, IconSparkle } from "./icons";

interface TopbarProps {
  breadcrumb: string[];
  onTweaksClick?: () => void;
}

export function Topbar({ breadcrumb, onTweaksClick }: TopbarProps) {
  return (
    <div className="topbar">
      <div className="crumbs">
        {breadcrumb.map((c, i) => (
          <span key={i}>
            {i > 0 && <span className="sep">/</span>}
            {i === breadcrumb.length - 1 ? <b>{c}</b> : <span>{c}</span>}
          </span>
        ))}
      </div>

      <div className="spacer" />

      <div className="cmdk">
        <IconSearch size={13} />
        <span>搜索任务、agent、历史…</span>
        <div style={{ flex: 1 }} />
        <kbd>⌘K</kbd>
      </div>

      <button className="btn sm ghost" onClick={onTweaksClick}>
        <IconSparkle size={13} />
        Tweaks
      </button>
    </div>
  );
}
