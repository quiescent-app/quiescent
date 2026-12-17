import { createRoutesFromElements, Navigate, Route } from "react-router-dom";

import ProtectedRoute from "@/auth/ProtectedRoute";
import GuestRoute from "@/auth/GuestRoute";
import AppLayout from "@/layout";

import PrivacyPage from "./pages/PrivacyPage";
import LoginPage from "@/pages/LoginPage";
import SignupPage from "@/pages/SignupPage";
import PasswordResetPage, {
  ResetPasswordExpiredPage,
  ResetPasswordRequestPage,
} from "@/pages/PasswordResetPage";
import LibraryPage from "@/pages/LibraryPage";
import ReaderPage from "@/pages/ReaderPage";
import AccountPage from "@/pages/account/AccountPage";
import LandingPage from "@/pages/landing/LandingPage";


import "@/styles/landingPage.css";

export default createRoutesFromElements(
  <>
    {/* Public routes */}
    <Route path="/" element={<LandingPage />} />
    <Route path="/privacy" element={<PrivacyPage />} />
    <Route element={<GuestRoute />}>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
    </Route>
    <Route path="/reset-password" element={<ResetPasswordRequestPage />} />
    <Route path="/reset-password/expired" element={<ResetPasswordExpiredPage />} />
    <Route path="/reset-password/confirm" element={<PasswordResetPage />} />

    {/* Protected routes */}
    <Route element={<ProtectedRoute />}>
      <Route element={<AppLayout />}>
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/library/read/:articleId" element={<ReaderPage />} />
        <Route path="/account" element={<AccountPage />} />
      </Route>
    </Route>

    <Route path="*" element={<Navigate to="/library" replace />} />
  </>,
);
