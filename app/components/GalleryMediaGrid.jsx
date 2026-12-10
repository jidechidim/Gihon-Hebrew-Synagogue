"use client";

import { useEffect, useState } from "react";

function getYouTubeId(value) {
  if (!value || typeof value !== "string") return null;

  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, "");

    if (host === "youtu.be") {
      return url.pathname.split("/").filter(Boolean)[0] || null;
    }

    if (
      ["youtube.com", "m.youtube.com", "youtube-nocookie.com"].includes(host)
    ) {
      if (url.pathname === "/watch") {
        return url.searchParams.get("v");
      }

      const parts = url.pathname.split("/").filter(Boolean);

      if (["embed", "shorts", "live"].includes(parts[0])) {
        return parts[1] || null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function getYouTubeThumbnail(url) {
  const id = getYouTubeId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : "";
}

export default function GalleryMediaGrid({ items = [] }) {
  const [activeItem, setActiveItem] = useState(null);

  useEffect(() => {
    if (!activeItem) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") setActiveItem(null);
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [activeItem]);

  if (!items.length) {
    return (
      <p className="gallery-empty center">
        No gallery media added yet.
      </p>
    );
  }

  return (
    <>
      <div className="gallery-grid">
        {items.map((item, index) => {
          const isImage = item.type === "image";
          const isYouTube = item.type === "youtube";

          const thumbnail = isImage
            ? item.image
            : item.image || (isYouTube ? getYouTubeThumbnail(item.video_url) : "");

          return (
            <button
              type="button"
              className={`gallery-card gallery-media-card ${
                isImage ? "is-image" : "is-video"
              }`}
              key={`${item.type}-${item.video_url || item.image}-${index}`}
              onClick={() => setActiveItem(item)}
              aria-label={
                isImage
                  ? `View image: ${item.caption || `Gallery image ${index + 1}`}`
                  : `Play video: ${item.caption || `Gallery video ${index + 1}`}`
              }
            >
              {thumbnail ? (
                <img
                  src={thumbnail}
                  alt={item.image_alt || item.caption || `Gallery media ${index + 1}`}
                  loading="lazy"
                />
              ) : (
                <div className="gallery-video-placeholder">
                  <span>Video</span>
                </div>
              )}

              {!isImage ? (
                <span className="gallery-play-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5.5v13l10-6.5z" />
                  </svg>
                </span>
              ) : null}

              {item.caption ? (
                <span className="gallery-card-caption">
                  {item.caption}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {activeItem ? (
        <div
          className="gallery-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Gallery media viewer"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setActiveItem(null);
            }
          }}
        >
          <button
            type="button"
            className="gallery-lightbox-close"
            onClick={() => setActiveItem(null)}
            aria-label="Close gallery viewer"
          >
            ×
          </button>

          <div className="gallery-lightbox-content">
            {activeItem.type === "image" ? (
              <img
                src={activeItem.image}
                alt={activeItem.image_alt || activeItem.caption || "Gallery image"}
              />
            ) : activeItem.type === "youtube" ? (
              getYouTubeId(activeItem.video_url) ? (
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${getYouTubeId(
                    activeItem.video_url
                  )}?autoplay=1`}
                  title={activeItem.caption || "Gallery YouTube video"}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              ) : (
                <p>Invalid YouTube video URL.</p>
              )
            ) : (
              <video
                src={activeItem.video_url}
                controls
                autoPlay
                playsInline
                preload="metadata"
              />
            )}

            {activeItem.caption ? (
              <p className="gallery-lightbox-caption">
                {activeItem.caption}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}