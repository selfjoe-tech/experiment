"use client";
import CommunityLink from "./CommunityLink";
import {videoPath} from "../../../lib/videoPath";
import {useHomeVideoAds} from "@/app/components/ads/useHomeVideoAds";
import {postStats,recordPostShare,setRepost} from "@/lib/actions/reposts";
import {StoryAvatar} from "@/app/components/stories/StoryProvider";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { relativePostTime as timeAgo } from "@/lib/postTime";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight, Bookmark, Download, Ellipsis, Eye, Heart, Loader2, MessageCircle, Pause, Play,
  Repeat2, Send, Volume2, VolumeX, X
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { HomePost } from "@/lib/actions/homeFeed";
import { toggleMediaLike, toggleFollowUser, checkIsFollowing } from "@/lib/actions/social";
import { registerView } from "@/lib/actions/mediaFeed";
import { noteInterest } from "@/lib/client/homeInterests";
import { useRecommendationWatchTime } from "@/app/hooks/useRecommendationWatchTime";
import { useNearVideoPoster } from "@/app/hooks/useNearVideoPoster";
import { addCommentForMedia, fetchCommentsForMedia, toggleCommentLikeForMedia, type CommentNode } from "@/lib/actions/comments";
import { checkMediaBookmarked, toggleMediaBookmark } from "@/lib/actions/bookmarks";
import {useHomePreviewLimit} from "./useHomePreviewLimit";
import {carouselWatchHref,carouselStartIndex,HOME_PREVIEW_SECONDS} from "@/lib/carouselDownloads";
import CarouselDownloadDialog from "@/app/components/feed/CarouselDownloadDialog";
import HomeCarousel from "@/app/components/feed/HomeCarousel";
import VideoOptionsModal from "@/app/components/feed/VideoOptionsModal";

function compact(num: number) {
  return num < 10000 ? num.toLocaleString("en-US") : new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(num);
}

function FeedBadge({caption=false}:{caption?:boolean}) {
  return <svg role="img" aria-label="Verified creator" className="inline-block size-[14px] shrink-0 align-[-2px]" viewBox="0 0 24 24">
    <path fill={caption?"#249cff":"#fff"} fillRule="evenodd" d="M12 .8 14.7 3l3.5-.3 1.3 3.2 3 1.7-.8 3.4 1.4 3.1-2.5 2.5-.5 3.3-3.5.6-2.2 2.6-3.1-1.3-3.4.9-1.7-3-3.2-1.2.2-3.5L.8 12l2.1-2.7-.2-3.5 3.2-1.3 1.7-3 2.6.8Z M6.7 12.1 10.4 15.8 17.6 8.7 16.1 7.2 10.4 12.8 8.2 10.6Z"/>
  </svg>
}

function commentTotal(comments: CommentNode[]): number {
  return comments.reduce((count, node) => count + 1 + commentTotal(node.replies ?? []), 0);
}

