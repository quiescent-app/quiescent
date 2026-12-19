import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getAwsCredentials } from "../../utils/aws-credentials.js";

describe("shared AWS credentials", () => {
  beforeEach(() => {
    vi.stubEnv("AWS_ACCESS_KEY_ID", "");
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the standard AWS key pair in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AWS_ACCESS_KEY_ID", "test-id");
    vi.stubEnv("AWS_SECRET_ACCESS_KEY", "test-secret");
    expect(getAwsCredentials()).toEqual({ accessKeyId: "test-id", secretAccessKey: "test-secret" });
  });

  it("allows SDK profile discovery locally but requires keys in production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(getAwsCredentials()).toBeUndefined();
    vi.stubEnv("NODE_ENV", "production");
    expect(getAwsCredentials).toThrow("AWS_ACCESS_KEY_ID");
  });

  it.each(["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"])("rejects %s alone", (key) => {
    vi.stubEnv(key, "test");
    expect(getAwsCredentials).toThrow("AWS_SECRET_ACCESS_KEY");
  });
});
