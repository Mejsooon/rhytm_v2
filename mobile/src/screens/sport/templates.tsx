import Plus from "lucide-react-native/icons/plus";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { TemplateWithItems } from "@/features/sport/load-sport";

import { Card, CardList, Row } from "~/components/card";
import { Chip } from "~/components/choices";
import { Place } from "~/components/place";
import { Press } from "~/components/press";
import { BackPill, RoundButtons } from "~/components/round-buttons";
import { SearchField } from "~/components/search-field";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { colors, fonts } from "~/theme";

import { Chips } from "./form-parts";
import { Go } from "./look";
import { useSport } from "./provider";
import { countText, findTemplates, isFull, newTemplate, setsAndTime, type TemplateFilter, weekPlan, whenOf } from "./template-model";

const FILTERS: [TemplateFilter, string][] = [["all", "Wszystkie"], ["day", "Z dniem"], ["none", "Bez dnia"]];

export function TemplatesScreen() {
  const { data, openLimit, setTemplate } = useSport();
  const router = useRouter();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<TemplateFilter>("all");
  const { templates } = data;
  const found = findTemplates(templates, text, filter);
  const add = () => {
    if (isFull(data)) return openLimit();
    setTemplate(newTemplate());
    router.push({ pathname: "/moduly/sport/szablony/[id]", params: { id: "nowy" } });
  };
  return (
    <Place
      title="Szablony"
      lead={countText(data)}
      left={<BackPill label="Sport" accessibilityLabel="Wróć: Sport" onPress={() => router.dismissTo("/moduly/sport")} />}
      right={<RoundButtons actions={[{ Icon: Plus, label: "Nowy szablon", onPress: add }]} />}
    >
      {templates.length > 1 && (
        <>
          <SearchField label="Szukaj szablonu" placeholder="Szablon albo ćwiczenie" value={text} onChange={setText} />
          <View style={styles.filters}>
            <Chips label="Które szablony">
              {FILTERS.map(([value, label]) => (
                <Chip key={value} role="radio" isWhite label={label} isOn={value === filter} onPress={() => setFilter(value)} />
              ))}
            </Chips>
          </View>
        </>
      )}
      {templates.length > 0 && found.length === 0 && (
        <Txt color={colors.secondary} style={styles.none}>
          {text.trim() ? `Nic nie pasuje do „${text.trim()}”.` : filter === "none" ? "Każdy szablon ma swój dzień." : "Żaden szablon nie ma dnia."}
        </Txt>
      )}
      <View style={styles.list}>
        {found.map((template) => (
          <TemplateCard key={template.id} template={template} />
        ))}
      </View>
      {templates.some(({ weekdays }) => weekdays.length > 0) && (
        <>
          <SectionHead title="Plan tygodnia" />
          <CardList>
            {weekPlan(templates, data.profile.clock).map(({ day, text: plan }) => (
              <Row
                key={day}
                isPlain
                title={day}
                trailing={
                  <Txt color={plan ? colors.text : colors.secondary} style={[styles.plan, plan !== "" && styles.strong]}>
                    {plan || "wolne"}
                  </Txt>
                }
              />
            ))}
          </CardList>
        </>
      )}
    </Place>
  );
}

function TemplateCard({ template }: { template: TemplateWithItems }) {
  const { sport, startGym } = useSport();
  const router = useRouter();
  const { id, name, items } = template;
  const when = whenOf(template, sport);
  return (
    <Card style={styles.card}>
      <Press accessibilityLabel={`${name}, ${setsAndTime(template)}, ${when.text}`} onPress={() => router.push({ pathname: "/moduly/sport/szablony/[id]", params: { id } })} style={styles.head}>
        <View style={styles.grow}>
          <Txt style={styles.name}>{name}</Txt>
          <Txt variant="secondary" color={colors.secondary}>
            {setsAndTime(template)}
          </Txt>
        </View>
        <Txt variant="secondary" color={when.isAhead ? colors.greenDark : colors.secondary} style={when.isAhead && styles.strong}>
          {when.text}
        </Txt>
        <Go />
      </Press>
      <Txt variant="secondary" color={colors.secondary} style={styles.exercises}>
        {items.map(({ exerciseName }) => exerciseName).join(", ") || "bez ćwiczeń"}
      </Txt>
      <Press accessibilityLabel={`Zacznij trening: ${name}`} disabled={items.length === 0} onPress={() => startGym({ template })} style={styles.start}>
        <Txt variant="bodyStrong">Zacznij trening</Txt>
      </Press>
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  strong: { fontFamily: fonts.semibold },
  filters: { paddingTop: 10, paddingBottom: 14 },
  none: { paddingHorizontal: 4, paddingBottom: 14 },
  list: { gap: 12 },
  plan: { flexShrink: 1, textAlign: "right" },
  card: { paddingTop: 4, paddingBottom: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 9 },
  name: { fontFamily: fonts.semibold, fontSize: 19, lineHeight: 25 },
  exercises: { paddingHorizontal: 16, paddingBottom: 12 },
  start: { height: 44, borderRadius: 22, marginHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.quiet },
});