function PostCard({ post, viewerId, forum, prioritizeImage = false, presentation = "feed", initialCarouselIndex=0, initialCarouselSeconds=0 }: { post: HomePost; forum?:{votes: React.ReactNode; labels:React.ReactNode}; viewerId: string | null; prioritizeImage?: boolean; presentation?: "feed" | "carousel-detail"; initialCarouselIndex?:number; initialCarouselSeconds?:number }) {
  const router = useRouter();
  const detail = presentation === "carousel-detail" && post.type === "carousel";
  const mediaRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const burstTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewed = useRef(false);
  const [visible, setVisible] = useState(false);
  const {poster,nearby}=useNearVideoPoster(mediaRef,post.type==="video"?post.src:null,post.poster);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [videoDuration, setVideoDuration] = useState(0);
  const [previewSecond, setPreviewSecond] = useState(0);
  const [stats,setStats]=useState(post.stats);
  const [reposting,setReposting]=useState(false);
  const [notice,setNotice]=useState("");
  useEffect(()=>{
    let live=true;
    setStats(post.stats);
    if(!post.stats)void postStats(post.id).then(s=>{if(live&&s)setStats(s)}).catch(()=>{});
    return ()=>{live=false};
  },[post.id,post.stats]);
  useEffect(()=>{
    if(!notice)return;
    const timer=setTimeout(()=>setNotice(""),3000);
    return ()=>clearTimeout(timer);
  },[notice]);
  async function repost(){
    if(!viewerId){router.push("/auth/login");return;}
    if(reposting)return;
    setReposting(true);
    const enabled=!stats?.reposted;
    try{
      await setRepost(post.id,viewerId,enabled);
      setStats(old=>({...old,comments:old?.comments??0,shares:old?.shares??0,reposted:enabled,reposts:Math.max(0,(old?.reposts??0)+(enabled?1:-1))}));
      setNotice(enabled?"Reposted to your profile.":"Repost removed.");
    }catch{setNotice("Couldn’t update repost. Please try again.");}
    finally{setReposting(false);}
  }
  async function shared(){
    if(!viewerId)return;
    if(await recordPostShare(post.id,viewerId).catch(()=>false))setStats(old=>old&&({...old,shares:old.shares+1}));
  }
  const [previewEnded, setPreviewEnded] = useState(false);
  const videoAd = useHomeVideoAds(post.id, visible && post.type === "video" && !previewEnded);
  const showVideo = visible && !videoAd.preroll;
  useHomePreviewLimit(videoRef,showVideo&&post.type==="video",post.id,previewEnded,setPreviewEnded);
  useRecommendationWatchTime(videoRef,viewerId,post.id,showVideo&&!previewEnded&&post.type==="video",true);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [liked, setLiked] = useState(post.likedByMe);
  const [likes, setLikes] = useState(post.likes);
  const [busy, setBusy] = useState(false);
  const [burst, setBurst] = useState(false);
  const [burstIteration, setBurstIteration] = useState(0);
  const [bookmarked, setBookmarked] = useState(post.bookmarkedByMe ?? false);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [expandedCaption,setExpandedCaption]=useState(false);
  const [comments, setComments] = useState<CommentNode[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [replyTo, setReplyTo] = useState<{ id: string; username: string } | null>(null);
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentsError, setCommentsError] = useState("");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [carouselIndex,setCarouselIndex]=useState(()=>carouselStartIndex(initialCarouselIndex,post.carouselItems?.length||0));
  const [carouselSeconds,setCarouselSeconds]=useState(0);
  const [downloadIndex,setDownloadIndex]=useState<number|null>(null);
  const [optionsMode,setOptionsMode] = useState<"options"|"share">("options");
  const [following, setFollowing] = useState(post.followedByMe ?? false);
  const [followBusy, setFollowBusy] = useState(false);
  const isMe = !!viewerId && viewerId === post.ownerId;
  const canFollow = !!viewerId && !!post.ownerId && !isMe;

  useEffect(() => {
    setLiked(post.likedByMe);
    setLikes(post.likes);
  }, [post.id, post.likedByMe, post.likes]);

  useEffect(() => {
    if (!viewerId) return;
    let cancelled = false;
    if (post.bookmarkedByMe !== undefined) setBookmarked(post.bookmarkedByMe);
    else checkMediaBookmarked(post.id).then(value => { if (!cancelled) setBookmarked(value); }).catch(() => {});
    if (post.followedByMe !== undefined) setFollowing(post.followedByMe);
    else if (canFollow && post.ownerId) {
      checkIsFollowing(post.ownerId).then(value => { if (!cancelled) setFollowing(value); }).catch(() => {});
    }
    return () => { cancelled = true; };
  }, [post.id, post.ownerId, viewerId, canFollow, post.bookmarkedByMe, post.followedByMe]);

  useEffect(() => {
    const target = mediaRef.current;
    if (!target) return;
    const defer = !detail && post.type !== "image" && window.matchMedia("(max-width: 767px), (pointer: coarse)").matches;
    let timer: number | undefined;
    const observer = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      window.clearTimeout(timer);
      if (!entry?.isIntersecting || entry.intersectionRatio < 0.58) setVisible(false);
      else if (defer) timer = window.setTimeout(() => setVisible(true), 100);
      else setVisible(true);
    }, { threshold: [0, 0.58] });
    observer.observe(target);
    return () => { window.clearTimeout(timer); observer.disconnect(); };
  }, [post.id, post.type, detail]);

  // An ad on its own isn't a view of the creator's video.
  const recordView = useCallback(() => {
    if (!visible || viewed.current) return;
    viewed.current = true;
    registerView(post.id).catch(() => {});
  }, [visible, post.id]);
  useEffect(() => {
    if (detail || post.type === "image" || post.carouselItems?.[carouselIndex]?.type === "image") recordView();
  }, [detail, post.type, post.carouselItems, carouselIndex, recordView]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // The Home feed can contain many posts. Only the visible video should
    // hold a media URL and decoder buffers on mobile.
    if (!showVideo) {
      video.pause();
      video.removeAttribute("src");
      video.load();
      setPlaying(false);
      return;
    }

    if (!previewEnded) void video.play().catch(() => {});
    else video.pause();
  }, [showVideo, previewEnded]);

  useEffect(() => () => {
    if (burstTimer.current) clearTimeout(burstTimer.current);
    if (clickTimer.current) clearTimeout(clickTimer.current);
  }, []);

  const triggerBurst = () => {
    if (burstTimer.current) clearTimeout(burstTimer.current);
    setBurstIteration(iteration => iteration + 1);
    setBurst(true);
    burstTimer.current = setTimeout(() => setBurst(false), 740);
  };

  const toggleLike = async (forceLike = false) => {
    if (!viewerId) { router.push("/auth/login"); return; }
    if (busy || (forceLike && liked)) {
      if (forceLike && liked) triggerBurst();
      return;
    }
    const next = forceLike ? true : !liked;
    setLiked(next);
    setLikes(count => Math.max(0, count + (next ? 1 : -1)));
    if (next) triggerBurst();
    setBusy(true);
    try {
      const result = await toggleMediaLike(post.id);
      setLiked(result.liked);
      noteInterest(viewerId,post.id,result.liked?"like":"unlike");
      if (result.liked !== next) setLikes(count => Math.max(0, count + (result.liked ? 1 : -1)));
    } catch {
      setLiked(!next);
      setLikes(count => Math.max(0, count + (next ? -1 : 1)));
    } finally {
      setBusy(false);
    }
  };

  const toggleVideoPlayback = () => {
    const video = videoRef.current;
    if (!video || previewEnded || videoAd.preroll) return;
    if (video.paused) void video.play().catch(() => {});
    else {
      video.pause();
    }
  };
  const clickVideo = () => {
    if (clickTimer.current) {
      clearTimeout(clickTimer.current);
      clickTimer.current = null;
      void toggleLike(true);
      return;
    }
    clickTimer.current = setTimeout(() => { clickTimer.current = null; toggleVideoPlayback(); }, 320);
  };
  const doubleClickVideo = () => {
    if (clickTimer.current) clearTimeout(clickTimer.current);
    clickTimer.current = null;
    void toggleLike(true);
  };
  const toggleBookmark = async () => {
    if (!viewerId) { router.push("/auth/login"); return; }
    if (bookmarkBusy) return;
    const next = !bookmarked;
    setBookmarked(next);
    setBookmarkBusy(true);
    try {
      const saved=await toggleMediaBookmark(post.id);
      setBookmarked(saved);noteInterest(viewerId,post.id,saved?"bookmark":"unbookmark");
    } catch {
      setBookmarked(!next);
    } finally {
      setBookmarkBusy(false);
    }
  };

  const toggleFollow = async () => {
    if (!post.ownerId) return;
    if (!viewerId) { router.push("/auth/login"); return; }
    if (followBusy) return;
    setFollowBusy(true);
    try {
      const result = await toggleFollowUser(post.ownerId);
      setFollowing(result.following);
    } catch {} finally { setFollowBusy(false); }
  };

  const loadComments = useCallback(async () => {
    setCommentsLoading(true);
    setCommentsError("");
    try {
      setComments(await fetchCommentsForMedia(post.id));
    } catch (error) {
      setCommentsError(error instanceof Error ? error.message : "Could not load comments.");
    } finally { setCommentsLoading(false); }
  }, [post.id]);

  useEffect(() => {
    if (commentsOpen) void loadComments();
  }, [commentsOpen, loadComments]);

  const submitComment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!viewerId) { router.push("/auth/login"); return; }
    if (!commentDraft.trim() || commentBusy) return;
    setCommentBusy(true);
    setCommentsError("");
    try {
      const result = await addCommentForMedia({ mediaId: post.id, text: commentDraft.trim(), parentId: replyTo?.id ?? null });
      setComments(result);
      setStats(old=>old&&({...old,comments:commentTotal(result)}));
      noteInterest(viewerId,post.id,"comment");
      setCommentDraft("");
      setReplyTo(null);
    } catch (error) {
      setCommentsError(error instanceof Error ? error.message : "Could not post comment.");
    } finally { setCommentBusy(false); }
  };

  const likeComment = async (commentId: string) => {
    if (!viewerId) { router.push("/auth/login"); return; }
    try {
      setComments(await toggleCommentLikeForMedia(post.id, commentId));
    } catch (error) {
      setCommentsError(error instanceof Error ? error.message : "Could not like comment.");
    }
  };

  const ratio=post.width&&post.height?Math.max(.8,Math.min(1.91,post.width/post.height)):post.type==="video"?.8:4/3;
  const profile="/"+encodeURIComponent(post.username);
  const fullPath=post.type==="video"?videoPath(post.id,post):post.type==="carousel"?carouselWatchHref(post.id,carouselIndex,carouselSeconds):"/image/"+post.id;
  const hasVideo = post.type==="video" || (post.type==="carousel" && post.carouselItems?.[carouselIndex]?.type==="video");
  const resumeAt = previewEnded ? HOME_PREVIEW_SECONDS : previewSecond;
  const watchHref = post.type==="video" && resumeAt > 0 ? fullPath+"?s="+resumeAt : fullPath;
  const action="inline-flex h-10 shrink-0 items-center gap-1 text-[12px] font-semibold tabular-nums transition-transform hover:opacity-80 active:scale-95 min-[400px]:gap-1.5 min-[400px]:text-[13px] [&>svg]:size-5 min-[400px]:[&>svg]:size-[23px]";
  const caption=post.description||post.title||"";
  const creator=<header className={forum?"post-author":detail?"carousel-detail-creator flex min-h-[72px] items-center gap-3 px-4":"absolute inset-x-0 top-0 z-10 flex items-center gap-2 bg-gradient-to-b from-black/60 via-black/25 to-transparent px-3 pb-7 pt-2.5 text-white sm:px-4"}>
    <StoryAvatar username={post.username} src={post.avatar} ownerId={post.ownerId} size={detail?44:32}/>
    <div className="min-w-0 flex-1 text-[13px] leading-4 drop-shadow">
      <div className="flex items-center gap-1">
       <a href={profile} className="truncate font-bold">{post.username}</a>
       {post.verified&&<FeedBadge/>}
       {post.createdAt&&<><span aria-hidden>·</span><time className="shrink-0" dateTime={post.createdAt}>{timeAgo(post.createdAt)}</time></>}
      </div>
      {post.repostedBy&&<a className="block truncate text-xs" href={"/"+encodeURIComponent(post.repostedBy)}>Reposted by {post.repostedBy}</a>}
    </div>
    {!isMe&&post.ownerId&&<button type="button" onClick={toggleFollow} disabled={followBusy} aria-pressed={following} className="h-9 shrink-0 px-1 text-[13px] font-bold drop-shadow">{followBusy?"…":following?"Following":"Follow"}</button>}
    <button type="button" aria-label="Post options" onClick={()=>{setOptionsMode("options");setOptionsOpen(true)}} className="grid size-8 place-items-center"><Ellipsis size={20}/></button>
  </header>;

  return <article className={forum?"community-post":detail?"carousel-detail-post mx-auto w-full max-w-[1050px] text-white":"w-full border-b border-white/10 bg-[#0d1013] pb-3 pt-2 text-white"}>
    {post.community&&<CommunityLink room={post.community}/>}
    {(detail||forum)&&creator}
    {forum&&<>
      {caption&&<div className="post-heading">{expandedCaption?caption:caption.slice(0,180)}
      {caption.length>180&&<button className="ml-1 text-sm text-blue-300" onClick={()=>setExpandedCaption(v=>!v)}>{expandedCaption?"Show less":"… more"}</button>}</div>}
      {forum.labels}
    </>}
    <div ref={mediaRef} className={forum?"forum-media relative flex w-full max-h-[620px] items-center justify-center overflow-hidden rounded-2xl bg-black":detail?"carousel-detail-media relative flex w-full items-center justify-center overflow-hidden bg-black":"relative flex max-h-[650px] w-full items-center justify-center overflow-hidden bg-black sm:rounded-t-md"} style={detail?undefined:{aspectRatio:ratio}} onDoubleClick={post.type==="image"?doubleClickVideo:undefined}>
      {!forum&&!detail&&!videoAd.preroll&&creator}
      {post.type === "carousel" ? <HomeCarousel onVideoPlaying={recordView} items={post.carouselItems||[]} visible={visible} viewerId={viewerId} id={post.id} onLike={()=>void toggleLike(true)} detail={detail} initialIndex={initialCarouselIndex} initialSeconds={initialCarouselSeconds} onIndexChange={setCarouselIndex} onPlaybackChange={detail?undefined:(index,seconds)=>{setCarouselIndex(index);setCarouselSeconds(seconds);}} onDownload={detail?setDownloadIndex:undefined}/> : post.type === "video" ?
        ((nearby || visible) ? <video ref={videoRef} src={showVideo ? post.src : undefined} poster={poster} loop={videoDuration>0&&videoDuration<=HOME_PREVIEW_SECONDS} playsInline muted={muted} preload={showVideo ? "metadata" : "none"}
          onDurationChange={event => setVideoDuration(event.currentTarget.duration)}
          onTimeUpdate={event => {
            const time=event.currentTarget.currentTime;
            if (showVideo && Number.isFinite(time)) setPreviewSecond(Math.min(HOME_PREVIEW_SECONDS, Math.floor(time)));
          }}
          onPlay={() => { setPlaying(true); }} onPlaying={recordView} onPause={() => setPlaying(false)}
          className={"absolute inset-0 h-full w-full cursor-pointer "+(forum?"object-contain":"object-cover")} aria-label={post.title || "Video post"} /> : <div aria-hidden="true" className="absolute inset-0 bg-[#101114]"/>) :
        <Image src={post.src} alt={post.title || "Image post"} fill sizes="(max-width: 640px) 100vw, 520px" priority={prioritizeImage} className={forum?"object-contain":"object-cover"} />}
      {videoAd.overlay}
      {post.type === "video" && !videoAd.preroll && <>
        <button type="button" onClick={clickVideo} aria-label={playing ? "Pause video; double click to like" : "Play video; double click to like"} className="absolute inset-0 z-[5] touch-manipulation cursor-pointer bg-transparent focus-visible:outline-2 focus-visible:outline-white"/>
        {!previewEnded && <button type="button" onClick={toggleVideoPlayback}
          className="absolute bottom-3 left-3 z-10 rounded-full bg-black/60 p-2"
          aria-label={playing ? "Pause video" : "Play video"}>
          {playing ? <Pause size={14} fill="currentColor"/> : <Play size={14} fill="currentColor"/>}
        </button>}
        <button type="button" onClick={() => setMuted(value => !value)} className="absolute bottom-3 right-3 z-10 rounded-full bg-black/60 p-2" aria-label={muted ? "Unmute" : "Mute"}>
          {muted ? <VolumeX size={14}/> : <Volume2 size={14}/>}
        </button>
      </>}
      {previewEnded && post.type === "video" && <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-black/75 px-5 text-center backdrop-blur-sm">
        <h3 className="text-xl font-semibold text-white">Keep watching</h3>
        <a href={watchHref} onClick={()=>noteInterest(viewerId,post.id,"open")} className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-semibold text-black transition hover:bg-white/90">
          Watch full video <ArrowUpRight size={18}/>
        </a>
      </div>}
      {burst && <div key={burstIteration} className="pointer-events-none absolute inset-0 z-20 grid place-items-center" aria-hidden="true">
        <div className="goon-heart-halo" />
        <Heart className="goon-feed-heart-burst h-32 w-32 fill-white text-white drop-shadow-[0_10px_32px_rgba(0,0,0,.5)]" strokeWidth={1.6}/>
        {Array.from({ length: 10 }, (_, i) => <Heart
          key={i} size={i % 3 === 0 ? 20 : 14}
          fill={i % 2 === 0 ? "#ff3c78" : "#fff"}
          stroke="none"
          className="goon-heart-particle absolute"
          style={{ "--particle-index": i, "--particle-angle": `${i * 36}deg`, "--particle-distance": `${90 + (i % 3) * 22}px` } as React.CSSProperties}
        />)}
      </div>}
    </div>

    {!detail && hasVideo && <a href={watchHref} onClick={()=>noteInterest(viewerId,post.id,"open")}
      className="flex min-h-10 w-full items-center gap-2 bg-[#202940] px-3.5 text-[13px] font-semibold text-[#e1e8ff] transition-colors hover:bg-[#2b3859] focus-visible:outline-2 focus-visible:outline-blue-400">
      <Play size={14} fill="currentColor" aria-hidden="true"/> Watch full video
      <ArrowUpRight size={17} className="ml-auto" aria-hidden="true"/>
    </a>}
    <div className={detail?"carousel-detail-info min-w-0 px-4 pb-5":"contents"}>
    <div className={forum?"forum-actions":detail?"flex min-h-14 items-center gap-3 border-b border-white/10 py-2":"flex items-center gap-2 px-2 pt-1 min-[400px]:gap-3 min-[400px]:px-3"}>
      {forum?.votes}
      <button type="button" aria-label={liked?"Unlike post":"Like post"} aria-pressed={liked} disabled={busy} onClick={()=>void toggleLike()} className={action}>
        <Heart strokeWidth={2} className={liked?"fill-[#ff325a] text-[#ff325a] goon-feed-liked":""}/>{!detail&&compact(likes)}
      </button>
      <button type="button" aria-label="Comments" onClick={()=>setCommentsOpen(true)} className={action}><MessageCircle className="-scale-x-100"/>{!detail&&stats&&compact(stats.comments)}</button>
      <button type="button" aria-label={stats?.reposted?"Undo repost":"Repost"} aria-pressed={!!stats?.reposted} disabled={reposting} onClick={repost} className={action+(stats?.reposted?" text-emerald-400":"")}><Repeat2/>{!detail&&stats&&compact(stats.reposts)}</button>
      <button type="button" aria-label="Share" onClick={()=>{setOptionsMode("share");setOptionsOpen(true)}} className={action}><Send className="rotate-12"/>{!detail&&stats&&compact(stats.shares)}</button>
      {detail&&<button type="button" aria-label="Choose carousel items to download" title="Download carousel items" onClick={()=>setDownloadIndex(carouselIndex)}><Download size={24}/></button>}
      <button type="button" aria-label={bookmarked?"Remove bookmark":"Bookmark"} aria-pressed={bookmarked} disabled={bookmarkBusy} onClick={()=>void toggleBookmark()} className={action+" ml-auto"}>
        <Bookmark className={bookmarked?"fill-white":""}/>
      </button>
    </div>
    {notice&&<p className="px-3 text-xs text-blue-200" role="status">{notice}</p>}
    {detail&&<div className="flex flex-wrap items-center gap-4 pt-4 text-sm">
      <span className="font-semibold">{compact(likes)} {likes===1?"like":"likes"}</span>
      <span className="inline-flex items-center gap-1.5 text-white/50"><Eye size={15}/> {compact(post.views)} views</span>
    </div>}
    {!forum&&caption&&<p className={detail?"break-words whitespace-pre-wrap pt-3 text-sm leading-6":"break-words px-3 pt-0.5 text-[13px] leading-5"}>
      <a href={profile} className="mr-1.5 inline-flex items-center gap-1 font-bold">{post.username}{post.verified&&<FeedBadge caption/>}</a>
      {detail||expandedCaption?caption:caption.slice(0,140)}
      {!detail&&caption.length>140&&<button type="button" className="ml-1 text-white/60" onClick={()=>setExpandedCaption(v=>!v)}>{expandedCaption?"less":"… more"}</button>}
    </p>}
    {(detail||expandedCaption)&&<>
    {post.hashtags.length > 0 && <div className={detail?"break-words pt-2 text-sm text-[#9bbcff]":"px-1 pt-1 text-[13px] text-[#8da8d2]"}>{post.hashtags.slice(0,8).map((tag,index) => {
      const label = tag.replace(/^#/, "").trim();
      return <a key={tag + index} href={`/explore/niches/${encodeURIComponent(label.toLowerCase().replace(/\s+/g, "-"))}`} className="mr-2 inline-block transition hover:text-white">#{label}</a>;
    })}</div>}
    <button type="button" onClick={() => setCommentsOpen(true)} className={detail?"block py-4 text-left text-sm font-medium text-white/65 hover:text-white":"px-1 pt-2 text-left text-[13px] text-white/50"}>View comments</button>
    <button type="button" onClick={() => setCommentsOpen(true)} className={detail?"flex min-h-12 w-full items-center gap-3 rounded-lg border border-white/15 bg-white/[.035] px-3 text-left text-sm text-white/65 hover:bg-white/5":"block px-1 pt-2 text-left text-[12px] text-white/40"}>{detail&&<MessageCircle size={18}/>}Add a comment...</button>
    </>}
    </div>


    {commentsOpen && <Dialog open={commentsOpen} onOpenChange={setCommentsOpen}>
      <DialogContent showCloseButton={false} className="flex max-h-[88dvh] w-[calc(100%-1rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-2xl border border-white/10 bg-[#111216] p-0 text-white shadow-[0_30px_100px_rgba(0,0,0,.7)] data-[state=open]:duration-300">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <DialogTitle className="text-center text-sm font-semibold">Comments {comments.length>0 ? "(" + commentTotal(comments) + ")" : ""}</DialogTitle>
          <button type="button" onClick={() => setCommentsOpen(false)} aria-label="Close comments"><X size={22}/></button>
        </div>
        <div className="min-h-40 flex-1 space-y-5 overflow-y-auto p-5">
          {commentsLoading ? <div className="flex justify-center py-10"><Loader2 size={22} className="animate-spin"/></div> : comments.length===0 ? <p className="py-12 text-center text-sm text-white/50">No comments yet. Start the conversation.</p> :
            comments.map(comment => <div key={comment.id} className="flex gap-3 text-[13px]">
              <Image unoptimized src={comment.avatar_path || "/avatar-placeholder.png"} width={32} height={32} alt="" className="h-8 w-8 rounded-full object-cover" />
              <div className="min-w-0 flex-1">
                <span className="mr-2 font-semibold">{comment.username}</span><span className="break-words text-white/85">{comment.comment}</span>
                <div className="mt-1.5 flex items-center gap-4 text-[11px] text-white/50">
                  <button type="button" onClick={() => setReplyTo({ id: comment.id, username: comment.username })} className="font-semibold hover:text-white">Reply</button>
                  <button type="button" onClick={() => void likeComment(comment.id)} className="flex items-center gap-1 hover:text-white" aria-label="Like comment">
                    <Heart size={13} className={viewerId && comment.liked_by?.includes(viewerId) ? "fill-pink-500 text-pink-500" : ""}/>
                    {comment.likes ? comment.likes : ""}
                  </button>
                </div>
                {comment.replies?.map(reply=><div key={reply.id} className="mt-3 border-l border-white/15 pl-3 text-xs">
                  <span className="mr-2 font-semibold">{reply.username}</span>{reply.comment}
                  <button type="button" onClick={() => void likeComment(reply.id)} className="ml-3 text-white/45 hover:text-white" aria-label="Like reply"><Heart size={12}/></button>
                </div>)}
              </div>
            </div>)
          }
        </div>
        {commentsError && <p className="px-5 pb-2 text-xs text-rose-400">{commentsError}</p>}
        {replyTo && <div className="flex items-center justify-between border-t border-white/10 px-4 py-2 text-xs text-white/60">
          <span>Replying to @{replyTo.username}</span>
          <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply"><X size={15}/></button>
        </div>}
        <form onSubmit={submitComment} className="flex items-center gap-3 border-t border-white/10 px-4 py-3">
          <input value={commentDraft} onChange={e=>setCommentDraft(e.target.value)} maxLength={5000} placeholder="Add a comment..." aria-label="Add a comment" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/40"/>
          <button type="submit" disabled={commentBusy || !commentDraft.trim()} className="text-sm font-semibold text-[#8da8ff] disabled:opacity-40">{commentBusy ? "Posting..." : "Post"}</button>
        </form>
      </DialogContent>
    </Dialog>}

    {detail&&downloadIndex!==null&&<CarouselDownloadDialog items={post.carouselItems||[]} id={post.id} username={post.username} initialIndex={downloadIndex} open onClose={()=>setDownloadIndex(null)}/>}
    {optionsOpen && <VideoOptionsModal onShared={shared} open={optionsOpen} onClose={() => setOptionsOpen(false)} mediaId={post.id} videoUrl={post.src} initialMode={optionsMode} presentation={detail?"carousel":"default"} sharePath={post.type === "video" ? videoPath(post.id,post) : post.type==="carousel"?`/carousel/${post.id}`:`/image/${post.id}`} allowEmbed={post.type === "video"} allowDownload={post.type === "image"} extraActions={detail?<button type="button" onClick={()=>{setOptionsOpen(false);setDownloadIndex(carouselIndex);}} className="flex min-h-12 w-full items-center gap-3 rounded-lg px-4 text-sm hover:bg-white/10"><Download size={23}/>Download carousel items</button>:<a className="flex min-h-12 items-center gap-2 rounded-xl border border-white/10 px-3 text-sm hover:bg-white/5" href={watchHref} onClick={()=>noteInterest(viewerId,post.id,"open")}><ArrowUpRight size={20}/>{post.type==="video"?"Watch full video":post.type==="carousel"?"Watch everything":"View full photo"}<span className="ml-auto text-xs text-white/60">{compact(post.views)} views</span></a>}/>}
  </article>;
}

export default memo(PostCard);
