import { Fragment, useEffect, useId, useRef, useState } from "react";
import {
  BoldIcon, Heading2Icon, Heading3Icon, Heading4Icon, ItalicIcon, LinkIcon, ListIcon, ListOrderedIcon,
  Redo2Icon, StrikethroughIcon, TextQuoteIcon, UnderlineIcon, Undo2Icon,
} from "lucide-react";
import { useEditor, EditorContent, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import "./RichTextEditor.css";

export default function RichTextEditor({
  value = "",
  onChange,
  disabled = false,
}) {
  const [linking, setLinking] = useState(false); // the link row is open
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState("");
  const linkField = useRef(null);
  const id = useId();

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        codeBlock: false,
        code: false,
        horizontalRule: false,
        link: {
          openOnClick: false,
          autolink: false,
          // Pasted text is still linked with autolink off, and "cyber.gov.au" would become http://.
          shouldAutoLink: (url) => /^https:\/\//i.test(url),
          HTMLAttributes: {
            target: null,
            rel: null,
          },
        },
      }),
    ],
    content: value,
    editable: !disabled,
    injectCSS: false,
    editorProps: {
      attributes: {
        "aria-label": "Article content",
        "aria-multiline": "true",
        role: "textbox",
      },
    },
    onUpdate: ({ editor }) => {
      onChange?.(editor.isEmpty ? "" : editor.getHTML());
    },
  });

  useEffect(() => {
    if (!editor) return;

    if (value !== editor.getHTML() && !(value === "" && editor.isEmpty)) {
      editor.commands.setContent(value, {
        emitUpdate: false,
      });
    }
  }, [editor, value]);

  useEffect(() => {
    // false: no change event, or opening an article would count as editing it.
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold"),
      italic: editor?.isActive("italic"),
      underline: editor?.isActive("underline"),
      strike: editor?.isActive("strike"),
      h2: editor?.isActive("heading", { level: 2 }),
      h3: editor?.isActive("heading", { level: 3 }),
      h4: editor?.isActive("heading", { level: 4 }),
      bulletList: editor?.isActive("bulletList"),
      orderedList: editor?.isActive("orderedList"),
      blockquote: editor?.isActive("blockquote"),
      link: editor?.isActive("link"),
      canUndo: editor?.can().undo(),
      canRedo: editor?.can().redo(),
    }),
  });

  useEffect(() => {
    if (linking) linkField.current.focus();
  }, [linking]);

  if (!editor) return null;

  function openLink() {
    setLinkUrl(editor.getAttributes("link").href ?? "");
    setLinkError("");
    setLinking(!linking);
  }

  function applyLink() {
    if (editor.state.selection.empty && !active?.link) {
      setLinkError("Select the text to link first.");
      return;
    }

    try {
      const url = new URL(linkUrl.trim());

      if (url.protocol !== "https:") {
        throw new Error("Invalid protocol");
      }

      editor
        .chain()
        .focus()
        .extendMarkRange("link")
        .setLink({ href: url.href })
        .run();

      setLinking(false);
    } catch {
      setLinkError("Enter a valid HTTPS URL.");
    }
  }

  const tools = [
    [
      ["Bold", "bold", BoldIcon, () => editor.chain().focus().toggleBold().run()],
      ["Italic", "italic", ItalicIcon, () => editor.chain().focus().toggleItalic().run()],
      ["Underline", "underline", UnderlineIcon, () => editor.chain().focus().toggleUnderline().run()],
      ["Strikethrough", "strike", StrikethroughIcon, () => editor.chain().focus().toggleStrike().run()],
    ],
    [
      ["Heading 2", "h2", Heading2Icon, () => editor.chain().focus().toggleHeading({ level: 2 }).run()],
      ["Heading 3", "h3", Heading3Icon, () => editor.chain().focus().toggleHeading({ level: 3 }).run()],
      ["Heading 4", "h4", Heading4Icon, () => editor.chain().focus().toggleHeading({ level: 4 }).run()],
    ],
    [
      ["Bullet list", "bulletList", ListIcon, () => editor.chain().focus().toggleBulletList().run()],
      ["Numbered list", "orderedList", ListOrderedIcon, () => editor.chain().focus().toggleOrderedList().run()],
      ["Quote", "blockquote", TextQuoteIcon, () => editor.chain().focus().toggleBlockquote().run()],
    ],
  ];
  const tool = { variant: "ghost", size: "icon", className: "aria-pressed:bg-primary aria-pressed:text-primary-foreground" };
  const line = <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />;

  return (
    <div className="min-w-0 rounded-lg border border-input bg-card">
      {/* From 1024 px the buttons stay in view while a long text scrolls. */}
      <div className="z-10 rounded-t-[5px] border-b bg-background lg:sticky lg:top-0">
        <div className="flex flex-wrap items-center gap-0.5 p-1" role="group" aria-label="Text formatting">
          {tools.map((group) => (
            <Fragment key={group[0][0]}>
              {group.map(([label, key, Icon, action]) => (
                <Button key={key} {...tool} title={label} aria-label={label} aria-pressed={Boolean(active?.[key])} disabled={disabled} onClick={action}>
                  <Icon aria-hidden="true" />
                </Button>
              ))}
              {line}
            </Fragment>
          ))}
          <Button {...tool} title="Link" aria-label="Link" aria-pressed={Boolean(active?.link)} aria-expanded={linking} disabled={disabled} onClick={openLink}><LinkIcon aria-hidden="true" /></Button>
          {line}
          <Button {...tool} title="Undo" aria-label="Undo" disabled={disabled || !active?.canUndo} onClick={() => editor.chain().focus().undo().run()}><Undo2Icon aria-hidden="true" /></Button>
          <Button {...tool} title="Redo" aria-label="Redo" disabled={disabled || !active?.canRedo} onClick={() => editor.chain().focus().redo().run()}><Redo2Icon aria-hidden="true" /></Button>
        </div>
        {linking && (
          <div className="flex flex-wrap items-center gap-2 border-t p-2">
            <Label htmlFor={`${id}-link`}>Link URL</Label>
            <Input
              id={`${id}-link`}
              className="w-auto min-w-0 flex-[1_1_12rem]"
              type="text"
              inputMode="url"
              placeholder="https://example.com"
              ref={linkField}
              value={linkUrl}
              disabled={disabled}
              onChange={(event) => {
                setLinkUrl(event.target.value);
                setLinkError("");
              }}
              onKeyDown={(event) => {
                // The editor sits inside the article form: Enter adds the link, it must not save.
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyLink();
                }
                if (event.key === "Escape") {
                  setLinking(false);
                  editor.commands.focus();
                }
              }}
            />
            <Button variant="outline" disabled={disabled} onClick={applyLink}>Add link</Button>
            {active?.link && (
              <Button
                variant="ghost"
                disabled={disabled}
                onClick={() => {
                  editor.chain().focus().extendMarkRange("link").unsetLink().run();
                  setLinking(false);
                }}
              >
                Remove link
              </Button>
            )}
            <p role="alert" className="w-full font-semibold text-destructive empty:hidden">{linkError}</p>
          </div>
        )}
      </div>
      <EditorContent editor={editor} className="rte-content" />
    </div>
  );
}
