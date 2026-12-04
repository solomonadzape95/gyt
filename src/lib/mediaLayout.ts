export type MediaFit = "cover" | "contain";

export type MediaInfo = {
  mediaWidth: number;
  mediaHeight: number;
  fit: MediaFit;
};

export type MediaRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export const FULL_RECT = (width: number, height: number): MediaRect => ({
  left: 0,
  top: 0,
  width,
  height,
});

/**
 * The rect occupied by a media element inside a container using CSS
 * `object-fit: cover | contain`. Returns the full container when the media
 * dimensions are unknown.
 */
export function computeMediaRect(
  containerWidth: number,
  containerHeight: number,
  media: MediaInfo | null | undefined
): MediaRect {
  if (
    !media ||
    media.mediaWidth <= 0 ||
    media.mediaHeight <= 0 ||
    containerWidth <= 0 ||
    containerHeight <= 0
  ) {
    return FULL_RECT(containerWidth, containerHeight);
  }

  const scale =
    media.fit === "cover"
      ? Math.max(
          containerWidth / media.mediaWidth,
          containerHeight / media.mediaHeight
        )
      : Math.min(
          containerWidth / media.mediaWidth,
          containerHeight / media.mediaHeight
        );

  const width = media.mediaWidth * scale;
  const height = media.mediaHeight * scale;

  return {
    left: (containerWidth - width) / 2,
    top: (containerHeight - height) / 2,
    width,
    height,
  };
}
