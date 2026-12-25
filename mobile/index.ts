import "./src/utils/random-id";
import { registerRootComponent } from "expo";
import { createElement, useEffect, useState } from "react";
import { Text } from "react-native";

import { runTrial } from "./src/vault/trial";

function Trial() {
  const [text, setText] = useState("…");
  useEffect(() => {
    void runTrial().then((steps) => {
      // Errors are the only level a release build prints on iOS
      for (const { name, isGood, detail } of steps) console.error(`TRIAL ${isGood ? "good" : "BAD"} | ${name} | ${detail}`);
      console.error(`TRIAL END ${steps.length === 8 && steps.every(({ isGood }) => isGood) ? "good" : "BAD"} ${steps.length}`);
      setText(steps.map(({ name, isGood, detail }) => `${isGood}: ${name} (${detail})`).join("\n"));
    });
  }, []);
  return createElement(Text, { style: { marginTop: 80, padding: 16 } }, text);
}
registerRootComponent(Trial);
