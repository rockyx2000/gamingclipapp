"use client";

// プロフィールの見出し。名前・自己紹介・フォローの数と、本人には編集、他の人にはフォローのボタンを出す。

import { useState } from "react";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import type { UserProfile } from "@/lib/types";
import { displaySx } from "@/theme";
import { FollowToggle } from "./FollowButton";
import { ProfileFormDialog } from "./ProfileFormDialog";
import { useFollow } from "./useFollow";
import { UserListDialog } from "./UserListDialog";

interface Props {
  profile: UserProfile;
  /** 本人が見ているか */
  isMe: boolean;
}

function Stat({ value, label, onClick }: { value: number; label: string; onClick: () => void }) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={{
        gap: 0.75,
        alignItems: "baseline",
        borderRadius: 0.5,
        px: 0.75,
        py: 0.5,
        ml: -0.75,
        "&:hover": { bgcolor: "action.hover" },
      }}
    >
      <Typography component="span" sx={{ ...displaySx, fontSize: 24 }}>
        {value.toLocaleString()}
      </Typography>
      <Typography component="span" variant="caption" color="text.secondary">
        {label}
      </Typography>
    </ButtonBase>
  );
}

export function ProfileHeader({ profile, isMe }: Props) {
  const { following, followerCount, toggle } = useFollow(
    profile.username,
    profile.followedByMe,
    profile.followerCount,
  );
  const [editing, setEditing] = useState(false);
  const [list, setList] = useState<"followers" | "following" | null>(null);

  return (
    <Stack
      direction="row"
      spacing={{ xs: 2, sm: 3 }}
      sx={{ alignItems: "flex-start", mb: 3 }}
    >
      <Avatar
        src={profile.avatarUrl}
        alt=""
        sx={{ width: { xs: 64, sm: 96 }, height: { xs: 64, sm: 96 } }}
      />
      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h1" sx={{ wordBreak: "break-word" }}>
              {profile.displayName}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              @{profile.username}
            </Typography>
          </Box>
          <Box>
            {isMe ? (
              <Button variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => setEditing(true)}>
                プロフィールを編集
              </Button>
            ) : (
              <FollowToggle following={following} onToggle={toggle} />
            )}
          </Box>
        </Stack>
        {profile.bio && (
          <Typography
            variant="body2"
            sx={{ mt: 1.5, maxWidth: 640, whiteSpace: "pre-wrap", wordBreak: "break-word" }}
          >
            {profile.bio}
          </Typography>
        )}
        <Stack direction="row" spacing={2} sx={{ mt: 1 }}>
          <Stat value={profile.followingCount} label="フォロー中" onClick={() => setList("following")} />
          <Stat value={followerCount} label="フォロワー" onClick={() => setList("followers")} />
        </Stack>
      </Box>

      {editing && <ProfileFormDialog profile={profile} onClose={() => setEditing(false)} />}
      {list && (
        <UserListDialog
          title={list === "followers" ? "フォロワー" : "フォロー中"}
          url={`/api/profiles/${profile.username}/${list}`}
          emptyText={list === "followers" ? "フォロワーはまだいません。" : "まだ誰もフォローしていません。"}
          onClose={() => setList(null)}
        />
      )}
    </Stack>
  );
}
