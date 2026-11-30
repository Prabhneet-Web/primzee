import { theme, type ThemeConfig } from "antd";

// Phones and warehouse tablets get 44px controls; mouse users get 38px. Never the compact layout:
// the people using this every day are shop managers, not data-entry specialists.
const touch = matchMedia("(pointer: coarse)").matches;
// People who ask their device for less motion get none from antd. (Shortening antd's animations with CSS left its
// pop-ups, like search results, waiting for an animation end that never came, so they never appeared.)
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Inter for Latin (made for screens, tabular figures); IBM Plex Sans Arabic for Arabic letters, which Inter lacks. */
export const UI_FONT = '"Inter", "IBM Plex Sans Arabic", system-ui, -apple-system, "Segoe UI", sans-serif';

// Warm neutrals with a trace of plum, so greys sit with the brand instead of against it. Each text grey keeps 4.5:1
// (WCAG AA) on white and on the page background.
const INK = "#1B181B";
const MUTED = "#625D63"; // 6.4:1 on white, 5.9:1 on PAGE
const PAGE = "#F6F4F3";
const LINE = "#E6E2E3";
const HAIR = "#EFECEC";
const PLUM = "#5A2D4E";
const PLUM_SOFT = "#F3ECF1";
/** The menu's dark panel (design-system/primzee-admin/MASTER.md › Menu). */
export const NOIR = "#18141A";

/** design-system/primzee-admin/MASTER.md: PRIMZEE plum on a calm, comfortable admin. */
export const primzeeTheme: ThemeConfig = {
  algorithm: theme.defaultAlgorithm,
  token: {
    colorPrimary: PLUM,
    colorText: INK,
    colorTextHeading: INK,
    colorTextSecondary: MUTED,
    // antd's default description/tertiary greys are ~3.5:1 on white; these keep 4.5:1 (WCAG AA).
    colorTextDescription: MUTED,
    colorTextTertiary: MUTED,
    colorTextPlaceholder: "#6F6A71", // 4.8:1 on the filled search field
    colorBgLayout: PAGE,
    colorBgContainer: "#FFFFFF",
    colorFillTertiary: "#F4F1F2", // filled inputs, segmented track
    colorFillSecondary: "#EEEAEC",
    colorBorder: LINE,
    colorBorderSecondary: HAIR,
    colorSplit: HAIR,
    colorSuccess: "#2E6B3F",
    colorWarning: "#9A5B00",
    colorError: "#B3261E",
    colorInfo: "#2D5A8E",
    // Status tags draw their text from these derived tokens; pin them to the brand values (4.5:1 on their tints).
    colorSuccessText: "#2E6B3F",
    colorSuccessBg: "#EDF5EF",
    colorSuccessBorder: "#C9E0CF",
    colorWarningText: "#8A5100",
    colorWarningBg: "#FBF3E6",
    colorWarningBorder: "#EED9B5",
    colorErrorText: "#B3261E",
    colorErrorBg: "#FBEDEC",
    colorErrorBorder: "#F1CBC8",
    colorInfoText: "#2D5A8E",
    colorInfoBg: "#EAF0F7", // antd derives a grey #C2CACF from colorInfo: 4.26:1, under AA
    colorInfoBorder: "#C9D6E6",
    // Links take colorInfo; antd lightens them on hover to #6C8CA8 (3.5:1). Darker on hover keeps them readable.
    colorLink: "#2D5A8E",
    colorLinkHover: "#1E3F66",
    colorLinkActive: "#1E3F66",
    fontFamily: UI_FONT,
    fontSize: 14,
    fontSizeHeading1: 30,
    fontSizeHeading2: 20,
    fontSizeHeading3: 17,
    fontSizeHeading4: 15,
    fontWeightStrong: 600,
    lineHeight: 1.6,
    borderRadius: 8,
    borderRadiusLG: 12,
    borderRadiusSM: 6,
    controlHeight: touch ? 44 : 38,
    ...(touch && { controlHeightSM: 36 }), // small buttons (the "i" beside a title) stay a fingertip wide
    // One soft, low shadow family: cards barely lift, pop-ups clearly float.
    boxShadowTertiary: "0 1px 2px rgb(24 20 26 / 0.04)",
    boxShadowSecondary: "0 12px 32px -8px rgb(24 20 26 / 0.18), 0 2px 6px rgb(24 20 26 / 0.06)",
    boxShadow: "0 12px 32px -8px rgb(24 20 26 / 0.18), 0 2px 6px rgb(24 20 26 / 0.06)",
    motionDurationMid: "0.2s",
    motion: !still,
  },
  components: {
    Layout: { siderBg: NOIR, headerBg: "#FFFFFF", headerPadding: "0 24px", headerHeight: 64, bodyBg: PAGE },
    // The menu sits on the dark panel (Menu theme="dark"); its greys keep 4.5:1 on NOIR.
    Menu: {
      darkItemBg: NOIR,
      darkSubMenuItemBg: NOIR,
      darkPopupBg: NOIR,
      darkItemColor: "#CFC8CE",
      darkItemHoverColor: "#FFFFFF",
      darkItemHoverBg: "rgba(255, 255, 255, 0.06)",
      darkItemSelectedBg: "rgba(255, 255, 255, 0.1)",
      darkItemSelectedColor: "#FFFFFF",
      darkGroupTitleColor: "#9A9199",
      itemHeight: 38,
      itemBorderRadius: 8,
      itemMarginInline: 10,
      itemMarginBlock: 2,
      iconSize: 16,
      groupTitleFontSize: 11,
      activeBarBorderWidth: 0,
    },
    Card: { headerFontSize: 15, headerHeight: 52, bodyPadding: 20, headerPadding: 20 },
    // Quiet column titles; a ticked row stays light enough for grey text to keep 4.5:1.
    Table: {
      headerBg: "#FAF8F8",
      headerColor: MUTED,
      headerSplitColor: "transparent",
      headerSortActiveBg: "#F3F0F1",
      headerSortHoverBg: "#F3F0F1",
      bodySortBg: "#FCFBFB",
      rowHoverBg: "#FBF8FA",
      rowSelectedBg: "#FAF6F8",
      rowSelectedHoverBg: "#F5EEF2",
      borderColor: HAIR,
      cellPaddingBlock: 14,
    },
    Button: {
      fontWeight: 500,
      primaryShadow: "none",
      defaultShadow: "none",
      dangerShadow: "none",
      defaultBorderColor: LINE,
    },
    Input: { activeShadow: "0 0 0 3px rgba(90, 45, 78, 0.12)" },
    InputNumber: { activeShadow: "0 0 0 3px rgba(90, 45, 78, 0.12)" },
    Select: { activeOutlineColor: "rgba(90, 45, 78, 0.12)", optionSelectedBg: PLUM_SOFT },
    DatePicker: { activeShadow: "0 0 0 3px rgba(90, 45, 78, 0.12)" },
    Segmented: { trackBg: "#EFEBED", itemColor: "#4A454B", itemSelectedColor: INK },
    Tabs: { itemColor: MUTED, titleFontSize: 14 },
    Tag: { defaultBg: "#F4F1F2", defaultColor: "#3E3A3E" },
    Modal: { titleFontSize: 18, contentBg: "#FFFFFF" },
    Descriptions: { labelColor: MUTED },
    Result: { titleFontSize: 20, subtitleFontSize: 14, iconFontSize: 56 },
    Badge: { statusSize: 8 },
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
