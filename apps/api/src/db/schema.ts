// PostgreSQL のスキーマ。型は packages/shared の型（API レスポンスの形）に対応する。

import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  avatarUrl: text("avatar_url").notNull(),
  /** 自己紹介（プロフィールページに出す） */
  bio: text("bio").notNull().default(""),
});

/** フォロー。follower が followee をフォローしている */
export const follows = pgTable(
  "follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    followeeId: text("followee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.followerId, t.followeeId] }), index("follows_followee_idx").on(t.followeeId)],
);

export const games = pgTable("games", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  genre: text("genre").notNull(),
  coverUrl: text("cover_url").notNull(),
  description: text("description").notNull(),
  /** 一覧の並び順（シードの並び） */
  sortOrder: integer("sort_order").notNull().default(0),
});

export const clips = pgTable(
  "clips",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    videoUrl: text("video_url").notNull(),
    thumbnailUrl: text("thumbnail_url").notNull(),
    durationSec: integer("duration_sec").notNull(),
    mimeType: text("mime_type"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id),
    uploaderId: text("uploader_id")
      .notNull()
      .references(() => users.id),
    /** シードの初期値。再生の記録を移したら、集計は別テーブルから足す */
    views: integer("views").notNull().default(0),
    /** シードの初期値。いいねを移したら、集計は別テーブルから足す */
    likes: integer("likes").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("clips_game_id_idx").on(t.gameId), index("clips_created_at_idx").on(t.createdAt)],
);

/** ログインセッション。Cookie の ID からユーザーを引く（作るのはログインを移すときに実装する） */
export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const clipLikes = pgTable(
  "clip_likes",
  {
    clipId: text("clip_id")
      .notNull()
      .references(() => clips.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    likedAt: timestamp("liked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.clipId, t.userId] }), index("clip_likes_user_idx").on(t.userId)],
);

export const clipComments = pgTable(
  "clip_comments",
  {
    id: text("id").primaryKey(),
    clipId: text("clip_id")
      .notNull()
      .references(() => clips.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    /** 本文の @ユーザー名 で呼ばれたユーザーの ID（実在するものだけ） */
    mentions: text("mentions").array().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("clip_comments_clip_idx").on(t.clipId, t.createdAt)],
);

/**
 * 時間別の再生数。hour はエポックからの時間（ランキングと急上昇の集計用）。
 * seeded = true は開発用シードが作る見せかけの履歴で、クリップの総再生数には足さない。
 */
export const clipViewsHourly = pgTable(
  "clip_views_hourly",
  {
    clipId: text("clip_id")
      .notNull()
      .references(() => clips.id, { onDelete: "cascade" }),
    hour: integer("hour").notNull(),
    seeded: boolean("seeded").notNull().default(false),
    count: integer("count").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.clipId, t.hour, t.seeded] }),
    index("clip_views_hourly_hour_idx").on(t.hour),
  ],
);

export const playlists = pgTable(
  "playlists",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    /** "public" | "private" */
    visibility: text("visibility").notNull().default("public"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("playlists_owner_idx").on(t.ownerId)],
);

export const playlistClips = pgTable(
  "playlist_clips",
  {
    playlistId: text("playlist_id")
      .notNull()
      .references(() => playlists.id, { onDelete: "cascade" }),
    clipId: text("clip_id")
      .notNull()
      .references(() => clips.id, { onDelete: "cascade" }),
    /** 再生順（0 始まり） */
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.playlistId, t.clipId] })],
);

export const recruitPosts = pgTable(
  "recruit_posts",
  {
    id: text("id").primaryKey(),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id),
    title: text("title").notNull(),
    body: text("body").notNull(),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    positions: text("positions").array().notNull().default([]),
    rank: text("rank"),
    /** "open" | "closed" */
    status: text("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("recruit_posts_game_idx").on(t.gameId), index("recruit_posts_author_idx").on(t.authorId)],
);

export const recruitComments = pgTable(
  "recruit_comments",
  {
    id: text("id").primaryKey(),
    postId: text("post_id")
      .notNull()
      .references(() => recruitPosts.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    /** 本文の @ユーザー名 で呼ばれたユーザーの ID（実在するものだけ） */
    mentions: text("mentions").array().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("recruit_comments_post_idx").on(t.postId, t.createdAt)],
);

/**
 * 再生の重複判定。同じ視聴者（匿名 ID の Cookie）が同じクリップを短時間に見直した分を数えないための、
 * 最後に数えた時刻。DB に持つので、api を複数動かしても判定が揃う。
 */
export const clipViewDedupe = pgTable(
  "clip_view_dedupe",
  {
    viewerKey: text("viewer_key").notNull(),
    clipId: text("clip_id")
      .notNull()
      .references(() => clips.id, { onDelete: "cascade" }),
    lastAt: timestamp("last_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.viewerKey, t.clipId] }), index("clip_view_dedupe_last_idx").on(t.lastAt)],
);

/** クリップの映像に付けたユーザーのタグ（位置つき）。投稿者が付け、付けられた本人も外せる */
export const clipTags = pgTable(
  "clip_tags",
  {
    clipId: text("clip_id")
      .notNull()
      .references(() => clips.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** 映像のコマに対する位置の割合（0〜1、左上が原点） */
    x: real("x").notNull().default(0.5),
    y: real("y").notNull().default(0.5),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.clipId, t.userId] }), index("clip_tags_user_idx").on(t.userId)],
);

/**
 * 通知。元になったクリップ・募集・コメントが消えたら、通知も一緒に消える。
 * クリップか募集のどちらか一方を指す（follow ではどちらも null）
 */
export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: text("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** NotificationType（packages/shared） */
    type: text("type").notNull(),
    clipId: text("clip_id").references(() => clips.id, { onDelete: "cascade" }),
    clipCommentId: text("clip_comment_id").references(() => clipComments.id, { onDelete: "cascade" }),
    recruitId: text("recruit_id").references(() => recruitPosts.id, { onDelete: "cascade" }),
    recruitCommentId: text("recruit_comment_id").references(() => recruitComments.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("notifications_recipient_idx").on(t.recipientId, t.createdAt),
    // 元が消えたときの連鎖削除と、いいねなどの取り消しで引く
    index("notifications_clip_idx").on(t.clipId),
    index("notifications_clip_comment_idx").on(t.clipCommentId),
    index("notifications_recruit_idx").on(t.recruitId),
    index("notifications_recruit_comment_idx").on(t.recruitCommentId),
  ],
);
