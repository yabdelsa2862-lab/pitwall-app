import type { Board } from "../../../shared/clock.ts";
import { readBoard } from "./read.ts";

export const canCapture = () => Boolean(navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices);

/**
 * Reads the scoreboard once a second from a tab the person picks: this one, where the player is, or another
 * tab with the video full screen. Pictures are looked at on this device and never saved or sent.
 */
export async function capture(player: () => Element | null, onRead: (b: Board | null) => void, onEnd: () => void): Promise<() => void> {
  const media = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 5 }, audio: false, preferCurrentTab: Boolean(player()), selfBrowserSurface: "include",
  } as DisplayMediaStreamOptions);
  const video = document.createElement("video");
  video.muted = true;
  video.srcObject = media;
  await video.play();
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d", { willReadFrequently: true })!;
  const look = (x: number, y: number, w: number, h: number) => {
    if (w < 300 || h < 160) return null;
    canvas.width = Math.min(1280, Math.round(w));
    canvas.height = Math.round((canvas.width * 9) / 16);
    g.drawImage(video, x, y, w, h, 0, 0, canvas.width, canvas.height);
    return readBoard(g.getImageData(0, 0, canvas.width, canvas.height));
  };
  /** The largest 16:9 picture in the middle of an area, which is where players put the video. */
  const fit = (x: number, y: number, w: number, h: number) => {
    const wide = Math.min(w, (h * 16) / 9), tall = (wide * 9) / 16;
    return look(x + (w - wide) / 2, y + (h - tall) / 2, wide, tall);
  };
  const tick = new Worker(new URL("./tick.worker.ts", import.meta.url), { type: "module" });
  tick.onmessage = () => {
    const at = player()?.getBoundingClientRect(), s = video.videoWidth / innerWidth;
    onRead((at && fit(at.x * s, at.y * s, at.width * s, at.height * s)) ?? fit(0, 0, video.videoWidth, video.videoHeight));
  };
  let ended = false;
  const stop = () => {
    if (ended) return;
    ended = true;
    tick.terminate();
    for (const t of media.getTracks()) t.stop();
    onEnd();
  };
  media.getVideoTracks()[0]!.addEventListener("ended", stop);
  return stop;
}
