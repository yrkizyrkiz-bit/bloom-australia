/**
 * Hand a generated text file to the browser as a download.
 * Returns false when it could not (for example outside a browser).
 */
export function downloadTextFile(fileName: string, contents: string, mimeType: string): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  try {
    const url = URL.createObjectURL(new Blob([contents], { type: mimeType }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.rel = "noopener";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Give the browser a moment to start the download before freeing the file.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}
