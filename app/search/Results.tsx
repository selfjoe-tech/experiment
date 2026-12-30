import { Play, UserRound } from "lucide-react";
import SearchForm from "@/app/components/search/SearchForm";
import { Interactive } from "@/app/components/seo/PublicMode";
import DesktopShell from "@/app/components/feed/layout/DesktopShell";
import MobileChrome from "@/app/components/feed/layout/MobileChrome";
import {
  absolute,
  mediaCopy,
  publicHttps,
  publicMediaUrl,
  safeJsonLd,
} from "@/lib/seo/public";
import { getCatalog } from "@/lib/seo/search";
import type { Topic, Video, Pair } from "@/lib/seo/topics";
import { videoPath } from "@/lib/videoPath";

function Videos({ name, videos }: { name: string; videos: Video[] }) {
  if (!videos.length) return null;
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{name}</h2>
      <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
        {videos.map((v) => {
          const src = publicHttps(publicMediaUrl(v.thumbnail_path)),
            seconds = Math.round(Number(v.duration_seconds));
          return (
            <article key={v.id} className="min-w-0">
              <a href={videoPath(v.id, v)} className="group">
                <div className="relative grid aspect-video place-items-center overflow-hidden rounded-xl bg-zinc-900">
                  {src ? (
                    <img
                      src={src}
                      alt=""
                      loading="lazy"
                      className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  ) : (
                    <Play className="text-white/40" />
                  )}
                  {seconds > 0 && (
                    <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-xs tabular-nums">
                      {Math.floor(seconds / 60)}:
                      {String(seconds % 60).padStart(2, "0")}
                    </span>
                  )}
                </div>
                <h3 className="mt-2 line-clamp-2 break-words text-sm font-medium group-hover:text-blue-300">
                  {mediaCopy(v).title}
                </h3>
              </a>
              <a
                className="mt-1 block truncate text-xs text-white/60 hover:text-white"
                href={"/" + encodeURIComponent(v.username)}
              >
                @{v.username}
              </a>
            </article>
          );
        })}
      </div>
    </section>
  );
}
function Topics({ topics, title }: { topics: Topic[]; title: string }) {
  if (!topics.length) return null;
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      <div className="flex flex-wrap gap-2">
        {topics.map((t) => (
          <a
            key={t.slug}
            className="max-w-full truncate rounded-full bg-blue-400/10 px-4 py-2 text-sm text-blue-200 hover:bg-blue-400/20"
            href={"/explore/niches/" + t.slug}
          >
            #{t.label}
          </a>
        ))}
      </div>
    </section>
  );
}
export function PairLinks({ pairs }: { pairs: Pair[] }) {
  if (!pairs.length) return null;
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">Explore topic combinations</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {pairs.map((p) => (
          <a
            key={p.path}
            href={p.path}
            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 p-3 text-sm hover:bg-white/5"
          >
            <span className="min-w-0 truncate">
              {p.first.label} + {p.second.label}
            </span>
            <span className="shrink-0 text-xs text-white/60">
              {p.count ? p.count + " matches" : "Related"}
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
export default async function Results({
  query,
  pair,
  page,
}: {
  query: string;
  pair?: Pair;
  page?: string;
}) {
  const catalog = await getCatalog();
  const {
    exact: all,
    total,
    near,
    similar,
    creators,
    queryTopics,
  } = catalog.search(query, pair);
  const pages = Math.ceil(total / 24);
  const current = Math.min(
    pages || 1,
    Math.max(1, Math.floor(Number(page) || 1)),
  );
  const exact = all.slice((current - 1) * 24, current * 24);
  const href = (n: number) =>
    pair
      ? pair.path + (n > 1 ? "?page=" + n : "")
      : "/search?q=" + encodeURIComponent(query) + (n > 1 ? "&page=" + n : "");
  const ids = new Set(
    [...queryTopics, ...similar.slice(0, 4)].map((t) => t.id),
  );
  const pairs = catalog.pairs.filter(
    (p) =>
      p !== pair && (!query || ids.has(p.first.id) || ids.has(p.second.id)),
  );
  const heading = pair
    ? pair.first.label + " + " + pair.second.label
    : query
      ? "Results for “" + query + "”"
      : "Search Goongram";
  const collection = pair
    ? {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: heading,
        url: absolute(pair.path),
        mainEntity: {
          "@type": "ItemList",
          itemListElement: [...exact, ...near].map((v, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: absolute(videoPath(v.id, v)),
          })),
        },
      }
    : null;
  return (
    <>
      {collection && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd(collection) }}
        />
      )}
      <Interactive>
        <DesktopShell />
        <MobileChrome />
      </Interactive>
      <main className="min-h-screen bg-[#0b0d10] pb-32 pt-20 text-white lg:pl-[76px] lg:pt-10">
        <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-8">
          <header className="space-y-4">
            <nav className="flex gap-3 text-sm text-blue-300">
              <a href="/search">Search</a>
              <span aria-hidden>/</span>
              <a href="/explore/niches">All topics</a>
            </nav>
            <h1 className="break-words text-2xl font-bold tracking-tight sm:text-3xl">
              {heading}
            </h1>
            <SearchForm value={query} />
            {!!query && !total && (
              <p className="text-sm text-white/70">
                {near.length
                  ? "No exact matches yet. These videos match part of your search."
                  : "No matching videos yet. Try a different term or browse the topics below."}
              </p>
            )}
          </header>
          <Videos
            name={
              total > exact.length
                ? "Exact matches · " + total
                : "Exact matches"
            }
            videos={exact}
          />
          {pages > 1 && (
            <nav
              className="flex justify-center gap-5 text-sm"
              aria-label="More matches"
            >
              {current > 1 && (
                <a
                  data-skip-ad-break="true"
                  className="text-blue-300"
                  href={href(current - 1)}
                >
                  Previous
                </a>
              )}
              <span>
                Page {current} of {pages}
              </span>
              {current < pages && (
                <a
                  data-skip-ad-break="true"
                  className="text-blue-300"
                  href={href(current + 1)}
                >
                  Next
                </a>
              )}
            </nav>
          )}
          <Videos name="Related videos" videos={near} />
          {creators.length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-semibold">Related creators</h2>
              <div className="flex flex-wrap gap-2">
                {creators.map((name) => (
                  <a
                    key={name}
                    href={"/" + encodeURIComponent(name)}
                    className="flex max-w-full items-center gap-2 rounded-full bg-white/[.07] px-4 py-2 text-sm hover:bg-white/15"
                  >
                    <UserRound size={15} />
                    <span className="truncate">@{name}</span>
                  </a>
                ))}
              </div>
            </section>
          )}
          <Topics
            title={similar.length ? "Similar topics" : "Browse topics"}
            topics={similar.length ? similar : catalog.popular.slice(0, 18)}
          />
          <PairLinks pairs={pairs.slice(0, query ? 9 : 30)} />
        </div>
      </main>
    </>
  );
}
