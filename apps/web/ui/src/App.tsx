import { createRoutesFromElements, Navigate, Route } from "react-router-dom";

import ProtectedRoute from "@/auth/ProtectedRoute";
import GuestRoute from "@/auth/GuestRoute";
import AppLayout from "@/layout";

import LoginPage from "@/pages/auth/LoginPage";
import SignupPage from "@/pages/auth/SignupPage";
import LibraryPage from "@/pages/LibraryPage";
import AccountPage from "@/pages/account/AccountPage";
import LandingPage from "@/pages/landing/LandingPage";
import PrivacyPage from "@/pages/privacy/PrivacyPage";

import "@/styles/landingPage.css";
import "@/styles/publicPages.css";

export default createRoutesFromElements(
  <>
    {/* Public routes */}
    <Route path="/" element={<LandingPage />} />
    <Route path="/privacy" element={<PrivacyPage />} />
    <Route element={<GuestRoute />}>
      <Route path="/signin" element={<LoginPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
    </Route>

    {/* Protected routes */}
    <Route element={<ProtectedRoute />}>
      <Route element={<AppLayout />}>
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/account" element={<AccountPage />} />
      </Route>
    </Route>

    <Route path="*" element={<Navigate to="/library" replace />} />
  </>,
);
