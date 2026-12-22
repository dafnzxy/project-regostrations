import nodemailer from "nodemailer";
import { prisma } from "./prisma";
import { generateQrDataUrl } from "./qr";
import {
  EMAIL_TEMPLATE_PRESETS,
  resolveEmailTemplateVars,
} from "./email-templates";

interface SendRsvpEmailParams {
  registrationId: string;
  recipientEmail: string;
  recipientName: string;
  eventTitle: string;
  eventLocation?: string | null;
  eventStartsAt: Date;
  qrToken: string;
  customSubject?: string | null;
  customBody?: string | null;
  senderName?: string;
  senderEmail?: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatNaturalGmailHtml(text: string): string {
  return text
    .trim()
    .split(/\n\s*\n/)
    .filter(Boolean)
    .map((paragraph) => {
      const html = escapeHtml(paragraph.trim())
        .replace(/\*([^\s*\n](?:[^*\n]*[^\s*\n])?)\*/g, "<strong>$1</strong>")
        .replace(/\n/g, "<br>");
      return `<div style="margin-bottom: 14px; line-height: 1.6; color: #222222; font-size: 14px;">${html}</div>`;
    })
    .join("");
}

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 5000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface EmailError {
  message?: string;
}

function isRateLimitError(error: EmailError): boolean {
  const msg = error?.message || "";
  return (
    msg.includes("451") ||
    msg.includes("4.7.1") ||
    msg.toLowerCase().includes("ratelimit") ||
    msg.toLowerCase().includes("rate limit") ||
    msg.toLowerCase().includes("too many")
  );
}

function isTransientError(error: EmailError): boolean {
  const msg = error?.message || "";
  return (
    isRateLimitError(error) ||
    msg.includes("421") ||
    msg.includes("450") ||
    msg.includes("451") ||
    msg.includes("452") ||
    msg.toLowerCase().includes("temporary") ||
    msg.toLowerCase().includes("timeout")
  );
}

function validateEmail(email: string): boolean {
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return emailRegex.test(email.trim());
}

export async function sendRsvpEmail({
  registrationId,
  recipientEmail,
  recipientName,
  eventTitle,
  eventLocation,
  eventStartsAt,
  qrToken,
  customSubject,
  customBody,
  senderName,
  senderEmail,
}: SendRsvpEmailParams) {
  if (!validateEmail(recipientEmail)) {
    console.error(`[EMAIL VALIDATION FAILED] Invalid email: ${recipientEmail}`);
    const log = await prisma.emailLog.create({
      data: {
        registrationId,
        recipient: recipientEmail,
        subject: "Invalid recipient",
        status: "FAILED",
        error: `Format email tidak valid: ${recipientEmail}`,
      },
    });
    return {
      success: false,
      logId: log.id,
      error: `Format email tidak valid: ${recipientEmail}`,
      isRealEmail: false,
      recipientEmail,
    };
  }

  const formattedDate = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date(eventStartsAt));

  const defaultPreset = EMAIL_TEMPLATE_PRESETS[0];

  const subjectTemplate = customSubject?.trim() || defaultPreset.subject;
  const bodyTemplate = customBody?.trim() || defaultPreset.body;

  const subject = resolveEmailTemplateVars(subjectTemplate, {
    name: recipientName,
    event: eventTitle,
    location: eventLocation,
    date: formattedDate,
  });

  const resolvedBodyText = resolveEmailTemplateVars(bodyTemplate, {
    name: recipientName,
    event: eventTitle,
    location: eventLocation,
    date: formattedDate,
  });

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL || "https://yorindoregistration.id";
  const ticketUrl = `${appUrl}/ticket/${qrToken}`;

  const qrBlockHtml = `
    <div style="margin: 20px 0;">
      <img src="cid:qrcode_ticket" alt="Personal QR Code" width="220" height="220" style="width: 220px; height: 220px; display: block; border: 1px solid #e5e7eb; padding: 8px; border-radius: 8px; background-color: #ffffff;" />
      <div style="font-size: 12px; color: #555555; margin-top: 6px;">
        Registration ID: ${escapeHtml(qrToken)}
      </div>
    </div>
  `;

  let mainContentHtml = "";
  const qrPlaceholderRegex = /\[ATTENDEE QR CODE\]|\{\{\s*qr_code\s*\}\}/i;

  if (qrPlaceholderRegex.test(resolvedBodyText)) {
    const parts = resolvedBodyText.split(qrPlaceholderRegex);
    const beforeQr = parts[0] || "";
    const afterQr = parts.slice(1).join("\n\n") || "";
    mainContentHtml = `
      ${formatNaturalGmailHtml(beforeQr)}
      ${qrBlockHtml}
      ${formatNaturalGmailHtml(afterQr)}
    `;
  } else {
    mainContentHtml = `
      ${formatNaturalGmailHtml(resolvedBodyText)}
      ${qrBlockHtml}
    `;
  }

