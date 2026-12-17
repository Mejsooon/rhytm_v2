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

export const ZLY_ADRES = "To nie wygląda na adres strony.";
const kolory = { textColor: defaultProps.textColor, backgroundColor: defaultProps.backgroundColor };

// ---------- Wyróżnienie ----------

function IkonaWyroznienia({ value, onPick }: { value: string; onPick: (icon: string) => void }) {
  const { host } = useBlockContext();
  const [otwarte, setOtwarte] = useState(false);
  // Ukryty ekran (Activity) nie odmontowuje się, a okienko rysuje się w body
  useLayoutEffect(() => () => setOtwarte(false), []);
  return (
    <Popover open={otwarte} onOpenChange={setOtwarte}>
      <PopoverTrigger asChild>
        <button type="button" className="dx-ci" contentEditable={false} aria-label="Zmień ikonę wyróżnienia">
          {host.renderIcon(value, 20)}
        </button>
      </PopoverTrigger>
      {/* Okienko ikon ma własną ramkę i cień */}
      <PopoverContent align="start" className="w-auto border-0 bg-transparent p-0 shadow-none">
        {host.renderIconPicker({
          value,
          onPick: (icon) => {
            onPick(icon || "emoji:💡");
            setOtwarte(false);
          },
          onClose: () => setOtwarte(false),
        })}
      </PopoverContent>
    </Popover>
  );
}

const callout = createReactBlockSpec(
  { type: "callout", propSchema: { ...kolory, icon: { default: "emoji:💡" } }, content: "inline" },
  {
    meta: { isolating: false },
    experimental_keyboard: { emptyEnterResets: true },
    render: ({ block, editor, contentRef }) => (
      <>
        <IkonaWyroznienia value={block.props.icon} onPick={(icon) => editor.updateBlock(block.id, { props: { icon } })} />
        <p ref={contentRef} />
      </>
    ),
    toExternalHTML: ({ contentRef }) => <p ref={contentRef} />,
  },
);

// ---------- Zdjęcie ----------

// Wciśnięcie myszy zaznaczyłoby blok i przewinęło stronę, a klik trafiłby obok przycisku. Edytor nasłuchuje poza Reactem.
const bezZaznaczania = (el: HTMLElement | null) => {
  if (!el) return;
  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  el.addEventListener("mousedown", stop);
  return () => el.removeEventListener("mousedown", stop);
};

