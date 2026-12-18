import { redirect } from "next/navigation";

// A route from the phone version; on the web its content is in the sidebar and under the bell
export default function Page() {
  redirect("/dzis");
}
