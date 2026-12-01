import { describe, expect, it } from "vitest";
import { handler } from "../../netlify/functions/api.js";

describe("Netlify function routing", () => {
  it.each([
    "/.netlify/functions/api/auth/login",
    "/api/auth/login",
    "/auth/login",
  ])("routes %s to Express", async (path) => {
    const response = await handler({
      path,
      httpMethod: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:5173" },
      body: "{}",
      isBase64Encoded: false,
      requestContext: {},
    }, {});
    expect(response).toMatchObject({ statusCode: 400 });
  });
});
