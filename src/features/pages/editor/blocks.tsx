"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  BlockNoteSchema,
  createBulletListItemBlockSpec,
  createCheckListItemBlockSpec,
  createCodeBlockSpec,
  createDividerBlockSpec,
  createHeadingBlockSpec,
  createNumberedListItemBlockSpec,
  createParagraphBlockSpec,
  createQuoteBlockSpec,
  createStyleSpec,
  createToggleListItemBlockSpec,
  defaultInlineContentSpecs,
  defaultProps,
  defaultStyleSpecs,
} from "@blocknote/core";
import { createReactBlockSpec } from "@blocknote/react";
import { Download, ZoomIn } from "lucide-react";
import { toast } from "sonner";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { IMG, type DocBlock } from "../doc-model";
import { favicon, isLink, linkDomain, linkHref } from "../page-model";
import { IMAGE_ACCEPT } from "../row-images";
import { Drawing } from "./block-icon";
import { useBlockContext } from "./host";
import { docImages, downloadImage, ImagePreview, useImageUrl, type PageImage } from "./image-preview";

export const BAD_ADDRESS = "To nie wygląda na adres strony.";
const colorProps = { textColor: defaultProps.textColor, backgroundColor: defaultProps.backgroundColor };


function CalloutIcon({ value, onPick }: { value: string; onPick: (icon: string) => void }) {
  const { host } = useBlockContext();
  const [open, setOpen] = useState(false);
  // A hidden screen (Activity) does not unmount, and the popover renders in body
  useLayoutEffect(() => () => setOpen(false), []);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="dx-ci" contentEditable={false} aria-label="Zmień ikonę wyróżnienia">
          {host.renderIcon(value, 20)}
        </button>
      </PopoverTrigger>
      {/* The icon popover has its own frame and shadow */}
      <PopoverContent align="start" className="w-auto border-0 bg-transparent p-0 shadow-none">
        {host.renderIconPicker({
          value,
          onPick: (icon) => {
            onPick(icon || "emoji:💡");
            setOpen(false);
          },
          onClose: () => setOpen(false),
        })}
      </PopoverContent>
    </Popover>
  );
}

// `children`: how the web draws it
function Drawn({ block, children }: { block: { id: string; type: string; props: Record<string, unknown> }; children: ReactNode }) {
  const { renderCard } = useBlockContext();
  return renderCard ? renderCard(block) : children;
}

const callout = createReactBlockSpec(
  { type: "callout", propSchema: { ...colorProps, icon: { default: "emoji:💡" } }, content: "inline" },
  {
    meta: { isolating: false },
    experimental_keyboard: { emptyEnterResets: true },
    render: ({ block, editor, contentRef }) => (
      <>
        <Drawn block={block}>
          <CalloutIcon value={block.props.icon} onPick={(icon) => editor.updateBlock(block.id, { props: { icon } })} />
        </Drawn>
        <p ref={contentRef} />
      </>
    ),
    toExternalHTML: ({ contentRef }) => <p ref={contentRef} />,
  },
);


// A mouse press would select the block and scroll the page, so the click would miss the button. The editor listens
// outside React.
const withoutSelecting = (el: HTMLElement | null) => {
  if (!el) return;
  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  el.addEventListener("mousedown", stop);
  return () => el.removeEventListener("mousedown", stop);
};

