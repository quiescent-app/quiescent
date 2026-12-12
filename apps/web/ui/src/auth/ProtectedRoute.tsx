import { Navigate, Outlet, useLocation, type Path } from "react-router-dom";

import SessionLoader from "./SessionLoader";
import { useAuth } from "./useAuth";

export type LoginLocationState = { from?: Path };

export default function ProtectedRoute() {
  const { status } = useAuth();
  const location = useLocation();

  return (
    <SessionLoader loading={status === "loading"}>
      {status === "unauthenticated" ? <Navigate to="/login" replace state={{ from: location }} /> : <Outlet />}
    </SessionLoader>
  );
}
