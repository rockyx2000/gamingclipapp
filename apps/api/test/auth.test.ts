import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import { api, schema } from "./setup";
import { config } from "../src/config";

const me = async (client: { get(path: string): Promise<{ body: { user: { username: string } | null } }> }) =>
  (await client.get("/api/auth/me")).body.user?.username ?? null;

describe("ログイン", () => {
  test("ユーザー名でログインすると、Cookie だけで本人として扱われる", async () => {
    const client = api.guest();
    assert.equal(await me(client), null);

    const res = await client.post("/api/auth/login", { username: "taro" });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.id, "u-taro");
    assert.equal(await me(client), "taro");

    // ページのスクリプトから読めず、別のサイトからの書き込みには付かない
    const cookie = res.headers.getSetCookie()[0];
    assert.match(cookie, /^gca_session=[0-9a-f-]{36};/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
  });

  test("ユーザー名が無ければ 400、知らない名前なら 401", async () => {
    assert.equal((await api.guest().post("/api/auth/login", {})).status, 400);
    assert.equal((await api.guest().post("/api/auth/login", { username: 1 })).status, 400);
    assert.equal((await api.guest().post("/api/auth/login", { username: "nobody" })).status, 401);
  });

  test("でたらめなセッション ID は、未ログインとして扱う", async () => {
    const client = api.guest();
    client.cookies.set("gca_session", crypto.randomUUID());
    assert.equal(await me(client), null);
  });

  test("ログアウトすると、控えておいた Cookie でも入れない", async () => {
    const client = await api.as("taro");
    const copied = api.guest();
    copied.cookies.set("gca_session", client.cookies.get("gca_session")!);
    assert.equal(await me(copied), "taro");

    assert.equal((await client.post("/api/auth/logout")).status, 200);
    assert.equal(client.cookies.has("gca_session"), false);
    assert.equal(await me(copied), null);
  });

  test("ログインし直すと、前のセッションは使えなくなる", async () => {
    const client = await api.as("taro");
    const copied = api.guest();
    copied.cookies.set("gca_session", client.cookies.get("gca_session")!);

    await client.post("/api/auth/login", { username: "hanako" });
    assert.equal(await me(client), "hanako");
    assert.equal(await me(copied), null);
  });

  test("7 日を過ぎたセッションは使えない", async () => {
    const client = await api.as("taro");
    const age = async (days: number) =>
      api.db
        .update(schema.sessions)
        .set({ createdAt: new Date(Date.now() - days * 24 * 60 * 60 * 1000) })
        .where(eq(schema.sessions.userId, "u-taro"));
    await age(6.9);
    assert.equal(await me(client), "taro");
    await age(7.1);
    assert.equal(await me(client), null);
  });
});

describe("デモログインを無効にしたとき", () => {
  afterEach(() => {
    config.demoLogin = true;
  });

  test("ログインを断り、ユーザーの一覧も見せない", async () => {
    assert.equal((await api.guest().get("/api/users")).body.users.length, 3);
    config.demoLogin = false;
    assert.equal((await api.guest().post("/api/auth/login", { username: "taro" })).status, 403);
    assert.deepEqual((await api.guest().get("/api/users")).body.users, []);
  });
});
