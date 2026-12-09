/**
 * The HTML page around the web build (Expo Router uses this file for the browser only; the
 * phone app ignores it). Besides Expo Router's defaults it makes the browser version
 * installable from the home screen (owner decision 2026-11-10: phones open the app in the
 * browser instead of Expo Go): "Add to Home Screen" on iPhone and Android gives it the
 * Mawjood icon and name, and opens it full screen without the browser bars.
 * The page language and direction are set at runtime from the chosen language (i18n).
 * Since Expo SDK 58 the bundle's scripts and styles reach the page only through
 * useServerDocumentContext (headNodes, bodyNodes); without them the exported page is blank.
 */
import type { PropsWithChildren } from 'react';
import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';

import { palettes } from '@/theme/tokens';

/**
 * The fonts of the browser build (2026-12-09, Lighthouse on the live site). The eight faces of
 * IBM Plex Sans and IBM Plex Sans Arabic as WOFF2 subsets in public/fonts (368 KB for all
 * eight, instead of about 800 KB of TTF): Plex Sans keeps Latin, Latin Extended-A,
 * punctuation and arrows; Plex Sans Arabic keeps Arabic with its presentation forms, basic
 * Latin, punctuation and arrows. Made from the @expo-google-fonts TTFs with fontTools:
 * pyftsubset FILE.ttf --unicodes=... --layout-features='*' --flavor=woff2 (all layout
 * features, so Arabic shaping is kept). Declared here rather than through expo-font, which
 * would preload all eight at high priority beside the scripts: with plain @font-face rules
 * the browser fetches only the faces a page draws. font-display swap shows the text at once.
 * The family names are the ones theme/tokens.ts uses on every platform.
 */
const FACES = [
  'IBMPlexSansArabic_400Regular',
  'IBMPlexSansArabic_500Medium',
  'IBMPlexSansArabic_600SemiBold',
  'IBMPlexSansArabic_700Bold',
  'IBMPlexSans_400Regular',
  'IBMPlexSans_500Medium',
  'IBMPlexSans_600SemiBold',
  'IBMPlexSans_700Bold',
];
const fontFaces = FACES.map(
  (face) =>
    `@font-face{font-family:"${face}";src:url("/fonts/${face}.woff2") format("woff2");font-display:swap}`,
).join('');

/**
 * The first screen of the browser build, drawn by the HTML itself (2026-12-09, owner request
 * "faster first paint"). The exported pages carry no app content: the root layout waits for the
 * saved language, and the right language, direction, theme and sign-in are only known in the
 * browser. So until the app draws, the page shows what the phone app's splash shows (app.json
 * expo-splash-screen): the page colour of the system theme with the door icon in the middle,
 * instead of a blank white page. The root layout removes it once the app has drawn
 * (removeBootScreen). Hidden from screen readers; the app's own heading follows.
 */
const bootScreen =
  `#boot{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;` +
  `justify-content:center;background:${palettes.light.bg}}` +
  `@media (prefers-color-scheme: dark){#boot{background:${palettes.dark.bg}}}`;

export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <title>Mawjood</title>
        <meta
          name="description"
          content="موجود: هل الأستاذ في مكتبه الآن؟ احجز موعدًا أو راسله. Mawjood: see whether a professor is in the office now, book a visit, or send a message."
        />

        {/* Home-screen app: manifest (Android, desktop) and Apple's own tags (iPhone). */}
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Mawjood" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        {/* Browser bars match the page background in each theme. */}
        <meta
          name="theme-color"
          media="(prefers-color-scheme: light)"
          content={palettes.light.bg}
        />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content={palettes.dark.bg} />

        <style dangerouslySetInnerHTML={{ __html: bootScreen }} />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: fontFaces }} />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        <div id="boot" aria-hidden="true">
          <img src="/splash-icon.png" width={120} height={120} alt="" />
        </div>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
