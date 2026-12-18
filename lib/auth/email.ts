import { Resend } from "resend";

// Lazily initialized to avoid throwing at module load time when the key is absent
// (e.g., during `next build` in CI without real secrets).
let _resend: Resend | null = null;
function getResend(): Resend {
  if (!_resend) {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      throw new Error("RESEND_API_KEY environment variable is not set");
    }
    _resend = new Resend(apiKey);
  }
  return _resend;
}

function isE2ETesting(): boolean {
  return process.env.E2E_TESTING === "true";
}

interface SendMagicLinkEmailParams {
  to: string;
  url: string;
  from: string;
}

export async function sendMagicLinkEmail({
  to,
  url,
  from,
}: SendMagicLinkEmailParams): Promise<void> {
  if (process.env.NODE_ENV === "development") {
    console.log("\n\n========== MAGIC LINK ==========");
    console.log(`To: ${to}`);
    console.log(`URL: ${url}`);
    console.log("================================\n\n");
  }

  // Stub email sending during E2E tests to avoid log noise from invalid Resend API key
  if (isE2ETesting()) {
    return;
  }

  const { error } = await getResend().emails.send({
    from,
    to,
    subject: "O seu link de acesso ao CondoGest / Your CondoGest sign-in link",
    html: buildHtml(url),
    text: buildText(url),
  });
  if (error) {
    console.error("[Auth] Failed to send magic link email:", error);
    throw new Error(`Failed to send magic link email: ${error.message}`);
  }
}

function buildHtml(url: string): string {
  const year = new Date().getFullYear();
  // Colors derived from app CSS variables:
  //   primary  → hsl(222 47% 31%) ≈ #2a4074  (navy blue)
  //   accent   → hsl(199 89% 48%) ≈ #0ea2e7  (sky blue)
  //   secondary bg → hsl(210 40% 96%) ≈ #f0f5fb
  return `<!DOCTYPE html>
<html lang="pt">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;background-color:#eef2f8;margin:0;padding:40px 0;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
    <tr>
      <td align="center" style="padding:0 16px;">
        <table width="560" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;">

          <!-- Header -->
          <tr>
            <td style="background:#2a4074;padding:28px 40px;">
              <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
                <tr>
                  <td>
                    <span style="color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.3px;">CondoGest</span>
                  </td>
                  <td align="right">
                    <span style="color:rgba(255,255,255,0.55);font-size:12px;">Condominium Management</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Accent line -->
          <tr>
            <td style="background:#0ea2e7;height:3px;font-size:0;line-height:0;"> </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:40px 40px 32px;">

              <h2 style="color:#1e2d4a;margin:0 0 16px;font-size:20px;font-weight:700;text-align:center;">
                O seu link de acesso<br>
                <span style="color:#4b5563;font-size:16px;font-weight:400;">Your sign-in link</span>
              </h2>

              <p style="color:#4b5563;line-height:1.75;margin:0 0 32px;font-size:14px;text-align:center;">
                <strong style="color:#1e2d4a;">PT:</strong> Clique no bot&atilde;o abaixo para iniciar sess&atilde;o. V&aacute;lido por <strong>24 horas</strong>.<br>
                <strong style="color:#1e2d4a;">EN:</strong> Click the button below to sign in. Valid for <strong>24 hours</strong>.
              </p>

              <!-- CTA Button -->
              <table cellpadding="0" cellspacing="0" role="presentation" align="center" style="margin:0 auto 36px;">
                <tr>
                  <td style="border-radius:8px;background:#2a4074;">
                    <a href="${url}" style="display:inline-block;padding:14px 40px;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;border-radius:8px;letter-spacing:0.2px;">
                      Iniciar Sess&atilde;o &nbsp;/&nbsp; Sign In
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Divider -->
              <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
                <tr><td style="border-top:1px solid #e5e7eb;padding-bottom:20px;"></td></tr>
              </table>

              <!-- Fallback link -->
              <p style="color:#6b7280;font-size:12px;margin:0 0 6px;">
                <strong>PT:</strong> Se o bot&atilde;o n&atilde;o funcionar, copie e cole este link no seu navegador:<br>
                <strong>EN:</strong> If the button doesn't work, copy and paste this link into your browser:
              </p>
              <p style="margin:0;">
                <a href="${url}" style="color:#0ea2e7;font-size:11px;word-break:break-all;">${url}</a>
              </p>

            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f0f5fb;border-top:1px solid #e5e7eb;padding:20px 40px;">
              <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
                <tr>
                  <td>
                    <p style="margin:0;color:#9ca3af;font-size:11px;line-height:1.6;">
                      PT: Se n&atilde;o pediu este e-mail, pode ignor&aacute;-lo.<br>
                      EN: If you didn't request this, you can safely ignore it.
                    </p>
                  </td>
                  <td align="right" style="white-space:nowrap;padding-left:16px;">
                    <p style="margin:0;color:#9ca3af;font-size:11px;">&copy; ${year} CondoGest</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildText(url: string): string {
  const year = new Date().getFullYear();
  return `CondoGest Sign-in Link\n\nPT: Clique no link abaixo para iniciar sessao (valido 24h).\nEN: Click the link below to sign in (valid 24h).\n\n${url}\n\n(c) ${year} CondoGest`;
}
