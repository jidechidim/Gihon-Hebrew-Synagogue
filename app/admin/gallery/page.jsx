"use client";

import { useState, useEffect } from "react";
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs";
import ImageUpload from "../../components/ImageUpload";
import CTAButton from "../../components/CTAButton";
import AdminContainer from "../components/AdminContainer";
import ContentPreviewModal from "../components/ContentPreviewModal";
import { uploadVideo } from "@/lib/upload";
import {
  createEmptyGalleryPhoto,
  normalizeGallerySection,
} from "@lib/gallery-content";

const supabase = createClientComponentClient();

const sectionStyle = {
  border: "1px solid #ccc",
  padding: 16,
  marginBottom: 20,
  display: "flex",
  flexWrap: "wrap",
  gap: 16,
};

const fieldStyle = {
  flex: "1 1 45%",
  minWidth: 220,
  display: "flex",
  flexDirection: "column",
  gap: 6,
};

const fullWidthStyle = { width: "100%" };

const inputStyle = {
  width: "100%",
  padding: "10px",
  border: "1px solid #ccc",
  borderRadius: 5,
};

const buttonStyle = {
  padding: "8px 14px",
  border: "none",
  borderRadius: 5,
  cursor: "pointer",
};

function normalizeGalleryData(rawData = {}) {
  return normalizeGallerySection(rawData, {
    defaultTitle: "",
    defaultSubtitle: "",
    defaultCtaText: "View Full Gallery",
    defaultCtaLink: "/gallery",
  });
}

function buildGallerySavePayload(data) {
  const photos = Array.isArray(data.photos)
    ? data.photos
        .map((item) => {
          const type = item?.type || "image";

          return {
            ...createEmptyGalleryPhoto(type),
            ...item,
            type,
            image:
              typeof item?.image === "string"
                ? item.image.trim()
                : "",
            video_url:
              typeof item?.video_url === "string"
                ? item.video_url.trim()
                : "",
            image_alt:
              typeof item?.image_alt === "string"
                ? item.image_alt.trim()
                : "",
            caption:
              typeof item?.caption === "string"
                ? item.caption.trim()
                : "",
          };
        })
        .filter((item) =>
          item.type === "image"
            ? Boolean(item.image)
            : Boolean(item.video_url)
        )
    : [];

  return {
    title: typeof data.title === "string" ? data.title.trim() : "",
    subtitle:
      typeof data.subtitle === "string" ? data.subtitle.trim() : "",
    cta_text:
      typeof data.cta_text === "string"
        ? data.cta_text.trim()
        : "View Full Gallery",
    cta_link:
      typeof data.cta_link === "string"
        ? data.cta_link.trim()
        : "/gallery",
    photos,
  };
}

