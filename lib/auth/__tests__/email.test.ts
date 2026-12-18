/**
 * Unit tests for lib/auth/email.ts
 *
 * Tests verify that magic link emails are:
 * 1. Stubbed (not sent) when E2E_TESTING=true during E2E runs
 * 2. Sent normally when E2E_TESTING is not set (production behavior)
 */

// Mock the Resend module before importing the function under test
const mockEmailsSend = jest.fn();

jest.mock("resend", () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: {
      send: mockEmailsSend,
    },
  })),
}));

import { sendMagicLinkEmail } from "../email";

describe("sendMagicLinkEmail", () => {
  beforeEach(() => {
    // Clear all mocks before each test
    jest.clearAllMocks();
    mockEmailsSend.mockResolvedValue({ error: null });

    // Reset env var and ensure RESEND_API_KEY is set for normal tests
    delete process.env.E2E_TESTING;
    process.env.RESEND_API_KEY = "test-key-123";
  });

  afterEach(() => {
    // Clean up env after each test
    delete process.env.E2E_TESTING;
    delete process.env.RESEND_API_KEY;
  });

  it("should return early without sending email when E2E_TESTING=true", async () => {
    process.env.E2E_TESTING = "true";

    await sendMagicLinkEmail({
      to: "test@example.com",
      url: "http://localhost:3000/auth/verify?token=abc123",
      from: "noreply@test.com",
    });

    // Verify that Resend.emails.send() was NOT called
    expect(mockEmailsSend).not.toHaveBeenCalled();
  });

  it("should send email via Resend when E2E_TESTING is not set", async () => {
    // Don't set E2E_TESTING - should use normal mode
    delete process.env.E2E_TESTING;

    await sendMagicLinkEmail({
      to: "owner@example.com",
      url: "http://localhost:3000/auth/verify?token=xyz789",
      from: "noreply@condogest.app",
    });

    // Verify that Resend.emails.send() WAS called with correct params
    expect(mockEmailsSend).toHaveBeenCalledTimes(1);
    const call = mockEmailsSend.mock.calls[0][0];
    expect(call).toMatchObject({
      from: "noreply@condogest.app",
      to: "owner@example.com",
      subject: expect.stringContaining("CondoGest sign-in link"),
    });
  });
});
