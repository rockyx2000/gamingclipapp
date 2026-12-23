import assert from "node:assert/strict";
import { describe, mock, test } from "node:test";
import { inspect } from "node:util";
import { api } from "./setup";

describe("別のサイトからの書き込み", () => {
  const login = async (headers: Record<string, string>) =>
    (await api.guest().post("/api/auth/login", { username: "taro" }, headers)).status;

  test("ブラウザが別のサイトからだと伝えてきたら断る", async () => {
    assert.equal(await login({ "sec-fetch-site": "cross-site" }), 403);
    // 同じサイトの別のサブドメインやポートも、別のサイトとして扱う
    assert.equal(await login({ "sec-fetch-site": "same-site" }), 403);
    assert.equal(await login({ "sec-fetch-site": "same-origin" }), 200);
    assert.equal(await login({ "sec-fetch-site": "none" }), 200);
  });

  test("Sec-Fetch-Site が無ければ、Origin をホストと比べる", async () => {
    const host = "clips.example";
    assert.equal(await login({ host, origin: "https://clips.example" }), 200);
    assert.equal(await login({ host, origin: "https://evil.example" }), 403);
    assert.equal(await login({ host, origin: "null" }), 403);
    // web が転送したときは、元のホストが X-Forwarded-Host に入っている
    const forwarded = { host: "api:4000", "x-forwarded-host": host };
    assert.equal(await login({ ...forwarded, origin: "https://clips.example" }), 200);
    assert.equal(await login({ ...forwarded, origin: "https://evil.example" }), 403);
  });

  test("断るのは書き込みだけで、読み取りは通す", async () => {
    const res = await api.guest().get("/api/games", { "sec-fetch-site": "cross-site" });
    assert.equal(res.status, 200);
  });
});

describe("本文", () => {
  test("JSON は 100KB まで", async () => {
    const taro = await api.as("taro");
    const update = async (kb: number) =>
      (await taro.patch("/api/me/profile", { bio: "a".repeat(kb * 1024) })).status;
    assert.equal(await update(101), 413);
    // 本文の大きさは通り、自己紹介の長さで断られる
    assert.equal(await update(90), 400);
  });

  test("壊れた JSON と、オブジェクトでない JSON は 400", async () => {
    const taro = await api.as("taro");
    const send = async (text: string) =>
      (await taro.post("/api/playlists", text, { "content-type": "application/json" })).status;
    assert.equal(await send("{"), 400);
    assert.equal(await send("[]"), 400);
    assert.equal(await send("null"), 400);
  });

  test("DB が扱えない値は 400 にし、ログに本文を残さない", async () => {
    const taro = await api.as("taro");
    const error = mock.method(console, "error", () => {});
    const res = await taro.post("/api/clips/c1/comments", { body: "ひみつの本文\u0000" });
    const logged = inspect(error.mock.calls.map((c) => c.arguments), { depth: 10 });
    error.mock.restore();
    assert.equal(res.status, 400);
    assert.match(logged, /insert into/);
    assert.doesNotMatch(logged, /ひみつの本文/);
  });
});

describe("応答", () => {
  test("途中のキャッシュに残させない", async () => {
    assert.equal((await api.guest().get("/api/clips")).headers.get("cache-control"), "no-store");
  });

  test("知らないパスは JSON の 404", async () => {
    const res = await api.guest().get("/api/nope");
    assert.equal(res.status, 404);
    assert.equal(typeof res.body.error, "string");
  });
});
