import { sign } from "node:crypto";
import { ImportError } from "./docs-import";

type Block = {
  paragraph?: { elements?: { textRun?: { content?: string } }[] };
  table?: {
    tableRows?: {
      tableCells?: {
        content: Block[];
        tableCellStyle?: { rowSpan?: number; columnSpan?: number };
      }[];
    }[];
  };
};
function paragraph(block: Block) {
  return (block.paragraph?.elements || [])
    .map((x) => x.textRun?.content || "")
    .join("")
    .trim();
}
export function privateLines(blocks: Block[]) {
  const lines: string[][] = [];
  for (const b of blocks) {
    if (b.table) {
      for (const r of b.table.tableRows || []) {
        lines.push(
          (r.tableCells || []).map((c) => {
            if (
              (c.tableCellStyle?.rowSpan || 1) > 1 ||
              (c.tableCellStyle?.columnSpan || 1) > 1
            )
              throw new ImportError("Pisahkan sel tabel yang digabung.");
            return c.content.map(paragraph).join(" ").trim();
          }),
        );
      }
    } else {
      const s = paragraph(b);
      if (s) lines.push(s.split(/\t|\||;/).map((v) => v.trim()));
    }
  }
  return lines;
}
export async function privateDoc(
  id: string,
  config: string,
  signal: AbortSignal,
) {
  const { client_email, private_key } = JSON.parse(config);
  const now = Math.floor(Date.now() / 1000);
  const endpoint = "https://oauth2.googleapis.com/token";
  const encode = (v: object) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const data =
    encode({ alg: "RS256", typ: "JWT" }) +
    "." +
    encode({
      iss: client_email,
      scope: "https://www.googleapis.com/auth/documents.readonly",
      aud: endpoint,
      iat: now,
      exp: now + 600,
    });
  const signature = sign("RSA-SHA256", Buffer.from(data), private_key).toString(
    "base64url",
  );
  const token = await fetch(endpoint, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal,
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: data + "." + signature,
    }),
  });
  if (!token.ok)
    throw new ImportError("Periksa kredensial Google Docs di Vercel.");
  const { access_token } = await token.json();
  const response = await fetch(
    "https://docs.googleapis.com/v1/documents/" + id,
    {
      signal,
      cache: "no-store",
      redirect: "error",
      headers: { Authorization: "Bearer " + access_token },
    },
  );
  if (!response.ok)
    throw new ImportError(
      "Periksa akses Viewer akun layanan ke dokumen dan aktivasi Google Docs API.",
    );
  const doc = await response.json();
  return privateLines(doc.body?.content || []);
}
