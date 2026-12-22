import React, { useEffect } from "react";

export interface ContextMenuItem {
  label: string;
  shortcut?: string;
  icon?: React.ReactNode;
  danger?: boolean;
  dividerBefore?: boolean;
  onClick: () => void;
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, items, onClose }) => {
  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const safeX = Math.min(x, window.innerWidth - 224);
  const safeY = Math.min(y, window.innerHeight - items.length * 34 - 24);

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: "fixed",
        left: Math.max(8, safeX),
        top: Math.max(36, safeY),
        width: 212,
        padding: 5,
        borderRadius: 12,
        background: "rgba(24, 26, 32, 0.84)",
        backdropFilter: "blur(28px) saturate(160%)",
        WebkitBackdropFilter: "blur(28px) saturate(160%)",
        border: "0.75px solid rgba(255, 255, 255, 0.14)",
        boxShadow: "0 18px 46px rgba(0, 0, 0, 0.52)",
        zIndex: 120,
        display: "flex",
        flexDirection: "column",
        gap: 2,
      }}
    >
      {items.map((item, idx) => (
        <React.Fragment key={idx}>
          {item.dividerBefore && (
            <div
              style={{
                height: 1,
                background: "rgba(255, 255, 255, 0.08)",
                margin: "3px 6px",
              }}
            />
          )}
          <button
            type="button"
            onClick={() => {
              item.onClick();
              onClose();
            }}
            style={{
              appearance: "none",
              border: "none",
              background: "transparent",
              color: item.danger ? "#ff7b7b" : "rgba(255, 255, 255, 0.9)",
              fontSize: 12,
              padding: "6px 10px",
              borderRadius: 7,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              textAlign: "left",
              transition: "background-color 120ms ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "rgba(255, 255, 255, 0.11)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              {item.icon}
              <span>{item.label}</span>
            </span>
            {item.shortcut && (
              <span style={{ fontSize: 10.5, color: "rgba(255, 255, 255, 0.4)" }}>
                {item.shortcut}
              </span>
            )}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
};
