import { IconX } from "./icons";

export interface TweaksConfig {
  theme: "light" | "dark";
  tone: "neutral" | "warm" | "mono";
  accent: "blue" | "violet" | "green" | "amber";
  density: "default" | "compact" | "roomy";
}

interface TweaksProps {
  open: boolean;
  value: TweaksConfig;
  onChange: (v: TweaksConfig) => void;
  onClose: () => void;
}

const accents = [
  { id: "blue", color: "oklch(0.62 0.18 255)" },
  { id: "violet", color: "oklch(0.58 0.18 300)" },
  { id: "green", color: "oklch(0.60 0.14 155)" },
  { id: "amber", color: "oklch(0.70 0.17 55)" },
];

export function Tweaks({ open, value, onChange, onClose }: TweaksProps) {
  if (!open) return null;

  const setTheme = (theme: TweaksConfig["theme"]) => {
    const next = { ...value, theme };
    onChange(next);
    document.documentElement.setAttribute("data-theme", theme === "dark" ? "dark" : "light");
  };

  const setTone = (tone: TweaksConfig["tone"]) => {
    const next = { ...value, tone };
    onChange(next);
    document.documentElement.setAttribute("data-tone", tone);
  };

  const setAccent = (accent: TweaksConfig["accent"]) => {
    const next = { ...value, accent };
    onChange(next);
    const a = accents.find((x) => x.id === accent)!;
    document.documentElement.style.setProperty("--accent", a.color);
  };

  const setDensity = (density: TweaksConfig["density"]) => {
    const next = { ...value, density };
    onChange(next);
    const appEl = document.querySelector(".app") as HTMLElement;
    if (appEl) appEl.setAttribute("data-density", density === "default" ? "" : density);
  };

  return (
    <div className="tweaks-panel">
      <div className="thead">
        <span>Tweaks</span>
        <div className="spacer" />
        <button onClick={onClose}>
          <IconX size={14} />
        </button>
      </div>
      <div className="tweaks-body">
        <div className="tweak-row">
          <div className="lb">
            <span>Theme</span>
            <span className="val">{value.theme}</span>
          </div>
          <div className="seg">
            <button className={value.theme === "light" ? "on" : ""} onClick={() => setTheme("light")}>
              Light
            </button>
            <button className={value.theme === "dark" ? "on" : ""} onClick={() => setTheme("dark")}>
              Dark
            </button>
          </div>
        </div>

        <div className="tweak-row">
          <div className="lb">
            <span>Tone</span>
            <span className="val">{value.tone}</span>
          </div>
          <div className="seg">
            <button className={value.tone === "neutral" ? "on" : ""} onClick={() => setTone("neutral")}>
              Neutral
            </button>
            <button className={value.tone === "warm" ? "on" : ""} onClick={() => setTone("warm")}>
              Warm
            </button>
            <button className={value.tone === "mono" ? "on" : ""} onClick={() => setTone("mono")}>
              Mono
            </button>
          </div>
        </div>

        <div className="tweak-row">
          <div className="lb">
            <span>Accent</span>
            <span className="val">{value.accent}</span>
          </div>
          <div className="swatch-row">
            {accents.map((a) => (
              <div
                key={a.id}
                className={`swatch ${value.accent === a.id ? "on" : ""}`}
                style={{ backgroundColor: a.color }}
                onClick={() => setAccent(a.id as TweaksConfig["accent"])}
              />
            ))}
          </div>
        </div>

        <div className="tweak-row">
          <div className="lb">
            <span>Density</span>
            <span className="val">{value.density}</span>
          </div>
          <div className="seg">
            <button className={value.density === "compact" ? "on" : ""} onClick={() => setDensity("compact")}>
              Compact
            </button>
            <button className={value.density === "default" ? "on" : ""} onClick={() => setDensity("default")}>
              Default
            </button>
            <button className={value.density === "roomy" ? "on" : ""} onClick={() => setDensity("roomy")}>
              Roomy
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
