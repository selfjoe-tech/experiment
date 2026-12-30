export type Topic = { id: number; label: string; slug: string };
export type Video = {
  id: number;
  username: string;
  title: string | null;
  description: string | null;
  tags: string[] | null;
  thumbnail_path: string | null;
  duration_seconds: number | null;
  public_video_id: string;
};
export type Demand = {
  first_id: number;
  second_id: number;
  searches: number;
  misses: number;
};
export type Pair = { first: Topic; second: Topic; path: string; count: number };
export const cleanQuery = (value: unknown) =>
  typeof value === "string"
    ? value
        .replace(/[\u0000-\u001f\u007f\s]+/g, " ")
        .trim()
        .slice(0, 90)
    : "";
const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const contains = (text: string, phrase: string) =>
  (" " + text + " ").includes(" " + phrase + " ");
const words = (text: string) => [...new Set(text.split(" ").filter(Boolean))];
const fillers = new Set([
  "video",
  "videos",
  "clip",
  "clips",
  "reels",
  "watch",
  "free",
  "and",
  "the",
  "with",
  "of",
  "in",
  "on",
  "a",
  "for",
]);
const key = (a: number, b: number) => [a, b].sort((x, y) => x - y).join(":");

export function buildCatalog(
  tags: Topic[],
  videos: Video[],
  demand: Demand[] = [],
) {
  const topics = tags.filter(
    (t) => /^[a-z0-9-]{2,90}$/.test(t.slug) && normalize(t.label),
  );
  const lookup = new Map(
    topics.flatMap(
      (t) =>
        [
          [normalize(t.label), t],
          [normalize(t.slug), t],
        ] as const,
    ),
  );
  const byId = new Map(topics.map((t) => [t.id, t]));
  const groups = new Map<number, number[]>();
  const combinations = new Map<string, number[]>();
  // One membership per tag and per video, even if the post includes both label and slug.
  const rows = videos.map((video) => {
    const ids = new Set<number>();
    for (const raw of video.tags ?? []) {
      const t = lookup.get(normalize(raw));
      if (t) ids.add(t.id);
    }
    for (const id of ids) {
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id)!.push(video.id);
      for (const other of ids)
        if (id < other) {
          const k = key(id, other);
          if (!combinations.has(k)) combinations.set(k, []);
          combinations.get(k)!.push(video.id);
        }
    }
    const text = normalize(
      [
        video.title,
        video.description,
        video.username,
        ...(video.tags ?? []),
      ].join(" "),
    );
    return { video, ids, text };
  });
  const popular = topics
    .filter((t) => groups.has(t.id))
    .sort((a, b) => groups.get(b.id)!.length - groups.get(a.id)!.length);
  const pairs: Pair[] = [];
  const seen = new Set([...groups.values()].map((ids) => ids.join(",")));
  const requested = new Set(
    demand
      .filter((d) => d.first_id && d.second_id && d.searches >= 5)
      .map((d) => key(d.first_id, d.second_id)),
  );
  for (const k of [...new Set([...combinations.keys(), ...requested])].sort()) {
    const [a, b] = k.split(":").map(Number);
    const left = byId.get(a),
      right = byId.get(b);
    if (!left || !right) continue;
    const matches = combinations.get(k) ?? [];
    // Repeated searches may have separate matches for each topic before a combined upload exists.
    if (
      matches.length < 3 &&
      (!requested.has(k) ||
        (groups.get(a)?.length ?? 0) < 3 ||
        (groups.get(b)?.length ?? 0) < 3)
    )
      continue;
    const signature =
      matches.length >= 3
        ? matches.join(",")
        : [...new Set([...groups.get(a)!, ...groups.get(b)!])]
            .sort((x, y) => y - x)
            .join(",");
    if (seen.has(signature)) continue;
    seen.add(signature);
    const [first, second] =
      left.slug < right.slug ? [left, right] : [right, left];
    pairs.push({
      first,
      second,
      path: "/search/" + first.slug + "/" + second.slug,
      count: matches.length,
    });
  }
  pairs.sort((a, b) => b.count - a.count || a.path.localeCompare(b.path));
  function search(query: string, pair?: Pair) {
    const phrase = normalize(cleanQuery(query));
    const tokens = words(phrase).filter((w) => !fillers.has(w));
    const queryTopics = pair
      ? [pair.first, pair.second]
      : popular
          .filter(
            (t) =>
              contains(phrase, normalize(t.label)) ||
              contains(phrase, normalize(t.slug)),
          )
          .sort((a, b) => b.label.length - a.label.length);
    const target = pair ? [pair.first.id, pair.second.id] : [];
    const selected = new Set(queryTopics.map((t) => t.id));
    const exact: Video[] = [];
    const related: { video: Video; score: number }[] = [];
    const weights = new Map<number, number>();
    function weigh(ids: Set<number>, amount: number) {
      for (const id of ids)
        if (!selected.has(id)) weights.set(id, (weights.get(id) ?? 0) + amount);
    }
    for (const row of rows) {
      const hit = pair
        ? target.every((id) => row.ids.has(id))
        : !!phrase &&
          (contains(row.text, phrase) ||
            (tokens.length > 0 && tokens.every((w) => contains(row.text, w))));
      if (hit) {
        exact.push(row.video);
        weigh(row.ids, 3);
      }
    }
    const exactIds = new Set(exact.map((v) => v.id));
    for (const row of rows) {
      if (exactIds.has(row.video.id)) continue;
      let score = 0;
      for (const id of row.ids)
        score += selected.has(id) ? 10 : Math.min(3, weights.get(id) ?? 0);
      if (!pair)
        for (const w of tokens)
          if (w.length >= 2 && contains(row.text, w)) score += 6;
      if (score) related.push({ video: row.video, score });
    }
    related.sort((a, b) => b.score - a.score);
    // Reserve space for both topics when one has many more recent uploads.
    const near: Video[] = [];
    if (pair) {
      for (const id of target) {
        const members = new Set(groups.get(id));
        near.push(
          ...related
            .filter((r) => members.has(r.video.id))
            .slice(0, 4)
            .map((r) => r.video),
        );
      }
    }
    for (const r of related) {
      if (near.length >= 16) break;
      if (!near.includes(r.video)) near.push(r.video);
    }
    for (const row of rows) if (near.includes(row.video)) weigh(row.ids, 1);
    const similar = [...weights]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([id]) => byId.get(id)!);
    const creators = [
      ...new Set([...exact, ...near].map((v) => v.username)),
    ].slice(0, 10);
    return {
      exact,
      total: exact.length,
      near,
      similar,
      creators,
      queryTopics,
    };
  }
  return { popular, pairs, search, byId };
}

// Never store arbitrary words, usernames, URLs or contact data as search terms.
export function bucket(query: string, topics: Topic[]) {
  const value = normalize(query);
  if (/[@.:/]/.test(query) || !value) return [0, 0];
  const slugs = topics.filter(
    (t) =>
      contains(value, normalize(t.label)) || contains(value, normalize(t.slug)),
  );
  const chosen: Topic[] = [];
  for (const t of slugs) {
    if (chosen.some((c) => contains(normalize(c.label), normalize(t.label))))
      continue;
    chosen.push(t);
    if (chosen.length === 2) break;
  }
  const ids = chosen.map((t) => t.id).sort((a, b) => a - b);
  return [ids[0] ?? 0, ids[1] ?? 0];
}
