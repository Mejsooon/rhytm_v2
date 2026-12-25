import type { DatabaseStart } from "./database-engine";
import { neededColumn, newView, pageFromCsv, rowsLabel, type PageField, type StoredSettings, type ViewLayout } from "./page-model";
import type { CsvFile } from "./read-csv";
import { buildTemplateBlocks, TEMPLATES, type PageTemplateKey } from "./templates";

export const TEMPLATE_EMOJI: Record<PageTemplateKey, string> = { sites: "🌍", plugins: "🧩", films: "🎬", shop: "🛒", people: "👥", ideas: "💡" };

// A layout that the new columns cannot support becomes a table
function viewsFor(layouts: ViewLayout[], fields: PageField[], column_widths: Record<string, number>): StoredSettings {
  const views = layouts.map((layout) => newView(neededColumn(layout, fields) ? "table" : layout));
  return { version: 2, views, active_view_id: views[0].id, column_widths };
}

// `title`: the one it already has
export function startFromTemplate(key: PageTemplateKey, layoutsFor: (fields: PageField[]) => ViewLayout[], title = ""): DatabaseStart {
  const [block] = buildTemplateBlocks(key, () => crypto.randomUUID());
  const fields = block.fields.map(({ is_title, ...f }, position): PageField => ({ ...f, position, isTitle: is_title }));
  const { column_widths } = block.content.settings as { column_widths: Record<string, number> };
  const { name } = TEMPLATES[key];
  return { title: title || name, settings: viewsFor(layoutsFor(fields), fields, column_widths), fields, rows: [], toast: `Dodano kolumny z szablonu „${name}”` };
}

export function startFromCsv({ name, csv }: CsvFile, layout: ViewLayout, title = ""): DatabaseStart {
  const { fields, rows } = pageFromCsv(csv);
  return { title: title || name.replace(/\.csv$/i, "").slice(0, 200), settings: viewsFor([layout], fields, {}), fields, rows, toast: `Dodano ${rowsLabel(rows.length)} z pliku` };
}
