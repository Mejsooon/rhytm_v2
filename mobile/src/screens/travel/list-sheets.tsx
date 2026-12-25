import { StyleSheet, View } from "react-native";

import type { SheetParts } from "~/components/sheet";
import { Button } from "~/components/button";
import { Chip, Chips } from "~/components/choices";
import { Field } from "~/components/field";
import { LIMIT_INFO } from "@/features/plan/limits";
import type { TripSummary } from "@/features/travel/model";
import { PACK_GROUPS } from "@/features/travel/packing";
import type { ExpenseInput } from "@/features/travel/schemas";
import { DeleteButton, Form, Quiet } from "~/screens/learn/look";
import { BigField } from "~/screens/sport/look";

import { type ExpenseDraft, type ItemDraft, itemProblem, readExpense } from "./form-model";
import { Accounts } from "./look";
import { thingsText } from "./model";

type ExpenseProps = { draft: ExpenseDraft; trip: TripSummary | undefined; change: (next: Partial<ExpenseDraft>) => void; onSave: (input: ExpenseInput) => void; onDelete: () => void };
// Left after a deleted booking. The form would save it as an expense.
const isRefund = ({ edit }: ExpenseDraft) => edit !== null && edit.amount < 0;
export const expenseParts = (props: ExpenseProps): SheetParts => ({ title: isRefund(props.draft) ? "Zwrot" : props.draft.edit ? "Wydatek" : "Nowy wydatek", subtitle: props.trip?.trip.title, isTall: "fit", body: <ExpenseForm {...props} /> });
function ExpenseForm({ draft, change, onSave, onDelete }: ExpenseProps) {
  if (isRefund(draft))
    return (
      <View style={styles.refund}>
        <Quiet>{`${draft.text} zł za: ${draft.description}. Rezerwacji już nie ma, a zwrot zmniejsza koszt wyjazdu.`}</Quiet>
        <DeleteButton label="Usuń zwrot" onPress={onDelete} />
      </View>
    );
  const { problem, input } = readExpense(draft);
  return (
    <Form problem={problem} label={draft.edit ? "Zapisz zmiany" : "Dodaj wydatek"} onSave={() => onSave(input)}>
      <BigField label="Kwota w złotych" placeholder="0" keyboardType="decimal-pad" autoFocus={!draft.edit} value={draft.text} onChange={(text) => change({ text })} maxLength={12} />
      <Field label="Na co" placeholder="Na co? Np. taksówka" value={draft.description} onChange={(description) => change({ description })} maxLength={200} returnKeyType="done" />
      <Accounts value={draft.accountId} onChange={(accountId) => change({ accountId })} />
      {draft.edit && <DeleteButton label="Usuń wydatek" onPress={onDelete} />}
    </Form>
  );
}

type ItemProps = { draft: ItemDraft; trip: TripSummary | undefined; change: (next: Partial<ItemDraft>) => void; onSave: (input: Pick<ItemDraft, "id" | "title" | "grp">) => void };
export const itemParts = ({ trip, ...props }: ItemProps): SheetParts => ({ title: "Dodaj do listy", subtitle: trip && `${trip.trip.title}, ${thingsText(trip.items.length)}`, isTall: "fit", body: trip && <ItemForm trip={trip} {...props} /> });
function ItemForm({ draft, trip, change, onSave }: ItemProps & { trip: TripSummary }) {
  const { id, title, grp } = draft;
  const problem = itemProblem(draft, trip);
  const save = () => problem === "" && onSave({ id, title: title.trim(), grp });
  return (
    <Form problem={problem} label="Dodaj do listy" onSave={save}>
      <Field isTitle autoFocus label="Nazwa rzeczy" placeholder="Co zabrać?" value={title} onChange={(text) => change({ title: text })} maxLength={80} returnKeyType="done" submitBehavior="submit" onSubmitEditing={save} />
      <Chips label="Grupa">
        {PACK_GROUPS.map((name) => (
          <Chip key={name} role="radio" isWhite label={name} isOn={name === grp} onPress={() => change({ grp: name })} />
        ))}
      </Chips>
    </Form>
  );
}

export const limitParts = (onPlans: () => void): SheetParts => ({ title: `Masz już ${LIMIT_INFO.trips.limit} ${LIMIT_INFO.trips.unit}`, subtitle: "Tyle mieści plan Free, minione się nie liczą. Wszystkie zostają i nadal możesz je zmieniać. W Pro nie ma limitu.", body: <Button label="Zobacz plany" onPress={onPlans} /> });

const styles = StyleSheet.create({ refund: { gap: 16 } });
