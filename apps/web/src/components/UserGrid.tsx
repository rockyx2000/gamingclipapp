"use client";

// ユーザーのカードを並べる（検索結果のページ用）。押すとプロフィールへ移る

import Link from "next/link";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Grid from "@mui/material/Grid";
import Typography from "@mui/material/Typography";
import type { User } from "@/lib/types";
import { profileHref } from "./UserLink";

export function UserGrid({ users }: { users: User[] }) {
  return (
    <Grid container spacing={{ xs: 1, sm: 2 }}>
      {users.map((user) => (
        <Grid key={user.id} size={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
          <Card variant="outlined">
            <CardActionArea
              component={Link}
              href={profileHref(user)}
              sx={{ display: "flex", alignItems: "center", justifyContent: "flex-start", gap: 1.5, p: 1.5 }}
            >
              <Avatar src={user.avatarUrl} alt="" />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle2" noWrap>
                  {user.displayName}
                </Typography>
                <Typography variant="caption" color="text.secondary" component="p" noWrap>
                  @{user.username}
                </Typography>
              </Box>
            </CardActionArea>
          </Card>
        </Grid>
      ))}
    </Grid>
  );
}
