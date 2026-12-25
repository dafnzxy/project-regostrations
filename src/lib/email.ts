import { readAccount, resolveAccount, deliver, smtpFailure, validAddress } from "./smtp";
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
  resend?: boolean;
  failedLogId?: string;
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
  resend = false,
  failedLogId,
}: SendRsvpEmailParams) {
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

  const log = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Registration" WHERE id = ${registrationId} FOR UPDATE`;
    const reg = await tx.registration.findUnique({where:{id:registrationId},select:{status:true,email:true}});
    if (!reg || !["APPROVED","CHECKED_IN"].includes(reg.status) || reg.email !== recipientEmail)
      return {error:"Periksa status persetujuan dan alamat peserta."};
    const latest = await tx.emailLog.findFirst({where:{registrationId},orderBy:{createdAt:"desc"}});
    if (failedLogId && (reg.status !== "APPROVED" || latest?.status !== "FAILED" || latest.id !== failedLogId))
      return {error:"Status sudah berubah. Segarkan daftar sebelum mengirim ulang."};
    if (latest?.status==="QUEUED" && Date.now()-latest.createdAt.getTime()<120000)
      return {error:"Pengiriman masih diproses. Jangan kirim ulang."};
    if (!resend && latest && latest.status!=="FAILED")
      return {error:"Pengiriman sebelumnya sudah tercatat. Periksa status sebelum kirim ulang."};
    return tx.emailLog.create({data:{registrationId,recipient:recipientEmail,subject,status:"QUEUED"},select:{id:true}});
  });
  if ("error" in log) return {success:false,isRealEmail:false,recipientEmail,error:log.error};

  let host="";
  let accepted=false;
  try {
    const saved=await readAccount();
    host=saved.smtpHost;
    const account=resolveAccount(saved);
    if (!validAddress(recipientEmail)) throw new Error("INVALID_RECIPIENT");
    const qr=await generateQrDataUrl(qrToken);
    await deliver(account,senderName||"Yorindo Communication",{
      to:{name:recipientName,address:recipientEmail},subject,
      text:plainTextContent+"\n\nE-Tiket: "+ticketUrl,
      html:`<div style="font-family:Arial,sans-serif;max-width:600px">${mainContentHtml}<p><a href="${escapeHtml(ticketUrl)}">Buka e-tiket &amp; QR Code</a></p></div>`,
      attachments:[{filename:"QR-Code.png",content:Buffer.from(qr.replace(/^data:image\/png;base64,/,""),"base64"),
        contentType:"image/png",contentDisposition:"inline",cid:"qrcode_ticket"}],
    });
    accepted=true;
    await prisma.emailLog.update({where:{id:log.id},data:{status:"SENT",sentAt:new Date()}});
    return {success:true,isRealEmail:true,logId:log.id,recipientEmail,ticketUrl};
  } catch(err) {
    const error=accepted?"Server menerima email tetapi pencatatan gagal. Jangan kirim ulang.":
      !validAddress(recipientEmail)?"Alamat email tidak valid.":smtpFailure(err,host);
    const status=accepted||error.includes("belum dapat dipastikan")?"UNKNOWN":"FAILED";
    console.error("RSVP SMTP",status,error);
    await prisma.emailLog.update({where:{id:log.id},data:{status,error}}).catch(()=>console.error("RSVP log update failed"));
    return {success:false,isRealEmail:false,error,logId:log.id,recipientEmail};
  }
}
