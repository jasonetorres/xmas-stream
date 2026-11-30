#!/usr/bin/env node
/**
 * Keeps a VideoRC HTML banner's live.json current.
 * Node 18+, no dependencies. The banner itself never talks to the network.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GOAL_URL = "https://jetdemo-xmas-stream-jetbrain.unkey.app/api/live/goal";
const POLL_MS = 3000;
const DISCOVERY = path.join(os.homedir(), "Library", "Application Support", "Videorc", "remote-control.json");

const FAKES = [
  { name: "Ada", amount: 25, message: "Happy holidays" },
  { name: "Grace", amount: 50, message: "" },
  { name: "Lin", amount: 10, message: "For the stream" },
];

export function parseArgs(argv) {
  const out = { dir: "", sound: "", fake: false, once: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dir") out.dir = argv[++i] || "";
    else if (arg === "--sound") out.sound = argv[++i] || "";
    else if (arg === "--fake") out.fake = true;
    else if (arg === "--once") out.once = true;
    else if (arg === "--help" || arg === "-h") out.help = true;
  }
  return out;
}

export function liveDocument(payload, ticker) {
  const goal = Math.max(0, Math.round(Number(payload?.goal) || 10000));
  const raised = Math.max(0, Math.round(Number(payload?.raised) || 0));
  const donations = Array.isArray(payload?.donations) ? payload.donations.map((row) => ({
    id: String(row?.id || ""),
    name: String(row?.name || "Someone"),
    amount: Math.max(0, Math.round(Number(row?.amount) || 0)),
    message: String(row?.message || ""),
  })).filter((row) => row.id) : [];
  return {
    goal: goal || 10000,
    raised,
    ticker: ticker || `Raising $${(goal || 10000).toLocaleString("en-US")} for freeCodeCamp · Donate at tilt.fyi/9va4uz7GEn`,
    donations,
  };
}

export function writeLive(dir, data) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "live.json");
  const tmp = path.join(dir, "live.json.tmp");
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

export function freshDonations(previous, next) {
  const seen = new Set((previous || []).map((row) => String(row.id)));
  return (next || []).filter((row) => row.id && !seen.has(String(row.id)));
}

export function soundIdFromDescribe(payload, name) {
  const sounds = payload?.describe?.sounds || payload?.sounds || [];
  const wanted = String(name || "").trim().toLowerCase();
  const match = sounds.find((sound) => String(sound?.name || "").trim().toLowerCase() === wanted);
  return match?.id ? String(match.id) : "";
}

export function encodeClientFrame(text) {
  const payload = Buffer.from(String(text));
  const mask = crypto.randomBytes(4);
  const masked = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i % 4];
  let header;
  if (payload.length < 126) header = Buffer.from([0x81, 0x80 | payload.length]);
  else if (payload.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  return Buffer.concat([header, mask, masked]);
}

export function takeServerFrame(buffer) {
  if (buffer.length < 2) return null;
  const opcode = buffer[0] & 0x0f;
  let length = buffer[1] & 0x7f;
  let offset = 2;
  const masked = (buffer[1] & 0x80) !== 0;
  if (length === 126) {
    if (buffer.length < 4) return null;
    length = buffer.readUInt16BE(2);
    offset = 4;
  } else if (length === 127) {
    if (buffer.length < 10) return null;
    length = Number(buffer.readBigUInt64BE(2));
    offset = 10;
  }
  const maskLen = masked ? 4 : 0;
  if (buffer.length < offset + maskLen + length) return null;
  let payload = buffer.slice(offset + maskLen, offset + maskLen + length);
  if (masked) {
    const mask = buffer.slice(offset, offset + 4);
    payload = Buffer.from(payload);
    for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
  }
  return { opcode, payload, rest: buffer.slice(offset + maskLen + length) };
}

function encodeServerFrame(text) {
  const payload = Buffer.from(String(text));
  if (payload.length < 126) return Buffer.concat([Buffer.from([0x81, payload.length]), payload]);
  const header = Buffer.alloc(4);
  header[0] = 0x81;
  header[1] = 126;
  header.writeUInt16BE(payload.length, 2);
  return Buffer.concat([header, payload]);
}

export function connectRemote({ host, port, token }) {
  return new Promise((resolve, reject) => {
    const key = crypto.randomBytes(16).toString("base64");
    const socket = net.connect({ host, port });
    let buf = Buffer.alloc(0);
    let open = false;
    const inbox = [];
    const waiters = [];
    const fail = (err) => {
      socket.destroy();
      reject(err);
    };
    socket.setTimeout(4000, () => fail(new Error("remote control timed out")));
    socket.on("error", fail);
    socket.on("connect", () => {
      const query = `/ws?token=${encodeURIComponent(token)}`;
      socket.write(
        `GET ${query} HTTP/1.1\r\nHost: ${host}:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      );
    });
    function emitText(payload) {
      let message;
      try { message = JSON.parse(payload.toString("utf8")); } catch { return; }
      if (waiters.length) waiters.shift()(message);
      else inbox.push(message);
    }
    function readFrames() {
      for (;;) {
        const frame = takeServerFrame(buf);
        if (!frame) return;
        buf = frame.rest;
        if (frame.opcode === 0x9) {
          socket.write(Buffer.concat([Buffer.from([0x8a, frame.payload.length]), frame.payload]));
          continue;
        }
        if (frame.opcode === 0x1) emitText(frame.payload);
        if (frame.opcode === 0x8) socket.end();
      }
    }
    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!open) {
        const end = buf.indexOf("\r\n\r\n");
        if (end < 0) return;
        const head = buf.slice(0, end).toString("utf8");
        if (!/^HTTP\/1\.[01] 101/.test(head)) return fail(new Error("remote control did not accept the socket"));
        buf = buf.slice(end + 4);
        open = true;
        socket.setTimeout(0);
        resolve({
          send(message) { socket.write(encodeClientFrame(JSON.stringify(message))); },
          next() {
            if (inbox.length) return Promise.resolve(inbox.shift());
            return new Promise((wait) => waiters.push(wait));
          },
          close() { socket.end(); },
        });
      }
      readFrames();
    });
  });
}

export async function playSound(remote, soundName) {
  const requestId = `desc-${Date.now()}`;
  remote.send({ id: requestId, method: "remote.describe" });
  let described = null;
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    const message = await remote.next();
    if (message?.id === requestId || message?.payload?.describe) {
      described = message;
      break;
    }
  }
  if (!described) return;
  const soundId = soundIdFromDescribe(described.payload || described, soundName);
  if (!soundId) {
    console.error(`VideoRC has no sound named ${soundName}`);
    return;
  }
  remote.send({
    id: `sound-${Date.now()}`,
    method: "remote.intent",
    params: { kind: "soundPlay", soundId },
  });
}

function usage() {
  console.log('node scripts/videorc-helper.mjs --dir "<overlay folder>" [--sound <name>] [--fake] [--once]');
}

async function pullGoal() {
  const res = await fetch(GOAL_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`goal ${res.status}`);
  return res.json();
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help || !args.dir) {
    usage();
    return args.help ? 0 : 1;
  }
  const dir = path.resolve(args.dir);
  let previous = [];
  let primed = false;
  let fakeCount = 0;
  let remote = null;
  if (args.sound && fs.existsSync(DISCOVERY)) {
    try {
      const discovery = JSON.parse(fs.readFileSync(DISCOVERY, "utf8"));
      remote = await connectRemote(discovery);
      console.log(`VideoRC remote control connected for sound ${args.sound}`);
    } catch (err) {
      console.error(`VideoRC sound skipped: ${err.message}`);
      remote = null;
    }
  }
  const tick = async () => {
    let doc;
    if (args.fake) {
      fakeCount += 1;
      const sample = FAKES[(fakeCount - 1) % FAKES.length];
      doc = liveDocument({
        goal: 10000,
        raised: sample.amount * fakeCount,
        donations: [{ id: `fake-${fakeCount}`, ...sample }],
      });
    } else {
      doc = liveDocument(await pullGoal());
    }
    const newcomers = primed ? freshDonations(previous, doc.donations) : [];
    primed = true;
    writeLive(dir, doc);
    previous = doc.donations;
    if (remote && newcomers.length) {
      for (const row of newcomers) {
        try { await playSound(remote, args.sound); } catch (err) { console.error(err.message); }
      }
    }
  };
  await tick();
  if (args.once) {
    remote?.close();
    return 0;
  }
  setInterval(() => { tick().catch((err) => console.error(err.message)); }, POLL_MS);
  return 0;
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main().then((code) => {
    if (code) process.exit(code);
  }).catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}

export { encodeServerFrame };
