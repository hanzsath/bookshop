export const DEFAULT_ITEM_COLOR = '#EEF2FF';

export function getItemTextColor(hex: string): '#0F172A' | '#FFFFFF' {
  const value = /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex.slice(1) : 'EEF2FF';

  function channel(offset: number): number {
    const srgb = parseInt(value.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.04045
      ? srgb / 12.92
      : ((srgb + 0.055) / 1.055) ** 2.4;
  }

  const luminance =
    0.2126 * channel(0) +
    0.7152 * channel(2) +
    0.0722 * channel(4);

  return luminance > 0.179 ? '#0F172A' : '#FFFFFF';
}
