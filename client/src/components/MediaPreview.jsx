import { useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, ImageOffIcon, MusicIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { formatDate } from "../lib/dates";
import { formatSize, typeName } from "../lib/media";

function Picture({ item, onSize }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <p className="flex flex-col items-center gap-2 p-6 text-center text-white">
        <ImageOffIcon className="size-6" aria-hidden="true" />
        This picture could not be shown. Reload the page and try again.
      </p>
    );
  }
  return (
    <img
      className="max-h-full max-w-full object-contain"
      src={item.url}
      alt={item.altText}
      onLoad={(event) => onSize(`${event.target.naturalWidth} x ${event.target.naturalHeight} px`)}
      onError={() => setFailed(true)}
    />
  );
}

function Details({ item, pixels }) {
  const rows = [
    ["Alt text", item.kind === "image" && (item.altText || "None")],
    ["Type", typeName(item)],
    ["Size", [formatSize(item.sizeBytes), pixels].filter(Boolean).join(", ")],
    ["Uploaded", formatDate(item.createdAt)],
  ];
  return (
    <dl className="m-0 flex flex-col gap-3 text-sm">
      {rows.filter(([, value]) => value).map(([name, value]) => (
        <div key={name}>
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="m-0 wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

// One file, large, with its details (T3.29). Previous and Next stay on the page of the list that is open.
export default function MediaPreview({ media, item, open, onItem, onClose, finalFocus, children }) {
  const [size, setSize] = useState({});
  const at = media.findIndex(({ id }) => id === item.id);

  function move(by) {
    if (media[at + by]) onItem(media[at + by]);
  }

  // The arrow keys of the audio player move through the sound, not through the files.
  function onKeyDown(event) {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (by && event.target.tagName !== "AUDIO") move(by);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] grid-cols-1 gap-0 overflow-y-auto p-0 sm:max-w-[calc(100%-4rem)] md:grid-cols-[1fr_18rem] md:overflow-hidden lg:max-w-5xl"
        finalFocus={finalFocus}
        onKeyDown={onKeyDown}
      >
        <div className="relative flex h-[45dvh] min-w-0 items-center justify-center bg-neutral-900 md:h-[min(70dvh,36rem)]">
          {item.kind === "image" ? (
            <Picture key={item.id} item={item} onSize={(pixels) => setSize({ id: item.id, pixels })} />
          ) : (
            <div className="flex w-full flex-col items-center gap-6 p-6 text-white">
              <MusicIcon className="size-10" aria-hidden="true" />
              <audio key={item.id} className="w-full max-w-md" controls preload="metadata" src={item.url} aria-label={item.originalName} />
            </div>
          )}
          <Button variant="outline" size="icon" className="absolute bottom-3 left-3 md:top-1/2 md:bottom-auto md:-mt-4.5" aria-label="Previous file" focusableWhenDisabled disabled={at <= 0} onClick={() => move(-1)}><ChevronLeftIcon aria-hidden="true" /></Button>
          <Button variant="outline" size="icon" className="absolute right-3 bottom-3 md:top-1/2 md:bottom-auto md:-mt-4.5" aria-label="Next file" focusableWhenDisabled disabled={at === media.length - 1} onClick={() => move(1)}><ChevronRightIcon aria-hidden="true" /></Button>
        </div>
        <div className="flex min-w-0 flex-col gap-4 p-5 md:overflow-y-auto">
          <DialogTitle className="pr-10 wrap-anywhere" aria-live="polite">{item.originalName}</DialogTitle>
          <Details item={item} pixels={size.id === item.id && size.pixels} />
          <div className="mt-auto pt-2">{children}</div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
