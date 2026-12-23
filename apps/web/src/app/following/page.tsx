import type { Metadata } from "next";
import Typography from "@mui/material/Typography";
import { getCurrentUser } from "@/lib/auth";
import { listFollowingClips } from "@/lib/clips";
import { ClipGrid } from "@/components/ClipGrid";
import { LoginPrompt } from "@/components/LoginPrompt";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "フォロー中" };

// フォローしている人のクリップだけを、新しい順に並べる
export default async function FollowingPage() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <LoginPrompt
        message="フォローしている人のクリップを見るにはログインしてください。"
        next="/following"
      />
    );
  }
  const clips = await listFollowingClips();
  return (
    <>
      <Typography variant="h2" sx={{ mb: 2 }}>
        フォロー中の新着
      </Typography>
      {clips.length === 0 ? (
        <Typography color="text.secondary" sx={{ py: 4 }}>
          フォローしている人のクリップはまだありません。気になる投稿者の名前からプロフィールを開くと、フォローできます。
        </Typography>
      ) : (
        <ClipGrid clips={clips} />
      )}
    </>
  );
}
