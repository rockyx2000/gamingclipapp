"use client";

// フォロワー / フォロー中の人の一覧。開いたときに取りに行く。

import { useEffect, useState } from "react";
import Link from "next/link";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItemAvatar from "@mui/material/ListItemAvatar";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Typography from "@mui/material/Typography";
import CloseIcon from "@mui/icons-material/Close";
import type { User } from "@/lib/types";
import { profileHref } from "./UserLink";

interface Props {
  title: string;
  /** { users } を返す API */
  url: string;
  emptyText: string;
  onClose: () => void;
}

export function UserListDialog({ title, url, emptyText, onClose }: Props) {
  const [users, setUsers] = useState<User[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json();
      })
      .then((data: { users: User[] }) => setUsers(data.users))
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [url]);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ pr: 6 }}>{title}</DialogTitle>
      <IconButton onClick={onClose} aria-label="閉じる" sx={{ position: "absolute", top: 12, right: 12 }}>
        <CloseIcon />
      </IconButton>
      <Box sx={{ px: 1, pb: 2, minHeight: 96 }}>
        {failed && (
          <Alert severity="error" sx={{ mx: 2 }}>
            読み込めませんでした。もう一度開いてください
          </Alert>
        )}
        {!failed && users === null && (
          <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
            <CircularProgress size={24} aria-label="読み込み中" />
          </Box>
        )}
        {users?.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 2 }}>
            {emptyText}
          </Typography>
        )}
        {users && users.length > 0 && (
          <List disablePadding>
            {users.map((user) => (
              <ListItemButton key={user.id} component={Link} href={profileHref(user)} onClick={onClose}>
                <ListItemAvatar>
                  <Avatar src={user.avatarUrl} alt="" />
                </ListItemAvatar>
                <ListItemText primary={user.displayName} secondary={`@${user.username}`} />
              </ListItemButton>
            ))}
          </List>
        )}
      </Box>
    </Dialog>
  );
}
