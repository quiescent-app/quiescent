import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";

import { RESET_MINUTES } from "../model/passwordReset.model.js";
import { getAwsCredentials } from "../utils/aws-credentials.js";
import { getWebOrigin } from "../utils/web-origin.js";

export function getEmailConfig() {
  const region = process.env["AWS_REGION"];
  const from = process.env["SES_FROM_EMAIL"];
  const origin = getWebOrigin();
  if (!region || !from || (process.env["NODE_ENV"] === "production" && !origin.startsWith("https://"))) {
    throw new Error("Missing SES configuration or insecure web origin");
  }

  return { origin, from, region, credentials: getAwsCredentials() };
}

export async function sendPasswordReset(config: ReturnType<typeof getEmailConfig>, email: string, token: string) {
  const { origin, from, region, credentials } = config;
  const client = new SESv2Client({
    region, credentials, maxAttempts: 1,
  });

  // A fragment keeps the secret out of HTTP access logs and referrer headers.
  const url = origin + "/reset-password#token=" + token;
  const intro = "We received a request to reset your Quiescent password.";
  const note = `This link expires in ${RESET_MINUTES} minutes and works once. If you didn’t request it, you can ignore this email.`;
  try {
    await client.send(new SendEmailCommand({
      FromEmailAddress: from,
      Destination: { ToAddresses: [email] },
      Content: {
        Simple: {
          Subject: { Data: "Reset your Quiescent password" },
          Body: {
            Text: { Data: [intro, url, note].join("\n\n"), Charset: "UTF-8" },
            Html: {
              Charset: "UTF-8",
              Data: `<div style="font:16px/1.6 Arial,sans-serif;color:#203934;max-width:520px;margin:auto;padding:24px">
                <h1 style="font-family:Georgia,serif">Quiescent</h1>
                <p>${intro}</p>
                <p><a ses:no-track href="${url}" style="display:inline-block;background:#203934;color:white;padding:12px 20px;border-radius:8px">Reset password</a></p>
                <p>${note}</p></div>`,
            },
          },
        },
      },
    }), { abortSignal: AbortSignal.timeout(5000) });
  } finally {
    client.destroy();
  }
}
