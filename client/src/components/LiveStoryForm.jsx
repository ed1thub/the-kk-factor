import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { changedFields } from "../lib/articles";
import { listPublishedArticles } from "../lib/live";

// Title and linked article of a live story (T3.28), for a new story and for changing one.
// onSave(fields) gets only the changed fields; if it fails, the message is shown and nothing typed is lost.
export default function LiveStoryForm({ story, label, onSave }) {
  // Only what was typed here, so a story that is loaded again never has its other field undone.
  const [edits, setEdits] = useState({});
  const [articles, setArticles] = useState([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false); // set at once, unlike state: a double click must not open two stories
  const [error, setError] = useState("");

  const stored = { title: story?.title ?? "", article: story?.article?.id ?? null };
  const form = { ...stored, ...edits };
  const linked = story?.article;
  const id = useId();

  useEffect(() => {
    listPublishedArticles().then(setArticles).catch(() => setFailed(true));
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (running.current) return;
    const fields = changedFields(form, stored);
    if (!Object.keys(fields).length) return setError("Nothing has changed.");
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await onSave(fields);
      setEdits({});
    } catch (failure) {
      setError(failure.message);
    }
    running.current = false;
    setBusy(false);
  }

  const set = (field, value) => setEdits((current) => ({ ...current, [field]: value }));

  return (
    <form onSubmit={submit} className="cms-ui grid min-w-0 gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-title`}>Title</Label>
        <Input id={`${id}-title`} required maxLength={200} value={form.title} onChange={(event) => set("title", event.target.value)} />
      </div>
      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor={`${id}-article`}>Linked article</Label>
        <NativeSelect id={`${id}-article`} aria-describedby={`${id}-hint`} value={form.article ?? ""} onChange={(event) => set("article", event.target.value || null)}>
          <option value="">No article</option>
          {linked && !articles.some((article) => article.id === linked.id) && <option value={linked.id}>{linked.title}</option>}
          {articles.map((article) => <option key={article.id} value={article.id}>{article.title}</option>)}
        </NativeSelect>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {failed ? "The list of articles could not be loaded. Reload the page to link one." : "Optional, published articles only."}
        </p>
      </div>
      <p role="alert" className="text-sm font-semibold text-destructive empty:hidden">{error}</p>
      <Button type="submit" className="justify-self-end aria-disabled:opacity-50" aria-disabled={busy}>{busy ? "Saving..." : label}</Button>
    </form>
  );
}
