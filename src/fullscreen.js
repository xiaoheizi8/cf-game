// Keep the landscape wrapper fullscreen so portrait rotation remains intact.
export const screenDoc = window.frameElement?.classList.contains(
  "landscapeFrame",
)
  ? window.parent.document
  : document;
export const isFull = () =>
  !!(screenDoc.fullscreenElement || screenDoc.webkitFullscreenElement);
export async function setFull(enable) {
  if (enable === isFull()) return true;
  try {
    const el = screenDoc.documentElement;
    if (enable)
      await (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    else
      await (screenDoc.exitFullscreen || screenDoc.webkitExitFullscreen).call(
        screenDoc,
      );
    return true;
  } catch {
    return false;
  }
}
export function onFullChange(cb) {
  screenDoc.addEventListener("fullscreenchange", cb);
  screenDoc.addEventListener("webkitfullscreenchange", cb);
  return () => {
    screenDoc.removeEventListener("fullscreenchange", cb);
    screenDoc.removeEventListener("webkitfullscreenchange", cb);
  };
}
export function enterBattle(data) {
  if (data.autoFull !== false) void setFull(true);
}