function Picture({ id, url, name, caption, images, onCaption }: { id: string; url: string; name: string; caption: string; images: () => PageImage[]; onCaption: (v: string) => void }) {
  const { host, uploading, upload } = useBlockContext();
  const path = url.startsWith(IMG) ? url.slice(IMG.length) : "";
  const [src, onError] = useImageUrl(path);
  const [preview, setPreview] = useState(false);
  // A hidden screen (Activity) does not unmount, and the preview renders in body
  useLayoutEffect(() => () => setPreview(false), []);

  if (!path) {
    const isUploading = uploading.has(id);
    return (
      <label className="dx-dr" aria-busy={isUploading}>
        <Drawing name="image" size={20} stroke={1.8} />
        <span role="status">{isUploading ? "Wgrywam zdjęcie…" : "Dodaj zdjęcie"}</span>
        {!isUploading && <small>z dysku · do 5 MB</small>}
        <input
          type="file"
          accept={IMAGE_ACCEPT}
          aria-label="Plik zdjęcia"
          disabled={isUploading}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) upload(id, file);
          }}
        />
      </label>
    );
  }
  return (
    <figure>
      {src ? (
        <>
          {/* A signed storage address: next/image has nothing to shrink or cache here */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={caption} draggable={false} onError={onError} onDoubleClick={() => setPreview(true)} />
          <div className="dx-im" ref={withoutSelecting}>
            <button type="button" aria-label="Powiększ zdjęcie" title="Powiększ · dwuklik" onClick={() => setPreview(true)}>
              <ZoomIn aria-hidden="true" />
            </button>
            <button type="button" aria-label="Pobierz zdjęcie" title="Pobierz" onClick={() => void downloadImage(host, { path, name })}>
              <Download aria-hidden="true" />
            </button>
          </div>
          {preview && <ImagePreview images={images()} start={id} onClose={() => setPreview(false)} />}
        </>
      ) : (
        <div className="dx-dr" role="status">
          <Drawing name="image" size={20} stroke={1.8} />
          {src === null ? "Nie udało się wczytać zdjęcia" : "Wczytuję zdjęcie…"}
        </div>
      )}
      <input aria-label="Podpis zdjęcia" placeholder="Dodaj podpis" value={caption} maxLength={500} onChange={(e) => onCaption(e.target.value)} />
    </figure>
  );
}

const image = createReactBlockSpec(
  { type: "image", propSchema: { url: { default: "" }, caption: { default: "" }, name: { default: "" } }, content: "none" },
  {
    render: ({ block, editor }) => (
      <Drawn block={block}>
        <Picture
          id={block.id}
          url={block.props.url}
          name={block.props.name}
          caption={block.props.caption}
          images={() => docImages(editor.document as unknown as DocBlock[])}
          onCaption={(caption) => editor.updateBlock(block.id, { props: { caption } })}
        />
      </Drawn>
    ),
    // The image address is private, so only the caption leaves the editor
    toExternalHTML: ({ block }) => (block.props.caption ? <p>{block.props.caption}</p> : null),
  },
);


function Link({ id, url, title, onUrl, onTitle }: { id: string; url: string; title: string; onUrl: (v: string) => void; onTitle: (v: string) => void }) {
  const { host, focusField } = useBlockContext();
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusField === id) input.current?.focus();
  }, [focusField, id]);

  if (!url) {
    return (
      <label className="dx-dr">
        <Drawing name="bookmark" size={20} stroke={1.8} />
        <input
          ref={input}
          placeholder="Wklej adres i Enter"
          aria-label="Adres strony"
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            const href = linkHref(text);
            if (!href || !isLink(text)) return void toast.error(BAD_ADDRESS, { id: "pages-block" });
            onUrl(text.trim());
            // The title comes a moment later; without it the card shows the domain
            void host.linkTitle(href).then((t) => t && onTitle(t), () => {});
          }}
        />
      </label>
    );
  }
  const tile = favicon(url);
  return (
    <a href={linkHref(url) ?? undefined} target="_blank" rel="noopener noreferrer" className="dx-lk" draggable={false}>
      <span className="dx-fv" style={{ background: tile.color }} aria-hidden="true">
        {tile.letter}
      </span>
      <span>
        <b>{title || linkDomain(url)}</b>
        <small>{url}</small>
      </span>
    </a>
  );
}

const bookmark = createReactBlockSpec(
  { type: "bookmark", propSchema: { url: { default: "" }, title: { default: "" } }, content: "none" },
  {
    render: ({ block, editor }) => (
      <Drawn block={block}>
        <Link
          id={block.id}
          url={block.props.url}
          title={block.props.title}
          onUrl={(url) => editor.updateBlock(block.id, { props: { url } })}
          // Outside undo: Ctrl+Z after typing an address should return to the field, not just remove the title
          onTitle={(title) =>
            editor.getBlock(block.id) &&
            editor.transact((tr) => {
              tr.setMeta("addToHistory", false);
              editor.updateBlock(block.id, { props: { title } });
            })
          }
        />
      </Drawn>
    ),
    toExternalHTML: ({ block }) => {
      const href = linkHref(block.props.url);
      return href ? (
        <p>
          <a href={href}>{block.props.title || block.props.url}</a>
        </p>
      ) : null;
    },
  },
);


