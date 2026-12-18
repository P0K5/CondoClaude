/**
 * Unit tests for lib/auth/email.ts
 *
 * Tests the sendMagicLinkEmail function with both E2E_TESTING=true and normal modes.
 * Uses jest.resetModules() to ensure fresh module instances and prevent singleton cache leaks.
 * On Windows: npx jest --runInBand --testMatch "pattern"
 */

jest.mock("resend");

describe("lib/auth/email.ts", () => {
  beforeEach(() => {
    jest.resetModules();
    delete process.env.E2E_TESTING;
    delete process.env.RESEND_API_KEY;
  });

  describe("sendMagicLinkEmail", () => {
    // ────────────────────────────────────────────────────────────────
    // Happy path: E2E_TESTING = "true" → early return, no Resend call
    // ────────────────────────────────────────────────────────────────

    it("should return early without calling Resend when E2E_TESTING is 'true'", async () => {
      process.env.E2E_TESTING = "true";
      process.env.RESEND_API_KEY = "test-key";

      // Fresh import with clean module state
      const { sendMagicLinkEmail } = await import("../email");
      const { Resend } = await import("resend");
      const mockResend = Resend as jest.MockedClass<typeof Resend>;

      // Mock Resend instance with emails.send method to prove it's never called
      const mockEmailsSend = jest.fn().mockResolvedValue({ error: null });
      mockResend.mockReset();
      mockResend.mockImplementation(
        () =>
          ({
            emails: {
              send: mockEmailsSend,
            },
          }) as unknown as InstanceType<typeof Resend>,
      );

      await sendMagicLinkEmail({
        to: "test@example.com",
        url: "http://localhost:3000/auth/callback",
        from: "noreply@test.com",
      });

      // Resend should not have been instantiated during E2E
      expect(mockResend).not.toHaveBeenCalled();
      // And crucially, emails.send should not have been called
      expect(mockEmailsSend).not.toHaveBeenCalled();
    });

    // ────────────────────────────────────────────────────────────────
    // Edge case: normal mode (E2E_TESTING not set) → Resend is called
    // ────────────────────────────────────────────────────────────────

    it("should call Resend when E2E_TESTING is not set", async () => {
      process.env.RESEND_API_KEY = "test-key";
      // E2E_TESTING is undefined/not set

      // Fresh import with clean module state
      const { sendMagicLinkEmail } = await import("../email");
      const { Resend } = await import("resend");
      const mockResend = Resend as jest.MockedClass<typeof Resend>;

      // Mock Resend instance with emails.send method
      const mockEmailsSend = jest.fn().mockResolvedValue({ error: null });
      mockResend.mockReset();
      mockResend.mockImplementation(
        () =>
          ({
            emails: {
              send: mockEmailsSend,
            },
          }) as unknown as InstanceType<typeof Resend>,
      );

      await sendMagicLinkEmail({
        to: "test@example.com",
        url: "http://localhost:3000/auth/callback",
        from: "noreply@test.com",
      });

      // Resend should have been instantiated
      expect(mockResend).toHaveBeenCalledWith("test-key");
      // And send should have been called
      expect(mockEmailsSend).toHaveBeenCalled();
    });
  });
});
