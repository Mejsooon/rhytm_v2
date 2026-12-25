import Plus from "lucide-react-native/icons/plus";

import { ModulePage } from "~/components/module-page";
import { Group, SettingRow } from "~/screens/settings/rows";

import { CategoryDot } from "./look";
import { passwordsText, tintOf } from "./model";
import { usePasswords } from "./provider";

export function CategoriesScreen() {
  const { data, isOffline, openCategory } = usePasswords();
  return (
    <ModulePage title="Kategorie" lead="Każde hasło ma jedną kategorię." back={{ label: "Hasła", path: "/moduly/hasla" }} add={isOffline ? undefined : { Icon: Plus, label: "Nowa kategoria", onPress: () => openCategory(null) }}>
      <Group inset={44} note="Pustych nie widać na liście haseł.">
        {data.categories.map((category) => {
          const count = data.entries.filter(({ categoryId }) => categoryId === category.id).length;
          return <SettingRow key={category.id} title={category.name} value={count ? passwordsText(count) : "pusta"} leading={<CategoryDot tint={tintOf(data.categories, category.id)} />} onPress={isOffline ? undefined : () => openCategory(category)} />;
        })}
      </Group>
    </ModulePage>
  );
}
