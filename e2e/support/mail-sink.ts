// The mail sink of the `mail` journeys and the `admin` visual suite
// (stage 4 of milestone 18): an SMTP server that keeps every mail in
// memory and hands it to the tests over HTTP. Started by the stack's
// config as its own web server (e2e/support/stack.ts), as
// custom-api-fixture.ts is; started in-process by mail-sink.test.ts.
//
// Both sides listen on 127.0.0.1 only. No TLS, no authentication, no
// relay: nothing leaves the machine, and nothing is written anywhere. The
// mails hold real confirmation, reset and invitation links of the test
// stack, so the process prints only its ports, never a mail.
//
// SMTP: EHLO/HELO, MAIL FROM, RCPT TO, DATA, RSET, NOOP, QUIT.
// HTTP: GET /health; GET /mails?to=<address> → [{ to, subject, text }],
// oldest first (the text part, decoded); DELETE /mails empties it.
import { createServer as createHttpServer, type Server } from "node:http";
import {
  createServer as createTcpServer,
  type AddressInfo,
  type Server as TcpServer,
  type Socket,
} from "node:net";

import { MAIL_PORT } from "./origin.ts";

export type SinkMail = { to: string; subject: string; text: string };

/**
 * Recipients the sink refuses, to make a send fail on purpose: a local part
 * starting with `refusedAtRecipient` is refused at RCPT TO (550), one
 * starting with `refusedAfterData` after the message was sent (554).
 */
export const SINK_REFUSES = {
  refusedAtRecipient: "sink-refuses-recipient",
  refusedAfterData: "sink-refuses-message",
} as const;

/** The most mails kept; the oldest go first. */
const KEPT = 5_000;
/** The largest message (bytes) and command line the sink reads. */
const MAX_MESSAGE = 10 * 1024 * 1024;
const MAX_LINE = 4_096;
const HOST = "127.0.0.1";

export type MailSink = {
  smtp: AddressInfo;
  http: AddressInfo;
  close(): Promise<void>;
};

const localPart = (address: string) => address.split("@")[0] ?? "";

/** Starts the sink; port 0 takes any free port (the default for HTTP). */
export async function startMailSink(
  options: { smtpPort?: number; httpPort?: number } = {},
): Promise<MailSink> {
  const mails: SinkMail[] = [];
  const keep = (mail: SinkMail) => {
    mails.push(mail);
    if (mails.length > KEPT) mails.splice(0, mails.length - KEPT);
  };

  const smtp = createTcpServer((socket) => {
    socket.setEncoding("latin1");
    let buffer = "";
    let recipients: string[] = [];
    let data: string[] | null = null;
    let size = 0;
    const reply = (line: string) => {
      if (!socket.destroyed) socket.write(`${line}\r\n`);
    };
    const reset = () => {
      recipients = [];
      data = null;
      size = 0;
    };

    const endOfData = () => {
      const raw = data!.join("\r\n");
      const to = recipients;
      reset();
      if (
        to.some((address) =>
          localPart(address).startsWith(SINK_REFUSES.refusedAfterData),
        )
      ) {
        reply("554 5.6.0 Message refused by the sink");
        return;
      }
      const { subject, text } = parseMessage(raw);
      for (const address of to) keep({ to: address, subject, text });
      reply("250 2.0.0 Kept");
    };

    const command = (line: string) => {
      const verb = line.slice(0, 4).toUpperCase();
      const argument = line.slice(4).trim();
      if (verb === "EHLO") {
        reply("250-localhost");
        reply("250-8BITMIME");
        reply("250-SMTPUTF8");
        reply(`250 SIZE ${MAX_MESSAGE}`);
      } else if (verb === "HELO") reply("250 localhost");
      else if (verb === "MAIL") {
        reset();
        reply("250 2.1.0 OK");
      } else if (verb === "RCPT") {
        const address = /<([^>]*)>/.exec(argument)?.[1]?.toLowerCase() ?? "";
        if (!address.includes("@")) reply("501 5.1.3 Bad recipient");
        else if (localPart(address).startsWith(SINK_REFUSES.refusedAtRecipient))
          reply("550 5.1.1 Recipient refused by the sink");
        else {
          recipients.push(address);
          reply("250 2.1.5 OK");
        }
      } else if (verb === "DATA") {
        if (recipients.length === 0) reply("503 5.5.1 No recipients");
        else {
          data = [];
          reply("354 End data with <CR><LF>.<CR><LF>");
        }
      } else if (verb === "RSET") {
        reset();
        reply("250 2.0.0 OK");
      } else if (verb === "NOOP") reply("250 2.0.0 OK");
      else if (verb === "QUIT") {
        reply("221 2.0.0 Bye");
        socket.end();
      } else reply("502 5.5.2 Not implemented");
    };

    socket.on("data", (chunk: string) => {
      buffer += chunk;
      let end: number;
      while ((end = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, end).replace(/\r$/, "");
        buffer = buffer.slice(end + 1);
        if (data) {
          if (line === ".") endOfData();
          else {
            size += line.length + 2;
            if (size > MAX_MESSAGE) {
              reply("552 5.3.4 Message too big");
              socket.destroy();
              return;
            }
            data.push(line.startsWith(".") ? line.slice(1) : line);
          }
        } else command(line);
      }
      if (!data && buffer.length > MAX_LINE) {
        reply("500 5.5.6 Line too long");
        socket.destroy();
      }
    });
    socket.on("error", () => socket.destroy());
    reply("220 localhost ESMTP netrics mail sink");
  });

  const http = createHttpServer((request, response) => {
    const url = new URL(request.url ?? "/", `http://${HOST}`);
    const send = (status: number, body?: unknown) => {
      if (body === undefined) response.writeHead(status).end();
      else
        response
          .writeHead(status, { "content-type": "application/json" })
          .end(JSON.stringify(body));
    };
    if (url.pathname === "/health" && request.method === "GET")
      return send(200, { ok: true });
    if (url.pathname !== "/mails") return send(404);
    if (request.method === "DELETE") {
      mails.length = 0;
      return send(204);
    }
    if (request.method !== "GET") return send(405);
    const to = url.searchParams.get("to")?.toLowerCase();
    if (!to) return send(400, { error: "?to=<address> is required" });
    return send(
      200,
      mails.filter((mail) => mail.to === to),
    );
  });

  const listen = (server: Server | TcpServer, port: number) =>
    new Promise<AddressInfo>((resolve, reject) => {
      server.once("error", reject);
      server.listen({ host: HOST, port }, () => {
        server.off("error", reject);
        resolve(server.address() as AddressInfo);
      });
    });
  const close = (server: Server | TcpServer) =>
    new Promise<void>((resolve) => {
      if ("closeAllConnections" in server) server.closeAllConnections();
      server.close(() => resolve());
    });

  // HTTP first: once SMTP accepts, the sink is whole.
  const httpAddress = await listen(http, options.httpPort ?? 0);
  let smtpAddress: AddressInfo;
  const open = new Set<Socket>();
  smtp.on("connection", (socket) => {
    open.add(socket);
    socket.on("close", () => open.delete(socket));
  });
  try {
    smtpAddress = await listen(smtp, options.smtpPort ?? 0);
  } catch (error) {
    await close(http);
    throw error;
  }
  return {
    smtp: smtpAddress,
    http: httpAddress,
    close: async () => {
      for (const socket of open) socket.destroy();
      await Promise.all([close(smtp), close(http)]);
    },
  };
}

