import { useEffect, useState } from "react";
import { useEditor, EditorContent, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import "./RichTextEditor.css";

export default function RichTextEditor({
  value = "",
  onChange,
  disabled = false,
}) {
  const [linkUrl, setLinkUrl] = useState("");
  const [linkError, setLinkError] = useState("");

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

  if (!editor) return null;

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

      setLinkUrl("");
      setLinkError("");
    } catch {
      setLinkError("Enter a valid HTTPS URL.");
    }
  }

  const tools = [
    ["Bold", "bold", () => editor.chain().focus().toggleBold().run()],
    ["Italic", "italic", () => editor.chain().focus().toggleItalic().run()],
    ["Underline", "underline", () => editor.chain().focus().toggleUnderline().run()],
    ["Strike", "strike", () => editor.chain().focus().toggleStrike().run()],
    ["H2", "h2", () => editor.chain().focus().toggleHeading({ level: 2 }).run()],
    ["H3", "h3", () => editor.chain().focus().toggleHeading({ level: 3 }).run()],
    ["H4", "h4", () => editor.chain().focus().toggleHeading({ level: 4 }).run()],
    ["Bullet list", "bulletList", () => editor.chain().focus().toggleBulletList().run()],
    ["Numbered list", "orderedList", () => editor.chain().focus().toggleOrderedList().run()],
    ["Quote", "blockquote", () => editor.chain().focus().toggleBlockquote().run()],
  ];

  return (
    <div className="rich-text-editor">
      <div
        className="rte-toolbar"
        role="group"
        aria-label="Text formatting"
      >
        {tools.map(([label, key, action]) => (
          <button
            key={key}
            type="button"
            aria-pressed={Boolean(active?.[key])}
            disabled={disabled}
            onClick={action}
          >
            {label}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled || !active?.canUndo}
          onClick={() => editor.chain().focus().undo().run()}
        >
          Undo
        </button>

        <button
          type="button"
          disabled={disabled || !active?.canRedo}
          onClick={() => editor.chain().focus().redo().run()}
        >
          Redo
        </button>
      </div>

      <div className="rte-link-controls">
        <label>
          Link URL
          <input
            type="text"
            inputMode="url"
            placeholder="https://example.com"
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
            }}
          />
        </label>

        <button
          type="button"
          disabled={disabled}
          onClick={applyLink}
        >
          Add link
        </button>

        <button
          type="button"
          disabled={disabled || !active?.link}
          onClick={() =>
            editor.chain().focus().extendMarkRange("link").unsetLink().run()
          }
        >
          Remove link
        </button>
      </div>

      {linkError && (
        <p className="rte-error" role="alert">
          {linkError}
        </p>
      )}

      <EditorContent editor={editor} className="rte-content" />
    </div>
  );
}
