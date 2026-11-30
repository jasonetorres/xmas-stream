import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../server/app.js";
import { connectRemote, encodeServerFrame, liveDocument, main, playSound, takeServerFrame, writeLive } from "../scripts/videorc-helper.mjs";

test("the helper writes a live.json and the banner zip stays offline", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "videorc-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const code = await main(["--dir", dir, "--fake", "--once"]);
  assert.equal(code, 0);
  const live = JSON.parse(fs.readFileSync(path.join(dir, "live.json"), "utf8"));
  assert.equal(live.goal, 10000);
  assert.equal(live.donations[0].id, "fake-1");
  assert.equal(live.donations[0].name, "Ada");
  assert.equal(fs.existsSync(path.join(dir, "live.json.tmp")), false);
  assert.match(live.ticker, /freeCodeCamp/);

  const empty = liveDocument({ goal: 10000, raised: 0, donations: [] });
  writeLive(dir, empty);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "live.json"), "utf8")).raised, 0);

  const app = await createApp({
    SESSION_SECRET: "test-secret-test-secret",
    ADMIN_CODE: "admin-test-code",
    SPONSOR_CODE: "sponsor-test-code",
    SQLITE_PATH: ":memory:",
  });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    server.close();
    await app.close();
  });
  const zip = await fetch(`${base}/videorc-banner.zip`);
  assert.equal(zip.status, 200);
  assert.match(zip.headers.get("content-type"), /zip/);
  const bytes = Buffer.from(await zip.arrayBuffer());
  assert.equal(bytes.readUInt32LE(0), 0x04034b50);
  const packed = bytes.toString("latin1");
  assert.match(packed, /videorc-banner\/index\.html/);
  const html = fs.readFileSync(new URL("../videorc-banner/index.html", import.meta.url), "utf8");
  assert.match(html, /videorc-overlay-size" content="1920x1080"/);
  assert.match(html, /live\.json\?t=/);
  assert.match(html, /cache: "no-store"/);
  assert.match(html, /raised for freeCodeCamp/);
  assert.doesNotMatch(html, /https?:\/\/|wss?:\/\//);
  const home = await fetch(`${base}/`);
  assert.equal((await home.text()).includes("videorc-banner.zip"), false);
});

test("a new donation can ask VideoRC to play a sound", async () => {
  const intents = [];
  let sawIntent = () => {};
  const intentSeen = new Promise((resolve) => { sawIntent = resolve; });
  const server = net.createServer((socket) => {
    let buf = Buffer.alloc(0);
    let open = false;
    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (!open) {
        const end = buf.indexOf("\r\n\r\n");
        if (end < 0) return;
        socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n");
        buf = buf.slice(end + 4);
        open = true;
      }
      for (;;) {
        const frame = takeServerFrame(buf);
        if (!frame) break;
        buf = frame.rest;
        if (frame.opcode !== 1) continue;
        const message = JSON.parse(frame.payload.toString("utf8"));
        if (message.method === "remote.describe") {
          socket.write(encodeServerFrame(JSON.stringify({
            id: message.id,
            ok: true,
            payload: { describe: { sounds: [{ id: "snd-air", name: "Airhorn", playing: false }] } },
          })));
        }
        if (message.method === "remote.intent") {
          intents.push(message.params);
          sawIntent();
          socket.end();
        }
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const remote = await connectRemote({ host: "127.0.0.1", port, token: "test-token" });
    await playSound(remote, "Airhorn");
    await intentSeen;
    remote.close();
  } finally {
    server.close();
  }
  assert.deepEqual(intents, [{ kind: "soundPlay", soundId: "snd-air" }]);
});
