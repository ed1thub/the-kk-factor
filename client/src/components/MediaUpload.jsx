import { useEffect, useId, useRef, useState } from "react";
import { UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { uploadMedia } from "../lib/media";

// Upload form for the media page and the article editor (T2.26). It is a group and not a <form>,
// because the editor is already a form and forms cannot be nested.
export default function MediaUpload({ imagesOnly = false, onUploaded, onBusy }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [name, setName] = useState(""); // of the chosen file
  const [over, setOver] = useState(false); // a file is held over the box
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
    setName(file.current.files[0]?.name ?? "");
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
    onBusy?.(true);
    file.current.setCustomValidity("Wait for the upload to finish.");
    try {
      const item = await uploadMedia(chosen, altText.current.value.trim(), imagesOnly).finally(() => onBusy?.(false));
      if (!mounted.current) return; // the editor may already show another article
      file.current.value = "";
      altText.current.value = "";
      setName("");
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

  // The file input lies over the whole box, so a file can also be dropped on it without extra code.
  return (
    <div className="cms-ui flex flex-col gap-4" role="group" aria-label={imagesOnly ? "Upload a new image" : "Upload a file"}>
      <div className="relative flex flex-col items-center gap-1 rounded-xl border border-dashed border-input bg-background px-4 py-6 text-center text-sm transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring has-aria-disabled:opacity-60 data-over:border-solid data-over:border-ring data-over:bg-ring/5" data-over={over || undefined}>
        <UploadIcon className="mb-1 size-5 text-muted-foreground" aria-hidden="true" />
        <label className="font-semibold wrap-anywhere" htmlFor={`${id}-file`}>{imagesOnly ? "Image file" : "File"}</label>
        <p className="wrap-anywhere">{name || "Choose a file or drop it here"}</p>
        <p id={`${id}-hint`} className="text-muted-foreground">JPG, PNG or WebP up to 5 MB{!imagesOnly && ", or MP3 up to 20 MB"}</p>
        <input
          id={`${id}-file`}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          type="file"
          ref={file}
          accept={imagesOnly ? ".jpg,.jpeg,.png,.webp" : ".jpg,.jpeg,.png,.webp,.mp3"}
          aria-describedby={`${id}-hint`}
          aria-disabled={busy || undefined}
          onClick={(event) => { if (busy) event.preventDefault(); }}
          onDragEnter={() => setOver(true)}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => { setOver(false); if (busy) event.preventDefault(); }}
          onChange={choose}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={`${id}-alt`}>Alt text</Label>
        {/* 300 characters always fit the API's 1024-byte field limit. */}
        <Input id={`${id}-alt`} type="text" ref={altText} maxLength={300} readOnly={busy} aria-describedby={`${id}-alt-hint`} onKeyDown={uploadOnEnter} />
        <p id={`${id}-alt-hint`} className="text-sm text-muted-foreground">Describes an image to people who cannot see it.</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button className="aria-disabled:opacity-50" variant={imagesOnly ? "outline" : "default"} aria-disabled={busy} onClick={upload}><UploadIcon data-icon="inline-start" aria-hidden="true" />Upload</Button>
        <p role="status" className="text-sm">{busy ? "Uploading..." : notice}</p>
        <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>
      </div>
    </div>
  );
}
