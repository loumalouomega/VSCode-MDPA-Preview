import { analyse } from "../src/problemtype/sections/analysis";
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ analysis: analyse(data) });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
