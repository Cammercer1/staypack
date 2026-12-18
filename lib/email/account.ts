import type { TeamInviteRole } from "../team/invitations";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

type Message = {
  subject: string;
  preview: string;
  heading: string;
  emphasis: string;
  introduction: string;
  detail: string;
  action: string;
  url: string;
  notice: string;
};

// Email clients don't load the app stylesheet. Inline the staypack-workspace
// colours, type fallbacks and button styles. Keep the action usable without images.
function accountEmail(message: Message) {
  const { subject, preview, heading, emphasis, introduction, detail, action, url, notice } = message;
  const text = [introduction, detail, `${action}\n${url}`, notice, "StayPack · hello@staypack.app"].join("\n\n");
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f9f5ea;color:#002e36;font-family:Arial,Helvetica,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(preview)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#f9f5ea" style="table-layout:fixed">
    <tr><td align="center" style="padding:32px 12px">
      <!--[if mso]><table role="presentation" width="552" align="center"><tr><td><![endif]-->
      <div class="du-card" data-theme="staypack-workspace" style="max-width:552px;text-align:left;background-color:#fffdf8;border:1px solid #ebe4d4;border-radius:24px;overflow:hidden">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#e8efe3" style="table-layout:fixed;border-radius:23px 23px 0 0">
          <tr>
            <td width="50%" style="padding:24px 0 24px 7%">
              <img src="https://staypack.app/staypack-logo.png" width="134" height="30" alt="StayPack" style="display:block;width:95%;max-width:134px;height:auto;object-fit:contain;color:#002e36;font-weight:bold;font-size:21px">
            </td>
            <td width="50%" align="right" valign="bottom">
              <img src="https://staypack.app/email/roofline.png" width="265" height="114" alt="" style="display:block;width:100%;max-width:265px;height:auto;object-fit:contain">
            </td>
          </tr>
        </table>
        <div class="du-card-body" style="padding:34px 7% 30px">
          <h1 class="du-card-title" style="margin:0 0 20px;color:#002e36;font:normal 34px/1.15 Georgia,'Times New Roman',serif;letter-spacing:-1px">${heading} <em style="color:#095b42">${emphasis}.</em></h1>
          <p style="margin:0 0 12px;font-size:16px;line-height:25px;overflow-wrap:anywhere;word-break:break-word">${escapeHtml(introduction)}</p>
          <p style="margin:0;color:#46666d;font-size:16px;line-height:25px">${escapeHtml(detail)}</p>
          <div class="du-card-actions" style="padding:26px 0">
            <a class="du-btn du-btn-primary" href="${escapeHtml(url)}" style="display:inline-block;border:solid #095b42;border-width:14px 24px;border-radius:32px;background-color:#095b42;color:#fffdf8;font:bold 16px/20px Arial,Helvetica,sans-serif;text-align:center;text-decoration:none">${action}</a>
          </div>
          <p style="margin:0;padding-top:20px;border-top:1px solid #ebe4d4;color:#46666d;font-size:14px;line-height:22px">${escapeHtml(notice)}</p>
        </div>
      </div>
      <!--[if mso]></td></tr></table><![endif]-->
      <p style="margin:22px 0 0;color:#46666d;font-size:14px;line-height:22px">Need help? <a href="mailto:hello@staypack.app" style="color:#095b42;text-decoration:underline">hello@staypack.app</a></p>
    </td></tr>
  </table>
</body>
</html>`;
  return { subject, text, html };
}

export function teamInvitationEmail(agency: string, role: TeamInviteRole, url: string) {
  const name = agency.replace(/\s+/g, " ").trim().slice(0, 120) || "StayPack";
  const office = name.toLowerCase() === "staypack" ? "StayPack" : `${name} on StayPack`;
  const access = role === "admin" ? "an Admin" : "a Member";
  return accountEmail({
    subject: `You’re invited to join ${office}`,
    preview: `Join as ${access}. Your invitation is valid for 14 days.`,
    heading: "Join your",
    emphasis: "team",
    introduction: `You’ve been invited to join ${office} as ${access}. You’ll have access to all office contacts and appraisals.`,
    detail: "Sign in or create an account with this email address to review your invitation.",
    action: "Review invitation",
    url,
    notice: "This invitation expires in 14 days. If you weren’t expecting it, you can ignore this email.",
  });
}

export function signupConfirmationEmail() {
  return accountEmail({
    subject: "Confirm your StayPack email address",
    preview: "One more step to finish setting up your StayPack account.",
    heading: "Confirm your",
    emphasis: "email",
    introduction: "Welcome to StayPack. Confirm your email address to finish setting up your account.",
    detail: "Open this link in the same browser you used to sign up so you can pick up where you left off.",
    action: "Confirm email",
    // Supabase Auth fills this in with the one-time URL and the original PKCE redirect.
    url: "{{ .ConfirmationURL }}",
    notice: "If you didn’t create a StayPack account, you can ignore this email.",
  });
}
