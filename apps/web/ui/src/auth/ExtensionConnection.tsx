import { useEffect, useRef, useState } from "react";
import { Navigate, Outlet } from "react-router-dom";

import { Button } from "@/components/ui/button";
import type { AuthStatus } from "./AuthContext";
import { connectExtension } from "./connectExtension";
import SessionLoader, { SessionScreen } from "./SessionLoader";

interface ExtensionConnectionProps {
  extensionId: string;
  status: AuthStatus;
}

export default function ExtensionConnection({ extensionId, status }: ExtensionConnectionProps) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<"connected" | "error" | null>(null);
  const [previousStatus, setPreviousStatus] = useState(status);
  const request = useRef<{ attempt: number; promise: Promise<void> } | null>(null);
  const sessionReady = status === "authenticated";

  if (previousStatus !== status) {
    setPreviousStatus(status);
    if (!sessionReady) setResult(null);
  }

  useEffect(() => {
    if (!sessionReady) {
      request.current = null;
      return;
    }

    // Strict Mode can rerun this effect while the same attempt is still pending.
    if (request.current?.attempt !== attempt) {
      request.current = { attempt, promise: connectExtension(extensionId) };
    }

    let active = true;
    void request.current.promise.then(
      () => { if (active) setResult("connected"); },
      () => { if (active) setResult("error"); },
    );
    return () => { active = false; };
  }, [attempt, extensionId, sessionReady]);

  if (result === "error") {
    return (
      <SessionScreen>
        <div role="alert"><h1>Couldn’t connect the extension</h1></div>
        <Button className="session-screen-retry" type="button" onClick={() => {
          setResult(null);
          setAttempt((previous) => previous + 1);
        }}>
          Try again
        </Button>
      </SessionScreen>
    );
  }

  return (
    <SessionLoader
      loading={status === "loading" || (sessionReady && result !== "connected")}
      connecting={sessionReady}
    >
      {sessionReady ? <Navigate to="/library" replace /> : <Outlet />}
    </SessionLoader>
  );
}
