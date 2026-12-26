"use client";

import {memo, useCallback, useContext, useState} from "react";
import type {HomePost} from "@/lib/actions/homeFeed";
import {HomeAdContext, HomeFallbackContext, HomePositionContext} from "../ads/useHomeVideoAds";
import {homeBreakDue, outstreamZone, zones} from "../ads/displayPlan";
import ExoDisplayAd from "../ads/ExoDisplayAd";
import PostCard from "./PostCard";

type Props = {posts: HomePost[]; viewerId: string | null};

// A boundary belongs to the completed pair. Appending another page must
// never turn a banner already requested at the end into a second pre-roll.
function AfterPair({after, next, viewerId}: {
  after: number; next?: HomePost; viewerId: string | null;
}) {
  const session = useContext(HomeAdContext);
  const [useBanner, setUseBanner] = useState(() =>
    !(next?.type === "video" || (next?.type === "carousel" && next.carouselItems?.[0]?.type === "video"))
    || !!(next && session?.has(String(next.id)))
  );
  const fallback = useCallback(() => setUseBanner(true), []);
  return <>
    {session && useBanner && <div data-home-ad-after={after}>
      <ExoDisplayAd zone={outstreamZone ?? zones.card}/>
    </div>}
    {next && <HomePositionContext.Provider value={useBanner ? 0 : after + 1}>
      <HomeFallbackContext.Provider value={fallback}>
        <PostCard key={next.id} post={next} viewerId={viewerId}/>
      </HomeFallbackContext.Provider>
    </HomePositionContext.Provider>}
  </>;
}

function HomeFeedRows({posts, viewerId}: Props) {
  const rows = [];
  for (let index = 0; index < posts.length; index++) {
    const post = posts[index];
    const position = index + 1;
    if (!homeBreakDue(index)) {
      rows.push(<PostCard key={post.id} post={post} viewerId={viewerId} prioritizeImage={index === 0}/>);
    }
    if (homeBreakDue(position)) {
      rows.push(<AfterPair key={"after-" + post.id} after={position} next={posts[index + 1]} viewerId={viewerId}/>);
    }
  }
  return <>{rows}</>;
}

export default memo(HomeFeedRows);
