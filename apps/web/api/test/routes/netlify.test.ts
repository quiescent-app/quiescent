import { describe, expect, it } from "vitest";
import { handler } from "../../netlify/functions/api.js";

describe("Netlify function routing", () => {
  it("routes the rewritten function path to Express", async () => {
    const response = await handler({
      path: "/.netlify/functions/api/auth/login",
      httpMethod: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:5173" },
      body: "{}",
      isBase64Encoded: false,
      requestContext: {},
    }, {});
    expect(response).toMatchObject({ statusCode: 400 });
  });
});
