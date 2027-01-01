/** The player to embed for a stream link, or null when it can only be opened on its own site. */
export function playerFor(link: string, host: string): string | null {
  let u: URL;
  try { u = new URL(link); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const site = u.hostname.replace(/^(www|m)\./, ""), parts = u.pathname.split("/").filter(Boolean);
  if (site === "youtube.com" || site === "youtu.be" || site === "youtube-nocookie.com") {
    const id = site === "youtu.be" ? parts[0] : ["live", "embed", "shorts"].includes(parts[0] ?? "") ? parts[1] : parts[0] === "watch" ? u.searchParams.get("v") : null;
    const start = Number.parseInt(u.searchParams.get("t") ?? u.searchParams.get("start") ?? "", 10);
    const base = "https://www.youtube-nocookie.com/embed/", rest = "autoplay=1&mute=1&playsinline=1&rel=0";
    if (id && /^[\w-]{11}$/.test(id)) return `${base}${id}?${rest}${start > 0 ? `&start=${start}` : ""}`;
    if (parts[0] === "channel" && /^UC[\w-]{22}$/.test(parts[1] ?? "")) return `${base}live_stream?channel=${parts[1]}&${rest}`;
    return null;
  }
  if (site === "twitch.tv" && parts[0]) {
    const what = parts[0] === "videos" ? `video=${parts[1]}` : `channel=${parts[0]}`;
    return /^(video=\d+|channel=\w{2,30})$/.test(what) ? `https://player.twitch.tv/?${what}&parent=${host}&muted=true` : null;
  }
  return null;
}
