// プロフィールの読み取り（apps/api から）
// このファイルは Node.js の API を使うため、クライアントコンポーネントから import しないこと。

import { cache } from "react";
import { apiGet, qs } from "./api";
import type { PlaylistWithClips, User, UserProfile } from "./types";

// 1 回のリクエストの中で何度呼ばれても（ページと generateMetadata など）、api への問い合わせは 1 回にする
export const getProfile = cache(async (username: string): Promise<UserProfile | undefined> => {
  const { status, body } = await apiGet<{ profile: UserProfile }>(
    `/api/profiles/${encodeURIComponent(username)}`,
  );
  return status === 404 ? undefined : body.profile;
});

/** その人が公開しているプレイリスト */
export async function listPublicPlaylists(username: string): Promise<PlaylistWithClips[]> {
  const { body } = await apiGet<{ playlists: PlaylistWithClips[] }>(
    `/api/profiles/${encodeURIComponent(username)}/playlists`,
  );
  return body.playlists;
}

/** ユーザー名か表示名で探す（8 人まで） */
export async function searchUsers(query: string): Promise<User[]> {
  const { body } = await apiGet<{ users: User[] }>(`/api/users/search${qs({ q: query })}`);
  return body.users;
}
