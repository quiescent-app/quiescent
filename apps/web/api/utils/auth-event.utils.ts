export type PasswordResetFailureReason =
  | "rate_limited"
  | "invalid_token"
  | "expired"
  | "already_used"
  | "weak_password"
  | "email_delivery";

type AuthEvent =
  | { event: "forgot_password_clicked" }
  | { event: "password_reset_requested" }
  | { event: "password_reset_completed" }
  | { event: "password_reset_failed"; reason: PasswordResetFailureReason };

export function logAuthEvent(event: AuthEvent): void {
  console.info(JSON.stringify(event));
}
