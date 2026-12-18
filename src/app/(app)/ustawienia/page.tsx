import { redirect } from "next/navigation";

// The settings index existed only on the phone; the web starts from the "Ogólne" tab
export default function Page() {
  redirect("/ustawienia/ogolne");
}
