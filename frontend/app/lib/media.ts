// A page left while its <video> is still loading makes Firefox warn "All
// candidate resources failed to load. Media load paused." in the console
// (subject V.1). Emptying the element first leaves nothing to abort: with no
// src and no <source>, load() just resets it, silently.
export function releaseMedia(element: HTMLMediaElement | null): void {
  if (!element) return;
  element.pause();
  element.querySelectorAll("source, track").forEach((child) => child.remove());
  element.removeAttribute("src");
  element.load();
}

export function releaseAllMedia(): void {
  document.querySelectorAll<HTMLMediaElement>("video, audio").forEach(releaseMedia);
}
