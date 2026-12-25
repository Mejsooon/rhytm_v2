import Minus from "lucide-react-native/icons/minus";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { itemNote } from "@/features/travel/packing";
import type { TripSummary } from "@/features/travel/model";

import { Button } from "~/components/button";
import { Card, CardList, Row } from "~/components/card";
import { CheckMark } from "~/components/choices";
import { Press } from "~/components/press";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Bar, Go } from "~/screens/learn/look";
import { colors, fonts } from "~/theme";

import { TripPage } from "./look";
import { packGroups, subtitleOf, TEMPLATE_NAMES, templateName, templateSize, thingsText } from "./model";
import { useTravel } from "./provider";

export function PackingScreen() {
  const { tripOf } = useTravel();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [isEditing, setEditing] = useState(false);
  const hasItems = (tripOf(id)?.items.length ?? 0) > 0;
  return (
    <TripPage id={id} title="Do spakowania" lead={({ trip }) => subtitleOf(trip)} onEdit={hasItems ? () => setEditing(!isEditing) : undefined} editLabel={isEditing ? "Gotowe" : "Edytuj"}>
      {(trip) => (hasItems ? <List trip={trip} isEditing={isEditing} /> : <Start trip={trip} />)}
    </TripPage>
  );
}

function List({ trip, isEditing }: { trip: TripSummary; isEditing: boolean }) {
  const { actions, openItem } = useTravel();
  const { items, packed } = trip;
  const { id } = trip.trip;
  const left = items.length - packed;
  return (
    <>
      <Card style={styles.head}>
        <View style={styles.line}>
          <Txt accessibilityLiveRegion="polite" style={[styles.grow, styles.left]}>
            {left ? `Zostało ${thingsText(left)}` : "Wszystko spakowane"}
          </Txt>
          <Txt variant="secondary" color={colors.secondary}>{`${packed} z ${items.length}`}</Txt>
        </View>
        <Bar part={packed / items.length} color={colors.green} style={styles.bar} />
      </Card>
      {packGroups(trip).map((group) => (
        <View key={group.name}>
          <SectionHead isSmall title={group.name} note={`${group.done} z ${group.items.length}`} />
          <CardList inset={58}>
            {group.items.map((item) => {
              const note = itemNote(item.title, trip.trip.country);
              return isEditing ? (
                <View key={item.id} style={styles.item}>
                  <Press accessibilityLabel={`Usuń: ${item.title}`} onPress={() => actions.deleteItem(id, item)} style={styles.minus}>
                    <View style={styles.remove}>
                      <Minus size={16} color="#ffffff" strokeWidth={3} />
                    </View>
                  </Press>
                  <Txt style={styles.grow}>{item.title}</Txt>
                </View>
              ) : (
                <Press key={item.id} accessibilityRole="checkbox" accessibilityLabel={item.title} accessibilityState={{ checked: item.done }} onPress={() => actions.checkItem(id, item.id, !item.done, !item.done && left === 1)} style={styles.item}>
                  <View style={styles.minus}>
                    <CheckMark isOn={item.done} size={28} />
                  </View>
                  <View style={styles.grow}>
                    <Txt color={item.done ? colors.secondary : colors.text}>{item.title}</Txt>
                    {note !== "" && (
                      <Txt variant="secondary" color={colors.secondary}>
                        {note}
                      </Txt>
                    )}
                  </View>
                </Press>
              );
            })}
          </CardList>
        </View>
      ))}
      <View style={styles.buttons}>
        <Button containerStyle={styles.grow} label="Dodaj rzecz" onPress={() => openItem(trip)} />
        {packed > 0 && <Button containerStyle={styles.grow} kind="quiet" isGray label="Odznacz wszystko" onPress={() => actions.uncheckItems(id)} />}
      </View>
    </>
  );
}

function Start({ trip }: { trip: TripSummary }) {
  const { actions, openItem } = useTravel();
  return (
    <>
      <Txt color={colors.secondary} style={styles.about}>
        Zacznij od gotowej listy. Potem dodasz albo usuniesz, co zechcesz.
      </Txt>
      <CardList>
        {TEMPLATE_NAMES.map((template) => (
          <Row key={template} title={templateName(template)} detail={thingsText(templateSize(template))} trailing={<Go />} onPress={() => actions.fillList(trip, template)} />
        ))}
      </CardList>
      <View style={styles.buttons}>
        <Button containerStyle={styles.grow} kind="quiet" isGray label="Dodaj pierwszą rzecz" onPress={() => openItem(trip)} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  head: { borderRadius: 28, padding: 16 },
  left: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.48 },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
  bar: { marginTop: 12 },
  item: { minHeight: 54, flexDirection: "row", alignItems: "center", paddingRight: 16, paddingVertical: 4 },
  minus: { width: 58, height: 46, alignItems: "center", justifyContent: "center" },
  remove: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.danger },
  buttons: { flexDirection: "row", gap: 8, paddingTop: 20 },
  about: { fontFamily: fonts.regular, paddingHorizontal: 4, paddingBottom: 14 },
});