function getYouTubeId(value) {
  if (!value || typeof value !== "string") return null;

  try {
    const url = new URL(value.trim());
    const host = url.hostname.replace(/^www\./, "");

    if (host === "youtu.be") {
      return url.pathname.split("/").filter(Boolean)[0] || null;
    }

    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "youtube-nocookie.com"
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

export default function GalleryAdminPage() {
  const [session, setSession] = useState(null);
  const [data, setData] = useState(null);
  const [initialData, setInitialData] = useState(null);
  const [galleryRowId, setGalleryRowId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploadingIndex, setUploadingIndex] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;

    async function loadData() {
      try {
        const { data: sessionData, error: sessionError } =
          await supabase.auth.getSession();

        if (sessionError) throw sessionError;

        if (!sessionData.session) {
          window.location.href = "/admin/login";
          return;
        }

        if (!active) return;
        setSession(sessionData.session);

        const { data: row, error: rowError } = await supabase
          .from("pages_content")
          .select("id, data")
          .eq("slug", "gallery")
          .limit(1)
          .maybeSingle();

        if (rowError) throw rowError;

        const loadedData = normalizeGalleryData(row?.data || {});

        if (!active) return;

        setGalleryRowId(row?.id || null);
        setData(loadedData);
        setInitialData(loadedData);
      } catch (error) {
        console.error("[gallery admin] load error:", error);
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Could not load gallery content."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    loadData();

    return () => {
      active = false;
    };
  }, []);

  const updateField = (field, value) => {
    setData((current) => ({ ...current, [field]: value }));
  };

  const updatePhoto = (index, field, value) => {
    setData((current) => {
      const photos = [...current.photos];

      photos[index] = {
        ...photos[index],
        [field]: value,
      };

      return { ...current, photos };
    });
  };

  const addMedia = (type) => {
    setData((current) => ({
      ...current,
      photos: [
        ...current.photos,
        createEmptyGalleryPhoto(type),
      ],
    }));
  };

  const removeMedia = (index) => {
    setData((current) => ({
      ...current,
      photos: current.photos.filter((_, i) => i !== index),
    }));
  };

  const handleVideoUpload = async (index, file) => {
    if (!file) return;

    if (!file.type.startsWith("video/")) {
      setErrorMessage("Please select a valid video file.");
      return;
    }

    setErrorMessage("");
    setUploadingIndex(index);

    try {
      const currentItem = data.photos[index];

      const url = await uploadVideo(file, "gallery", {
        currentUrl: currentItem?.video_url || "",
        fileName: file.name,
      });

      if (!url) throw new Error("The video upload did not return a URL.");

      updatePhoto(index, "type", "video");
      updatePhoto(index, "video_url", url);
    } catch (error) {
      console.error("[gallery admin] video upload error:", error);
      setErrorMessage(
        error instanceof Error ? error.message : "Video upload failed."
      );
    } finally {
      setUploadingIndex(null);
    }
  };

  const saveData = async () => {
    setSaving(true);
    setErrorMessage("");

    try {
      const payload = buildGallerySavePayload(data);

      if (galleryRowId) {
        const { error } = await supabase
          .from("pages_content")
          .update({ data: payload })
          .eq("id", galleryRowId);

        if (error) throw error;
      } else {
        const { data: insertedRow, error } = await supabase
          .from("pages_content")
          .insert({
            slug: "gallery",
            data: payload,
          })
          .select("id")
          .single();

        if (error) throw error;

        setGalleryRowId(insertedRow?.id || null);
      }

      setData(payload);
      setInitialData(payload);
      alert("Gallery changes saved.");

      return true;
    } catch (error) {
      console.error("[gallery admin] save error:", error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not save gallery changes."
      );

      return false;
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p>Checking access...</p>;
  if (!session) return null;
  if (!data) return <p>Could not load gallery content.</p>;

  return (
    <AdminContainer title="Gallery Page Editor">
      {errorMessage ? (
        <div
          role="alert"
          style={{
            padding: 12,
            marginBottom: 16,
            background: "#fee2e2",
            color: "#991b1b",
            borderRadius: 6,
          }}
        >
          {errorMessage}
        </div>
      ) : null}

      <section style={sectionStyle}>
        <h3 style={fullWidthStyle}>Public Page</h3>

        <p style={{ ...fullWidthStyle, margin: 0, color: "#4b5563" }}>
          Manage your gallery photos and videos. Preview the public page
          before saving.
        </p>

        <div style={fullWidthStyle}>
          <CTAButton
            href="/gallery"
            variant="secondary"
            className="btn-sm"
          >
            View Public Gallery Page
          </CTAButton>
        </div>
      </section>

      <section style={sectionStyle}>
        <h3 style={fullWidthStyle}>1. Gallery Header</h3>

        <div style={fieldStyle}>
          <label htmlFor="gallery-title">Title</label>
          <input
            id="gallery-title"
            style={inputStyle}
            value={data.title}
            onChange={(event) =>
              updateField("title", event.target.value)
            }
          />
        </div>

        <div style={fieldStyle}>
          <label htmlFor="gallery-subtitle">Subtitle</label>
          <textarea
            id="gallery-subtitle"
            style={inputStyle}
            rows={4}
            value={data.subtitle}
            onChange={(event) =>
              updateField("subtitle", event.target.value)
            }
          />
        </div>
      </section>

      <section style={sectionStyle}>
        <h3 style={fullWidthStyle}>2. Gallery Media</h3>

        <p style={{ ...fullWidthStyle, margin: 0, color: "#4b5563" }}>
          Add photos, upload video files, or embed YouTube videos.
          Existing gallery photos are preserved.
        </p>

        {data.photos.map((item, index) => (
          <section
            key={`gallery-media-${index}`}
            style={{
              ...fullWidthStyle,
              border: "1px solid #ddd",
              borderRadius: 8,
              padding: 14,
              display: "flex",
              flexWrap: "wrap",
              gap: 16,
            }}
          >
            <div
              style={{
                ...fullWidthStyle,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <h4 style={{ margin: 0 }}>
                Media {index + 1}
              </h4>

              <button
                type="button"
                onClick={() => removeMedia(index)}
                style={{
                  ...buttonStyle,
                  background: "#dc2626",
                  color: "#fff",
                }}
              >
                Remove
              </button>
            </div>

            <div style={fieldStyle}>
              <label htmlFor={`gallery-type-${index}`}>
                Media Type
              </label>

              <select
                id={`gallery-type-${index}`}
                style={inputStyle}
                value={item.type || "image"}
                onChange={(event) => {
                  const type = event.target.value;
                  updatePhoto(index, "type", type);
                }}
              >
                <option value="image">Image</option>
                <option value="video">Uploaded Video</option>
                <option value="youtube">YouTube Video</option>
              </select>
            </div>

            <div style={fieldStyle}>
              <label htmlFor={`gallery-caption-${index}`}>
                Caption
              </label>
              <input
                id={`gallery-caption-${index}`}
                style={inputStyle}
                value={item.caption || ""}
                onChange={(event) =>
                  updatePhoto(index, "caption", event.target.value)
                }
                placeholder="Add a caption"
              />
            </div>

            {item.type === "image" ? (
              <>
                <div style={fieldStyle}>
                  <label htmlFor={`gallery-alt-${index}`}>
                    Image Alt Text
                  </label>
                  <input
                    id={`gallery-alt-${index}`}
                    style={inputStyle}
                    value={item.image_alt || ""}
                    onChange={(event) =>
                      updatePhoto(
                        index,
                        "image_alt",
                        event.target.value
                      )
                    }
                    placeholder="Describe the image"
                  />
                </div>

                <div style={fieldStyle}>
                  <ImageUpload
                    label="Gallery Image"
                    value={item.image || ""}
                    onChange={(url) =>
                      updatePhoto(index, "image", url)
                    }
                    folder="gallery"
                    fileName={`gallery-image-${index + 1}`}
                    previewHeight={220}
                  />
                </div>
              </>
            ) : null}

            {item.type === "video" ? (
              <div style={fullWidthStyle}>
                <label
                  htmlFor={`gallery-video-${index}`}
                  style={{ display: "block", marginBottom: 8 }}
                >
                  Upload Video (MP4, WebM or MOV — maximum 50MB)
                </label>

                {item.video_url ? (
                  <video
                    src={item.video_url}
                    controls
                    preload="metadata"
                    style={{
                      display: "block",
                      width: "100%",
                      maxWidth: 520,
                      maxHeight: 280,
                      marginBottom: 12,
                      background: "#111",
                      borderRadius: 8,
                    }}
                  />
                ) : null}

                <input
                  id={`gallery-video-${index}`}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  disabled={uploadingIndex !== null}
                  onChange={(event) => {
                    handleVideoUpload(
                      index,
                      event.target.files?.[0]
                    );
                    event.target.value = "";
                  }}
                />

                {uploadingIndex === index ? (
                  <p>Uploading video...</p>
                ) : null}

                {item.video_url ? (
                  <p style={{ overflowWrap: "anywhere" }}>
                    Uploaded video: {item.video_url}
                  </p>
                ) : null}
              </div>
            ) : null}

            {item.type === "youtube" ? (
              <div style={fullWidthStyle}>
                <label
                  htmlFor={`gallery-youtube-${index}`}
                  style={{ display: "block", marginBottom: 6 }}
                >
                  YouTube Video URL
                </label>

                <input
                  id={`gallery-youtube-${index}`}
                  type="url"
                  style={inputStyle}
                  value={item.video_url || ""}
                  onChange={(event) =>
                    updatePhoto(
                      index,
                      "video_url",
                      event.target.value
                    )
                  }
                  placeholder="https://www.youtube.com/watch?v=..."
                />

                {item.video_url && !getYouTubeId(item.video_url) ? (
                  <p style={{ color: "#b91c1c" }}>
                    Enter a valid YouTube video URL.
                  </p>
                ) : null}

                {getYouTubeId(item.video_url) ? (
                  <div style={{ marginTop: 12, maxWidth: 520 }}>
                    <iframe
                      src={`https://www.youtube-nocookie.com/embed/${getYouTubeId(
                        item.video_url
                      )}`}
                      title={`YouTube preview ${index + 1}`}
                      width="100%"
                      height="280"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      style={{ border: 0, borderRadius: 8 }}
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        ))}

        <div
          style={{
            ...fullWidthStyle,
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <button
            type="button"
            onClick={() => addMedia("image")}
            style={{
              ...buttonStyle,
              background: "#e5e7eb",
            }}
          >
            + Add Image
          </button>

          <button
            type="button"
            onClick={() => addMedia("video")}
            style={{
              ...buttonStyle,
              background: "#e5e7eb",
            }}
          >
            + Add Video
          </button>

          <button
            type="button"
            onClick={() => addMedia("youtube")}
            style={{
              ...buttonStyle,
              background: "#e5e7eb",
            }}
          >
            + Add YouTube Video
          </button>
        </div>
      </section>

      <ContentPreviewModal
        data={data}
        originalData={initialData}
        onConfirmSave={saveData}
        saving={saving}
        websitePreviewPath="/gallery"
        websitePreviewData={data}
        style={{ marginTop: 10 }}
      />
    </AdminContainer>
  );
}