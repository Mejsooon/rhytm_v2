import { Redirect } from "expo-router";

// Inside the tabs: above them the redirect would leave a second copy of the app under the first
export default function Index() {
  return <Redirect href="/dzis" />;
}
