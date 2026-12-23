// 通知。コメント・メンション・タグ付け・いいね・フォローを、相手に知らせる。
// 元になった操作と同じトランザクションで作り、取り消したら（いいねを外すなど）通知も消す。

import { and, count, desc, eq, isNull, lte, type SQL } from "drizzle-orm";
import { COMMENTS_PAGE_SIZE, type NotificationPage, type NotificationType, type User } from "@gamingclipapp/shared";
import { beforeCursor, encodeCursor, type CommentCursor } from "./comment-page";
import type { Db, DbOrTx } from "./db/client";
import { clipComments, clips, notifications, recruitComments, recruitPosts, users } from "./db/schema";
import { userColumns } from "./mentions";

export interface NewNotification {
  recipientId: string;
  actorId: string;
  type: NotificationType;
  clipId?: string;
  clipCommentId?: string;
  recruitId?: string;
  recruitCommentId?: string;
}

/** 通知を作る。自分の操作で自分に届く分は除く */
export async function notify(db: DbOrTx, items: NewNotification[]): Promise<void> {
  const createdAt = new Date();
  const rows = items
    .filter((n) => n.recipientId !== n.actorId)
    .map((n) => ({ ...n, id: crypto.randomUUID(), createdAt }));
  if (rows.length > 0) await db.insert(notifications).values(rows);
}

/** コメントの通知を作る。呼ばれた人には mention、持ち主には comment（呼ばれてもいたら mention だけ） */
export async function notifyComment(
  db: DbOrTx,
  { ownerId, actorId, mentions, target }: {
    ownerId: string;
    actorId: string;
    mentions: User[];
    target: Omit<NewNotification, "recipientId" | "actorId" | "type">;
  },
): Promise<void> {
  const mentioned = new Set(mentions.map((u) => u.id));
  await notify(db, [
    ...[...mentioned].map((recipientId) => ({ recipientId, actorId, type: "mention" as const, ...target })),
    ...(mentioned.has(ownerId) ? [] : [{ recipientId: ownerId, actorId, type: "comment" as const, ...target }]),
  ]);
}

/** 取り消した操作（いいね・タグ・フォロー）の通知を消す */
export async function retractNotification(
  db: DbOrTx,
  target: { type: "like" | "tag" | "follow"; actorId?: string; recipientId?: string; clipId?: string },
): Promise<void> {
  const conditions: (SQL | undefined)[] = [eq(notifications.type, target.type)];
  if (target.actorId) conditions.push(eq(notifications.actorId, target.actorId));
  if (target.recipientId) conditions.push(eq(notifications.recipientId, target.recipientId));
  if (target.clipId) conditions.push(eq(notifications.clipId, target.clipId));
  await db.delete(notifications).where(and(...conditions));
}

/** 新しい順に 1 ページ分 */
export async function listNotifications(
  db: Db,
  userId: string,
  options: { limit?: number; cursor?: CommentCursor } = {},
): Promise<NotificationPage> {
  const limit = options.limit ?? COMMENTS_PAGE_SIZE;
  const rows = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      createdAt: notifications.createdAt,
      readAt: notifications.readAt,
      actor: userColumns,
      clipId: clips.id,
      clipTitle: clips.title,
      clipThumbnailUrl: clips.thumbnailUrl,
      recruitId: recruitPosts.id,
      recruitTitle: recruitPosts.title,
      clipCommentBody: clipComments.body,
      recruitCommentBody: recruitComments.body,
    })
    .from(notifications)
    .innerJoin(users, eq(notifications.actorId, users.id))
    .leftJoin(clips, eq(notifications.clipId, clips.id))
    .leftJoin(recruitPosts, eq(notifications.recruitId, recruitPosts.id))
    .leftJoin(clipComments, eq(notifications.clipCommentId, clipComments.id))
    .leftJoin(recruitComments, eq(notifications.recruitCommentId, recruitComments.id))
    .where(
      and(
        eq(notifications.recipientId, userId),
        beforeCursor(notifications.createdAt, notifications.id, options.cursor),
      ),
    )
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  return {
    notifications: page.map((r) => {
      const body = r.clipCommentBody ?? r.recruitCommentBody;
      return {
        id: r.id,
        type: r.type as NotificationType,
        actor: r.actor,
        createdAt: r.createdAt.toISOString(),
        read: r.readAt !== null,
        // 無いものは、キーごと省く
        ...(r.clipId !== null && {
          clip: { id: r.clipId, title: r.clipTitle!, thumbnailUrl: r.clipThumbnailUrl! },
        }),
        ...(r.recruitId !== null && { recruit: { id: r.recruitId, title: r.recruitTitle! } }),
        ...(body !== null && { body }),
      };
    }),
    nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1]) : null,
  };
}

export async function countUnread(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.recipientId, userId), isNull(notifications.readAt)));
  return row?.n ?? 0;
}

/** until までに届いた通知を既読にする。一覧を開いたあとに届いた分まで既読にしないよう、時刻で区切る */
export async function markRead(db: Db, userId: string, until: Date): Promise<void> {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.recipientId, userId),
        isNull(notifications.readAt),
        lte(notifications.createdAt, until),
      ),
    );
}
