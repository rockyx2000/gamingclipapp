"use client";

// フォローの状態と切り替え。いいね（useLike）と同じく、押した瞬間に表示を変え、失敗したら元に戻す。

import { useCallback, useRef, useState } from "react";
import { useRequireLogin } from "./useRequireLogin";

export interface FollowState {
  following: boolean;
  followerCount: number;
  toggle: () => void;
}

export function useFollow(
  username: string,
  initialFollowing: boolean,
  initialFollowerCount = 0,
): FollowState {
  const requireLogin = useRequireLogin();
  const [state, setState] = useState({
    following: initialFollowing,
    followerCount: initialFollowerCount,
  });
  // 連打したとき、古いリクエストの応答で新しい表示を上書きしないための通し番号
  const requestSeq = useRef(0);

  const toggle = useCallback(() => {
    if (!requireLogin()) return;
    const next = !state.following;
    const before = state;
    setState({ following: next, followerCount: state.followerCount + (next ? 1 : -1) });
    const seq = ++requestSeq.current;
    fetch(`/api/profiles/${username}/follow`, { method: next ? "PUT" : "DELETE" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const data: { following: boolean; followerCount: number } = await res.json();
        if (seq === requestSeq.current) setState(data);
      })
      .catch(() => {
        if (seq === requestSeq.current) setState(before);
      });
  }, [username, requireLogin, state]);

  return { ...state, toggle };
}
