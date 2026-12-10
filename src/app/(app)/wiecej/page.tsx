import { redirect } from "next/navigation";

// Trasa z czasów wersji na telefon; web ma odpowiednik w pasku bocznym i dzwonku
export default function Page() {
  redirect("/dzis");
}
