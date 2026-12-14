import type { PlotFamily } from "../../src/parser/plot/types";
import type { UiGlyphId } from "../../src/uiGlyphs";
import { t } from "../../src/parser/i18n/runtime";

export function chartChoices(): { family: PlotFamily; label: string; icon: UiGlyphId; hint: string }[] {
  return [
  { family: "line", label: t("Line"), icon: "chartLine", hint: t("Histories and profiles, with optional markers") },
  { family: "step", label: t("Step"), icon: "chartStep", hint: t("Hold each sample until the next; no interpolation") },
  { family: "area", label: t("Area"), icon: "chartArea", hint: t("Fill covered intervals to zero; not an integral") },
  { family: "scatter", label: t("Pure scatter"), icon: "chartScatter", hint: t("XY samples only, without connecting lines") },
  { family: "bubble", label: t("Bubble"), icon: "chartBubble", hint: t("XY samples with an explicit marker-area column") },
  { family: "bar", label: t("Bars"), icon: "chartBar", hint: t("Category statistics; grouped, stacked or horizontal") },
  { family: "pie", label: t("Pie"), icon: "chartPie", hint: t("Nonnegative category shares; choose a statistic explicitly") },
  { family: "doughnut", label: t("Doughnut"), icon: "chartDoughnut", hint: t("Category shares with an open center") },
  { family: "histogram", label: t("Histogram"), icon: "chartBar", hint: t("Equal-width host-computed distribution bins") },
  { family: "box", label: t("Box plot"), icon: "chartBox", hint: t("Quartiles and Tukey whiskers; not uncertainty") },
  { family: "heatmap", label: t("Heatmap"), icon: "grid3", hint: t("XYZ surface with an explicit grid") },
  { family: "polar", label: t("Polar"), icon: "chartScatter", hint: t("Angle (X column) and radius (Y column); the angle unit is set explicitly") },
  { family: "contour", label: t("Contour"), icon: "chartContour", hint: t("XYZ isolines with an explicit grid") },
  ];
}
