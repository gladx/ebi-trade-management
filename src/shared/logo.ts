/*
 * Nasab Cargo's mark: a globe inside an orbit that ends under an aeroplane taking off, in one colour on a
 * 200×150 canvas. The globe is solid with its grid cut out (a mask), as on the brand's artwork. The app draws
 * it with <LogoMark> (src/client/ui/Logo.tsx); printed documents and the favicon use `logoMarkSvg`.
 */
export const LOGO_VIEWBOX = '0 0 200 150';
export const LOGO_ORBIT = 'M140 37A54 54 0 1 0 146 100';
export const LOGO_PLANE =
  'M-30 -3.2H20Q31 0 20 3.2H-30Z M1 -3L-11 -27H-4L13 -3Z M1 3L-11 27H-4L13 3Z M-25 -3L-32 -13H-27L-19 -3Z M-25 3L-32 13H-27L-19 3Z';
export const LOGO_PLANE_TRANSFORM = 'translate(152 104) rotate(-38) scale(1.15)';
export const LOGO_GRID =
  'M100 47V97 M75 72H125 M78.5 59H121.5 M78.5 85H121.5 M100 47C88 54 88 90 100 97 M100 47C112 54 112 90 100 97';
/** The globe fills more of the orbit than its grid was drawn for. */
export const LOGO_GLOBE_TRANSFORM = 'translate(100 72) scale(1.22) translate(-100 -72)';

/** The mark as a standalone SVG document in `color`. */
export function logoMarkSvg(color: string, id = 'nasab-globe'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${LOGO_VIEWBOX}"><defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="150"><rect width="200" height="150" fill="#fff"/><path d="${LOGO_GRID}" fill="none" stroke="#000" stroke-width="3.4" stroke-linecap="round"/></mask></defs><path d="${LOGO_ORBIT}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"/><g transform="${LOGO_GLOBE_TRANSFORM}"><circle cx="100" cy="72" r="25" fill="${color}" mask="url(#${id})"/></g><path d="${LOGO_PLANE}" fill="${color}" transform="${LOGO_PLANE_TRANSFORM}"/></svg>`;
}

/** The mark as an <img> source. */
export function logoMarkDataUri(color: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(logoMarkSvg(color))}`;
}
