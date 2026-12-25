const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
function load(file, deps) {
  const source = fs.readFileSync("src/" + file + ".ts", "utf8");
  const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true });
  const out = {};
  new Function("require", "exports", js)(k => deps[k] ?? require(k), out);
  return out;
}
const saved={smtpHost:"smtp.hostinger.com",smtpUser:"test@example.org",smtpPass:"test only",smtpPort:465};
const ticket={registrationId:"one",recipientName:"Test",recipientEmail:"internal@example.org",eventTitle:"Test",eventStartsAt:new Date(),qrToken:"fixture"};
function setup(code,settings=saved) {
  const logs=[], messages=[];
  const prisma={
    systemSetting:{findUnique:async()=>settings},
    $transaction:async cb=>cb(prisma),$queryRaw:async()=>[],
    registration:{findUnique:async()=>({status:"APPROVED",email:ticket.recipientEmail})},
    emailLog:{
      findFirst:async()=>logs.at(-1),
      create:async({data})=>{const log={...data,id:String(logs.length),createdAt:new Date()};logs.push(log);return {id:log.id}},
      update:async({data})=>Object.assign(logs.at(-1),data),
    }
  };
  const smtp=load("lib/smtp",{"./prisma":{prisma},nodemailer:{createTransport:()=>({
    sendMail:async msg=>{
      messages.push(msg);
      if(code)throw Object.assign(new Error(code===554?"Outbound sending is disabled for this account":"test"),{responseCode:code});
      return {accepted:[ticket.recipientEmail],rejected:[]};
    }
  })}});
  const mail=load("lib/email",{"./smtp":smtp,"./prisma":{prisma},"./qr":load("lib/qr",{}),"./email-templates":load("lib/email-templates",{})});
  const actions=load("actions/settings",{"./auth":{requireAdminAuth:async()=>{}},"@/lib/smtp":smtp,"@/lib/prisma":{prisma},"next/cache":{}});
  return {smtp,send:mail.sendRsvpEmail,logs,messages,actions};
}
test("SMTP accepts a ticket once with embedded QR and link",async()=>{
  const {send,messages,logs}=setup();
  assert.equal((await send(ticket)).success,true);
  assert.equal((await send(ticket)).success,false);
  assert.equal(messages.length,1);
  assert.equal(messages[0].from.address,saved.smtpUser);
  assert.match(messages[0].html,/ticket\/fixture/);
  assert.equal(messages[0].attachments[0].content.toString("hex",0,4),"89504e47");
  assert.equal(logs[0].status,"SENT");
});
for(const code of [554,451,553,535])test("single attempt on "+code,async()=>{
  const {send,logs,messages}=setup(code);
  assert.equal((await send(ticket)).success,false);
  assert.equal(logs[0].status,"FAILED");
  assert.equal(messages.length,1);
  if(code===554)assert.match(logs[0].error,/Hostinger/);
});
test("incomplete configuration never simulates delivery",async()=>{
  const {send,logs,messages}=setup(null,{...saved,smtpUser:"invalid"});
  await send(ticket);
  assert.equal(messages.length,0);
  assert.equal(logs[0].status,"FAILED");
});
test("test message does not save settings or share secrets",async()=>{
  const {actions,smtp}=setup();
  assert.equal((await actions.testSmtpConnection(ticket.recipientEmail)).success,true);
  const config=await actions.getSystemSettings();
  assert.equal("smtpPass" in config,false);
  assert.equal("adminPin" in config,false);
  assert.equal(smtp.resolveAccount(saved).smtpPass,"test only");
  assert.throws(()=>smtp.resolveAccount(saved,{smtpHost:"smtp.gmail.com"}));
});
test("retry requires the selected failure to still be the latest",async()=>{
  const {send,messages}=setup(554);
  await send(ticket);
  await send({...ticket,resend:true,failedLogId:"0"});
  await send({...ticket,resend:true,failedLogId:"0"});
  assert.equal(messages.length,2);
});
