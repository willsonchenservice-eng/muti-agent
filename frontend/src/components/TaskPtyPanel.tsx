import { useEffect, useRef } from "react";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";

const wsHost = () =>
  typeof window !== "undefined" ? window.location.hostname : "localhost";

export default function TaskPtyPanel({ taskId }: { taskId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily:
        "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
      theme: {
        background: "#fafafa",
        foreground: "#18181b",
        cursor: "#c15f3c",
        cursorAccent: "#fafafa",
        selectionBackground: "#fda4af66",
        black: "#18181b",
        red: "#b91c1c",
        green: "#15803d",
        yellow: "#a16207",
        blue: "#1d4ed8",
        magenta: "#a21caf",
        cyan: "#0e7490",
        white: "#fafafa",
        brightBlack: "#52525b",
        brightRed: "#ef4444",
        brightGreen: "#22c55e",
        brightYellow: "#eab308",
        brightBlue: "#3b82f6",
        brightMagenta: "#d946ef",
        brightCyan: "#06b6d4",
        brightWhite: "#f4f4f5",
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    fit.fit();

    const ws = new WebSocket(`ws://${wsHost()}:8000/ws/pty/${taskId}`);

    ws.onmessage = (ev: MessageEvent) => {
      const msg = JSON.parse(ev.data as string);
      if (msg.type === "bytes" && typeof msg.data === "string") {
        const bin = atob(msg.data);
        term.write(bin);
      }
    };

    const sendResize = () => {
      fit.fit();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: "resize",
            rows: term.rows,
            cols: term.cols,
          }),
        );
      }
    };

    const ro = new ResizeObserver(() => {
      requestAnimationFrame(sendResize);
    });
    ro.observe(el);
    sendResize();
    requestAnimationFrame(sendResize);

    term.onData(data => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "input", text: data }));
      }
    });

    return () => {
      ro.disconnect();
      ws.close();
      term.dispose();
    };
  }, [taskId]);

  return <div ref={containerRef} className="h-full w-full min-h-[100px]" />;
}
