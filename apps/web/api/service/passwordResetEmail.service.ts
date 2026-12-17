import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";

export interface PasswordResetEmailSender {
  send(email: string, resetUrl: string): Promise<void>;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

export class SesPasswordResetEmailSender implements PasswordResetEmailSender {
  private client: SESv2Client | undefined;

  async send(email: string, resetUrl: string): Promise<void> {
    const from = process.env["PASSWORD_RESET_FROM_EMAIL"];
    if (!from) throw new Error("PASSWORD_RESET_FROM_EMAIL is required to send password reset email");

    const safeUrl = escapeHtml(resetUrl);
    await this.getClient().send(new SendEmailCommand({
      FromEmailAddress: from,
      Destination: { ToAddresses: [email] },
      Content: {
        Simple: {
          Subject: { Data: "Reset your Quiescent password" },
          Body: {
            Text: {
              Data: `Use this link to set a new password. It expires in 30 minutes and works once:\n\n${resetUrl}`,
            },
            Html: {
              Data: `<p>Use this link to set a new password. It expires in 30 minutes and works once:</p><p><a href="${safeUrl}">Set a new password</a></p>`,
            },
          },
        },
      },
    }));
  }

  private getClient(): SESv2Client {
    if (this.client) return this.client;
    const region = process.env["AWS_REGION"];
    if (!region) throw new Error("AWS_REGION is required to send password reset email");
    const accessKeyId = process.env["S3_ACCESS_KEY_ID"];
    const secretAccessKey = process.env["S3_SECRET_ACCESS_KEY"];
    const credentials = accessKeyId && secretAccessKey
      ? {
          accessKeyId,
          secretAccessKey,
          ...(process.env["S3_SESSION_TOKEN"] ? { sessionToken: process.env["S3_SESSION_TOKEN"] } : {}),
        }
      : undefined;
    this.client = new SESv2Client({ region, credentials });
    return this.client;
  }
}

export const passwordResetEmailSender = new SesPasswordResetEmailSender();
