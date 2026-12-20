import { useEffect, useId, useRef, useState } from "react";
import { uploadMedia } from "../lib/media";

// Upload form for the media page and the article editor (T2.26). It is a group and not a <form>,
// because the editor is already a form and forms cannot be nested.
export default function MediaUpload({ imagesOnly = false, onUploaded }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const file = useRef(null);
  const altText = useRef(null);
  const mounted = useRef(false);
  const id = useId();

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function choose() {
    setNotice("");
    setError("");
    // Stops the article from being saved while a chosen image is still waiting to be uploaded.
    file.current.setCustomValidity(file.current.files.length ? "Press Upload to add this file first." : "");
  }

  async function upload() {
    if (busy) return;
    setNotice("");
    setError("");
    const chosen = file.current.files[0];
    if (!chosen) {
      setError("Choose a file first.");
      return;
    }
    setBusy(true);
    file.current.setCustomValidity("Wait for the upload to finish.");
    try {
      const item = await uploadMedia(chosen, altText.current.value.trim(), imagesOnly);
      if (!mounted.current) return; // the editor may already show another article
      file.current.value = "";
      altText.current.value = "";
      setNotice(`${item.originalName} uploaded${imagesOnly ? " and set as the cover image" : ""}.`);
      onUploaded(item);
    } catch (failure) {
      if (!mounted.current) return;
      setError(failure.message);
    }
    file.current.setCustomValidity(""); // a failed upload must not stop the article from being saved
    setBusy(false);
  }

  function uploadOnEnter(event) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    upload();
  }

  return (
    <div className="cms-upload" role="group" aria-labelledby={`${id}-title`}>
      <p id={`${id}-title`}><strong>{imagesOnly ? "Upload a new image" : "Upload a file"}</strong></p>
      <label>{imagesOnly ? "Image file" : "File"}
        <input
          type="file"
          ref={file}
          accept={imagesOnly ? ".jpg,.jpeg,.png,.webp" : ".jpg,.jpeg,.png,.webp,.mp3"}
          aria-describedby={`${id}-hint`}
          aria-disabled={busy}
          onClick={(event) => { if (busy) event.preventDefault(); }}
          onChange={choose}
        />
      </label>
      <p id={`${id}-hint`}>JPG, PNG or WebP up to 5 MB{!imagesOnly && ", or MP3 up to 20 MB"}.</p>
      <label>Alt text (describes an image to people who cannot see it)
        {/* 300 characters always fit the API's 1024-byte field limit. */}
        <input type="text" ref={altText} maxLength={300} readOnly={busy} onKeyDown={uploadOnEnter} />
      </label>
      <div className="cms-actions"><button type="button" aria-disabled={busy} onClick={upload}>Upload</button></div>
      <p role="status">{busy ? "Uploading..." : notice}</p>
      <p role="alert" className="cms-media-error">{error}</p>
    </div>
  );
}
