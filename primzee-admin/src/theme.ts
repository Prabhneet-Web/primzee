import { theme, type ThemeConfig } from "antd";

import { lang } from "./i18n";

// Phones and warehouse tablets get 44px controls; mouse users get 38px. Never the compact layout:
// the people using this every day are shop managers, not data-entry specialists.
const touch = matchMedia("(pointer: coarse)").matches;
// People who ask their device for less motion get none from antd. (Shortening antd's animations with CSS left its
// pop-ups, like search results, waiting for an animation end that never came, so they never appeared.)
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** design-system/primzee-admin/MASTER.md: PRIMZEE plum on a calm, comfortable admin. */
export const primzeeTheme: ThemeConfig = {
  algorithm: theme.defaultAlgorithm,
  token: {
    colorPrimary: "#5A2D4E",
    colorText: "#0E0E0F",
    colorTextSecondary: "#69666B",
    // antd's default description/tertiary greys are ~3.5:1 on white; these keep 4.5:1 (WCAG AA).
    colorTextDescription: "#69666B",
    colorTextTertiary: "#69666B",
    colorTextPlaceholder: "#77737A",
    colorBgLayout: "#F4F3F3",
    colorBgContainer: "#FFFFFF",
    colorBorder: "#E3E1E2",
    colorBorderSecondary: "#ECEAEB",
    colorSuccess: "#2E6B3F",
    colorWarning: "#9A5B00",
    colorError: "#B3261E",
    colorInfo: "#2D5A8E",
    // Status tags draw their text from these derived tokens; pin them to the brand values (4.5:1 on their tints).
    colorSuccessText: "#2E6B3F",
    colorSuccessBg: "#EDF5EF",
    colorWarningText: "#8A5100",
    colorWarningBg: "#FBF3E6",
    colorErrorText: "#B3261E",
    colorErrorBg: "#FBEDEC",
    colorInfoText: "#2D5A8E",
    colorInfoBg: "#EAF0F7", // antd derives a grey #C2CACF from colorInfo: 4.26:1, under AA
    colorInfoBorder: "#C9D6E6",
    // Links take colorInfo; antd lightens them on hover to #6C8CA8 (3.5:1). Darker on hover keeps them readable.
    colorLink: "#2D5A8E",
    colorLinkHover: "#1E3F66",
    colorLinkActive: "#1E3F66",
    fontFamily: lang === "ar" ? "Almarai, Manrope, system-ui, sans-serif" : "Manrope, system-ui, sans-serif",
    fontSize: 15,
    borderRadius: 10,
    controlHeight: touch ? 44 : 38,
    ...(touch && { controlHeightSM: 36 }), // small buttons (the "i" beside a title) stay a fingertip wide
    motionDurationMid: "0.2s",
    motion: !still,
  },
  components: {
    Layout: { siderBg: "#FFFFFF", headerBg: "#FFFFFF", headerPadding: "0 24px", headerHeight: 64 },
    Menu: {
      itemBg: "#FFFFFF",
      itemColor: "#3A373C",
      itemHoverBg: "#F4F3F3",
      itemSelectedBg: "#F3ECF1",
      itemSelectedColor: "#5A2D4E",
      itemHeight: 40,
      groupTitleColor: "#69666B",
      groupTitleFontSize: 12,
      activeBarBorderWidth: 0,
    },
    Card: { headerFontSize: 16 },
    // A ticked row stays light enough for grey text to keep 4.5:1.
    Table: { headerBg: "#FAF9F9", headerColor: "#3A373C", rowSelectedBg: "#FAF6F8", rowSelectedHoverBg: "#F5EEF2" },
    ...(touch && {
      Switch: {
        trackHeight: 30,
        trackMinWidth: 52,
        handleSize: 26,
        trackHeightSM: 26,
        trackMinWidthSM: 44,
        handleSizeSM: 22,
      },
    }), // thumb-sized switches
  },
};
