import ArrowUpDown from "lucide-react-native/icons/arrow-up-down";
import Plus from "lucide-react-native/icons/plus";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { CardList } from "~/components/card";
import { Chip, ChipLine } from "~/components/choices";
import { Press } from "~/components/press";
import { SearchField } from "~/components/search-field";
import { Txt } from "~/components/text";
import { Empty } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { ProjectRow } from "./look";
import { FILTERS, noProjectsText, projectList, projectsText } from "./model";
import { ProjectsPage } from "./page";
import { useProjects } from "./provider";

export function AllProjectsScreen() {
  const { data, filter, setFilter, openProject, openAreas } = useProjects();
  const router = useRouter();
  const [text, setText] = useState("");
  const isSearching = text.trim() !== "";
  const { status, isByDue } = filter;
  const areas = data.areas.filter(({ id }) => data.projects.some(({ areaId }) => areaId === id));
  // The chosen one could have lost its last project
  const areaId = areas.some(({ id }) => id === filter.areaId) ? filter.areaId : null;
  const { found, counts } = projectList(data, { ...filter, areaId }, text);
  return (
    <ProjectsPage title="Wszystkie projekty" lead={`${projectsText(data.projects.length)}${isSearching ? ", szukasz we wszystkich stanach" : ""}`} add={{ Icon: Plus, label: "Dodaj projekt", onPress: () => openProject(null) }}>
      <SearchField label="Szukaj projektu" placeholder="Nazwa, obszar albo link" value={text} onChange={setText} />
      <View style={[styles.filters, found.length <= 1 && styles.noSort]}>
        <ChipLine label="Stan" first={FILTERS.findIndex(([value]) => value === status)}>
          {FILTERS.map(([value, label]) => (
            <Chip
              key={value}
              role="radio"
              isWhite
              label={`${label} ${counts[value]}`}
              isOn={!isSearching && value === status}
              onPress={() => {
                setFilter({ status: value });
                setText("");
              }}
            />
          ))}
        </ChipLine>
        <ChipLine label="Obszar" first={areas.findIndex(({ id }) => id === areaId) + 1}>
          {[
            <Chip key="any" role="radio" isWhite label="Każdy obszar" isOn={areaId === null} onPress={() => setFilter({ areaId: null })} />,
            ...areas.map(({ id, name }) => <Chip key={id} role="radio" isWhite label={name} isOn={id === areaId} onPress={() => setFilter({ areaId: id })} />),
            <Press key="edit" accessibilityLabel="Edytuj obszary" onPress={openAreas} style={styles.edit}>
              <Txt color={colors.link} style={styles.link}>
                Edytuj
              </Txt>
            </Press>,
          ]}
        </ChipLine>
      </View>
      {found.length > 1 && (
        <Press accessibilityLabel={`Kolejność: ${isByDue ? "według terminu" : "według kondycji"}. Zmień`} onPress={() => setFilter({ isByDue: !isByDue })} containerStyle={styles.sortPlace} style={styles.sort}>
          <ArrowUpDown size={16} color={colors.link} />
          <Txt color={colors.link} style={styles.link}>
            {isByDue ? "Według terminu" : "Według kondycji"}
          </Txt>
        </Press>
      )}
      {found.length > 0 ? (
        <CardList>
          {found.map((project) => (
            <ProjectRow key={project.id} project={project} today={data.today} onOpen={() => router.push({ pathname: "/moduly/projekty/projekt/[id]", params: { id: project.id, from: "all" } })} />
          ))}
        </CardList>
      ) : (
        <Empty>{noProjectsText(status, text)}</Empty>
      )}
    </ProjectsPage>
  );
}

const styles = StyleSheet.create({
  filters: { paddingTop: 10, gap: 8 },
  noSort: { paddingBottom: 14 },
  edit: { height: 44, justifyContent: "center", paddingHorizontal: 8 },
  link: { fontFamily: fonts.medium },
  sortPlace: { alignSelf: "flex-end" },
  sort: { height: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 4, marginTop: 4 },
});
