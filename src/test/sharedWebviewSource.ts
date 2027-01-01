import * as fs from "node:fs";

/** Source of the webview modules that live in KKSS-Common. Their interface text is translated here too. */
export const sharedWebviewSource = ["menuFolds", "navigationCube", "panelNavigation", "ribbonTools"]
  .map((name) => fs.readFileSync(require.resolve(`kkss-common/${name}`), "utf8"));
