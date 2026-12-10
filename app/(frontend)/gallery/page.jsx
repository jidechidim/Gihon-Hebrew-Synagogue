import { createSupabaseServerClient } from "@lib/supabase/server-client";
import { decodeCmsPreviewData } from "@lib/cmsPreview";
import { normalizeGallerySection } from "@lib/gallery-content";
import GalleryMediaGrid from "../../components/GalleryMediaGrid";
import "./gallery.css";

export const revalidate = 300;

const FALLBACK_ASSET_BASE = "/assets/fallback/gallery";

const FALLBACK_GALLERY_PHOTOS = [
  {
    type: "image",
    image: `${FALLBACK_ASSET_BASE}/gallerypageimage1.jpeg`,
    image_alt: "Community gallery photo 1",
    caption: "",
  },
  {
    type: "image",
    image: `${FALLBACK_ASSET_BASE}/gallerypageimage2.jpeg`,
    image_alt: "Community gallery photo 2",
    caption: "",
  },
  {
    type: "image",
    image: `${FALLBACK_ASSET_BASE}/gallerypageimage3.jpeg`,
    image_alt: "Community gallery photo 3",
    caption: "",
  },
  {
    type: "image",
    image: `${FALLBACK_ASSET_BASE}/gallerypageimage4.jpeg`,
    image_alt: "Community gallery photo 4",
    caption: "",
  },
];

const DEFAULT_GALLERY = {
  title: "Gallery",
  subtitle: "Moments from our community life.",
  photos: FALLBACK_GALLERY_PHOTOS,
};

function normalizeGalleryData(rawGallery = {}) {
  const normalized = normalizeGallerySection(rawGallery, {
    defaultTitle: DEFAULT_GALLERY.title,
    defaultSubtitle: DEFAULT_GALLERY.subtitle,
  });

  return {
    ...normalized,
    photos:
      normalized.photos.length > 0
        ? normalized.photos
        : FALLBACK_GALLERY_PHOTOS,
  };
}

function getErrorMessage(error) {
  if (error && typeof error === "object" && "message" in error) {
    return String(error.message);
  }

  return String(error);
}

function isTransientNetworkError(message) {
  if (!message) return false;

  return [
    "fetch failed",
    "UND_ERR_CONNECT_TIMEOUT",
    "Connect Timeout",
    "EAI_AGAIN",
    "ENOTFOUND",
    "ECONNREFUSED",
    "ETIMEDOUT",
  ].some((token) => message.includes(token));
}

async function getGalleryData() {
  try {
    const supabase = createSupabaseServerClient();

    const { data: galleryRow, error: galleryError } = await supabase
      .from("pages_content")
      .select("data")
      .eq("slug", "gallery")
      .limit(1)
      .maybeSingle();

    if (galleryError) throw galleryError;

    if (galleryRow?.data) {
      return normalizeGalleryData(galleryRow.data);
    }

    // Backward compatibility with the previous about.gallery location.
    const { data: aboutRow, error: aboutError } = await supabase
      .from("pages_content")
      .select("data")
      .eq("slug", "about")
      .limit(1)
      .maybeSingle();

    if (aboutError) throw aboutError;

    return normalizeGalleryData(aboutRow?.data?.gallery || {});
  } catch (error) {
    const message = getErrorMessage(error);

    if (isTransientNetworkError(message)) {
      if (process.env.NODE_ENV === "development") {
        console.info(
          "Gallery page: Supabase unreachable, using fallback content."
        );
      }

      return DEFAULT_GALLERY;
    }

    console.error("Error loading gallery data:", message);
    return DEFAULT_GALLERY;
  }
}

function readPreviewData(searchParams) {
  if (!searchParams || searchParams.cmsPreview !== "1") {
    return null;
  }

  const encodedPayload = Array.isArray(searchParams.previewData)
    ? searchParams.previewData[0]
    : searchParams.previewData;

  const decoded = decodeCmsPreviewData(encodedPayload);

  return decoded && typeof decoded === "object" ? decoded : null;
}

export default async function GalleryPage({ searchParams }) {
  const resolvedSearchParams = await searchParams;
  const previewData = readPreviewData(resolvedSearchParams);

  const gallery = previewData
    ? normalizeGalleryData(previewData)
    : await getGalleryData();

  return (
    <main className="page gallery-page" id="main">
      <section className="gallery-hero">
        <div className="container narrow center">
          <h1 className="page-title">{gallery.title}</h1>
          <p className="page-subtitle">{gallery.subtitle}</p>
        </div>
      </section>

      <section className="gallery-section">
        <div className="container">
          <GalleryMediaGrid items={gallery.photos} />
        </div>
      </section>
    </main>
  );
}