import { StyleSheet, View } from "react-native";

import { CardList } from "~/components/card";
import { ModulePage } from "~/components/module-page";
import { SectionHead } from "~/components/section-head";
import { Txt } from "~/components/text";
import { Quiet } from "~/screens/learn/look";
import { colors } from "~/theme";

import { HOME } from "./look";
import { TEMPLATE_NAMES, templateGroups, templateName, templateSize, thingsText } from "./model";

export const TemplatesScreen = () => (
  <ModulePage title="Szablony pakowania" back={HOME}>
    {TEMPLATE_NAMES.map((template) => (
      <View key={template}>
        <SectionHead isSmall title={templateName(template)} note={thingsText(templateSize(template))} />
        <CardList>
          {templateGroups(template).map(({ name, items }) => (
            <View key={name} style={styles.group}>
              <Txt>{name}</Txt>
              <Txt variant="secondary" color={colors.secondary}>
                {items.join(", ")}
              </Txt>
            </View>
          ))}
        </CardList>
      </View>
    ))}
    <Quiet style={styles.note}>Szablon wybierasz w wyjeździe.</Quiet>
  </ModulePage>
);

const styles = StyleSheet.create({ group: { paddingHorizontal: 16, paddingVertical: 11 }, note: { paddingTop: 14 } });
