"use client";

import {Fragment, memo, useContext} from "react";
import type {HomePost} from "@/lib/actions/homeFeed";
import {HomeAdContext} from "../ads/useHomeVideoAds";
import {withFeedCards, zones} from "../ads/displayPlan";
import {FeedVideoPosition} from "../ads/useFeedPreroll";
import ExoDisplayAd from "../ads/ExoDisplayAd";
import PostCard from "./PostCard";

function HomeFeedRows({posts, viewerId}: {posts: HomePost[]; viewerId: string | null}) {
  const ads = useContext(HomeAdContext);
  let videoNumber = 0;
  return <>{withFeedCards(posts, () => !!ads).map(({item: post, index, showCard}) =>
    <Fragment key={post.id}>
      <FeedVideoPosition.Provider value={post.type === "video" ? ++videoNumber : 0}>
        <PostCard post={post} viewerId={viewerId} prioritizeImage={index === 0}/>
      </FeedVideoPosition.Provider>
      {showCard && <ExoDisplayAd zone={zones.card}/>}
    </Fragment>
  )}</>;
}

export default memo(HomeFeedRows);
