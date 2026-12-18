import { Resend } from "resend";

// Lazily initialized: the Resend constructor throws immediately if the key
// is missing/empty, so creating it at module-load time would break
// `next build` and any test that imports this module without a configured
// environment (it's only actually needed at send time).
let _resend: Resend | undefined;
function getResendClient(): Resend {
  if (!_resend) {
    _resend = new Resend(process.env.RESEND_API_KEY || "re_dummy_build_time");
  }
  return _resend;
}

// Proxied so `resend.emails.send(...)` keeps working as a plain import
// (and so tests can monkeypatch `resend.emails.send` directly), while the
// real client is only constructed on first use.
export const resend = new Proxy({} as Resend, {
  get(_target, prop, receiver) {
    return Reflect.get(getResendClient(), prop, receiver);
  },
});

// Shared "from" address for all outgoing email. Configure a verified sending
// domain via EMAIL_FROM in production; falls back to Resend's own sandbox
// domain (only deliverable to the account owner) for local development.
export const EMAIL_FROM =
  process.env.EMAIL_FROM || "CondoGest <onboarding@resend.dev>";
