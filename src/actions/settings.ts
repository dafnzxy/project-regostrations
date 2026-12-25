"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdminAuth } from "./auth";
import { readAccount, resolveAccount, deliver, smtpFailure, validAddress, type Draft } from "@/lib/smtp";

export async function getSystemSettings() {
  await requireAdminAuth();
  const {smtpPass,...account}=await readAccount();
  return {...account,hasPassword:Boolean(smtpPass)};
}

export async function updateSystemSettings(data: Draft & {adminPin?: string}) {
  await requireAdminAuth();
  const current=await readAccount();
  let account;
  try {
    account=resolveAccount(current,data);
  } catch (err) {
    return {error:smtpFailure(err,data.smtpHost||"")};
  }
  const fields={...account,smtpFrom:"Yorindo Communication <"+account.smtpUser+">",
    ...(data.adminPin?.trim() ? {adminPin:data.adminPin.trim()} : {})};
  await prisma.systemSetting.upsert({
    where:{id:"default"},create:{id:"default",...fields},update:fields,
    select:{id:true},
  });
  revalidatePath("/dashboard/settings");
  return {error:null};
}

export async function testSmtpConnection(recipientEmail:string,draft?: Draft) {
  await requireAdminAuth();
  const to=recipientEmail.trim();
  if(!validAddress(to))return {success:false,message:"Masukkan satu alamat email tujuan yang valid."};
  const current=await readAccount();
  try {
    const account=resolveAccount(current,draft);
    await deliver(account,"Yorindo Communication",{to,subject:"Tes pengiriman e-tiket Yorindo",
      text:"Ini email uji dari sistem registrasi Yorindo. Tidak ada tiket atau data peserta yang diubah."});
    return {success:true,message:"Server menerima email untuk "+to+". Periksa inbox dan spam. Jika sudah masuk, simpan pengaturan."};
  }catch(err){
    return {success:false,message:smtpFailure(err,draft?.smtpHost||current.smtpHost)};
  }
}
