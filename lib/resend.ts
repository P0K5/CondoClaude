import { Resend } from "resend";

// Lazily initialized: the Resend constructor throws immediately if the key
// is missing/empty, so creating it at module-load time would break
// `next build` and any test that imports this module without a configured
// environment (it's only actually needed at send time).
let _resend: Resend | undefined;
function getResendClient(): Resend {
  if (!_resend) {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey && process.env.NODE_ENV === "production") {
      // Don't throw — a thrown error here would surface as an unhandled
      // "FAILED" EmailLog with a generic auth error at send time anyway,
      // just later and less visibly. Fail loud now instead.
      console.error(
        "[lib/resend] RESEND_API_KEY is not set in production — all emails will fail to send.",
      );
    }
    _resend = new Resend(apiKey || "re_dummy_build_time");
  }
  return _resend;
}

// Proxied so `resend.emails.send(...)` keeps working as a plain import
// (and so tests can monkeypatch `resend.emails.send` directly), while the
// real client is only constructed on first use. `receiver` is the real
// client, not the proxy itself — otherwise a method relying on `this`
// (e.g. `resend.emails.send`) would see the proxy as `this` and re-enter
// this trap on every property access.
//
// No `set` trap is defined on purpose. `resend.emails.send = impl` in a
// test does NOT write to this Proxy's own `{}` target — `resend.emails`
// evaluates `get(target, "emails")` first, which returns the real client's
// actual `emails` object (a plain, non-proxied object), and `.send = impl`
// then assigns directly onto *that* object. The real client is a singleton
// (`_resend` above), so the mutation sticks for every subsequent call.
export const resend = new Proxy({} as Resend, {
  get(_target, prop) {
    const client = getResendClient();
    return Reflect.get(client, prop, client);
  },
});

// Shared "from" address for all outgoing email. Configure a verified sending
// domain via EMAIL_FROM in production; falls back to Resend's own sandbox
// domain (only deliverable to the account owner) for local development.
export const EMAIL_FROM =
  process.env.EMAIL_FROM || "CondoGest <onboarding@resend.dev>";
