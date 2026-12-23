"use client";

// プロフィールページのタブ（クリップ / 公開プレイリスト / メンバー募集）

import { useState } from "react";
import Box from "@mui/material/Box";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import { timeAgo } from "@/lib/format";
import type { ClipWithGame, PlaylistWithClips, RecruitWithGame } from "@/lib/types";
import { ClipGrid } from "./ClipGrid";
import { PlaylistCard } from "./PlaylistCard";
import { RecruitCard } from "./RecruitCard";

interface Props {
  clips: ClipWithGame[];
  playlists: PlaylistWithClips[];
  recruits: RecruitWithGame[];
}

function Empty({ children }: { children: string }) {
  return (
    <Typography color="text.secondary" sx={{ py: 4 }}>
      {children}
    </Typography>
  );
}

export function ProfileTabs({ clips, playlists, recruits }: Props) {
  const [tab, setTab] = useState(0);

  return (
    <>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons={false}>
        <Tab label={`クリップ (${clips.length})`} />
        <Tab label={`プレイリスト (${playlists.length})`} />
        <Tab label={`メンバー募集 (${recruits.length})`} />
      </Tabs>
      <Box sx={{ pt: 3 }}>
        {tab === 0 &&
          (clips.length === 0 ? <Empty>投稿したクリップはまだありません。</Empty> : <ClipGrid clips={clips} />)}
        {tab === 1 &&
          (playlists.length === 0 ? (
            <Empty>公開しているプレイリストはまだありません。</Empty>
          ) : (
            <Grid container spacing={2}>
              {playlists.map((p) => (
                <Grid key={p.id} size={{ xs: 12, sm: 6, md: 4, lg: 3 }}>
                  <PlaylistCard
                    href={`/playlists/${p.id}`}
                    title={p.title}
                    count={p.clips.length}
                    thumbnailUrl={p.clips[0]?.thumbnailUrl}
                    meta={`最終更新 ${timeAgo(p.updatedAt)}`}
                  />
                </Grid>
              ))}
            </Grid>
          ))}
        {tab === 2 &&
          (recruits.length === 0 ? (
            <Empty>投稿したメンバー募集はまだありません。</Empty>
          ) : (
            <Stack spacing={2}>
              {recruits.map((recruit) => (
                <RecruitCard key={recruit.id} recruit={recruit} />
              ))}
            </Stack>
          ))}
      </Box>
    </>
  );
}
