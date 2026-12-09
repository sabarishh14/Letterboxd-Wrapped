// Pictures of the story to share: drawn from the page at their exact size, edge to edge, and handed to
// the phone's share menu, the clipboard or a download.
import { toBlob } from 'html-to-image';

// A film without a picture on its way: an empty space, not a failed picture.
const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const SAFARI = typeof navigator !== 'undefined' && /^((?!chrome|android).)*safari/i.test(navigator.userAgent);

/** The first family of a CSS font list: "'Syne', sans-serif" is Syne. */
const familyOf = (list) => list.split(',')[0].replace(/["']/g, '').trim();

const fetched = new Map();
const dataUrl = (url) => {
  if (!fetched.has(url)) {
    fetched.set(url, fetch(url).then(r => r.blob()).then(blob => new Promise((done, fail) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result);
      reader.onerror = fail;
      reader.readAsDataURL(blob);
    })).catch(() => null));
  }
  return fetched.get(url);
};

/**
 * The page's fonts, written into the picture: only the ones it uses, and only for Latin letters (a few
 * files, not every alphabet Google has; anything else is drawn in the device's own font). Read once.
 */
const fonts = new Map();
/** Whether a unicode-range has the letter A in it. Browsers write ranges their own way: U+0-FF, U+0000-00FF. */
const hasLatin = (range) => !range || range.split(',').some((part) => {
  const [from, to = from] = part.trim().replace(/^U\+/i, '').split('-');
  return parseInt(from.replace(/\?/g, '0'), 16) <= 0x41 && 0x41 <= parseInt(to.replace(/\?/g, 'F'), 16);
});
function fontCss() {
  const root = getComputedStyle(document.documentElement);
  const families = new Set(['Inter', familyOf(root.getPropertyValue('--font-display')), familyOf(root.getPropertyValue('--font-body'))]);
  const key = [...families].join();
  if (!fonts.has(key)) {
    fonts.set(key, (async () => {
      const rules = [];
      for (const sheet of document.styleSheets) {
        let list;
        try { list = sheet.cssRules; } catch { continue; }
        for (const rule of list) {
          if (rule.type !== CSSRule.FONT_FACE_RULE || !families.has(familyOf(rule.style.getPropertyValue('font-family')))) continue;
          if (hasLatin(rule.style.getPropertyValue('unicode-range'))) rules.push(rule);
        }
      }
      const css = await Promise.all(rules.map(async (rule) => {
        const url = /url\(["']?([^"')]+)["']?\)/.exec(rule.style.getPropertyValue('src'))?.[1];
        const data = url && await dataUrl(new URL(url, rule.parentStyleSheet?.href || location.href).href);
        return data ? rule.cssText.replace(/src:[^;]+;/, `src: url(${data}) format("woff2");`) : '';
      }));
      return css.join('\n');
    })().catch(() => ''));
  }
  return fonts.get(key);
}

/**
 * The node as a PNG: width × height CSS pixels, times scale. The node can be off the screen or
 * hidden: the picture shows it in place, as it is.
 */
export async function drawn(node, { width, height, scale = 1 }) {
  const images = [...node.querySelectorAll('img')];
  images.forEach(img => { img.loading = 'eager'; });     // a lazy one off the screen would never come
  await Promise.all(images.map(img => img.decode().catch(() => {})));
  await document.fonts?.ready;
  // Each picture is fetched again, new: TMDB sends the header that lets a page read one only when asked
  // for it, so a poster the page showed before is kept in the browser without it, and can't be read.
  const options = {
    width, height, pixelRatio: scale, fontEmbedCSS: await fontCss(), cacheBust: true, imagePlaceholder: NOTHING,
    style: { position: 'relative', inset: 'auto', margin: '0', transform: 'none', opacity: '1', visibility: 'visible' },
  };
  // Safari leaves the pictures out of the first one.
  if (SAFARI) await toBlob(node, options);
  const blob = await toBlob(node, options);
  if (!blob) throw new Error('No picture');
  return blob;
}

/** Into the phone's share menu (Instagram, X, WhatsApp…). False if it can't take a picture. */
export async function share(blob, name, text) {
  const files = [new File([blob], name, { type: 'image/png' })];
  // Some apps leave the list when there's text with the picture: then it goes without.
  const data = text && navigator.canShare?.({ files, text }) ? { files, text } : { files };
  if (!navigator.canShare?.(data)) return false;
  try {
    await navigator.share(data);
  } catch (e) {
    if (e.name !== 'AbortError') throw e;
  }
  return true;
}

/** On the clipboard, to paste into a post. False where the browser can't. */
export async function copy(blob) {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

export const canCopy = () => typeof ClipboardItem !== 'undefined' && Boolean(navigator.clipboard?.write);

export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** X with a post already written. */
export const xPost = (text, url) => `https://x.com/intent/post?text=${encodeURIComponent(text)}${url ? `&url=${encodeURIComponent(url)}` : ''}`;
