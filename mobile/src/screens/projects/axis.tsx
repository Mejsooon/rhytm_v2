import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

import { Card } from "~/components/card";
import { Press } from "~/components/press";
import { Txt } from "~/components/text";
import { Empty } from "~/screens/learn/look";
import { colors } from "~/theme";

import { Diamond, Hatch, Segment, Track } from "./look";
import { axisRows, colorOf } from "./model";
import { ProjectsPage } from "./page";
import { useProjects } from "./provider";

export function AxisScreen() {
  const { data } = useProjects();
  const router = useRouter();
  const { lead, months, now, rows } = axisRows(data);
  return (
    <ProjectsPage title="Oś czasu" lead={lead}>
      {rows.length === 0 ? (
        <Empty>Nie masz projektów w toku ani planowanych.</Empty>
      ) : (
        <>
          <Card style={styles.card}>
            <View style={styles.axis}>
              {months.map(({ label, left }) => (
                <View key={label} style={[styles.month, { left: `${left}%` }]}>
                  <Txt style={styles.small} color={colors.secondary}>
                    {label}
                  </Txt>
                </View>
              ))}
              <View style={[styles.now, { left: `${now}%` }]} />
              {rows.map(({ project, when, bar, over, forecast, about }) => {
                const isPlan = project.status === "plan";
                const color = colorOf(project);
                return (
                  <Press key={project.id} accessibilityLabel={about} onPress={() => router.push({ pathname: "/moduly/projekty/projekt/[id]", params: { id: project.id, from: "axis" } })} style={styles.row}>
                    <View style={styles.names}>
                      <Txt variant="bodyStrong" style={[styles.plate, styles.shrink]}>
                        {project.title}
                      </Txt>
                      <Txt variant="secondary" color={colors.secondary} style={styles.plate}>
                        {when}
                      </Txt>
                    </View>
                    <Track>
                      {bar && <Segment {...bar} color={color} tint={isPlan ? "2b" : "3d"} style={isPlan && [styles.plan, { borderColor: color }]} />}
                      {over && <Hatch style={[styles.over, { left: `${over.left}%`, width: `${over.width}%` }]} />}
                      {forecast && <Diamond at={forecast.left} color={forecast.color} />}
                    </Track>
                  </Press>
                );
              })}
            </View>
          </Card>
          <View style={styles.legend}>
            <Mark text="dziś">
              <View style={styles.nowMark} />
            </Mark>
            <Mark text="prognoza końca">
              <View style={styles.diamond} />
            </Mark>
            <Mark text="po terminie">
              <Hatch style={styles.hatch} />
            </Mark>
          </View>
        </>
      )}
    </ProjectsPage>
  );
}
const Mark = ({ text, children }: { text: string; children: React.ReactNode }) => (
  <View style={styles.mark}>
    {children}
    <Txt variant="secondary" color={colors.secondary}>
      {text}
    </Txt>
  </View>
);

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  small: { fontSize: 13, lineHeight: 18 },
  card: { borderRadius: 28, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 10 },
  axis: { paddingTop: 26, paddingBottom: 8 },
  month: { position: "absolute", top: 0, bottom: 0, borderLeftWidth: 1, borderColor: "#ececeb", paddingLeft: 5 },
  now: { position: "absolute", top: 22, bottom: 0, width: 2, borderRadius: 1, backgroundColor: colors.now },
  row: { minHeight: 62, paddingVertical: 8, gap: 7 },
  names: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 },
  plate: { backgroundColor: "rgba(255,255,255,0.88)", borderRadius: 4, paddingHorizontal: 3, marginHorizontal: -3 },
  plan: { borderWidth: 1.5, borderStyle: "dashed" },
  over: { position: "absolute", top: 0, bottom: 0, borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 6, paddingTop: 12, paddingHorizontal: 4 },
  mark: { flexDirection: "row", alignItems: "center", gap: 8 },
  nowMark: { width: 2, height: 14, backgroundColor: colors.now },
  diamond: { width: 9, height: 9, borderRadius: 2, backgroundColor: colors.text, transform: [{ rotate: "45deg" }] },
  hatch: { width: 18, height: 9, borderRadius: 3 },
});
