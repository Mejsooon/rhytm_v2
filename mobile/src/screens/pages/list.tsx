import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import { cellText, cellValue, isRowSelected, rowTitle, visibleFields } from "@/features/pages/page-model";

import { CardList } from "~/components/card";
import { CheckMark } from "~/components/choices";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { Turn } from "./blocks";
import { Cell, isEmpty, isPill } from "./cell";
import { PART, ShowMore, type ViewProps } from "./database";
import { useLook } from "./provider";
import { GroupName } from "./table";
import { type Line, linesOf } from "./tree";

export function ListView({ store, view, onOpen, onAdd }: ViewProps) {
  const [{ expanded, picked }, change] = useLook(store.id);
  const [shown, setShown] = useState(PART);
  const { fields, rows, settings } = store;
  const all = useMemo(() => linesOf(view.tree, view.grouped, expanded, picked !== null), [view, expanded, picked]);
  const columns = visibleFields(fields, settings).filter((field) => !field.isTitle);

  // One card without groups, and one under the name of each
  const parts: { group: Extract<Line, { kind: "group" }> | null; lines: Line[] }[] = [];
  for (const line of all.slice(0, shown)) {
    if (line.kind === "group") parts.push({ group: line, lines: [] });
    else if (line.kind !== "sum") {
      if (!parts.length) parts.push({ group: null, lines: [] });
      parts.at(-1)!.lines.push(line);
    }
  }
  const fold = (key: string) => {
    const { grouping } = settings;
    if (grouping) store.setSettings({ grouping: { ...grouping, collapsed: grouping.collapsed.includes(key) ? grouping.collapsed.filter((one) => one !== key) : [...grouping.collapsed, key] } });
  };

  return (
    <View>
      {parts.map(({ group, lines }) => (
        <View key={group?.key ?? "all"}>
          {group && (
            <Press accessibilityLabel={`${group.group.open ? "Zwiń" : "Rozwiń"} grupę: ${group.group.label}`} accessibilityState={{ expanded: group.group.open }} onPress={() => fold(group.group.key)} style={styles.group}>
              <GroupName isOpen={group.group.open} label={group.group.label} option={group.group.option} count={group.group.nodes.length} />
            </Press>
          )}
          {lines.length > 0 && (
            <CardList>
              {lines.map((line) => {
                if (line.kind === "add") {
                  return (
                    <Press key={line.key} accessibilityLabel={`Nowy wiersz w grupie: ${line.group.label}`} onPress={() => onAdd({ [view.grouped!.field.id]: line.group.value })} style={styles.add}>
                      <Txt color={colors.link} style={styles.medium}>
                        Nowy wiersz
                      </Txt>
                    </Press>
                  );
                }
                if (line.kind !== "row") return null;
                const { row, isChild } = line;
                const title = rowTitle(row, fields);
                const filled = columns.filter((field) => !isEmpty(row, field, rows));
                const detail = filled
                  .filter((field) => !isPill(field) && field.type !== "rating" && field.type !== "checkbox")
                  .slice(0, 2)
                  .map((field) => cellText(cellValue(row, field, rows), field))
                  .join(", ");
                const pill = filled.find(isPill);
                return (
                  <View key={line.key} style={styles.row}>
                    {picked ? (
                      <View style={styles.pick}>
                        <CheckMark isOn={isRowSelected(row, picked)} />
                      </View>
                    ) : (
                      line.fold && (
                        <Press
                          accessibilityLabel={`${line.fold.isOpen ? "Zwiń" : "Rozwiń"}: ${title}`}
                          accessibilityState={{ expanded: line.fold.isOpen }}
                          onPress={() => {
                            const next = new Set(expanded);
                            if (!next.delete(row.id)) next.add(row.id);
                            change({ expanded: next });
                          }}
                          style={styles.fold}
                        >
                          <Turn isOpen={line.fold.isOpen} />
                        </Press>
                      )
                    )}
                    <Press
                      accessibilityLabel={title}
                      accessibilityHint={detail || undefined}
                      accessibilityRole={picked ? "checkbox" : "button"}
                      accessibilityState={picked ? { checked: isRowSelected(row, picked) } : undefined}
                      onPress={() => onOpen(row.id)}
                      containerStyle={styles.grow}
                      style={[styles.body, { paddingLeft: picked || line.fold ? 0 : isChild ? 36 : 16 }]}
                    >
                      <View style={styles.grow}>
                        <Txt style={styles.medium}>{title}</Txt>
                        {detail !== "" && (
                          <Txt variant="secondary" color={colors.secondary} numberOfLines={1}>
                            {detail}
                          </Txt>
                        )}
                      </View>
                      {pill && <Cell row={row} field={pill} rows={rows} place="props" />}
                    </Press>
                  </View>
                );
              })}
            </CardList>
          )}
        </View>
      ))}
      <ShowMore left={all.length - shown} onPress={() => setShown(shown + PART)} />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  medium: { fontFamily: fonts.medium },
  group: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4, marginTop: 6 },
  row: { flexDirection: "row", alignItems: "center" },
  body: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, paddingRight: 16, paddingVertical: 8 },
  fold: { width: 44, height: 60, marginRight: -8, alignItems: "center", justifyContent: "center" },
  pick: { width: 48, alignItems: "center" },
  add: { minHeight: 48, justifyContent: "center", paddingHorizontal: 16 },
});
