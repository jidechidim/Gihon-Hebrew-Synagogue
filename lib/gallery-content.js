export const DEFAULT_GALLERY_CTA_TEXT = "View Full Gallery";
export const DEFAULT_GALLERY_CTA_LINK = "/gallery";

export function pickNonEmptyString(value, fallback = "") {
  if (typeof value !== "string") return fallback;
  return value.trim() || fallback;
}

export function createEmptyGalleryPhoto(type = "image") {
  return {
    type,
    image: "",
    video_url: "",
    image_alt: "",
    caption: "",
  };
}

function getPhotoSourceArray(rawSource) {
  if (Array.isArray(rawSource)) return rawSource;

  if (rawSource && typeof rawSource === "object") {
    if (Array.isArray(rawSource.photos)) return rawSource.photos;
    if (Array.isArray(rawSource.images)) return rawSource.images;
  }

  return [];
}

function normalizePhoto(photo) {
  if (typeof photo === "string") {
    return {
      ...createEmptyGalleryPhoto("image"),
      image: photo.trim(),
    };
  }

  if (!photo || typeof photo !== "object") return null;

  const videoUrl = pickNonEmptyString(
    photo.video_url || photo.videoUrl || photo.url,
    ""
  );

  const explicitType = photo.type || photo.media_type;

  // Older records used "image" or "url" for the image source.
  const isYouTube =
    explicitType === "youtube" ||
    (videoUrl && /(?:youtube\.com|youtu\.be)/i.test(videoUrl));

  const isVideo =
    explicitType === "video" ||
    explicitType === "youtube" ||
    Boolean(photo.video_url || photo.videoUrl);

  const type = isYouTube ? "youtube" : isVideo ? "video" : "image";

  const image = pickNonEmptyString(
    photo.image ||
      photo.thumbnail ||
      photo.thumbnail_url ||
      (type === "image" ? photo.url || photo.src || photo.path : ""),
    ""
  );

  return {
    ...createEmptyGalleryPhoto(type),
    ...photo,
    type,
    image,
    video_url: videoUrl,
    image_alt: pickNonEmptyString(
      photo.image_alt || photo.alt,
      ""
    ),
    caption: pickNonEmptyString(
      photo.caption || photo.description,
      ""
    ),
  };
}

export function normalizeGalleryPhotos(rawSource, maxPhotos) {
  const normalized = getPhotoSourceArray(rawSource)
    .map(normalizePhoto)
    .filter((item) => {
      if (!item) return false;

      if (item.type === "image") return Boolean(item.image);

      return Boolean(item.video_url);
    });

  if (Number.isInteger(maxPhotos) && maxPhotos > 0) {
    return normalized.slice(0, maxPhotos);
  }

  return normalized;
}

export function normalizeGallerySection(rawSource = {}, options = {}) {
  const {
    defaultTitle = "",
    defaultSubtitle = "",
    defaultCtaText = DEFAULT_GALLERY_CTA_TEXT,
    defaultCtaLink = DEFAULT_GALLERY_CTA_LINK,
    maxPhotos,
  } = options;

  const section =
    rawSource && typeof rawSource === "object" && !Array.isArray(rawSource)
      ? rawSource
      : {};

  return {
    title: pickNonEmptyString(section.title, defaultTitle),
    subtitle: pickNonEmptyString(section.subtitle, defaultSubtitle),
    cta_text: pickNonEmptyString(section.cta_text, defaultCtaText),
    cta_link: pickNonEmptyString(section.cta_link, defaultCtaLink),
    photos: normalizeGalleryPhotos(rawSource, maxPhotos),
  };
}