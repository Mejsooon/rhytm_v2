import { redirect } from "next/navigation";

// Indeks ustawień był tylko na telefonie; web zaczyna od zakładki „Ogólne”
export default function Page() {
  redirect("/ustawienia/ogolne");
}
