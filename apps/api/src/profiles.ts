// プロフィール（表示名・自己紹介・画像）とフォロー

import { and, desc, eq, sql } from "drizzle-orm";
import { PROFILE_LIMITS, type User, type UserProfile } from "@gamingclipapp/shared";
import { MAX_AVATAR_BYTES } from "./config";
import type { Db } from "./db/client";
import { follows, users } from "./db/schema";
import { HttpError } from "./errors";
import { replaceImage } from "./images";
import { findUsersByUsernames, userColumns } from "./mentions";
import { notify, retractNotification } from "./notifications";

/** ユーザー名（大文字小文字は区別しない）からユーザーを引く。無ければ 404 */
async function requireUserByName(db: Db, username: string): Promise<User> {
  const [user] = await findUsersByUsernames(db, [username]);
  if (!user) throw new HttpError("ユーザーが見つかりません", 404);
  return user;
}

export async function getProfile(db: Db, username: string, viewerId: string | undefined): Promise<UserProfile> {
  const { id } = await requireUserByName(db, username);
  const [row] = await db
    .select({
      ...userColumns,
      bio: users.bio,
      clipCount: sql<number>`(select count(*)::int from clips c where c.uploader_id = ${id})`,
      followerCount: sql<number>`(select count(*)::int from follows f where f.followee_id = ${id})`,
      followingCount: sql<number>`(select count(*)::int from follows f where f.follower_id = ${id})`,
      followedByMe: sql<boolean>`exists (select 1 from follows f where f.followee_id = ${id} and f.follower_id = ${viewerId ?? ""})`,
    })
    .from(users)
    .where(eq(users.id, id));
  if (!row) throw new HttpError("ユーザーが見つかりません", 404);
  return row;
}

/** 自分の表示名・自己紹介を変える。渡したものだけ変わる */
export async function updateProfile(db: Db, user: User, body: Record<string, unknown>): Promise<UserProfile> {
  const set: { displayName?: string; bio?: string } = {};
  if (body.displayName !== undefined) {
    // 1 行で出す名前なので、改行や連続した空白は 1 つの空白にまとめる
    const displayName = typeof body.displayName === "string" ? body.displayName.replace(/\s+/g, " ").trim() : "";
    if (!displayName) throw new HttpError("表示名を入力してください", 400);
    if (displayName.length > PROFILE_LIMITS.displayName) {
      throw new HttpError(`表示名は${PROFILE_LIMITS.displayName}文字以内にしてください`, 400);
    }
    set.displayName = displayName;
  }
  if (body.bio !== undefined) {
    if (typeof body.bio !== "string") throw new HttpError("自己紹介が不正です", 400);
    const bio = body.bio.trim();
    if (bio.length > PROFILE_LIMITS.bio) {
      throw new HttpError(`自己紹介は${PROFILE_LIMITS.bio}文字以内にしてください`, 400);
    }
    set.bio = bio;
  }
  if (Object.keys(set).length > 0) await db.update(users).set(set).where(eq(users.id, user.id));
  return getProfile(db, user.username, user.id);
}

/** 自分のプロフィール画像を差し替える */
export async function updateAvatar(db: Db, user: User, file: unknown): Promise<UserProfile> {
  await replaceImage({
    file,
    label: "プロフィール画像",
    maxBytes: MAX_AVATAR_BYTES,
    keyPrefix: `avatars/${user.id}/`,
    swapUrl: (avatarUrl) =>
      db.transaction(async (tx) => {
        const [row] = await tx
          .select({ avatarUrl: users.avatarUrl })
          .from(users)
          .where(eq(users.id, user.id))
          .for("update");
        if (!row) throw new HttpError("ユーザーが見つかりません", 404);
        await tx.update(users).set({ avatarUrl }).where(eq(users.id, user.id));
        return row.avatarUrl;
      }),
  });
  return getProfile(db, user.username, user.id);
}

/** フォローする / 外す。冪等で、同じ操作を繰り返しても数も通知も増えない */
export async function setFollow(
  db: Db,
  username: string,
  followerId: string,
  following: boolean,
): Promise<{ following: boolean; followerCount: number }> {
  const followee = await requireUserByName(db, username);
  if (followee.id === followerId) throw new HttpError("自分自身はフォローできません", 400);
  await db.transaction(async (tx) => {
    if (following) {
      const added = await tx
        .insert(follows)
        .values({ followerId, followeeId: followee.id })
        .onConflictDoNothing()
        .returning({ followeeId: follows.followeeId });
      if (added.length > 0) await notify(tx, [{ recipientId: followee.id, actorId: followerId, type: "follow" }]);
    } else {
      await tx.delete(follows).where(and(eq(follows.followerId, followerId), eq(follows.followeeId, followee.id)));
      await retractNotification(tx, { type: "follow", actorId: followerId, recipientId: followee.id });
    }
  });
  const { followerCount } = await getProfile(db, followee.username, followerId);
  return { following, followerCount };
}

/** フォローした（された）順が新しい順 */
export async function listFollowers(db: Db, username: string): Promise<User[]> {
  const { id } = await requireUserByName(db, username);
  return db
    .select(userColumns)
    .from(follows)
    .innerJoin(users, eq(follows.followerId, users.id))
    .where(eq(follows.followeeId, id))
    .orderBy(desc(follows.createdAt), users.id);
}

export async function listFollowing(db: Db, username: string): Promise<User[]> {
  const { id } = await requireUserByName(db, username);
  return db
    .select(userColumns)
    .from(follows)
    .innerJoin(users, eq(follows.followeeId, users.id))
    .where(eq(follows.followerId, id))
    .orderBy(desc(follows.createdAt), users.id);
}