function Zdjecie({ id, url, name, caption, images, onCaption }: { id: string; url: string; name: string; caption: string; images: () => PageImage[]; onCaption: (v: string) => void }) {
  const { host, uploading, upload } = useBlockContext();
  const path = url.startsWith(IMG) ? url.slice(IMG.length) : "";
  const [src, onError] = useImageUrl(path);
  const [podglad, setPodglad] = useState(false);
  // Ukryty ekran (Activity) nie odmontowuje się, a podgląd rysuje się w body
  useLayoutEffect(() => () => setPodglad(false), []);

  if (!path) {
    const trwa = uploading.has(id);
    return (
      <label className="dx-dr" aria-busy={trwa}>
        <Drawing name="image" size={20} stroke={1.8} />
        <span role="status">{trwa ? "Wgrywam zdjęcie…" : "Dodaj zdjęcie"}</span>
        {!trwa && <small>z dysku · do 5 MB</small>}
        <input
          type="file"
          accept={IMAGE_ACCEPT}
          aria-label="Plik zdjęcia"
          disabled={trwa}
          onChange={(e) => {
            const plik = e.target.files?.[0];
            e.target.value = "";
            if (plik) upload(id, plik);
          }}
        />
      </label>
    );
  }
  return (
    <figure>
      {src ? (
        <>
          {/* Podpisany adres z magazynu: next/image nie ma tu czego zmniejszać ani zapamiętać */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={caption} draggable={false} onError={onError} onDoubleClick={() => setPodglad(true)} />
          <div className="dx-im" ref={bezZaznaczania}>
            <button type="button" aria-label="Powiększ zdjęcie" title="Powiększ · dwuklik" onClick={() => setPodglad(true)}>
              <ZoomIn aria-hidden="true" />
            </button>
            <button type="button" aria-label="Pobierz zdjęcie" title="Pobierz" onClick={() => void downloadImage(host, { path, name })}>
              <Download aria-hidden="true" />
            </button>
          </div>
          {podglad && <ImagePreview images={images()} start={id} onClose={() => setPodglad(false)} />}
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
      <Zdjecie
        id={block.id}
        url={block.props.url}
        name={block.props.name}
        caption={block.props.caption}
        images={() => docImages(editor.document as unknown as DocBlock[])}
        onCaption={(caption) => editor.updateBlock(block.id, { props: { caption } })}
      />
    ),
    // Adres zdjęcia jest prywatny, na zewnątrz idzie sam podpis
    toExternalHTML: ({ block }) => (block.props.caption ? <p>{block.props.caption}</p> : null),
  },
);

// ---------- Link z podglądem ----------

function Link({ id, url, title, onUrl, onTitle }: { id: string; url: string; title: string; onUrl: (v: string) => void; onTitle: (v: string) => void }) {
  const { host, focusField } = useBlockContext();
  const [tekst, setTekst] = useState("");
  const pole = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusField === id) pole.current?.focus();
  }, [focusField, id]);

  if (!url) {
    return (
      <label className="dx-dr">
        <Drawing name="bookmark" size={20} stroke={1.8} />
        <input
          ref={pole}
          placeholder="Wklej adres i Enter"
          aria-label="Adres strony"
          value={tekst}
          maxLength={2000}
          onChange={(e) => setTekst(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            const href = linkHref(tekst);
            if (!href || !isLink(tekst)) return void toast.error(ZLY_ADRES, { id: "strony-blok" });
            onUrl(tekst.trim());
            // Tytuł dochodzi po chwili; bez niego karta pokazuje domenę
            void host.linkTitle(href).then((t) => t && onTitle(t), () => {});
          }}
        />
      </label>
    );
  }
  const kafel = favicon(url);
  return (
    <a href={linkHref(url) ?? undefined} target="_blank" rel="noopener noreferrer" className="dx-lk" draggable={false}>
      <span className="dx-fv" style={{ background: kafel.color }} aria-hidden="true">
        {kafel.letter}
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
      <Link
        id={block.id}
        url={block.props.url}
        title={block.props.title}
        onUrl={(url) => editor.updateBlock(block.id, { props: { url } })}
        // Poza cofaniem: Ctrl+Z po wpisaniu adresu ma wrócić do pola, a nie tylko zabrać tytuł
        onTitle={(title) =>
          editor.getBlock(block.id) &&
          editor.transact((tr) => {
            tr.setMeta("addToHistory", false);
            editor.updateBlock(block.id, { props: { title } });
          })
        }
      />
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

// ---------- Strona ----------

function Strona({ id }: { id: string }) {
  const { host } = useBlockContext();
  const strona = host.pageInfo(id);
  if (!strona) {
    return (
      <span className="dx-pg brak">
        <Drawing name="page" size={18} stroke={1.8} />
        Strona jest w Koszu albo już jej nie ma
      </span>
    );
  }
  return (
    <button type="button" className="dx-pg" onClick={() => host.openPage(id)}>
      {strona.icon ? host.renderIcon(strona.icon, 20) : <Drawing name="page" size={18} stroke={1.8} />}
      <span>{strona.title || "Nowa strona"}</span>
    </button>
  );
}

const page = createReactBlockSpec(
  { type: "page", propSchema: { ref: { default: "" } }, content: "none" },
  { render: ({ block }) => <Strona id={block.props.ref} />, toExternalHTML: ({ block }) => <TytulStrony id={block.props.ref} /> },
);
function TytulStrony({ id }: { id: string }) {
  return <p>{useBlockContext().host.pageInfo(id)?.title ?? ""}</p>;
}

// ---------- Baza danych ----------

function Baza({ blockId, refId }: { blockId: string; refId: string }): ReactNode {
  const { host } = useBlockContext();
  return (
    // tabIndex: klik obok pól bazy zabiera fokus z tekstu, więc Backspace nie kasuje liter przy dawnym kursorze
    <div
      className="dx-db"
      tabIndex={-1}
      // Przeciąganie wewnątrz bazy (wiersze, kolumny): edytor ma nie pokazywać miejsca upuszczenia
      onDragStart={(e) => e.currentTarget.classList.add("bn-drag-exclude")}
      onDragEnd={(e) => e.currentTarget.classList.remove("bn-drag-exclude")}
    >
      {host.renderDatabase({ blockId, refId })}
    </div>
  );
}

const database = createReactBlockSpec(
  { type: "database", propSchema: { ref: { default: "" }, from: { default: "" } }, content: "none" },
  { render: ({ block }) => <Baza blockId={block.id} refId={block.props.ref} />, toExternalHTML: () => <p>Baza danych</p> },
)();
// Zdarzenia z wnętrza bazy należą do niej, a nie do edytora (blok przeciągany nad bazą przekazuje DocEditor)
const rysujBaze = database.implementation.render!;
database.implementation.render = function (this: ThisParameterType<typeof rysujBaze>, block, editor) {
  const widok = rysujBaze.call(this as never, block, editor);
  return Object.assign(widok, { stopEvent: () => true });
};

// ---------- Schemat ----------

// Kod dostaje kolory jak reszta bloków z tekstem, cytat po Enterze w pustym wraca do akapitu
const kod = createCodeBlockSpec();
const cytat = createQuoteBlockSpec();
// Pole wyboru bierze nazwę z tekstu zadania; w pustym zostaje „Zadanie”
const zadanie = createCheckListItemBlockSpec();
const rysujZadanie = zadanie.implementation.render!;
zadanie.implementation.render = function (this: ThisParameterType<typeof rysujZadanie>, block, editor) {
  const widok = rysujZadanie.call(this as never, block, editor);
  widok.contentDOM!.id = `zadanie-${block.id}`;
  const pole = widok.dom.querySelector("input")!;
  pole.setAttribute("aria-label", "Zadanie");
  pole.setAttribute("aria-labelledby", widok.contentDOM!.id);
  return widok;
};
const kolorTekstu = (type: "textColor" | "backgroundColor") =>
  createStyleSpec(
    { type, propSchema: "string" },
    {
      // Bez `parse`: kolory z obcych stron nie wchodzą do dokumentu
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
    checkListItem: zadanie,
    toggleListItem: createToggleListItemBlockSpec(),
    callout: callout(),
    quote: { ...cytat, implementation: { ...cytat.implementation, experimental_keyboard: { emptyEnterResets: true } } },
    codeBlock: { ...kod, config: { ...kod.config, propSchema: { ...kod.config.propSchema, ...kolory } } },
    divider: createDividerBlockSpec(),
    image: image(),
    bookmark: bookmark(),
    page: page(),
    database,
  },
  inlineContentSpecs: defaultInlineContentSpecs,
  styleSpecs: { ...defaultStyleSpecs, textColor: kolorTekstu("textColor"), backgroundColor: kolorTekstu("backgroundColor") },
});
export type Editor = typeof schema.BlockNoteEditor;
