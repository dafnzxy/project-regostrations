import nodemailer from "nodemailer";
import { prisma } from "./prisma";

export type Draft = { smtpHost?: string; smtpPort?: number; smtpUser?: string; smtpPass?: string };
export const validAddress = (value: string) =>
  /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) && value.length <= 254;

export async function readAccount() {
  const row = await prisma.systemSetting.findUnique({
    where: { id: "default" },
    select: { smtpHost: true, smtpUser: true, smtpPort: true, smtpPass: true },
  });
  return {
    smtpHost: (row?.smtpHost || process.env.SMTP_HOST || "").trim().toLowerCase(),
    smtpPort: row?.smtpPort || Number(process.env.SMTP_PORT || 587),
    smtpUser: (row?.smtpUser || process.env.SMTP_USER || "").trim(),
    smtpPass: row?.smtpPass || process.env.SMTP_PASS || "",
  };
}

export function resolveAccount(saved: Awaited<ReturnType<typeof readAccount>>, draft?: Draft) {
  const smtpHost = (draft?.smtpHost ?? saved.smtpHost).trim().toLowerCase();
  const smtpUser = (draft?.smtpUser ?? saved.smtpUser).trim();
  const smtpPort = draft?.smtpPort ?? saved.smtpPort;
  const same = smtpHost === saved.smtpHost && smtpUser === saved.smtpUser && smtpPort === saved.smtpPort;
  const password = draft?.smtpPass || (same ? saved.smtpPass : "");
  const smtpPass = smtpHost === "smtp.gmail.com" ? password.replace(/\s/g,"") : password;
  if (!validAddress(smtpUser) || !smtpPass || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(smtpHost) ||
      ![465,587].includes(smtpPort)) throw new Error("CONFIG");
  return { smtpHost, smtpUser, smtpPass, smtpPort };
}

export function smtpFailure(err: unknown, host: string) {
  const e = err as { message?:string; code?:string; responseCode?:number; response?:string };
  const msg = [e?.message,e?.response,e?.code].join(" ");
  const code = e?.responseCode || Number(msg.match(/\b[45]\d\d\b/)?.[0]);
  if (/CONFIG/.test(msg)) return "Lengkapi server SMTP, port 465 atau 587, alamat email dan sandi. Masukkan ulang sandi jika akun atau server berubah.";
  if (code === 554 && /outbound sending is disabled/i.test(msg))
    return host === "smtp.hostinger.com"
      ? "554 • Pengiriman keluar dinonaktifkan Hostinger. Periksa status mailbox di hPanel atau hubungi Hostinger. Jangan kirim ulang sebelum aktif."
      : "554 • Penyedia email menonaktifkan pengiriman keluar. Hubungi admin layanan email.";
  if (code === 553) return "553 • Alamat pengirim ditolak. Gunakan alamat yang sesuai dengan login SMTP.";
  if (code === 535 || e?.code === "EAUTH") return host === "smtp.gmail.com"
    ? "535 • Gmail menolak login. Periksa alamat dan App Password Google."
    : "535 • Login ditolak. Periksa alamat dan sandi mailbox.";
  if (code === 451 || /rate.?limit|too many/i.test(msg)) return "Batas pengiriman tercapai. Hentikan pengiriman dan tunggu pemulihan kuota penyedia.";
  if (code === 550 || code === 551) return "Penerima atau pesan ditolak SMTP (" + code + "). Periksa alamat dan kebijakan penyedia.";
  if (code) return "Server SMTP menolak pengiriman (" + code + "). Periksa layanan email.";
  return "Status pengiriman belum dapat dipastikan. Periksa log penyedia sebelum kirim ulang.";
}

export async function deliver(account: ReturnType<typeof resolveAccount>, name: string,
  message: {to:string|{name:string;address:string};subject:string;text:string;html?:string;attachments?:{filename:string;content:Buffer;contentType:string;contentDisposition:"inline";cid:string}[]}) {
  const {smtpUser:user,smtpHost:host,smtpPort:port,smtpPass:pass}=account;
  const transport=nodemailer.createTransport({
    host,port,secure:port===465,requireTLS:port===587,auth:{user,pass},
    connectionTimeout:8000,greetingTimeout:8000,socketTimeout:15000,
    disableFileAccess:true,disableUrlAccess:true,
  });
  const info=await transport.sendMail({...message,from:{name,address:user},replyTo:user});
  if (!info.accepted?.length || info.rejected?.length) throw new Error("NO_ACCEPTANCE");
}
