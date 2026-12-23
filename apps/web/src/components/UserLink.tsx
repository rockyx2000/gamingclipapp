"use client";

// プロフィールページ（/users/:username）へのリンク。名前や @メンションに使う。
// カード全体がリンクになっている中（ClipCard など）では使わない（リンクの入れ子になるため）。

import type { ReactNode } from "react";
import Link from "next/link";
import Box from "@mui/material/Box";
import type { SxProps, Theme } from "@mui/material/styles";
import type { User } from "@/lib/types";

interface Props {
  user: Pick<User, "username" | "displayName">;
  children?: ReactNode;
  title?: string;
  sx?: SxProps<Theme>;
}

export const profileHref = (user: Pick<User, "username">) => `/users/${user.username}`;

export function UserLink({ user, children, title, sx }: Props) {
  return (
    <Box
      component={Link}
      href={profileHref(user)}
      title={title}
      sx={[
        { color: "inherit", textDecoration: "none", "&:hover": { textDecoration: "underline" } },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {children ?? user.displayName}
    </Box>
  );
}
