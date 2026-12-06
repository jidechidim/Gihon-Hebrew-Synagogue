import path from "node:path";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { supabaseTimeoutFetch } from "@lib/supabase/timeout-fetch";
import { createRouteHandlerClient } from "@supabase/auth-helpers-nextjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUCKET = "uploads";

const MAX_IMAGE_MB = 10;
const MAX_VIDEO_MB = 50;

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
];

const ALLOWED_VIDEO_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
];

const SAFE_SEGMENT_REGEX = /[^a-z0-9_-]/gi;
const SAFE_BASENAME_REGEX = /[^a-z0-9_-]/gi;
const SAFE_EXTENSION_REGEX = /[^a-z0-9]/gi;

function json(data, status = 200) {
  return Response.json(data, { status });
}

function sanitizeSegment(value, fallback = "general") {
  const cleaned = String(value || "")
    .trim()
    .toLowerCase()
    .replace(SAFE_SEGMENT_REGEX, "");

  return cleaned || fallback;
}

function sanitizeBaseName(value, fallback = "media") {
  const cleaned = String(value || "")
    .trim()
    .replace(/\.[^/.]+$/, "")
    .toLowerCase()
    .replace(SAFE_BASENAME_REGEX, "");

  return cleaned || fallback;
}

function sanitizeExtension(value, fallback = ".jpg") {
  const ext = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^\./, "")
    .replace(SAFE_EXTENSION_REGEX, "");

  return ext ? `.${ext}` : fallback;
}

function fileNameFromPathLike(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    const parsed = value.startsWith("http")
      ? new URL(value)
      : new URL(value, "http://localhost");

    return path.posix.basename(parsed.pathname || "") || null;
  } catch {
    return null;
  }
}

function buildTargetFileName({ file, currentUrl, fileName }) {
  const uploadedExt = sanitizeExtension(
    path.extname(file?.name || ""),
    ".bin"
  );

  const explicitFileName = fileNameFromPathLike(fileName);

  if (explicitFileName) {
    const parsed = path.parse(explicitFileName);
    return `${sanitizeBaseName(parsed.name)}${uploadedExt}`;
  }

  const existingFileName = fileNameFromPathLike(currentUrl);

  if (existingFileName) {
    const parsed = path.parse(existingFileName);
    return `${sanitizeBaseName(parsed.name)}${uploadedExt}`;
  }

  const original = path.parse(file?.name || "");
  const uniquePart = `${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  return `${sanitizeBaseName(original.name)}-${uniquePart}${uploadedExt}`;
}

function getObjectPathFromPublicUrl(url) {
  if (!url || typeof url !== "string") return null;

  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split("/").filter(Boolean);
    const publicIndex = parts.indexOf("public");

    if (publicIndex === -1) return null;
    if (parts[publicIndex + 1] !== BUCKET) return null;

    return parts.slice(publicIndex + 2).join("/") || null;
  } catch {
    return null;
  }
}

async function requireSession() {
  const cookieStore = await cookies();
  const supabase = createRouteHandlerClient({
    cookies: () => cookieStore,
  });

  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    console.error("[upload] session error:", error.message);
    return null;
  }

  return session;
}

function isGalleryAdmin(user) {
  const configuredEmails = (
    process.env.GALLERY_ADMIN_EMAILS || ""
  )
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  if (!configuredEmails.length) return false;

  return configuredEmails.includes(
    String(user?.email || "").toLowerCase()
  );
}

function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: supabaseTimeoutFetch,
    },
  });
}

export async function POST(request) {
  try {
    const session = await requireSession();

    if (!session?.user) {
      return json({ error: "Unauthorized" }, 401);
    }

    const formData = await request.formData();

    const file = formData.get("file");
    const folder = sanitizeSegment(formData.get("folder"), "general");
    const currentUrl = formData.get("currentUrl");
    const fileName = formData.get("fileName");

    if (!file || typeof file.arrayBuffer !== "function") {
      return json({ error: "No file uploaded." }, 400);
    }

    // Gallery uploads are restricted to configured administrators.
    if (folder === "gallery" && !isGalleryAdmin(session.user)) {
      return json({ error: "You are not authorized to upload gallery media." }, 403);
    }

    const contentType = String(file.type || "").toLowerCase();
    const isImage = ALLOWED_IMAGE_TYPES.includes(contentType);
    const isVideo = ALLOWED_VIDEO_TYPES.includes(contentType);

    if (!isImage && !isVideo) {
      return json(
        {
          error:
            "Unsupported file type. Allowed images: JPG, PNG, WebP, GIF, AVIF. Allowed videos: MP4, WebM, MOV.",
        },
        415
      );
    }

    const maxBytes =
      (isVideo ? MAX_VIDEO_MB : MAX_IMAGE_MB) * 1024 * 1024;

    if (file.size > maxBytes) {
      return json(
        {
          error: `File too large. Maximum ${
            isVideo ? MAX_VIDEO_MB : MAX_IMAGE_MB
          }MB for this file type.`,
        },
        413
      );
    }

    const bytes = await file.arrayBuffer();

    if (bytes.byteLength > maxBytes) {
      return json({ error: "File exceeds the upload size limit." }, 413);
    }

    const nextFileName = buildTargetFileName({
      file,
      currentUrl,
      fileName,
    });

    const objectPath = `${folder}/${nextFileName}`;
    const admin = supabaseAdmin();

    const { error: uploadError } = await admin.storage
      .from(BUCKET)
      .upload(objectPath, Buffer.from(bytes), {
        upsert: true,
        contentType,
        cacheControl: "3600",
      });

    if (uploadError) {
      console.error("[upload] storage error:", uploadError);
      return json({ error: uploadError.message }, 500);
    }

    // Remove the previous object only after the new upload succeeds.
    const oldObjectPath = getObjectPathFromPublicUrl(currentUrl);

    if (oldObjectPath && oldObjectPath !== objectPath) {
      const { error: removeError } = await admin.storage
        .from(BUCKET)
        .remove([oldObjectPath]);

      if (removeError) {
        console.warn("[upload] old file cleanup warning:", removeError);
      }
    }

    const { data: publicData } = admin.storage
      .from(BUCKET)
      .getPublicUrl(objectPath);

    return json({
      url: publicData.publicUrl,
      path: objectPath,
      type: isVideo ? "video" : "image",
      contentType,
    });
  } catch (error) {
    console.error("[upload] route error:", error);

    return json(
      {
        error:
          error instanceof Error ? error.message : "Upload failed.",
      },
      500
    );
  }
}