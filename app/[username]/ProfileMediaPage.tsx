"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Check,
  Ellipsis,
  Gift,
  Images,
  Layers,
  Share2,
  SquarePlay,
  UserRoundPlus,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { useStyle, useShare, Effect } from "@/app/components/Rewards";
import { StoryAvatar } from "@/app/components/stories/StoryProvider";
import { VerifiedBadgeIcon } from "@/app/components/icons/VerifiedBadgeIcon";
import { ProfileWebsite } from "@/app/components/ProfileWebsite";
import { profileProviders } from "@/app/components/ProfileLinks";
import ProfileConnectionsModal, {
  type ConnectionTab,
} from "@/app/components/profile/ProfileConnectionsModal";
import ProfileHighlights from "@/app/components/profile/ProfileHighlights";
import StaticPageAdPair from "@/app/components/ads/StaticPageAdPair";
import UserGrid from "@/app/components/profile/UserGrid";
import { getUserIdFromCookies } from "@/lib/actions/auth";
import { getDMAccess } from "@/lib/actions/dmAccess";
import {
  type FollowCounts,
  getFollowCountsByUsername,
  getUserProfileByUsername,
  checkIsFollowing,
  toggleFollowUser,
} from "@/lib/actions/social";
import { socialUrl, socials, websiteUrl } from "@/lib/profileSocials";
import type { SortKey } from "@/app/components/explore/SortDropdown";
import type { PublicProfile } from "@/lib/seo/public";
import {
  profileCount,
  profileTab,
  type ProfileTopic,
} from "@/lib/profileTopics";

function PostsIcon({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
    >
      {Array.from({ length: 9 }, (_, i) => (
        <rect
          key={i}
          x={2 + (i % 3) * 7.5}
          y={1 + Math.floor(i / 3) * 8}
          width="5"
          height="6"
          rx="0.8"
        />
      ))}
    </svg>
  );
}

const tabs = [
  { type: "all", icon: PostsIcon, label: "All posts" },
  { type: "video", icon: SquarePlay, label: "Videos" },
  { type: "carousel", icon: Layers, label: "Carousels" },
  { type: "image", icon: Images, label: "Photos" },
] as const;
const sorting = {
  newest: "Latest",
  trending: "Most liked",
  views: "Most viewed",
} as const;
const action =
  "inline-flex h-11 min-w-0 flex-1 items-center justify-center rounded-xl text-sm font-semibold transition-colors disabled:opacity-60";
const secondary = action + " bg-[#26292d] hover:bg-[#32353a]";

function ProfileLinks({ links }: { links: Record<string, string> }) {
  const website = websiteUrl(links.website);
  const buttons = profileProviders.flatMap((p) => {
    const value = links[p.key];
    const raw = typeof value === "string" ? value.trim() : "";
    if (!raw) return [];
    const href = socials.some((s) => s.key === p.key)
      ? socialUrl(p.key, raw)
      : /^https?:\/\//i.test(raw)
        ? raw
        : "https://" + raw;
    try {
      const url = new URL(href);
      if (!["http:", "https:"].includes(url.protocol)) return [];
      return [
        <a
          key={p.key}
          href={url.href}
          target="_blank"
          rel="ugc noopener noreferrer"
          aria-label={"Open " + p.label}
          title={p.label}
          className="grid size-9 place-items-center rounded-full bg-white/[.06] hover:bg-white/15 [&>svg]:size-5"
        >
          {p.short}
        </a>,
      ];
    } catch {
      return [];
    }
  });
  if (!website && !buttons.length) return null;
  return (
    <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
      <ProfileWebsite value={website} />
      {buttons}
    </div>
  );
}

