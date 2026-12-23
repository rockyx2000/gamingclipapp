import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listClips } from "@/lib/clips";
import { getProfile, listPublicPlaylists } from "@/lib/profiles";
import { listRecruits } from "@/lib/recruits";
import { ProfileHeader } from "@/components/ProfileHeader";
import { ProfileTabs } from "@/components/ProfileTabs";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/users/[username]">): Promise<Metadata> {
  const profile = await getProfile((await props.params).username);
  return { title: profile ? `${profile.displayName}（@${profile.username}）` : "ユーザー" };
}

// プロフィールページ。その人のクリップ・公開プレイリスト・募集を並べる（ログイン不要）
export default async function UserPage(props: PageProps<"/users/[username]">) {
  const { username } = await props.params;
  const profile = await getProfile(username);
  if (!profile) notFound();
  const [user, clips, playlists, recruits] = await Promise.all([
    getCurrentUser(),
    listClips({ uploader: profile.username }),
    listPublicPlaylists(profile.username),
    listRecruits({ author: profile.username }),
  ]);
  return (
    <>
      {/* 別の人のページへ移ったら、フォローの状態やタブを引き継がない */}
      <ProfileHeader key={`header-${profile.id}`} profile={profile} isMe={user?.id === profile.id} />
      <ProfileTabs key={`tabs-${profile.id}`} clips={clips} playlists={playlists} recruits={recruits} />
    </>
  );
}
