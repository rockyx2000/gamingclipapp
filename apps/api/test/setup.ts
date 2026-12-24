// テストの土台。プロセスの中で動く PostgreSQL（PGlite）に本物のマイグレーションを流し、
// 組み立てたアプリに HTTP のリクエストを投げる。Docker も DB の用意も要らない。

import { dataDir } from "./env";
import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { after, before, beforeEach, mock } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { createApp } from "../src/app";
import { DATA_DIR, UPLOAD_DIR } from "../src/config";
import type { Db } from "../src/db/client";
import * as schema from "../src/db/schema";

// ./env より先に src/config.ts が読まれると、保存先が手元の data/ になり、下の beforeEach で中身を消してしまう
assert.equal(DATA_DIR, dataDir, "src/ のファイルより先に ./setup を import してください");

export { schema };

const user = (id: string, displayName: string) => ({
  id: `u-${id}`,
  username: id,
  displayName,
  avatarUrl: `https://example.com/${id}.png`,
});

/** どのテストも、このデータだけが入った状態から始まる */
export const fixtures = {
  users: [user("taro", "たろう"), user("hanako", "はなこ"), user("jiro", "じろう")],
  games: [
    { id: "g1", slug: "valorant", name: "VALORANT", genre: "FPS・TPS", coverUrl: "/g1.png", description: "", sortOrder: 0 },
    { id: "g2", slug: "apex", name: "Apex Legends", genre: "バトルロイヤル", coverUrl: "/g2.png", description: "", sortOrder: 1 },
  ],
  clips: [
    clip("c1", "u-taro", "g1", "1v5 クラッチ", "2026-01-01T00:00:00Z"),
    clip("c2", "u-taro", "g2", "最終円", "2026-01-02T00:00:00Z"),
    clip("c3", "u-hanako", "g1", "エース", "2026-01-03T00:00:00Z"),
  ],
};

function clip(id: string, uploaderId: string, gameId: string, title: string, createdAt: string) {
  return {
    id,
    title,
    description: "",
    videoUrl: `/api/media/${id}/video.mp4`,
    thumbnailUrl: `/api/media/${id}/thumb.jpg`,
    durationSec: 10,
    gameId,
    uploaderId,
    createdAt: new Date(createdAt),
  };
}

export const ids = (items: { id: string }[]) => items.map((x) => x.id);
export const usernames = (users: { username: string }[]) => users.map((u) => u.username);

export interface ApiResponse {
  status: number;
  headers: Headers;
  // 応答の形はテストごとに確かめるので、型は付けない
  body: any;
}

/** ブラウザ 1 つ分。Cookie を覚えて、次のリクエストに付ける */
export class Client {
  readonly cookies = new Map<string, string>();

  constructor(private readonly app: ReturnType<typeof createApp>) {}

  async request(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<ApiResponse> {
    const init: RequestInit & { headers: Record<string, string> } = { method, headers: { ...headers } };
    if (this.cookies.size > 0) {
      init.headers.cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    }
    if (body instanceof FormData || typeof body === "string") {
      init.body = body;
    } else if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers["content-type"] = "application/json";
    }
    const res = await this.app.request(path, init);
    for (const line of res.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!;
      if (value === "") this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const isJson = res.headers.get("content-type")?.startsWith("application/json");
    return { status: res.status, headers: res.headers, body: isJson ? await res.json() : await res.text() };
  }

  get = (path: string, headers?: Record<string, string>) => this.request("GET", path, undefined, headers);
  post = (path: string, body?: unknown, headers?: Record<string, string>) => this.request("POST", path, body, headers);
  put = (path: string, body?: unknown, headers?: Record<string, string>) => this.request("PUT", path, body, headers);
  patch = (path: string, body?: unknown, headers?: Record<string, string>) => this.request("PATCH", path, body, headers);
  delete = (path: string, headers?: Record<string, string>) => this.request("DELETE", path, undefined, headers);
}

let pglite: PGlite;
let app: ReturnType<typeof createApp>;

/** テストから使う入口。DB の起動・初期化・終了は、下の before / beforeEach / after が受け持つ */
export const api = {
  db: undefined as unknown as Db,
  /** 未ログインの人 */
  guest: () => new Client(app),
  /** ユーザー名でログインした人 */
  async as(username: string): Promise<Client> {
    const client = new Client(app);
    const res = await client.post("/api/auth/login", { username });
    assert.equal(res.status, 200, `${username} でログインできない`);
    return client;
  },
};

before(async () => {
  // リクエストのログ（hono の logger）で、テストの結果を埋もれさせない
  mock.method(console, "log", () => {});
  pglite = new PGlite();
  const db = drizzle(pglite, { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  // ドライバーが違うだけで、アプリから見える形は postgres-js のものと同じ
  api.db = db as unknown as Db;
  app = createApp(api.db);
});

beforeEach(async () => {
  // ほかのテーブルは、すべて users か games からの外部キーをたどって空になる
  await api.db.execute(sql`truncate users, games cascade`);
  await api.db.insert(schema.users).values(fixtures.users);
  await api.db.insert(schema.games).values(fixtures.games);
  await api.db.insert(schema.clips).values(fixtures.clips);
  await rm(UPLOAD_DIR, { recursive: true, force: true });
});

after(() => pglite.close());
