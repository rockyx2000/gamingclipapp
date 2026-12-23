"use client";

// ヘッダーの通知ベル。未読の数を出し、押すと一覧を開く。
// 開いたら、画面に出した分を既読にする。プッシュ配信は無いので、未読の数は一定の間隔で読み直す。

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import Popover from "@mui/material/Popover";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import NotificationsNoneOutlinedIcon from "@mui/icons-material/NotificationsNoneOutlined";
import { timeAgo } from "@/lib/format";
import type { Notification, NotificationPage } from "@/lib/types";
import { profileHref } from "./UserLink";

/** 未読の数を読み直す間隔。タブを見ていない間は読まない */
const POLL_MS = 60_000;

/** 「〇〇さんが」に続く文 */
function actionText(n: Notification): string {
  switch (n.type) {
    case "comment":
      return n.recruit ? "あなたの募集にコメントしました" : "あなたのクリップにコメントしました";
    case "mention":
      return "コメントであなたを呼びました";
    case "tag":
      return "クリップであなたをタグ付けしました";
    case "like":
      return "あなたのクリップを高く評価しました";
    case "follow":
      return "あなたをフォローしました";
  }
}

function hrefOf(n: Notification): string {
  if (n.clip) return `/clips/${n.clip.id}`;
  if (n.recruit) return `/recruits/${n.recruit.id}`;
  return profileHref(n.actor);
}

function NotificationItem({ item, onClick }: { item: Notification; onClick: () => void }) {
  const place = item.clip?.title ?? item.recruit?.title;
  return (
    <ListItemButton
      component={Link}
      href={hrefOf(item)}
      onClick={onClick}
      sx={{ gap: 1.5, alignItems: "flex-start", py: 1.25, borderRadius: 0 }}
    >
      <Avatar src={item.actor.avatarUrl} alt="" sx={{ width: 36, height: 36 }} />
      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
        <Typography variant="body2" sx={{ wordBreak: "break-word" }}>
          <Box component="span" sx={{ fontWeight: 700 }}>
            {item.actor.displayName}
          </Box>
          さんが{actionText(item)}
        </Typography>
        {item.body && (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
              wordBreak: "break-word",
            }}
          >
            {item.body}
          </Typography>
        )}
        <Typography variant="caption" color="text.secondary" noWrap component="p">
          {timeAgo(item.createdAt)}
          {place && `　${place}`}
        </Typography>
      </Box>
      {item.clip && (
        <Box
          component="img"
          src={item.clip.thumbnailUrl}
          alt=""
          sx={{ width: 64, aspectRatio: "16 / 9", objectFit: "cover", borderRadius: 0.5, flexShrink: 0 }}
        />
      )}
      {/* 未読の印。色だけに頼らないよう、読み上げ用の文も付ける */}
      <Box
        role={item.read ? undefined : "img"}
        aria-label={item.read ? undefined : "未読"}
        sx={{
          width: 8,
          height: 8,
          mt: 1,
          borderRadius: "50%",
          flexShrink: 0,
          bgcolor: item.read ? "transparent" : "primary.main",
        }}
      />
    </ListItemButton>
  );
}

async function fetchPage(cursor?: string): Promise<NotificationPage> {
  const res = await fetch(`/api/notifications${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

export function NotificationBell() {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [items, setItems] = useState<Notification[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);

  const refreshCount = useCallback(async () => {
    const res = await fetch("/api/notifications/unread-count").catch(() => null);
    if (!res?.ok) return;
    const data: { count: number } = await res.json();
    setUnread(data.count);
  }, []);

  // 一定の間隔のほか、ページを移ったときとタブに戻ったときにも読み直す
  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void refreshCount();
    };
    refreshIfVisible();
    const timer = setInterval(refreshIfVisible, POLL_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [refreshCount, pathname]);

  const handleOpen = async (element: HTMLElement) => {
    setAnchor(element);
    setItems(null);
    setNextCursor(null);
    setFailed(false);
    try {
      const page = await fetchPage();
      setItems(page.notifications);
      setNextCursor(page.nextCursor);
      if (!page.notifications.some((n) => !n.read) && !page.nextCursor) return;
      // 既読にするのは、いちばん新しいものの時刻まで（開いたあとに届いた分は未読のまま残す）
      const res = await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ until: page.notifications[0].createdAt }),
      });
      if (res.ok) setUnread(((await res.json()) as { count: number }).count);
    } catch {
      setFailed(true);
    }
  };

  const handleLoadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchPage(nextCursor);
      setItems((prev) => [...(prev ?? []), ...page.notifications]);
      setNextCursor(page.nextCursor);
    } catch {
      setFailed(true);
    } finally {
      setLoadingMore(false);
    }
  };

  const close = () => setAnchor(null);

  return (
    <>
      <Tooltip title="通知">
        <IconButton
          onClick={(e) => void handleOpen(e.currentTarget)}
          aria-label={unread > 0 ? `通知（未読 ${unread} 件）` : "通知"}
          aria-haspopup="dialog"
        >
          <Badge badgeContent={unread} max={99} color="primary">
            <NotificationsNoneOutlinedIcon />
          </Badge>
        </IconButton>
      </Tooltip>
      <Popover
        open={anchor !== null}
        anchorEl={anchor}
        onClose={close}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{
          paper: {
            role: "dialog",
            "aria-label": "通知",
            sx: { width: 400, maxWidth: "calc(100vw - 32px)", maxHeight: "70vh" },
          },
        }}
      >
        <Typography variant="h3" sx={{ px: 2, pt: 2, pb: 1 }}>
          通知
        </Typography>
        {failed && (
          <Alert severity="error" sx={{ mx: 2, mb: 2 }}>
            通知を読み込めませんでした。もう一度開いてください
          </Alert>
        )}
        {!failed && items === null && (
          <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
            <CircularProgress size={24} aria-label="読み込み中" />
          </Box>
        )}
        {items?.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 2, pb: 3 }}>
            まだ通知はありません。コメントやいいね、フォローがあると、ここに届きます。
          </Typography>
        )}
        {items && items.length > 0 && (
          <List disablePadding sx={{ pb: 1 }}>
            {items.map((item) => (
              <NotificationItem key={item.id} item={item} onClick={close} />
            ))}
          </List>
        )}
        {nextCursor && (
          <Box sx={{ display: "flex", justifyContent: "center", pb: 1.5 }}>
            <Button onClick={() => void handleLoadMore()} disabled={loadingMore}>
              {loadingMore ? <CircularProgress size={18} /> : "もっと見る"}
            </Button>
          </Box>
        )}
      </Popover>
    </>
  );
}