export default function ProfileMediaPage({
  profile,
  topics,
}: {
  profile: PublicProfile;
  topics: ProfileTopic[];
}) {
  const { username, id, avatar_url, bio, verified } = profile;
  const search = useSearchParams();
  const tab = profileTab(search.get("tag"));
  const topic =
    tab === "all"
      ? topics.find((t) => t.tag === search.get("topic"))?.tag || ""
      : "";
  const [sort, setSort] = useState<SortKey>("newest");
  const [counts, setCounts] = useState<FollowCounts | null>(null);
  const [connections, setConnections] = useState<ConnectionTab | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [viewer, setViewer] = useState<string | null | undefined>(undefined);
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [canMessage, setCanMessage] = useState(false);
  const [notice, setNotice] = useState("");
  const own = viewer === id;
  const style = useStyle(username);
  const share = useShare();
  const path = "/" + encodeURIComponent(username);
  const login = "/auth/login?redirect=" + encodeURIComponent(path);
  useEffect(() => {
    let live = true;
    getFollowCountsByUsername(username)
      .then((value) => {
        if (live) setCounts(value);
      })
      .catch(() => {});
    getUserProfileByUsername(username)
      .then((value) => {
        if (live) setLinks(value.links ?? {});
      })
      .catch(() => {});
    getUserIdFromCookies()
      .then(async (current) => {
        if (!live) return;
        if (current && current !== id) {
          const [follows, allowed] = await Promise.all([
            checkIsFollowing(id).catch(() => false),
            getDMAccess(username).catch(() => false),
          ]);
          if (!live) return;
          setFollowing(follows);
          setCanMessage(allowed);
        }
        setViewer(current);
      })
      .catch(() => {
        if (live) setViewer(null);
      });
    return () => {
      live = false;
    };
  }, [username, id]);

  async function changeFollow() {
    if (!viewer || busy || own) return;
    setBusy(true);
    setNotice("");
    try {
      const result = await toggleFollowUser(id);
      setFollowing(result.following);
      setCounts((prev) =>
        prev
          ? {
              ...prev,
              followers: Math.max(
                0,
                prev.followers + (result.following ? 1 : -1),
              ),
            }
          : prev,
      );
    } catch {
      setNotice("Couldn’t update your follow. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function shareProfile() {
    const url = share(location.origin + path);
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setNotice("Profile link copied.");
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError")
        setNotice("Couldn’t share this profile.");
    }
  }
  function chooseTopic(tag: string) {
    window.history.pushState(
      null,
      "",
      tag ? path + "?topic=" + encodeURIComponent(tag) : path,
    );
  }
  const stats = (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/95 max-sm:justify-between max-sm:gap-x-2 max-sm:text-[13px]">
      <span>
        <strong>{counts ? profileCount(counts.posts) : "–"}</strong>{" "}
        {counts?.posts === 1 ? "post" : "posts"}
      </span>
      <button
        type="button"
        className="hover:underline"
        onClick={() => setConnections("followers")}
      >
        <strong>
          {profileCount(counts?.followers ?? profile.follower_count ?? 0)}
        </strong>{" "}
        followers
      </button>
      <button
        type="button"
        className="hover:underline"
        onClick={() => setConnections("following")}
      >
        <strong>{counts ? profileCount(counts.following) : "–"}</strong>{" "}
        following
      </button>
    </div>
  );
  const details = (
    <>
      {bio?.trim() && (
        <p className="mt-3 whitespace-pre-wrap text-sm leading-5 [overflow-wrap:anywhere] sm:mt-[18px]">
          {bio.trim()}
        </p>
      )}
      <ProfileLinks links={links} />
    </>
  );
  return (
    <main className="mx-auto w-full max-w-[1000px] pb-24 text-white">
      <Effect sku={style.Effect} />
      <header className="mx-auto max-w-[720px] px-4 pt-5 sm:px-5 sm:pt-7">
        <div className="flex items-center gap-4 sm:gap-7">
          <div className="shrink-0 rounded-full ring-[3px] ring-[#292d32] ring-offset-[3px] ring-offset-[#0d1013] leading-none">
            <StoryAvatar
              username={username}
              src={avatar_url}
              ownerId={id}
              profilePage
              size={150}
              className="!flex !size-[78px] min-[375px]:!size-[88px] sm:!size-[150px]"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h1
                data-plate={style.Nameplate}
                className="min-w-0 truncate text-xl font-bold leading-8 tracking-tight sm:text-2xl"
                title={username}
              >
                {username}
              </h1>
              {verified && (
                <span aria-label="Verified creator" className="shrink-0">
                  <VerifiedBadgeIcon />
                </span>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Profile options"
                  className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-white/10"
                >
                  <Ellipsis size={17} />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="z-[110] min-w-48 border-white/10 bg-[#202327] text-white"
                >
                  <DropdownMenuItem onSelect={() => void shareProfile()}>
                    <Share2 />
                    Share profile
                  </DropdownMenuItem>
                  {viewer && !own && (
                    <DropdownMenuItem asChild>
                      <a href={"/store?to=" + encodeURIComponent(username)}>
                        <Gift />
                        Send gift
                      </a>
                    </DropdownMenuItem>
                  )}
                  {counts && (
                    <DropdownMenuLabel className="font-normal text-white/65">
                      {counts.views.toLocaleString("en-US")} views
                    </DropdownMenuLabel>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-white/65">
                    Sort posts
                  </DropdownMenuLabel>
                  {(Object.keys(sorting) as SortKey[]).map((k) => (
                    <DropdownMenuItem key={k} onSelect={() => setSort(k)}>
                      {sorting[k]}
                      {sort === k && <Check className="ml-auto" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="hidden sm:block">
              {stats}
              {details}
            </div>
            <div className="mt-1 flex justify-between gap-1 text-[11px] min-[375px]:text-xs sm:hidden">
              <span className="flex flex-col items-center">
                <strong className="text-sm">
                  {counts ? profileCount(counts.posts) : "–"}
                </strong>
                {counts?.posts === 1 ? "post" : "posts"}
              </span>
              {(["followers", "following"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setConnections(k)}
                  className="flex flex-col items-center"
                >
                  <strong className="text-sm">
                    {counts ? profileCount(counts[k]) : "–"}
                  </strong>
                  {k}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="sm:hidden">{details}</div>
        <div className="mt-5 flex items-center gap-2 sm:mt-6">
          {own ? (
            <>
              <a className={secondary} href="/edit-profile">
                Edit profile
              </a>
              <button
                type="button"
                className={secondary}
                onClick={() => void shareProfile()}
              >
                Share profile
              </button>
            </>
          ) : (
            <>
              {viewer === null ? (
                <a
                  href={login}
                  className={action + " bg-[#4b5df9] hover:bg-[#394be5]"}
                >
                  Follow
                </a>
              ) : (
                <button
                  type="button"
                  disabled={busy || viewer === undefined}
                  onClick={() => void changeFollow()}
                  className={
                    following
                      ? secondary
                      : action + " bg-[#4b5df9] hover:bg-[#394be5]"
                  }
                >
                  {busy ? "Saving…" : following ? "Following" : "Follow"}
                </button>
              )}
              {viewer === undefined ? (
                <button disabled className={secondary}>
                  Message
                </button>
              ) : !viewer || canMessage ? (
                <a
                  rel="noreferrer"
                  href={
                    viewer
                      ? "https://messages.goongram.com/?to=" +
                        encodeURIComponent(username)
                      : login
                  }
                  className={secondary}
                >
                  Message
                </a>
              ) : (
                <button
                  type="button"
                  className={secondary}
                  onClick={() => void shareProfile()}
                >
                  Share profile
                </button>
              )}
            </>
          )}
          <a
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#26292d] hover:bg-[#32353a]"
            href="/explore/creators"
            aria-label="Discover creators"
            title="Discover creators"
          >
            <UserRoundPlus size={17} />
          </a>
        </div>
        {notice && (
          <p role="status" className="mt-2 text-center text-xs text-white/80">
            {notice}
          </p>
        )}
        <ProfileHighlights
          username={username}
          owner={id}
          topics={topics}
          active={topic}
          select={chooseTopic}
        />
      </header>
      <nav
        aria-label="Profile posts"
        className="sticky top-[58px] z-20 mt-5 border-b border-white/10 bg-[#0d1013] lg:top-0 sm:mt-8"
      >
        <div className="mx-auto grid max-w-[784px] grid-cols-4">
          {tabs.map(({ type, label, icon: Icon }) => (
            <Link
              key={type}
              href={type === "all" ? path : path + "?tag=" + type}
              scroll={false}
              aria-current={tab === type ? "page" : undefined}
              title={label}
              aria-label={label}
              className={
                "flex h-12 items-center justify-center hover:text-white " +
                (tab === type ? "text-white" : "text-[#909398]")
              }
            >
              <span
                className={
                  "grid h-full w-16 place-items-center border-b-2 " +
                  (tab === type ? "border-white" : "border-transparent")
                }
              >
                <Icon size={23} strokeWidth={tab === type ? 2.4 : 1.9} />
              </span>
            </Link>
          ))}
        </div>
      </nav>
      {topic && (
        <div className="flex items-center justify-center py-2">
          <button
            type="button"
            onClick={() => chooseTopic("")}
            aria-label={"Clear filter " + topic}
            className="flex max-w-full items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm"
          >
            <span className="truncate">{topic}</span>
            <X size={15} />
          </button>
        </div>
      )}
      <UserGrid
        key={JSON.stringify([id, tab, sort, topic])}
        profile={profile}
        tab={tab}
        sortBy={sort}
        topic={topic}
      />
      <aside
        aria-label="Profile advertisements"
        className="relative z-[1] min-w-0 min-[1440px]:fixed min-[1440px]:right-2 min-[1440px]:top-[186px] min-[1440px]:w-[328px]"
      >
        <StaticPageAdPair />
      </aside>
      {connections && (
        <ProfileConnectionsModal
          key={id}
          username={username}
          profileId={id}
          viewerId={viewer ?? null}
          initialTab={connections}
          onClose={() => setConnections(null)}
          onFollowChange={() => {
            void getFollowCountsByUsername(username).then(setCounts);
            if (viewer && !own) void checkIsFollowing(id).then(setFollowing);
          }}
        />
      )}
    </main>
  );
}
