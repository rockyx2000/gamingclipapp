"use client";

// フォローボタン。FollowButton は状態を自分で持つ（視聴ページ用）。
// 人数も一緒に出すところ（プロフィール）は、useFollow を親が持って FollowToggle だけを使う。

import Button from "@mui/material/Button";
import { useFollow } from "./useFollow";

interface ToggleProps {
  following: boolean;
  onToggle: () => void;
  size?: "small" | "medium";
}

export function FollowToggle({ following, onToggle, size = "medium" }: ToggleProps) {
  return (
    <Button
      variant={following ? "outlined" : "contained"}
      size={size}
      onClick={onToggle}
      aria-pressed={following}
      sx={{ whiteSpace: "nowrap", flexShrink: 0 }}
    >
      {following ? "フォロー中" : "フォロー"}
    </Button>
  );
}

interface Props {
  username: string;
  initialFollowing: boolean;
}

export function FollowButton({ username, initialFollowing }: Props) {
  const { following, toggle } = useFollow(username, initialFollowing);
  return <FollowToggle following={following} onToggle={toggle} size="small" />;
}
