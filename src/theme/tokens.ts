export const theme = {
  colors: {
    // Core palette (Light Red & Light Black)
    brandPrimary: '#E11D48',        // Light Red / Crimson
    brandPrimaryDark: '#8D0124',    // Deep Crimson
    brandPrimarySoft: '#FFF1F2',    // Soft Rose tint
    brandRedLight: '#FB7185',       // Highlight red on dark surfaces
    brandRedBorder: '#FFE4E6',      // Subtle rose border
    brandAccent: '#E11D48',
    brandAccentSoft: 'rgba(225,29,72,0.08)',

    // Splash & Launcher Crimson
    splashTop: '#520612',
    splashMid: '#8E0E22',
    launcherBg: '#8D0124',

    // Backgrounds
    brandCanvas: '#FFFFFF',         // Pure white background
    brandCanvasDark: '#FAFAFA',     // Soft off-white canvas
    brandCard: '#FFFFFF',           // White cards
    brandCardLight: '#FFFFFF',      // Card bg

    // Legacy / semantic aliases updated to new theme
    accentOrange: '#E11D48',
    bgSoftPink: '#FFF1F2',
    promoGreen: '#16A34A',
    headerYellow: '#FFFFFF',

    // Text & Light Black surfaces
    dark: '#18181B',                // Light Black primary surface/ink
    darkElevated: '#27272A',        // Elevated light black
    ink900: '#18181B',              // Primary text (light black)
    ink700: '#3F3F46',              // Secondary text
    ink500: '#71717A',              // Muted text
    ink400: '#A1A1AA',              // Subtle/disabled text
    inkDark: '#18181B',             // Dark text

    // Semantic
    success: '#16A34A',
    danger: '#E11D48',
    accentRed: '#E11D48',
    line: '#E4E4E7',                // Border/separator
    lineLight: '#F4F4F5',           // Light border
    white: '#FFFFFF',
    black: '#18181B',
  },
  spacing: {
    xs: 8,
    sm: 12,
    md: 16,
    lg: 20,
    xl: 24,
    xxl: 32,
    hero: 40,
  },
  radius: {
    sm: 12,
    md: 18,
    lg: 24,
    xl: 32,
    pill: 999,
  },
  typography: {
    hero: 34,
    h1: 28,
    h2: 22,
    body: 16,
    small: 13,
    micro: 11,
  },
  shadow: {
    card: {
      elevation: 4,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 12,
    },
    heavy: {
      elevation: 12,
      shadowColor: '#E11D48',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.25,
      shadowRadius: 16,
    }
  },
} as const;

