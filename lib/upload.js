async function uploadFile(file, folder = "uploads", options = {}) {
  if (!file) return null;

  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder || "general");

  if (options.currentUrl) {
    formData.append("currentUrl", options.currentUrl);
  }

  if (options.fileName) {
    formData.append("fileName", options.fileName);
  }

  const response = await fetch("/api/upload", {
    method: "POST",
    body: formData,
  });

  let payload = null;

  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new Error(
      payload?.error || `Upload failed (${response.status})`
    );
  }

  return payload?.url || null;
}

export async function uploadImage(file, folder = "uploads", options = {}) {
  if (file && !file.type.startsWith("image/")) {
    throw new Error("Please select an image file.");
  }

  return uploadFile(file, folder, options);
}

export async function uploadVideo(file, folder = "gallery", options = {}) {
  if (file && !file.type.startsWith("video/")) {
    throw new Error("Please select a video file.");
  }

  return uploadFile(file, folder, options);
}