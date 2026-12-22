import { Navigate, Outlet, useLocation, useSearchParams } from "react-router-dom";

import ExtensionConnection from "./ExtensionConnection";
import type { LoginLocationState } from "./ProtectedRoute";
import SessionLoader from "./SessionLoader";
import { useAuth } from "./useAuth";

export default function GuestRoute() {
  const { status } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const extensionId = params.get("extensionId");

  if (extensionId !== null) {
    return <ExtensionConnection extensionId={extensionId} key={extensionId} status={status} />;
  }

  const returnTo = (location.state as LoginLocationState | null)?.from;
  return (
    <SessionLoader loading={status === "loading"}>
      {status === "authenticated" ? <Navigate to={returnTo ?? "/library"} replace /> : <Outlet />}
    </SessionLoader>
  );
}
