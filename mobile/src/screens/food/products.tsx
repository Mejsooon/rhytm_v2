import Plus from "lucide-react-native/icons/plus";
import { useMemo, useState } from "react";
import { StyleSheet } from "react-native";

import { Button } from "~/components/button";
import { CardList } from "~/components/card";
import { SearchField } from "~/components/search-field";
import { Empty, Quiet } from "~/screens/learn/look";

import { ChoiceRow, FoodPage } from "./look";
import { useFood } from "./provider";
import { productRows, productsLead } from "./recipe-model";

export function ProductsScreen() {
  const { data, products, openProduct } = useFood();
  const [query, setQuery] = useState("");
  const { rows, note } = useMemo(() => productRows(products, data, query), [products, data, query]);
  return (
    <FoodPage title="Produkty" lead={productsLead(products)} add={{ Icon: Plus, label: "Nowy produkt", onPress: () => openProduct(null) }}>
      <SearchField label="Szukaj produktu" placeholder="Szukaj produktu" value={query} onChange={setQuery} style={styles.search} />
      {rows.length > 0 ? (
        <CardList>
          {rows.map((row) => (
            <ChoiceRow key={row.id} choice={row} onPress={() => openProduct(row.id)} />
          ))}
        </CardList>
      ) : (
        <>
          <Empty>Nie ma takiego produktu.</Empty>
          <Button label={`Dodaj „${query.trim()}”`} onPress={() => openProduct(null, query)} />
        </>
      )}
      {note !== "" && <Quiet style={styles.note}>{note}</Quiet>}
    </FoodPage>
  );
}

const styles = StyleSheet.create({ search: { marginBottom: 12 }, note: { paddingTop: 10 } });