  const plainTextContent = resolvedBodyText.replace(
    qrPlaceholderRegex,
    `[Personal QR Code Image Attached - Registration ID: ${qrToken}]`
  );

  const log = await prisma.emailLog.create({
    data: {
      registrationId,
      recipient: recipientEmail,
      subject,
      status: "QUEUED",
    },
  });

  const dbSettings = await prisma.systemSetting.findUnique({
    where: { id: "default" },
  });

  const rawHost = dbSettings?.smtpHost || process.env.SMTP_HOST || "";
  const smtpHost = rawHost.includes("@gmail.com")
    ? "smtp.gmail.com"
    : rawHost.trim();
  const smtpPort =
    dbSettings?.smtpPort ||
    (process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT) : 587);
  const smtpUser = (dbSettings?.smtpUser || process.env.SMTP_USER || "").trim();
  const smtpPass = (
    dbSettings?.smtpPass ||
    process.env.SMTP_PASS ||
    ""
  ).replace(/\s+/g, "");

  let lastError: EmailError | undefined;
  let attempt = 0;

  while (attempt <= MAX_RETRIES) {
    try {
      const qrDataUrl = await generateQrDataUrl(qrToken);
      const qrBase64Data = qrDataUrl.replace(/^data:image\/png;base64,/, "");
      const qrBuffer = Buffer.from(qrBase64Data, "base64");

      const isRealSmtp = Boolean(smtpHost && smtpUser && smtpPass);

      if (isRealSmtp) {
        const senderDomain = smtpUser.includes("@")
          ? smtpUser.split("@")[1]
          : "yorindoregistration.id";
        const transporter = nodemailer.createTransport({
          name: senderDomain,
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: {
            user: smtpUser,
            pass: smtpPass,
          },
        });

        const htmlContent = `<div dir="ltr" style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; color: #222222; max-width: 600px;">${mainContentHtml}</div>`;

        const fromName = senderName || "Yorindo Communication";
        const fromEmail = senderEmail || smtpUser;

        await transporter.sendMail({
          from: {
            name: fromName,
            address: fromEmail,
          },
          replyTo: fromEmail,
          to: {
            name: recipientName,
            address: recipientEmail,
          },
          subject,
          text: plainTextContent,
          html: htmlContent,
          attachments: [
            {
              filename: `QR-Code-${qrToken.slice(0, 8)}.png`,
              content: qrBuffer,
              contentType: "image/png",
              contentDisposition: "inline",
              cid: "qrcode_ticket",
            },
          ],
        });

        console.log(
          `[REAL EMAIL DELIVERED] To: ${recipientEmail} | Subject: ${subject}`
        );
      } else {
        console.log(
          `[SIMULATED EMAIL LOGGED] To: ${recipientEmail} | Subject: ${subject}`
        );
        console.log(`[SIMULATED EMAIL LOGGED] Ticket URL: ${ticketUrl}`);
      }

      await prisma.emailLog.update({
        where: { id: log.id },
        data: {
          status: "SENT",
          sentAt: new Date(),
        },
      });

      return {
        success: true,
        logId: log.id,
        ticketUrl,
        isRealEmail: isRealSmtp,
        recipientEmail,
      };
    } catch (error) {
      lastError = error as EmailError;
      console.error(`Email send attempt ${attempt + 1}/${MAX_RETRIES + 1} failed:`, error);

      if (attempt < MAX_RETRIES && isTransientError(lastError)) {
        const baseDelay = BASE_DELAY_MS * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * 2000);
        const delay = baseDelay + jitter;
        console.log(`Retrying in ${delay}ms... (attempt ${attempt + 1}/${MAX_RETRIES})`);
        await sleep(delay);
        attempt++;
        continue;
      }
      break;
    }
  }

  const rawMsg = lastError?.message || "Unknown error sending email";
  const isGmail = smtpHost.toLowerCase().includes("gmail");
  const friendlyError =
    isGmail && (rawMsg.includes("535") || rawMsg.includes("BadCredentials"))
      ? "Gmail menolak password login biasa (Error 535). Harap gunakan 16-digit 'App Password' Google di menu Pengaturan Email & PIN."
      : rawMsg;

  await prisma.emailLog.update({
    where: { id: log.id },
    data: {
      status: "FAILED",
      error: friendlyError,
    },
  });
  return {
    success: false,
    logId: log.id,
    error: friendlyError,
    isRealEmail: false,
    recipientEmail,
  };
}
