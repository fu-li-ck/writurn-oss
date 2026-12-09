// One vector master for the theme-aware wordmark and fixed installation icons.
export const BRAND_NAME = '回写 Writurn';
export const BRAND_VERMILION = '#a94834';
export const BRAND_PAPER = '#fff5e6';
export const BRAND_PATHS = `<path d="M27 151C13 121 24 76 53 47C82 18 125 7 166 14C207 20 235 42 236 73C237 86 233 97 226 107C222 86 196 73 165 70C116 63 63 82 39 116C33 126 29 138 27 151Z"/>
<path d="M27 143C33 171 61 188 105 190L86 237C45 229 20 208 20 178C20 165 22 153 27 143Z"/>
<path fill-rule="evenodd" d="M236 100V184C236 212 220 229 190 236C156 244 116 244 88 238L108 194C115 179 131 169 151 161L199 141C220 132 232 118 236 100ZM224 132C217 139 211 144 201 148L154 168C135 176 122 184 116 198L103 229C126 233 160 232 187 226C212 220 224 207 224 183Z"/>`;

export function brandMark(size = 32) {
  return `<svg class="brand-glyph" width="${size}" height="${size}" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" focusable="false">${BRAND_PATHS}</svg>`;
}

export function brandIconSvg({ maskable = false } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="${maskable ? 0 : 108}" fill="${BRAND_VERMILION}"/><g transform="translate(92 92) scale(1.28)" fill="${BRAND_PAPER}">${BRAND_PATHS}</g></svg>`;
}
