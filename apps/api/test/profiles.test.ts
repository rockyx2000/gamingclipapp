import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { api, ids, usernames, type Client } from "./setup";
import { disguisedHtml, formData, jpeg, png, storedFiles } from "./files";

const profile = async (username: string, client = api.guest()) =>
  (await client.get(`/api/profiles/${username}`)).body.profile;

describe("プロフィール", () => {
  test("ログインしていなくても見られ、ユーザー名の大文字小文字は区別しない", async () => {
    assert.deepEqual(await profile("TARO"), {
      id: "u-taro",
      username: "taro",
      displayName: "たろう",
      avatarUrl: "https://example.com/taro.png",
      bio: "",
      clipCount: 2,
      followerCount: 0,
      followingCount: 0,
      followedByMe: false,
    });
    assert.equal((await api.guest().get("/api/profiles/nobody")).status, 404);
  });

  test("自分の表示名と自己紹介を、渡した分だけ変えられる", async () => {
    const taro = await api.as("taro");
    const patch = async (body: unknown) => (await taro.patch("/api/me/profile", body)).body.profile;
    // 名前は 1 行で出すので、改行や続いた空白はまとめる
    assert.equal((await patch({ displayName: "  新しい\n  名前 " })).displayName, "新しい 名前");
    const { displayName, bio } = await patch({ bio: " よろしく\nお願いします " });
    assert.deepEqual({ displayName, bio }, { displayName: "新しい 名前", bio: "よろしく\nお願いします" });
    assert.equal((await patch({ bio: "" })).bio, "");

    // ほかの画面に出る名前にも、すぐに反映される
    assert.equal((await taro.get("/api/clips/c1")).body.clip.uploader.displayName, "新しい 名前");
    assert.equal((await taro.get("/api/auth/me")).body.user.displayName, "新しい 名前");
    assert.equal((await profile("hanako")).displayName, "はなこ");
  });

  test("不正な入力は 400、未ログインは 401", async () => {
    const taro = await api.as("taro");
    const invalid = [
      { displayName: " " },
      { displayName: 1 },
      { displayName: "あ".repeat(31) },
      { bio: "あ".repeat(301) },
      { bio: null },
      // 片方だけが正しくても、変えない
      { displayName: "変えない", bio: 1 },
    ];
    for (const body of invalid) {
      assert.equal((await taro.patch("/api/me/profile", body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await profile("taro")).displayName, "たろう");
    assert.equal((await api.guest().patch("/api/me/profile", { bio: "a" })).status, 401);
  });
});

describe("プロフィール画像", () => {
  const put = (client: Client, avatar: File | string) => client.put("/api/me/avatar", formData({ avatar }));

  test("差し替えると、ほかの画面に出る画像も変わり、前の画像は消える", async () => {
    const taro = await api.as("taro");
    const first = (await put(taro, jpeg())).body.profile.avatarUrl;
    assert.match(first, /^\/api\/media\/avatars\/u-taro\/[0-9a-f]{8}\.jpg$/);
    const shown = await api.guest().get(first);
    assert.equal(shown.status, 200);
    assert.equal(shown.headers.get("content-type"), "image/jpeg");

    const second = (await put(taro, png())).body.profile.avatarUrl;
    assert.match(second, /\.png$/);
    assert.equal((await taro.get("/api/auth/me")).body.user.avatarUrl, second);
    assert.equal((await taro.get("/api/clips/c1")).body.clip.uploader.avatarUrl, second);
    assert.equal((await profile("hanako")).avatarUrl, "https://example.com/hanako.png");
    assert.deepEqual(await storedFiles(), [second.replace("/api/media/", "")]);
  });

  test("画像でないもの・大きすぎるもの・未ログインは断り、今の画像を残す", async () => {
    const taro = await api.as("taro");
    const before = (await put(taro, jpeg())).body.profile.avatarUrl;
    assert.equal((await put(taro, disguisedHtml("image/png"))).status, 400);
    assert.equal((await put(taro, new File([], "empty.png", { type: "image/png" }))).status, 400);
    assert.equal((await put(taro, "ただの文字")).status, 400);
    assert.equal((await taro.put("/api/me/avatar", { avatar: "a" })).status, 400);
    assert.equal((await put(taro, png(2 * 1024 * 1024 + 1))).status, 413);
    // 本文の上限も超えると、フォームとして読む前に断る
    assert.equal((await put(taro, png(4 * 1024 * 1024))).status, 413);
    assert.equal((await put(api.guest(), jpeg())).status, 401);

    assert.equal((await profile("taro")).avatarUrl, before);
    assert.equal((await taro.get(before)).status, 200);
    assert.equal((await put(taro, png(2 * 1024 * 1024))).status, 200);
  });
});

describe("フォロー", () => {
  test("何度押しても 1 人で、外せる", async () => {
    const [taro, jiro] = await Promise.all(["taro", "jiro"].map(api.as));
    assert.deepEqual((await jiro.put("/api/profiles/hanako/follow")).body, { following: true, followerCount: 1 });
    assert.deepEqual((await taro.put("/api/profiles/hanako/follow")).body, { following: true, followerCount: 2 });
    assert.deepEqual((await taro.put("/api/profiles/HANAKO/follow")).body, { following: true, followerCount: 2 });

    assert.equal((await profile("hanako", taro)).followedByMe, true);
    assert.equal((await profile("hanako")).followedByMe, false);
    assert.equal((await profile("taro")).followingCount, 1);
    // 新しくフォローした人が先
    const { users } = (await api.guest().get("/api/profiles/hanako/followers")).body;
    assert.deepEqual(usernames(users), ["taro", "jiro"]);
    assert.deepEqual(usernames((await api.guest().get("/api/profiles/taro/following")).body.users), ["hanako"]);

    assert.deepEqual((await taro.delete("/api/profiles/hanako/follow")).body, { following: false, followerCount: 1 });
    assert.deepEqual((await taro.delete("/api/profiles/hanako/follow")).body, { following: false, followerCount: 1 });
  });

  test("自分・いない人・未ログインは断る", async () => {
    const taro = await api.as("taro");
    assert.equal((await taro.put("/api/profiles/taro/follow")).status, 400);
    assert.equal((await taro.put("/api/profiles/nobody/follow")).status, 404);
    assert.equal((await api.guest().put("/api/profiles/taro/follow")).status, 401);
    assert.equal((await api.guest().get("/api/profiles/nobody/followers")).status, 404);
  });

  test("フォロー中には、フォローしている人のクリップだけが並ぶ", async () => {
    const jiro = await api.as("jiro");
    const feed = async () => ids((await jiro.get("/api/me/following/clips")).body.clips);
    assert.deepEqual(await feed(), []);
    await jiro.put("/api/profiles/taro/follow");
    assert.deepEqual(await feed(), ["c2", "c1"]);
    await jiro.put("/api/profiles/hanako/follow");
    assert.deepEqual(await feed(), ["c3", "c2", "c1"]);
    await jiro.delete("/api/profiles/taro/follow");
    assert.deepEqual(await feed(), ["c3"]);
    assert.equal((await api.guest().get("/api/me/following/clips")).status, 401);
  });
});
