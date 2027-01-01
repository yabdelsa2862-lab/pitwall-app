/** What the browser does for us: the offline copy, sign-in pages, sharing and saving files. The phone apps are native and use none of this. */
export function startPlatform() {
  if (import.meta.env.PROD && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js");
}

export async function shareLink(title: string, url: string) {
  if (navigator.share) await navigator.share({ title, url });
  else await navigator.clipboard.writeText(url);
}

export function saveFile(name: string, type: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