/** Headers (names in lower case, folded lines joined) and body of a part. */
function splitPart(raw: string): {
  headers: Map<string, string>;
  body: string;
} {
  const match = /\r?\n\r?\n/.exec(raw);
  const head = match ? raw.slice(0, match.index) : raw;
  const body = match ? raw.slice(match.index + match[0].length) : "";
  const headers = new Map<string, string>();
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    if (!headers.has(name)) headers.set(name, line.slice(colon + 1).trim());
  }
  return { headers, body };
}

const parameter = (value: string, name: string) =>
  new RegExp(`;\\s*${name}=(?:"([^"]*)"|([^;\\s]*))`, "i")
    .exec(value)
    ?.slice(1)
    .find((part) => part !== undefined);

/** Bytes kept as latin1 characters, decoded in `charset`. */
function decodeBytes(latin1: string, charset: string): string {
  const bytes = Buffer.from(latin1, "latin1");
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
}

const quotedPrintable = (value: string) =>
  value
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    );

/** RFC 2047 encoded words (=?utf-8?Q?…?= and =?utf-8?B?…?=). */
function decodeWords(value: string): string {
  return value
    .replace(/(\?=)\s+(=\?)/g, "$1$2")
    .replace(
      /=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g,
      (_, charset: string, encoding: string, text: string) =>
        decodeBytes(
          encoding.toUpperCase() === "B"
            ? Buffer.from(text, "base64").toString("latin1")
            : quotedPrintable(text.replace(/_/g, " ")),
          charset,
        ),
    );
}

/** The decoded text/plain part of a part, or null when it has none. */
function textOf(raw: string): string | null {
  const { headers, body } = splitPart(raw);
  const type = headers.get("content-type") ?? "text/plain";
  if (/^multipart\//i.test(type)) {
    const boundary = parameter(type, "boundary");
    if (!boundary) return null;
    const parts = body.split(`--${boundary}`).slice(1);
    for (const part of parts) {
      if (part.startsWith("--")) break;
      const text = textOf(part.replace(/^\r?\n/, ""));
      if (text !== null) return text;
    }
    return null;
  }
  if (!/^text\/plain/i.test(type)) return null;
  const charset = parameter(type, "charset") ?? "utf-8";
  const encoding = (
    headers.get("content-transfer-encoding") ?? "7bit"
  ).toLowerCase();
  const bytes =
    encoding === "quoted-printable"
      ? quotedPrintable(body)
      : encoding === "base64"
        ? Buffer.from(body.replace(/\s+/g, ""), "base64").toString("latin1")
        : body;
  return decodeBytes(bytes, charset).replace(/\r\n/g, "\n").trimEnd();
}

/** The subject and the text of a message as SMTP carried it. */
export function parseMessage(raw: string): { subject: string; text: string } {
  const { headers } = splitPart(raw);
  return {
    subject: decodeWords(headers.get("subject") ?? ""),
    text: textOf(raw) ?? "",
  };
}

if (import.meta.main) {
  const sink = await startMailSink({ smtpPort: MAIL_PORT });
  // Only the ports: Playwright reads the HTTP port from this line
  // (stack.ts, mailSinkServer).
  console.log(
    `mail sink: smtp ${sink.smtp.address}:${sink.smtp.port}, http port ${sink.http.port}`,
  );
  const stop = () => {
    void sink.close().then(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
