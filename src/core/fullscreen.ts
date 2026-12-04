/**
 * 全屏：浏览器 API 各家不一，这里把「请求 / 退出 / 查询 / 变化订阅」收成一个模块。
 * 手机端全屏还是 screen.orientation.lock('landscape') 的前提条件。
 */
type FsElement = HTMLElement & {
  requestFullscreen?: (o?: { navigationUI?: string }) => Promise<void>;
  webkitRequestFullscreen?: () => void;
  webkitRequestFullScreen?: () => void;
};
type FsDocument = Document & {
  fullscreenElement?: Element | null;
  webkitFullscreenElement?: Element | null;
  webkitCurrentFullScreenElement?: Element | null;
  exitFullscreen?: () => Promise<void>;
  webkitExitFullscreen?: () => void;
};

export function fsSupported(): boolean {
  const de = document.documentElement as FsElement;
  const d = document as FsDocument;
  return !!(de.requestFullscreen || de.webkitRequestFullscreen || de.webkitRequestFullScreen || d.webkitExitFullscreen);
}

export function isFullscreen(): boolean {
  const d = document as FsDocument;
  return !!(d.fullscreenElement || d.webkitFullscreenElement || d.webkitCurrentFullScreenElement);
}

/** 返回请求后的真实状态（浏览器可能拒绝，调用方要按返回值反馈用户） */
export async function setFullscreen(on: boolean): Promise<boolean> {
  const de = document.documentElement as FsElement;
  const d = document as FsDocument;
  try {
    if (on) {
      if (!isFullscreen()) {
        if (de.requestFullscreen) await de.requestFullscreen({ navigationUI: 'hide' });
        else if (de.webkitRequestFullscreen) de.webkitRequestFullscreen();
        else if (de.webkitRequestFullScreen) de.webkitRequestFullScreen();
      }
    } else if (isFullscreen()) {
      if (d.exitFullscreen) await d.exitFullscreen();
      else if (d.webkitExitFullscreen) d.webkitExitFullscreen();
    }
  } catch { /* 被拒绝 / 非用户手势：如实返回当前状态 */ }
  return isFullscreen();
}

export async function toggleFullscreen(): Promise<boolean> {
  return setFullscreen(!isFullscreen());
}

export function onFsChange(cb: () => void) {
  ['fullscreenchange', 'fullscreenerror', 'webkitfullscreenchange', 'webkitfullscreenerror']
    .forEach(t => document.addEventListener(t, cb, false));
}