function PageBlock({ id }: { id: string }) {
  const { host } = useBlockContext();
  const page = host.pageInfo(id);
  if (!page) {
    return (
      <span className="dx-pg missing">
        <Drawing name="page" size={18} stroke={1.8} />
        Strona jest w Koszu albo już jej nie ma
      </span>
    );
  }
  return (
    <button type="button" className="dx-pg" onClick={() => host.openPage(id)}>
      {page.icon ? host.renderIcon(page.icon, 20) : <Drawing name="page" size={18} stroke={1.8} />}
      <span>{page.title || "Nowa strona"}</span>
    </button>
  );
}

const page = createReactBlockSpec(
  { type: "page", propSchema: { ref: { default: "" } }, content: "none" },
  { render: ({ block }) => <Drawn block={block}><PageBlock id={block.props.ref} /></Drawn>, toExternalHTML: ({ block }) => <PageTitle id={block.props.ref} /> },
);
function PageTitle({ id }: { id: string }) {
  return <p>{useBlockContext().host.pageInfo(id)?.title ?? ""}</p>;
}


function Db({ blockId, refId }: { blockId: string; refId: string }): ReactNode {
  const { host } = useBlockContext();
  return (
    // tabIndex: a click next to the database fields takes focus away from the text, so Backspace does not delete
    // letters at the old cursor
    <div
      className="dx-db"
      tabIndex={-1}
      // Dragging inside the database (rows, columns): the editor must not show a drop place
      onDragStart={(e) => e.currentTarget.classList.add("bn-drag-exclude")}
      onDragEnd={(e) => e.currentTarget.classList.remove("bn-drag-exclude")}
    >
      {host.renderDatabase({ blockId, refId })}
    </div>
  );
}

const database = createReactBlockSpec(
  { type: "database", propSchema: { ref: { default: "" }, from: { default: "" } }, content: "none" },
  { render: ({ block }) => <Drawn block={block}><Db blockId={block.id} refId={block.props.ref} /></Drawn>, toExternalHTML: () => <p>Baza danych</p> },
)();
// Events from inside the database belong to it, not to the editor (DocEditor passes on a block dragged over a database)
const renderDatabaseBlock = database.implementation.render!;
database.implementation.render = function (this: ThisParameterType<typeof renderDatabaseBlock>, block, editor) {
  const rendered = renderDatabaseBlock.call(this as never, block, editor);
  return Object.assign(rendered, { stopEvent: () => true });
};


// Code gets colors like other text blocks, and a quote returns to a paragraph after Enter in an empty one
const code = createCodeBlockSpec();
const quote = createQuoteBlockSpec();
// The checkbox takes its name from the task text; an empty one keeps "Zadanie"
const task = createCheckListItemBlockSpec();
const renderTask = task.implementation.render!;
task.implementation.render = function (this: ThisParameterType<typeof renderTask>, block, editor) {
  const rendered = renderTask.call(this as never, block, editor);
  rendered.contentDOM!.id = `zadanie-${block.id}`;
  const input = rendered.dom.querySelector("input")!;
  input.setAttribute("aria-label", "Zadanie");
  input.setAttribute("aria-labelledby", rendered.contentDOM!.id);
  return rendered;
};
const colorSpec = (type: "textColor" | "backgroundColor") =>
  createStyleSpec(
    { type, propSchema: "string" },
    {
      // No `parse`: colors from other sites do not enter the document
      render: () => {
        const dom = document.createElement("span");
        return { dom, contentDOM: dom };
      },
    },
  );

export const schema = BlockNoteSchema.create({
  blockSpecs: {
    paragraph: createParagraphBlockSpec(),
    heading: createHeadingBlockSpec({ levels: [1, 2, 3], allowToggleHeadings: false }),
    bulletListItem: createBulletListItemBlockSpec(),
    numberedListItem: createNumberedListItemBlockSpec(),
    checkListItem: task,
    toggleListItem: createToggleListItemBlockSpec(),
    callout: callout(),
    quote: { ...quote, implementation: { ...quote.implementation, experimental_keyboard: { emptyEnterResets: true } } },
    codeBlock: { ...code, config: { ...code.config, propSchema: { ...code.config.propSchema, ...colorProps } } },
    divider: createDividerBlockSpec(),
    image: image(),
    bookmark: bookmark(),
    page: page(),
    database,
  },
  inlineContentSpecs: defaultInlineContentSpecs,
  styleSpecs: { ...defaultStyleSpecs, textColor: colorSpec("textColor"), backgroundColor: colorSpec("backgroundColor") },
});
export type Editor = typeof schema.BlockNoteEditor;
