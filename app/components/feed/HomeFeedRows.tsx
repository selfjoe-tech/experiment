"use client";

import {memo} from "react";
import type {HomePost} from "@/lib/actions/homeFeed";
import PostCard from "./PostCard";

function HomeFeedRows({posts, viewerId}: {posts: HomePost[]; viewerId: string | null}) {
  return <>{posts.map((post, index) =>
    <PostCard key={post.id} post={post} viewerId={viewerId} prioritizeImage={index === 0}/>
  )}</>;
}

export default memo(HomeFeedRows);
