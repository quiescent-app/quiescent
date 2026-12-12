import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "cn";

import { SavedTurtle } from "@/components/custom/SavedTurtle";
import { usePublicTheme } from "@/components/public/use-public-theme";
import quiescentMark from "../../../../extension/public/icons/quiescent-128.png";

export function SessionScreen({ children }: { children: ReactNode }) {
  const { theme } = usePublicTheme();
  const dark = theme === "dark";

  return (
    <main className={cn("q-theme session-screen", dark && "dark")}>
      <div className="session-screen-content">
        <div className="session-screen-brand">
          <img className="session-screen-logo" src={quiescentMark} alt="" width={36} height={36} />
          <span>Quiescent</span>
        </div>
        {children}
      </div>
    </main>
  );
}

interface SessionLoaderProps {
  loading: boolean;
  connecting?: boolean;
  children: ReactNode;
}

export default function SessionLoader({ loading, connecting = false, children }: SessionLoaderProps) {
  const [visible, setVisible] = useState(loading);
  const walkRef = useRef<HTMLDivElement>(null);
  const canAnimate = typeof Element !== "undefined" && typeof Element.prototype.animate === "function";

  if (loading && !visible) setVisible(true);

  useLayoutEffect(() => {
    const walk = walkRef.current;
    if (loading || !visible || !walk || !canAnimate) return;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const end = "translateX(100%)";
    const start = reducedMotion ? end : getComputedStyle(walk).transform;
    walk.style.animation = "none";

    const finish = walk.animate(
      [
        { transform: start, easing: "cubic-bezier(0.2, 0, 0, 1)" },
        { transform: end, offset: 0.75 },
        { transform: end },
      ],
      { duration: reducedMotion ? 80 : 300, fill: "forwards" },
    );
    let active = true;
    void finish.finished.then(() => {
      if (active) setVisible(false);
    }, () => undefined);

    return () => {
      active = false;
      finish.cancel();
      walk.style.removeProperty("animation");
    };
  }, [canAnimate, loading, visible]);

  if (!loading && (!visible || !canAnimate)) return children;

  return (
    <SessionScreen>
      <p className="session-loader-status" role="status">
        {connecting ? "Connecting your extension…" : "A little walk while we get ready…"}
      </p>
      <div className="session-loader-track" aria-hidden="true">
        <div className="session-loader-walk" ref={walkRef}>
          <SavedTurtle size={40} walking className="session-loader-turtle" />
        </div>
      </div>
    </SessionScreen>
  );
}
